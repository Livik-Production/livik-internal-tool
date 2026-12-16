// lib/temporaryCustomerService.js
import { safeExecute } from './dbHelpers.js';
import { buildCustomerRow } from './customerService.js';
import {
  validateTemporaryCustomer,
  validateRealCustomer,
  assertValid,
} from './customerValidation.js';

const clean = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);

function httpError(message, status) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function normalize(data) {
  return {
    name: String(data.name ?? '').trim(),
    contactPerson: String(data.contactPerson ?? '').trim(),
    mobile: String(data.mobile ?? '').trim(),
    email: clean(data.email),
    address: String(data.address ?? '').trim(),
    city: clean(data.city),
    state: clean(data.state),
    pincode: clean(data.pincode),
    gstnNumber: clean(data.gstnNumber)?.toUpperCase() ?? null,
  };
}

async function assertNoDuplicate(prisma, n, excludeId) {
  const dup = await prisma.temporaryCustomer.findFirst({
    where: {
      status: 'ACTIVE',
      ...(excludeId ? { id: { not: excludeId } } : {}),
      OR: [
        { name: { equals: n.name, mode: 'insensitive' }, mobile: n.mobile },
        ...(n.gstnNumber ? [{ gstnNumber: n.gstnNumber }] : []),
      ],
    },
  });
  if (dup) {
    throw httpError(
      `A enquiry customer "${dup.name}" with the same ${dup.gstnNumber === n.gstnNumber && n.gstnNumber ? 'GST number' : 'name and mobile'} already exists`,
      409
    );
  }
}

export async function createTemporaryCustomer(data) {
  assertValid(validateTemporaryCustomer(data));
  const n = normalize(data);
  return safeExecute(async (prisma) => {
    await assertNoDuplicate(prisma, n);
    return prisma.temporaryCustomer.create({ data: n });
  });
}

/**
 * List enquiry customers. `status` = ACTIVE | CONVERTED | ALL (default ALL);
 * `q` searches name / contact person / mobile / email / GST.
 */
export async function getAllTemporaryCustomers({ status, q } = {}) {
  const term = q?.trim();
  return safeExecute((prisma) =>
    prisma.temporaryCustomer.findMany({
      where: {
        ...(status && status !== 'ALL' ? { status } : {}),
        ...(term
          ? {
              OR: [
                { name: { contains: term, mode: 'insensitive' } },
                { contactPerson: { contains: term, mode: 'insensitive' } },
                { mobile: { contains: term } },
                { email: { contains: term, mode: 'insensitive' } },
                { gstnNumber: { contains: term, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      orderBy: { createdAt: 'desc' },
      include: { _count: { select: { quotations: true } } },
    })
  );
}

export async function getTemporaryCustomerById(id) {
  if (!id) throw httpError('id is required', 400);
  return safeExecute(async (prisma) => {
    const t = await prisma.temporaryCustomer.findUnique({
      where: { id },
      include: {
        convertedCustomer: true,
        quotations: {
          select: { id: true, quotationNumber: true, quotationDate: true, subTotal: true, status: true },
          orderBy: { quotationDate: 'desc' },
        },
      },
    });
    if (!t) throw httpError('Enquiry customer not found', 404);
    return t;
  });
}

export async function updateTemporaryCustomer(id, data) {
  if (!id) throw httpError('id is required', 400);
  return safeExecute(async (prisma) => {
    const existing = await prisma.temporaryCustomer.findUnique({ where: { id } });
    if (!existing) throw httpError('Enquiry customer not found', 404);
    if (existing.status === 'CONVERTED') {
      throw httpError('A converted enquiry customer can no longer be edited', 409);
    }
    const merged = { ...existing, ...data };
    assertValid(validateTemporaryCustomer(merged));
    const n = normalize(merged);
    await assertNoDuplicate(prisma, n, id);
    return prisma.temporaryCustomer.update({ where: { id }, data: n });
  });
}

/** Real customers for the "Copy Existing Customer" quotation flow. */
export async function searchRealCustomers({ q, limit = 20 } = {}) {
  const term = q?.trim();
  return safeExecute((prisma) =>
    prisma.customer.findMany({
      where: {
        ...(term
          ? {
              OR: [
                { name: { contains: term, mode: 'insensitive' } },
                { mobile: { contains: term } },
              ],
            }
          : {}),
      },
      orderBy: { name: 'asc' },
      take: Math.min(Math.max(Number(limit) || 20, 1), 100),
    })
  );
}

/**
 * Convert a enquiry customer into a real one inside a single transaction.
 * `customerData` is the (reviewed/edited) real-customer form payload.
 * Quotations are untouched: they keep temporaryCustomerId + their snapshot.
 */
export async function convertTemporaryCustomer(id, customerData) {
  if (!id) throw httpError('id is required', 400);
  assertValid(validateRealCustomer(customerData));

  return safeExecute((prisma) =>
    prisma.$transaction(async (tx) => {
      const temp = await tx.temporaryCustomer.findUnique({ where: { id } });
      if (!temp) throw httpError('Enquiry customer not found', 404);
      if (temp.status === 'CONVERTED') {
        throw httpError('This enquiry customer has already been converted', 409);
      }

      const gstn = clean(customerData.gstnNumber)?.toUpperCase() ?? null;
      const name = customerData.name.trim();
      const mobile = clean(customerData.mobile) ?? '';
      const dup = await tx.customer.findFirst({
        where: {
          OR: [
            ...(gstn ? [{ gstnNumber: { equals: gstn, mode: 'insensitive' } }] : []),
            ...(mobile
              ? [{ name: { equals: name, mode: 'insensitive' }, mobile }]
              : []),
          ],
        },
      });
      if (dup) {
        throw httpError(
          `A customer "${dup.name}" with the same ${gstn && dup.gstnNumber?.toUpperCase() === gstn ? 'GST number' : 'name and mobile'} already exists`,
          409
        );
      }

      const customer = await tx.customer.create({
        data: buildCustomerRow({ ...customerData, gstnNumber: gstn }),
      });

      // Guarded claim: only succeeds if still ACTIVE (protects against races).
      const claimed = await tx.temporaryCustomer.updateMany({
        where: { id, status: 'ACTIVE', convertedCustomerId: null },
        data: {
          status: 'CONVERTED',
          convertedCustomerId: customer.id,
          convertedAt: new Date(),
        },
      });
      if (claimed.count !== 1) {
        throw httpError('This enquiry customer has already been converted', 409);
      }

      const temporaryCustomer = await tx.temporaryCustomer.findUnique({ where: { id } });
      return { customer, temporaryCustomer };
    })
  );
}
