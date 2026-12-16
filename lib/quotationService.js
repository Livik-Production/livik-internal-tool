// lib/quotationService.js
import { safeExecute } from './dbHelpers.js';
import { snapshotFromTemporary, snapshotFromCustomer } from './customerSnapshot.js';

function badRequest(message, status = 400) {
  const err = new Error(message);
  err.status = status;
  return err;
}

/**
 * Resolves the customer part of a quotation payload into DB fields.
 *  - TEMPORARY: temporaryCustomerId must point to an ACTIVE enquiry customer
 *    (or to the one already on the quotation being edited).
 *  - COPIED (also the default for legacy payloads that only send customerId):
 *    customerId must be a real customer; its details are copied as a snapshot.
 * The snapshot is always built server-side from the DB, never trusted from the client.
 */
export async function resolveQuotationCustomer(prisma, data, existing = null) {
  const type =
    data.customerType || (data.temporaryCustomerId ? 'TEMPORARY' : 'COPIED');

  if (type === 'TEMPORARY') {
    if (!data.temporaryCustomerId) throw badRequest('temporaryCustomerId is required');
    const temp = await prisma.temporaryCustomer.findUnique({
      where: { id: data.temporaryCustomerId },
    });
    if (!temp) throw badRequest('Enquiry customer not found', 404);
    const isSame = existing?.temporaryCustomerId === temp.id;
    if (temp.status !== 'ACTIVE' && !isSame) {
      throw badRequest('This enquiry customer has been converted and cannot be used for new quotations', 409);
    }
    if (isSame && existing.customerSnapshot) return {};
    return {
      customerType: 'TEMPORARY',
      temporaryCustomerId: temp.id,
      customerId: null,
      customerSnapshot: snapshotFromTemporary(temp),
    };
  }

  if (type === 'COPIED') {
    if (!data.customerId) throw badRequest('customerId is required');
    if (existing?.customerType === 'COPIED' && existing.customerId === data.customerId && existing.customerSnapshot) {
      return {};
    }
    const customer = await prisma.customer.findUnique({ where: { id: data.customerId } });
    if (!customer) throw badRequest('Customer not found in Customers master', 404);
    return {
      customerType: 'COPIED',
      temporaryCustomerId: null,
      customerId: customer.id,
      customerSnapshot: snapshotFromCustomer(customer),
    };
  }

  throw badRequest('Invalid customerType');
}

function toDate(v) {
  if (!v) return null;
  if (v instanceof Date) return v;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) throw new Error('Invalid date');
  return d;
}

function calcSubtotal(items = []) {
  return items.reduce((sum, i) => sum + Number(i.amount || 0), 0);
}

async function enrichQuotation(q, prisma) {
  if (!q) return null;

  // New quotations carry a frozen snapshot; legacy ones fall back to the live customer.
  const snap = q.customerSnapshot;
  const customer = snap
    ? { ...snap, id: snap.sourceId }
    : q.customerId
      ? await prisma.customer.findUnique({ where: { id: q.customerId } })
      : null;

  return {
    ...q,
    customer,
    client: customer?.name || 'Unknown Client',
    customerTypeLabel:
      q.customerType === 'TEMPORARY'
        ? 'Enquiry'
        : q.customerType === 'COPIED'
          ? 'Copied from Existing Customer'
          : 'Customer',
    date: q.quotationDate,
  };
}

/**
 * Create quotation
 */
