// Shared server-side validation mirroring CustomerFormModal's rules.
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MOBILE = /^\d{10}$/;
const GSTN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/i;
const PINCODE = /^\d{6}$/;
const CIN = /^([LUu]{1})([0-9]{5})([A-Za-z]{2})([0-9]{4})([A-Za-z]{3})([0-9]{6})$/;

const str = (v) => (typeof v === 'string' ? v.trim() : '');

/** Full real-customer validation (same rules as the Create Customer form). */
export function validateRealCustomer(data = {}) {
  const e = {};
  if (!str(data.name)) e.name = 'Name is required';
  if (str(data.mobile) && !MOBILE.test(str(data.mobile))) e.mobile = 'Mobile must be 10 digits';
  if (str(data.email) && !EMAIL.test(str(data.email))) e.email = 'Invalid email address';
  if (!str(data.address1)) e.address1 = 'Address is required';
  if (!str(data.city)) e.city = 'City is required';
  if (!str(data.state)) e.state = 'State is required';
  if (!str(data.pincode)) e.pincode = 'Pincode is required';
  else if (!PINCODE.test(str(data.pincode))) e.pincode = 'Pincode must be 6 digits';
  if (str(data.gstnNumber) && !GSTN.test(str(data.gstnNumber))) e.gstnNumber = 'Invalid GSTN format';
  if (str(data.cinNumber) && !CIN.test(str(data.cinNumber))) e.cinNumber = 'Invalid CIN format';
  return e;
}

/** Basic temporary-customer validation. */
export function validateTemporaryCustomer(data = {}) {
  const e = {};
  if (!str(data.name)) e.name = 'Customer name is required';
  if (!str(data.contactPerson)) e.contactPerson = 'Contact person is required';
  if (!str(data.mobile)) e.mobile = 'Mobile number is required';
  else if (!MOBILE.test(str(data.mobile))) e.mobile = 'Mobile must be 10 digits';
  if (str(data.email) && !EMAIL.test(str(data.email))) e.email = 'Invalid email address';
  if (!str(data.address)) e.address = 'Address is required';
  if (str(data.pincode) && !PINCODE.test(str(data.pincode))) e.pincode = 'Pincode must be 6 digits';
  if (str(data.gstnNumber) && !GSTN.test(str(data.gstnNumber))) e.gstnNumber = 'Invalid GSTN format';
  return e;
}

export function assertValid(errors) {
  const keys = Object.keys(errors);
  if (keys.length) {
    const err = new Error(errors[keys[0]]);
    err.status = 400;
    err.fields = errors;
    throw err;
  }
}
