import { describe, expect, it, vi, beforeEach } from 'vitest';

// In-memory fake prisma, injected through safeExecute.
type Row = Record<string, any>;
const db = {
  customer: [] as Row[],
  temp: [] as Row[],
};
let seq = 0;

const fakePrisma: any = {
  customer: {
    findUnique: async ({ where }: any) => db.customer.find((c) => c.id === where.id) ?? null,
    findFirst: async ({ where }: any) =>
      db.customer.find((c) =>
        where.OR.some((cond: any) => {
          if (cond.gstnNumber) return c.gstnNumber?.toUpperCase() === cond.gstnNumber.equals.toUpperCase();
          return c.name.toLowerCase() === cond.name.equals.toLowerCase() && c.mobile === cond.mobile;
        })
      ) ?? null,
    create: async ({ data }: any) => {
      const row = { id: `cust${++seq}`, ...data };
      db.customer.push(row);
      return row;
    },
  },
  temporaryCustomer: {
    findUnique: async ({ where }: any) => db.temp.find((t) => t.id === where.id) ?? null,
    findFirst: async () => null,
    updateMany: async ({ where, data }: any) => {
      const t = db.temp.find(
        (x) => x.id === where.id && x.status === where.status && x.convertedCustomerId === null
      );
      if (!t) return { count: 0 };
      Object.assign(t, data);
      return { count: 1 };
    },
  },
  quotation: { create: async ({ data }: any) => ({ id: 'q1', ...data }) },
  invoice: { create: async ({ data }: any) => ({ id: 'i1', ...data }) },
  $transaction: async (fn: any) => fn(fakePrisma),
};

vi.mock('../lib/dbHelpers.js', () => ({
  safeExecute: (fn: any) => fn(fakePrisma),
}));

import { convertTemporaryCustomer } from '../lib/temporaryCustomerService.js';
import { createQuotation } from '../lib/quotationService.js';
import { createInvoice } from '../lib/invoiceService.js';

const validCustomer = {
  name: 'Acme Pvt Ltd',
  mobile: '9876543210',
  address1: '12 Main Rd',
  city: 'Chennai',
  state: 'Tamil Nadu',
  pincode: '600001',
  gstnNumber: '33AAAAA0000A1Z5',
};

const baseQuotation = {
  quotationNumber: 'Q-1',
  quotationDate: '2026-01-01',
  items: [{ moduleName: 'CRM', amount: 100 }],
};
const baseInvoice = {
  invoiceNumber: 'INV-1',
  invoiceDate: '2026-01-01',
  dueDate: '2026-01-15',
  items: [{ particular: 'Service', hsnSacCode: '9983', amount: 100 }],
};

beforeEach(() => {
  seq = 0;
  db.customer = [
    { id: 'real1', name: 'Real Co', mobile: '9000000000', address1: 'A1', address2: 'A2', city: 'Pune', state: 'MH', pincode: '411001', gstnNumber: null, email: null },
  ];
  db.temp = [
    { id: 'tmp1', name: 'Acme Pvt Ltd', contactPerson: 'Ravi', mobile: '9876543210', email: null, address: '12 Main Rd', city: null, state: null, pincode: null, gstnNumber: null, status: 'ACTIVE', convertedCustomerId: null },
    { id: 'tmp2', name: 'Done Co', contactPerson: 'X', mobile: '9111111111', address: 'addr', status: 'CONVERTED', convertedCustomerId: 'real1' },
  ];
});

describe('convertTemporaryCustomer', () => {
  it('creates a real customer and marks the temporary one as converted', async () => {
    const { customer, temporaryCustomer } = await convertTemporaryCustomer('tmp1', validCustomer);
    expect(db.customer).toHaveLength(2);
    expect(temporaryCustomer.status).toBe('CONVERTED');
    expect(temporaryCustomer.convertedCustomerId).toBe(customer.id);
    expect(db.temp.find((t) => t.id === 'tmp1')).toBeDefined(); // not deleted
  });

  it('can only be converted once', async () => {
    await convertTemporaryCustomer('tmp1', validCustomer);
    await expect(
      convertTemporaryCustomer('tmp1', { ...validCustomer, name: 'Other', gstnNumber: '' })
    ).rejects.toMatchObject({ status: 409 });
    expect(db.customer).toHaveLength(2);
  });

  it('applies the Create Customer validations', async () => {
    await expect(
      convertTemporaryCustomer('tmp1', { ...validCustomer, pincode: '12' })
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      convertTemporaryCustomer('tmp1', { ...validCustomer, city: '' })
    ).rejects.toMatchObject({ status: 400 });
    expect(db.customer).toHaveLength(1);
  });

  it('prevents duplicate real customers', async () => {
    db.customer.push({ id: 'dup', name: 'Someone', mobile: '1', gstnNumber: '33AAAAA0000A1Z5' });
    await expect(convertTemporaryCustomer('tmp1', validCustomer)).rejects.toMatchObject({ status: 409 });
    expect(db.temp[0].status).toBe('ACTIVE');
  });

  it('404s for unknown enquiry customers', async () => {
    await expect(convertTemporaryCustomer('nope', validCustomer)).rejects.toMatchObject({ status: 404 });
  });
});

describe('createQuotation customer handling', () => {
  it('accepts an active enquiry customer and stores a snapshot', async () => {
    const q = await createQuotation({ ...baseQuotation, customerType: 'TEMPORARY', temporaryCustomerId: 'tmp1' });
    expect(q.customerType).toBe('TEMPORARY');
    expect(q.temporaryCustomerId).toBe('tmp1');
    expect(q.customerId).toBeNull();
    expect(q.customerSnapshot.name).toBe('Acme Pvt Ltd');
  });

  it('rejects converted enquiry customers for new quotations', async () => {
    await expect(
      createQuotation({ ...baseQuotation, customerType: 'TEMPORARY', temporaryCustomerId: 'tmp2' })
    ).rejects.toMatchObject({ status: 409 });
  });

  it('copies a real customer as a snapshot without creating or changing customers', async () => {
    const before = JSON.stringify(db.customer);
    const q = await createQuotation({ ...baseQuotation, customerType: 'COPIED', customerId: 'real1' });
    expect(q.customerType).toBe('COPIED');
    expect(q.customerSnapshot).toMatchObject({ name: 'Real Co', city: 'Pune', source: 'COPIED' });
    expect(JSON.stringify(db.customer)).toBe(before);
  });

  it('rejects COPIED with a enquiry customer id', async () => {
    await expect(
      createQuotation({ ...baseQuotation, customerType: 'COPIED', customerId: 'tmp1' })
    ).rejects.toMatchObject({ status: 404 });
  });

  it('requires a customer', async () => {
    await expect(createQuotation(baseQuotation)).rejects.toThrow();
  });
});

describe('createInvoice customer restriction', () => {
  it('accepts real customers', async () => {
    await expect(createInvoice({ ...baseInvoice, customerId: 'real1' })).resolves.toBeTruthy();
  });

  it('rejects enquiry customer ids', async () => {
    await expect(createInvoice({ ...baseInvoice, customerId: 'tmp1' })).rejects.toThrow(/enquiry/i);
  });

  it('rejects unknown or missing customers', async () => {
    await expect(createInvoice({ ...baseInvoice, customerId: 'ghost' })).rejects.toMatchObject({ status: 404 });
    await expect(createInvoice(baseInvoice)).rejects.toMatchObject({ status: 400 });
  });
});