export async function createQuotation(data) {
  if (!data?.quotationNumber) throw new Error('quotationNumber is required');
  if (!data?.quotationDate) throw new Error('quotationDate is required');
  if (!data?.customerId && !data?.temporaryCustomerId) {
    throw new Error('A customer is required');
  }

  if (!Array.isArray(data?.items) || data.items.length === 0) {
    throw new Error('At least one quotation item is required');
  }

  const subTotal = calcSubtotal(data.items);

  return safeExecute(async (prisma) => {
    const customerFields = await resolveQuotationCustomer(prisma, data);
    return prisma.quotation.create({
      data: {
        quotationNumber: data.quotationNumber,
        quotationDate: toDate(data.quotationDate),
        ...customerFields,
        subject: data.subject || null,
        greeting: data.greeting || null,
        gstPercent: Number(data.gstPercent || 0),
        discountAmount: Number(data.discountAmount || 0),
        termsAndConditions: data.termsAndConditions || null,
        subTotal,
        status: data.status || 'DRAFT',

        items: {
          create: data.items.map((item, index) => ({
            serialNumber: item.serialNumber ?? index + 1,
            moduleName: item.moduleName,
            amount: Number(item.amount),
          })),
        },
      },
      include: { items: true },
    });
  });
}

/**
 * Get all quotations
 */
export async function getAllQuotations(filters = {}) {
  return safeExecute(async (prisma) => {
    const quotations = await prisma.quotation.findMany({
      where: {
        ...(filters.status ? { status: filters.status } : {}),
        ...(filters.fromDate || filters.toDate
          ? {
              quotationDate: {
                ...(filters.fromDate ? { gte: toDate(filters.fromDate) } : {}),
                ...(filters.toDate ? { lte: toDate(filters.toDate) } : {}),
              },
            }
          : {}),
      },
      orderBy: { quotationDate: 'desc' },
      include: { items: true },
    });

    return Promise.all(quotations.map((q) => enrichQuotation(q, prisma)));
  });
}

/**
 * Get quotation by ID
 */
export async function getQuotationById(id) {
  if (!id) throw new Error('id is required');

  return safeExecute(async (prisma) => {
    const quotation = await prisma.quotation.findUnique({
      where: { id },
      include: { items: true },
    });

    return enrichQuotation(quotation, prisma);
  });
}

/**
 * Update quotation
 */
export async function updateQuotation(id, data) {
  if (!id) throw new Error('id is required');

  return safeExecute(async (prisma) => {
    const existing = await prisma.quotation.findUnique({
      where: { id },
      include: { items: true },
    });

    if (!existing) throw new Error('Quotation not found');

    const items =
      Array.isArray(data.items) && data.items.length > 0
        ? data.items
        : existing.items;

    const subTotal = calcSubtotal(items);

    const customerUpdate =
      'customerId' in data || 'temporaryCustomerId' in data || 'customerType' in data
        ? await resolveQuotationCustomer(prisma, data, existing)
        : {};

    // Replace items if provided
    if (Array.isArray(data.items)) {
      await prisma.quotationItem.deleteMany({
        where: { quotationNumber: existing.quotationNumber },
      });

      await prisma.quotationItem.createMany({
        data: data.items.map((item, index) => ({
          quotationNumber: existing.quotationNumber,
          serialNumber: item.serialNumber ?? index + 1,
          moduleName: item.moduleName,
          amount: Number(item.amount),
        })),
      });
    }

    const updated = await prisma.quotation.update({
      where: { id },
      data: {
        quotationDate:
          'quotationDate' in data ? toDate(data.quotationDate) : undefined,
        ...customerUpdate,
        subject: 'subject' in data ? data.subject : undefined,
        greeting: 'greeting' in data ? data.greeting : undefined,
        gstPercent:
          'gstPercent' in data ? Number(data.gstPercent) : undefined,
        discountAmount:
          'discountAmount' in data ? Number(data.discountAmount) : undefined,
        termsAndConditions:
          'termsAndConditions' in data ? data.termsAndConditions : undefined,
        status: 'status' in data ? data.status : undefined,
        subTotal,
      },
      include: { items: true },
    });

    return enrichQuotation(updated, prisma);
  });
}

/**
 * Delete quotation
 */
export async function deleteQuotation(id) {
  if (!id) throw new Error('id is required');

  return safeExecute(async (prisma) => {
    const quotation = await prisma.quotation.findUnique({ where: { id } });
    if (!quotation) throw new Error('Quotation not found');

    await prisma.quotationItem.deleteMany({
      where: { quotationNumber: quotation.quotationNumber },
    });

    return prisma.quotation.delete({ where: { id } });
  });
}
