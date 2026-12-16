'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import CustomTable from '../../../components/CustomTable';
import Loader from '../../../components/Loader';
import { SquarePen, Plus, Search, X, Eye, RefreshCw } from 'lucide-react';
import Pagination from '../../../components/Pagination';
import PrimaryButton from '../../../components/Buttons/PrimaryButton';
import IconButton from '../../../components/Buttons/IconButton';
import { toast } from 'react-toastify';
import TemporaryCustomerFormModal from './TemporaryCustomerFormModal';
import CustomerFormModal from './CustomerFormModal';

const FILTERS = [
  ['ALL', 'All'],
  ['ACTIVE', 'Enquiry'],
  ['CONVERTED', 'Converted'],
];

const TemporaryCustomers = ({ canControlCustomers = true }) => {
  const [rows, setRows] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);

  const [modal, setModal] = useState({ open: false, type: 'add', customer: null });
  const [convertTarget, setConvertTarget] = useState(null);

  const load = useCallback(async () => {
    try {
      setIsLoading(true);
      const res = await fetch('/api/temporary-customers');
      if (!res.ok) throw new Error('Failed to fetch enquiry customers');
      const data = await res.json();
      setRows(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error(err);
      toast.error(err.message);
      setRows([]);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => setCurrentPage(1), [searchTerm, statusFilter, rows.length]);

  const filtered = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return rows.filter((r) => {
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (!term) return true;
      return [r.name, r.contactPerson, r.mobile, r.email, r.address, r.city, r.gstnNumber].some(
        (v) => v?.toLowerCase().includes(term)
      );
    });
  }, [rows, searchTerm, statusFilter]);

  const pageData = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return filtered.slice(start, start + itemsPerPage);
  }, [filtered, currentPage, itemsPerPage]);

  // Details need linked quotations / converted customer, so fetch the full record
  const openDetails = async (row, type = 'view') => {
    try {
      const res = await fetch(`/api/temporary-customers/${row.id}`);
      if (!res.ok) throw new Error((await res.json()).error || 'Failed to load details');
      setModal({ open: true, type, customer: await res.json() });
    } catch (err) {
      toast.error(err.message);
    }
  };

  const openConvert = (customer) => {
    setModal((m) => ({ ...m, open: false }));
    // Prefill the real-customer form from the enquiry customer's details
    setConvertTarget({
      id: customer.id,
      name: customer.name,
      mobile: customer.mobile,
      email: customer.email,
      address1: customer.address,
      city: customer.city,
      state: customer.state,
      pincode: customer.pincode,
      gstnNumber: customer.gstnNumber,
      remarks: `Contact person: ${customer.contactPerson}`,
    });
  };

  const columns = [
    {
      key: 'name',
      label: 'Customer',
      className: 'text-center',
      render: (r) => (
        <div className="text-center">
          <div className="font-medium text-gray-900">{r.name}</div>
          <div className="text-xs text-gray-500">{r.email}</div>
        </div>
      ),
    },
    { key: 'contactPerson', label: 'Contact Person', className: 'text-center', render: (r) => <div className="text-center">{r.contactPerson}</div> },
    { key: 'mobile', label: 'Mobile', className: 'text-center', render: (r) => <div className="text-center font-medium text-gray-900">{r.mobile}</div> },
    {
      key: 'address',
      label: 'Address',
      className: 'text-center',
      render: (r) => (
        <div className="text-center max-w-[220px] mx-auto text-sm text-gray-700 line-clamp-2" title={r.address}>
          {[r.address, r.city, r.state].filter(Boolean).join(', ')}
        </div>
      ),
    },
    { key: 'gstnNumber', label: 'GST Number', className: 'text-center', render: (r) => <div className="text-center font-mono text-sm">{r.gstnNumber || '—'}</div> },
    {
      key: 'quotations',
      label: 'Quotations',
      className: 'text-center',
      render: (r) => <div className="text-center">{r._count?.quotations ?? 0}</div>,
    },
    {
      key: 'status',
      label: 'Status',
      className: 'text-center',
      render: (r) => (
        <div className="flex justify-center">
          <span
            className={`px-3 py-1 rounded-full text-xs font-medium ${
              r.status === 'CONVERTED' ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'
            }`}
          >
            {r.status === 'CONVERTED' ? 'Converted' : 'Enquiry'}
          </span>
        </div>
      ),
    },
  ];

  const actions = (r) => (
    <div className="flex items-center justify-end gap-1">
      <IconButton onClick={() => openDetails(r, 'view')} title="View details">
        <Eye size={16} />
      </IconButton>
      {canControlCustomers && r.status === 'ACTIVE' && (
        <>
          <IconButton onClick={() => openDetails(r, 'edit')} title="Edit enquiry customer">
            <SquarePen size={16} />
          </IconButton>
          <IconButton onClick={() => openConvert(r)} title="Convert to Customer">
            <RefreshCw size={16} />
          </IconButton>
        </>
      )}
    </div>
  );

  return (
    <div className="bg-transparent p-2 no-scroll">
      <div className="flex justify-between items-center mb-3 flex-wrap gap-2">
        <div className="inline-flex gap-1 p-1 rounded-xl border border-gray-200 bg-gray-50 text-sm font-semibold">
          {FILTERS.map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={`px-3 py-1.5 rounded-lg transition-all ${
                statusFilter === key
                  ? 'bg-[#004475] text-white shadow'
                  : 'bg-transparent text-gray-700 hover:bg-[#e7f0fa] hover:text-[#173469]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={14} />
            <input
              type="text"
              placeholder="Search enquiry customers..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-10 pr-10 py-2.5 text-sm border border-gray-200 rounded-xl focus:ring-2 focus:ring-[#33a8d9]/20 focus:border-[#33a8d9] outline-none transition-all w-64 h-[42px] bg-gray-50/50 hover:bg-white"
            />
            {searchTerm && (
              <div className="absolute right-2 top-1.5">
                <IconButton onClick={() => setSearchTerm('')} title="Clear search" className="p-1">
                  <X size={15} />
                </IconButton>
              </div>
            )}
          </div>
          {canControlCustomers && (
            <PrimaryButton onClick={() => setModal({ open: true, type: 'add', customer: null })}>
              <Plus size={16} />
              Add Enquiry Customer
            </PrimaryButton>
          )}
        </div>
      </div>

      {isLoading ? (
        <div className="flex justify-center items-center py-20 bg-white rounded-xl shadow-sm border border-gray-100 min-h-[400px]">
          <Loader label="Loading enquiry customers..." fullScreen={false} />
        </div>
      ) : (
        <CustomTable
          className="border border-gray-300 rounded-2xl"
          columns={columns}
          data={pageData}
          rowKey="id"
          actions={actions}
          actionsHeader="Actions"
          actionsAlign="right"
        />
      )}

      <div className="mt-4">
        <Pagination
          currentPage={currentPage}
          totalItems={filtered.length}
          itemsPerPage={itemsPerPage}
          onPageChange={setCurrentPage}
          onItemsPerPageChange={(n) => {
            setItemsPerPage(n);
            setCurrentPage(1);
          }}
          rowsPerPageOptions={[5, 10, 20, 50, 100]}
        />
      </div>

      <TemporaryCustomerFormModal
        isOpen={modal.open}
        type={modal.type}
        customer={modal.customer}
        canControl={canControlCustomers}
        onClose={() => setModal((m) => ({ ...m, open: false }))}
        onSuccess={load}
        onEdit={() => setModal((m) => ({ ...m, type: 'edit' }))}
        onConvert={() => openConvert(modal.customer)}
      />

      <CustomerFormModal
        isOpen={!!convertTarget}
        type="convert"
        customer={convertTarget}
        onClose={() => setConvertTarget(null)}
        onSuccess={() => {
          setConvertTarget(null);
          load();
        }}
      />
    </div>
  );
};

export default TemporaryCustomers;
