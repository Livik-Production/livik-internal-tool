// Builds the frozen customer details stored on a quotation.
export function snapshotFromTemporary(t) {
  return {
    source: 'TEMPORARY',
    sourceId: t.id,
    name: t.name,
    contactPerson: t.contactPerson,
    mobile: t.mobile,
    email: t.email ?? null,
    address: t.address,
    address1: t.address,
    address2: null,
    city: t.city ?? '',
    state: t.state ?? '',
    pincode: t.pincode ?? '',
    gstnNumber: t.gstnNumber ?? null,
  };
}

export function snapshotFromCustomer(c) {
  return {
    source: 'COPIED',
    sourceId: c.id,
    name: c.name,
    contactPerson: null,
    mobile: c.mobile ?? '',
    email: c.email ?? null,
    address: [c.address1, c.address2].filter(Boolean).join(', '),
    address1: c.address1,
    address2: c.address2 ?? null,
    city: c.city ?? '',
    state: c.state ?? '',
    pincode: c.pincode ?? '',
    gstnNumber: c.gstnNumber ?? null,
  };
}
