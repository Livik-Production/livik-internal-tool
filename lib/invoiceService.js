// lib/invoiceService.js
import { safeExecute } from './dbHelpers.js';

/**
 * Helpers
 */
function toDate(v) {
  if (!v) return null;
  if (v instanceof Date) return v;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) throw new Error('Invalid date');
  return d;
}

function calcTotals(items = [], taxPercent = 0, discountPercent = 0, taxAmountOverride) {
  const subTotal = items.reduce((sum, i) => sum + Number(i.amount || 0), 0);

  const discountAmount = (subTotal * Number(discountPercent || 0)) / 100;
  const taxableAmount = subTotal - discountAmount;

  // When the caller already computed the actual tax amount (e.g. some items were
  // excluded from GST on the invoice form), use it as-is instead of re-deriving
  // it from the full taxable amount, which would ignore that exclusion.
  const hasOverride =
    taxAmountOverride !== undefined &&
    taxAmountOverride !== null &&
    !Number.isNaN(Number(taxAmountOverride));
  const taxAmount = hasOverride
    ? Number(taxAmountOverride)
    : (taxableAmount * Number(taxPercent || 0)) / 100;

  const total = taxableAmount + taxAmount;

  return { subTotal, total };
}

async function enrichInvoice(inv, prisma) {
  if (!inv) return null;

  const items = inv.items || [];
  const metaItem = items.find((i) => i.serialNumber === -1);
  let customer = null;

  if (metaItem && metaItem.particular.startsWith('CID:')) {
    const customerId = metaItem.particular.split('CID:')[1];
    customer = await prisma.customer.findUnique({
      where: { id: customerId },
    });
  }

  // Calculate Payment Status details for UI
  const totalAmount = Number(inv.total || 0);
  const totalPaidPayments =
    inv.payments?.reduce((sum, p) => sum + Number(p.receivedAmount || 0), 0) ||
    0;
  const totalPaidPartial =
    inv.partialPayments?.reduce((sum, p) => sum + Number(p.receivedAmount || 0), 0) ||
    0;
  const totalPaid = totalPaidPayments + totalPaidPartial;
  const remainingAmount = Math.max(0, totalAmount - totalPaid);

  let paymentStatus = 'pending';
  if (totalPaid >= totalAmount - 1) {
    paymentStatus = 'paid';
  } else if (totalPaid > 0) {
    paymentStatus = 'partial';
  }

  const firstPaymentMethod = inv.payments?.[0]?.paymentMethod || inv.partialPayments?.[0]?.paymentMethod || '';
  const firstPaymentDate = inv.payments?.[0]?.paymentDate || inv.partialPayments?.[0]?.paymentDate || null;

  const taxPercent = Number(inv.taxPercent || 0);
  const discountPercent = Number(inv.discountPercent || 0);
  const subTotal = Number(inv.subTotal || 0);
  
  const discountAmount = (subTotal * discountPercent) / 100;
  const subtotalAfterDiscount = subTotal - discountAmount;
  const taxAmount = (subtotalAfterDiscount * taxPercent) / 100;

  return {
    ...inv,
    items: items.filter((i) => i.serialNumber !== -1),
    customer: customer,
    client: customer?.name || 'Unknown Client',
    paymentMethod: firstPaymentMethod,
    paymentDate: firstPaymentDate,
    paymentStatus,
    paidAmount: totalPaid,
    remainingAmount,
    partialAmount: totalPaid,
    amount: subTotal,
    totalAmount: totalAmount,
    tax: taxAmount,
    date: inv.invoiceDate,
    vendor: 'Livik',
    invoiceType: inv.invoiceType,
    
    // Explicitly mapped for PreviewForm Tax Table calculations
    discountType: 'percentage',
    discountValue: discountPercent,
    discountAmount: discountAmount,
    subtotalAfterDiscount: subtotalAfterDiscount,
    cgstRate: taxPercent / 2,
    sgstRate: taxPercent / 2,
    cgstAmount: taxAmount / 2,
    sgstAmount: taxAmount / 2,
    totalAmountWithGST: totalAmount,
  };
}

/**
 * Invoices may only be raised against real customers from the Customers master.
 * Enquiry customers (or unknown ids) are rejected.
 */
