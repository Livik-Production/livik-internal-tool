'use client';

import React, { useState, useEffect } from 'react';
import Button from '../../../components/Buttons/Button';
import PrimaryButton from '../../../components/Buttons/PrimaryButton';
import CustomModalForm from '../../../components/CustomModalForm';
import { SquarePen, RefreshCw } from 'lucide-react';
import { toast } from 'react-toastify';

const EMPTY = {
  name: '',
  contactPerson: '',
  mobile: '',
  email: '',
  address: '',
  city: '',
  state: '',
  pincode: '',
  gstnNumber: '',
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const GSTN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/i;

export const validateTemporaryCustomerForm = (f) => {
  const e = {};
  if (!f.name?.trim()) e.name = 'Customer name is required';
  if (!f.contactPerson?.trim()) e.contactPerson = 'Contact person is required';
  if (!f.mobile?.trim()) e.mobile = 'Mobile number is required';
  else if (!/^\d{10}$/.test(f.mobile.trim())) e.mobile = 'Mobile must be 10 digits';
  if (f.email?.trim() && !EMAIL.test(f.email.trim())) e.email = 'Invalid email address';
  if (!f.address?.trim()) e.address = 'Address is required';
  if (f.pincode?.trim() && !/^\d{6}$/.test(f.pincode.trim())) e.pincode = 'Pincode must be 6 digits';
  if (f.gstnNumber?.trim() && !GSTN.test(f.gstnNumber.trim())) e.gstnNumber = 'Invalid GSTN format (e.g. 22AAAAA0000A1Z5)';
  return e;
};

const Field = ({ label, name, required, value, onChange, error, readOnly, className = '' }) => (
  <div className={`space-y-1 ${className}`}>
    <label className="text-sm text-gray-600">
      {label} {required && <span className="text-red-500">*</span>}
    </label>
    <input
      type="text"
      name={name}
      value={value || ''}
      onChange={onChange}
      readOnly={readOnly}
      className={`w-full px-3 py-2 border rounded-md text-sm outline-none transition-all ${
        error ? 'border-red-300' : 'border-gray-300 focus:border-blue-400'
      } ${readOnly ? 'bg-gray-50 text-gray-500 cursor-not-allowed' : 'bg-white'}`}
    />
    {error && <p className="text-xs text-red-500">{error}</p>}
  </div>
);

const TemporaryCustomerFormModal = ({
  isOpen,
  onClose,
  type = 'add', // add | edit | view
  customer = null,
  onSuccess,
  onEdit,
  onConvert,
  canControl = true,
}) => {
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setForm(
      customer && type !== 'add'
        ? Object.fromEntries(Object.keys(EMPTY).map((k) => [k, customer[k] || '']))
        : EMPTY
    );
    setErrors({});
  }, [isOpen, customer, type]);

  const readOnly = type === 'view';
  const isConverted = customer?.status === 'CONVERTED';

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((p) => ({ ...p, [name]: value }));
    if (errors[name]) setErrors((p) => ({ ...p, [name]: '' }));
  };

  const handleSubmit = async () => {
    const v = validateTemporaryCustomerForm(form);
    if (Object.keys(v).length) {
      setErrors(v);
      return;
    }
    setIsSubmitting(true);
    const toastId = toast.loading(type === 'add' ? 'Creating enquiry customer...' : 'Updating...');
    try {
      const res = await fetch(
        type === 'add' ? '/api/temporary-customers' : `/api/temporary-customers/${customer.id}`,
        {
          method: type === 'add' ? 'POST' : 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(form),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        if (data.fields) setErrors(data.fields);
        throw new Error(data.error || 'Failed to save enquiry customer');
      }
      toast.update(toastId, {
        render: type === 'add' ? 'Enquiry customer created!' : 'Enquiry customer updated!',
        type: 'success',
        isLoading: false,
        autoClose: 3000,
      });
      onSuccess?.(data);
      onClose();
    } catch (err) {
      toast.update(toastId, {
        render: err.message,
        type: 'error',
        isLoading: false,
        autoClose: 3000,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const footer = (
    <div className="flex items-center justify-between w-full">
      <Button onClick={onClose} disabled={isSubmitting} className="border border-gray-800 rounded-lg px-2 py-1">
        {readOnly ? 'Close' : 'Cancel'}
      </Button>
      <div className="flex items-center gap-3">
        {readOnly && canControl && !isConverted && (
          <>
            <Button onClick={onEdit} className="border border-gray-300 rounded-lg px-3 py-1 flex items-center gap-2">
              <SquarePen size={16} /> Edit
            </Button>
            <PrimaryButton onClick={onConvert} className="gap-2">
              <RefreshCw size={16} /> Convert to Customer
            </PrimaryButton>
          </>
        )}
        {!readOnly && (
          <PrimaryButton onClick={handleSubmit} disabled={isSubmitting} className="min-w-[140px]">
            {isSubmitting ? 'Saving...' : type === 'add' ? 'Create' : 'Update Changes'}
          </PrimaryButton>
        )}
      </div>
    </div>
  );

  const props = { onChange: handleChange, readOnly };

  return (
    <CustomModalForm
      open={isOpen}
      onClose={() => !isSubmitting && onClose()}
      title={
        type === 'add' ? 'New Enquiry Customer' : type === 'edit' ? 'Edit Enquiry Customer' : 'Enquiry Customer Details'
      }
      footer={footer}
      widthClass="max-w-3xl"
    >
      <div className="px-6 py-4 space-y-5">
        {readOnly && customer && (
          <div className="flex items-center gap-2 text-sm">
            <span
              className={`px-3 py-1 rounded-full text-xs font-medium ${
                isConverted ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'
              }`}
            >
              {isConverted ? 'Converted' : 'Enquiry'}
            </span>
            {isConverted && customer.convertedAt && (
              <span className="text-gray-500">
                Converted on {new Date(customer.convertedAt).toLocaleDateString('en-IN')}
                {customer.convertedCustomer?.name && <> → customer <b>{customer.convertedCustomer.name}</b></>}
              </span>
            )}
          </div>
        )}

        <div className="grid grid-cols-2 gap-4">
          <Field label="Customer Name" name="name" required value={form.name} error={errors.name} {...props} />
          <Field label="Contact Person" name="contactPerson" required value={form.contactPerson} error={errors.contactPerson} {...props} />
          <Field label="Mobile Number" name="mobile" required value={form.mobile} error={errors.mobile} {...props} />
          <Field label="Email (Optional)" name="email" value={form.email} error={errors.email} {...props} />
          <Field label="Address" name="address" required value={form.address} error={errors.address} className="col-span-2" {...props} />
          <Field label="City (Optional)" name="city" value={form.city} error={errors.city} {...props} />
          <Field label="State (Optional)" name="state" value={form.state} error={errors.state} {...props} />
          <Field label="Pincode (Optional)" name="pincode" value={form.pincode} error={errors.pincode} {...props} />
          <Field label="GST Number (Optional)" name="gstnNumber" value={form.gstnNumber} error={errors.gstnNumber} {...props} />
        </div>

        {readOnly && customer?.quotations?.length > 0 && (
          <div>
            <h3 className="text-base font-bold text-gray-900 mb-2">Quotations</h3>
            <div className="border border-gray-200 rounded-lg divide-y text-sm">
              {customer.quotations.map((q) => (
                <div key={q.id} className="flex justify-between px-3 py-2">
                  <span className="font-medium">{q.quotationNumber}</span>
                  <span className="text-gray-500">
                    {new Date(q.quotationDate).toLocaleDateString('en-IN')} · {q.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </CustomModalForm>
  );
};

export default TemporaryCustomerFormModal;