export async function assertRealCustomer(prisma, customerId) {
  const fail = (msg, status = 400) => {
    const err = new Error(msg);
    err.status = status;
    return err;
  };
  if (!customerId || typeof customerId !== 'string') {
    throw fail('A real customer is required to create an invoice');
  }
  const customer = await prisma.customer.findUnique({ where: { id: customerId } });
  if (customer) return customer;
  const temp = await prisma.temporaryCustomer.findUnique({ where: { id: customerId } });
  if (temp) {
    throw fail('Invoices cannot be created for enquiry customers. Convert the customer first.');
  }
  throw fail('Customer not found in Customers master', 404);
}

/**
 * Create invoice
 */
export async function createInvoice(data) {
  if (!data?.invoiceNumber) throw new Error('invoiceNumber is required');
  if (!data?.invoiceDate) throw new Error('invoiceDate is required');
  if (!data?.dueDate) throw new Error('dueDate is required');

  if (!Array.isArray(data?.items) || data.items.length === 0) {
    throw new Error('At least one invoice item is required');
  }

  const taxPercent = Number(data.taxPercent || 0);
  const discountPercent = Number(data.discountPercent || 0);
  const taxAmountOverride =
    data.taxAmount !== undefined ? Number(data.taxAmount) : undefined;

  const { subTotal, total } = calcTotals(
    data.items,
    taxPercent,
    discountPercent,
    taxAmountOverride
  );

  return safeExecute(async (prisma) => {
    await assertRealCustomer(prisma, data.customerId);
    return prisma.invoice.create({
      data: {
        invoiceNumber: data.invoiceNumber,
        invoiceDate: toDate(data.invoiceDate),
        dueDate: toDate(data.dueDate),

        taxPercent,
        discountPercent,
        subTotal,
        total,
        notes: data.notes || null,
        invoiceType: data.invoiceType || 'actual',
        status: 'PENDING',

        items: {
          create: [
            ...data.items.map((item, index) => ({
              serialNumber: item.serialNumber ?? index + 1,
              particular: item.particular,
              description: item.description || '',
              hsnSacCode: item.hsnSacCode,
              amount: Number(item.amount),
            })),
            // Metadata item for Customer ID
            ...(data.customerId
              ? [
                  {
                    serialNumber: -1,
                    particular: `CID:${data.customerId}`,
                    description: '',
                    hsnSacCode: 'META',
                    amount: 0,
                  },
                ]
              : []),
          ],
        },
      },
      include: { items: true, payments: true, partialPayments: true, followUps: true },
    });
  });
}

/**
 * Get all invoices
 */
export async function getAllInvoices(filters = {}) {
  return safeExecute(async (prisma) => {
    const invoices = await prisma.invoice.findMany({
      where: {
        ...(filters.status ? { status: filters.status } : {}),
        ...(filters.invoiceType ? { invoiceType: filters.invoiceType } : {}),
        ...(filters.fromDate || filters.toDate
          ? {
              invoiceDate: {
                ...(filters.fromDate ? { gte: toDate(filters.fromDate) } : {}),
                ...(filters.toDate ? { lte: toDate(filters.toDate) } : {}),
              },
            }
          : {}),
      },
      orderBy: { invoiceDate: 'desc' },
      include: {
        items: true,
        payments: { orderBy: { paymentDate: 'desc' } },
        partialPayments: { orderBy: { paymentDate: 'desc' } },
        followUps: { orderBy: { date: 'desc' } },
      },
    });

    return Promise.all(invoices.map((inv) => enrichInvoice(inv, prisma)));
  });
}

/**
 * Get invoice by ID
 */
export async function getInvoiceById(id) {
  if (!id) throw new Error('id is required');

  return safeExecute(async (prisma) => {
    const invoice = await prisma.invoice.findUnique({
      where: { id },
      include: { items: true, payments: true, partialPayments: true, followUps: { orderBy: { date: 'desc' } } },
    });

    return enrichInvoice(invoice, prisma);
  });
}

/**
 * Update invoice (recalculate totals)
 */
export async function updateInvoice(id, data) {
  if (!id) throw new Error('id is required');

  return safeExecute(async (prisma) => {
    const existing = await prisma.invoice.findUnique({
      where: { id },
      include: { items: true },
    });

    if (!existing) throw new Error('Invoice not found');

    if (data.customerId) await assertRealCustomer(prisma, data.customerId);

    const taxPercent =
      'taxPercent' in data
        ? Number(data.taxPercent)
        : Number(existing.taxPercent);

    const discountPercent =
      'discountPercent' in data
        ? Number(data.discountPercent)
        : Number(existing.discountPercent);

    const items =
      Array.isArray(data.items) && data.items.length > 0
        ? data.items
        : existing.items;

    const taxAmountOverride =
      'taxAmount' in data ? Number(data.taxAmount) : undefined;

    const { subTotal, total } = calcTotals(
      items,
      taxPercent,
      discountPercent,
      taxAmountOverride
    );

    // Replace items if provided
    if (Array.isArray(data.items)) {
      await prisma.invoiceItem.deleteMany({
        where: { invoiceNumber: existing.invoiceNumber },
      });

      const newItems = data.items.map((item, index) => ({
        invoiceNumber: existing.invoiceNumber,
        serialNumber: item.serialNumber ?? index + 1,
        particular: item.particular,
        description: item.description || '',
        hsnSacCode: item.hsnSacCode,
        amount: Number(item.amount),
      }));

      // Preserve existing customer if not being updated via some other means (though updateInvoice signature doesn't support changing customer easily with this hack, we'll keep the meta item if we find it in existing items and no new customerId is provided, but for now assuming items replacement might wipe it. Need to handle preservation.)

      // Re-add metadata item for Customer ID
      const existingMeta = existing.items.find((i) => i.serialNumber === -1);
      const customerId =
        data.customerId ||
        (existingMeta && existingMeta.particular.startsWith('CID:')
          ? existingMeta.particular.split('CID:')[1]
          : null);

      if (customerId) {
        newItems.push({
          invoiceNumber: existing.invoiceNumber,
          serialNumber: -1,
          particular: `CID:${customerId}`,
          description: '',
          hsnSacCode: 'META',
          amount: 0,
        });
      }

      await prisma.invoiceItem.createMany({
        data: newItems,
      });
    }

    const updated = await prisma.invoice.update({
      where: { id },
      data: {
        invoiceDate:
          'invoiceDate' in data ? toDate(data.invoiceDate) : undefined,
        dueDate: 'dueDate' in data ? toDate(data.dueDate) : undefined,
        taxPercent,
        discountPercent,
        subTotal,
        total,
        notes: 'notes' in data ? data.notes : undefined,
        invoiceType: 'invoiceType' in data ? data.invoiceType : undefined,
      },
      include: { items: true, payments: true, partialPayments: true, followUps: true },
    });

    return enrichInvoice(updated, prisma);
  });
}

/**
 * Delete invoice
 */
export async function deleteInvoice(id) {
  if (!id) throw new Error('id is required');

  return safeExecute(async (prisma) => {
    const invoice = await prisma.invoice.findUnique({ where: { id } });
    if (!invoice) throw new Error('Invoice not found');

    await prisma.invoiceItem.deleteMany({
      where: { invoiceNumber: invoice.invoiceNumber },
    });

    await prisma.invoicePayment.deleteMany({
      where: { invoiceId: id },
    });

    await prisma.invoicePartialPayment.deleteMany({
      where: { invoiceId: id },
    });

    return prisma.invoice.delete({ where: { id } });
  });
}

/**
 * Add an invoice follow-up
 */
export async function addInvoiceFollowUp(invoiceId, data) {
  if (!invoiceId) throw new Error('Invoice ID is required');
  return safeExecute(async (prisma) => {
    return prisma.invoiceFollowUp.create({
      data: {
        invoiceId,
        date: new Date(data.date),
        time: data.time,
        notes: data.notes,
      },
    });
  });
}

/**
 * Update an invoice follow-up
 */
export async function updateInvoiceFollowUp(followUpId, data) {
  if (!followUpId) throw new Error('Follow-up ID is required');
  return safeExecute(async (prisma) => {
    return prisma.invoiceFollowUp.update({
      where: { id: followUpId },
      data: {
        date: new Date(data.date),
        time: data.time,
        notes: data.notes,
      },
    });
  });
}

/**
 * Delete an invoice follow-up
 */
export async function deleteInvoiceFollowUp(followUpId) {
  if (!followUpId) throw new Error('Follow-up ID is required');
  return safeExecute(async (prisma) => {
    return prisma.invoiceFollowUp.delete({
      where: { id: followUpId },
    });
  });
}
