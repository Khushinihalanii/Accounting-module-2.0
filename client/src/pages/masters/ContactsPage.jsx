import React, { useState, useEffect, useCallback } from 'react';
import {
  User,
  Plus,
  Search,
  Filter,
  RefreshCw,
  Edit2,
  Trash2,
  Star,
  Building2,
  Phone,
  Mail,
  MapPin,
  Briefcase,
  AlertCircle,
  CheckCircle2,
  Users,
  ShieldCheck,
} from 'lucide-react';
import { contactsApi } from '../../api/contacts.js';
import { branchesApi } from '../../api/branches.js';
import ContactModal from './ContactModal.jsx';

export default function ContactsPage() {
  const [companyId, setCompanyId] = useState('');
  const [branches, setBranches] = useState([]);
  const [selectedBranch, setSelectedBranch] = useState('');

  const [contacts, setContacts] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 15, total: 0, pages: 1 });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [partyTypeFilter, setPartyTypeFilter] = useState('all');

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingContact, setEditingContact] = useState(null);

  useEffect(() => {
    const cid =
      localStorage.getItem('selectedCompanyId') ||
      localStorage.getItem('companyId') ||
      '';
    setCompanyId(cid);
  }, []);

  useEffect(() => {
    if (!companyId) return;
    branchesApi
      .list(companyId)
      .then((res) => {
        const bList = res.data?.branches || res.data || [];
        setBranches(bList);
      })
      .catch(() => {});
  }, [companyId]);

  const fetchContacts = useCallback(
    async (page = 1) => {
      if (!companyId) return;
      try {
        setLoading(true);
        setError('');
        const res = await contactsApi.list(companyId, {
          page,
          limit: pagination.limit,
          status: statusFilter,
          branch: selectedBranch,
          linkedPartyType: partyTypeFilter,
          search: search.trim(),
        });

        setContacts(res.data || []);
        if (res.meta?.pagination) {
          setPagination(res.meta.pagination);
        }
      } catch (err) {
        setError(err.message || 'Failed to fetch contact directory records');
      } finally {
        setLoading(false);
      }
    },
    [companyId, selectedBranch, statusFilter, partyTypeFilter, search, pagination.limit]
  );

  useEffect(() => {
    fetchContacts(1);
  }, [fetchContacts]);

  const handleDelete = async (contact) => {
    if (!window.confirm(`Delete contact "${contact.name}" (${contact.contactCode})?`)) return;
    try {
      setLoading(true);
      await contactsApi.delete(companyId, contact._id);
      await fetchContacts(pagination.page);
    } catch (err) {
      alert(err.message || 'Failed to delete contact');
    } finally {
      setLoading(false);
    }
  };

  // Metrics
  const totalContacts = pagination.total || contacts.length;
  const primaryContacts = contacts.filter((c) => c.isPrimary).length;
  const activeContacts = contacts.filter((c) => c.status === 'active').length;

  return (
    <div className="p-6 space-y-6 max-w-[1600px] mx-auto animate-in fade-in duration-150">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-indigo-100 dark:bg-indigo-900/50 text-indigo-600 dark:text-indigo-400 rounded-xl">
            <Users className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
              Contact Master & Directory
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Commercial representatives, account managers and point-of-contact directory
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => fetchContacts(pagination.page)}
            disabled={loading}
            className="p-2 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            title="Refresh"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>

          <button
            onClick={() => {
              setEditingContact(null);
              setIsModalOpen(true);
            }}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-lg text-sm shadow-sm flex items-center gap-2 transition-colors"
          >
            <Plus className="w-4 h-4" />
            Add Contact Person
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-semibold">
            <span>TOTAL DIRECTORY CONTACTS</span>
            <Users className="w-4 h-4 text-indigo-500" />
          </div>
          <p className="text-2xl font-bold text-slate-900 dark:text-white mt-2">
            {totalContacts}
          </p>
          <span className="text-xs text-slate-500">Across parties & departments</span>
        </div>

        <div className="p-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-semibold">
            <span>PRIMARY REPRESENTATIVES (PAGE)</span>
            <Star className="w-4 h-4 text-amber-500" />
          </div>
          <p className="text-2xl font-bold text-amber-600 dark:text-amber-400 mt-2">
            {primaryContacts}
          </p>
          <span className="text-xs text-slate-500">Designated key party contacts</span>
        </div>

        <div className="p-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-semibold">
            <span>ACTIVE STATUS (PAGE)</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-2">
            {activeContacts}
          </p>
          <span className="text-xs text-slate-500">Available for operational workflows</span>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="p-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[280px]">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search by Name, Code, Phone, Email, Designation..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full text-xs pl-9 pr-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <select
            value={partyTypeFilter}
            onChange={(e) => setPartyTypeFilter(e.target.value)}
            className="text-xs border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
          >
            <option value="all">All Party Types</option>
            <option value="Customer">Customer</option>
            <option value="Vendor">Vendor</option>
            <option value="Contractor">Contractor</option>
            <option value="Transporter">Transporter</option>
            <option value="Agent">Agent</option>
            <option value="Internal">Internal Staff</option>
            <option value="Other">Other</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="text-xs border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>

          <select
            value={selectedBranch}
            onChange={(e) => setSelectedBranch(e.target.value)}
            className="text-xs border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
          >
            <option value="">All Branches</option>
            {branches.map((b) => (
              <option key={b._id || b.id} value={b._id || b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Error Alert */}
      {error && (
        <div className="p-4 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 rounded-xl flex items-center gap-3 text-rose-700 dark:text-rose-300 text-sm">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Table */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-800/50 text-slate-600 dark:text-slate-300 font-semibold uppercase tracking-wider">
                <th className="py-3 px-4">Contact Code & Name</th>
                <th className="py-3 px-4">Designation & Department</th>
                <th className="py-3 px-4">Associated Party & Type</th>
                <th className="py-3 px-4">Phone / Mobile</th>
                <th className="py-3 px-4">Email</th>
                <th className="py-3 px-4 text-center">Primary</th>
                <th className="py-3 px-4 text-center">Status</th>
                <th className="py-3 px-4 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
              {loading && contacts.length === 0 ? (
                <tr>
                  <td colSpan="8" className="py-12 text-center text-slate-500">
                    <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-indigo-500" />
                    Loading contacts...
                  </td>
                </tr>
              ) : contacts.length === 0 ? (
                <tr>
                  <td colSpan="8" className="py-12 text-center text-slate-400">
                    <Users className="w-10 h-10 mx-auto mb-3 opacity-30" />
                    <p className="text-base font-semibold text-slate-600 dark:text-slate-300">
                      No Contacts Found
                    </p>
                    <p className="text-xs text-slate-400 mt-1">
                      Add contacts for your customers, suppliers, contractors and internal personnel.
                    </p>
                  </td>
                </tr>
              ) : (
                contacts.map((contact) => (
                  <tr
                    key={contact._id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3 px-4">
                      <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <span>{contact.name}</span>
                        {contact.isPrimary && (
                          <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500 shrink-0" title="Primary Contact" />
                        )}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500">
                        {contact.contactCode}
                      </div>
                    </td>

                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-800 dark:text-slate-200">
                        {contact.designation || '—'}
                      </div>
                      {contact.department && (
                        <div className="text-[11px] text-slate-500">
                          Dept: {contact.department}
                        </div>
                      )}
                    </td>

                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-800 dark:text-slate-200">
                        {contact.linkedPartyName || contact.linkedParty?.name || 'Standalone / Direct'}
                      </div>
                      <span className="inline-block mt-0.5 px-2 py-0.5 rounded text-[10px] font-semibold uppercase bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        {contact.linkedPartyType}
                      </span>
                    </td>

                    <td className="py-3 px-4 font-mono">
                      <div className="text-slate-800 dark:text-slate-200">
                        {contact.mobile || '—'}
                      </div>
                      {contact.alternateMobile && (
                        <div className="text-[10px] text-slate-400">
                          Alt: {contact.alternateMobile}
                        </div>
                      )}
                    </td>

                    <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                      {contact.email ? (
                        <a href={`mailto:${contact.email}`} className="text-indigo-600 dark:text-indigo-400 hover:underline">
                          {contact.email}
                        </a>
                      ) : (
                        '—'
                      )}
                    </td>

                    <td className="py-3 px-4 text-center">
                      {contact.isPrimary ? (
                        <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-300">
                          Primary
                        </span>
                      ) : (
                        <span className="text-slate-400 text-[11px]">Secondary</span>
                      )}
                    </td>

                    <td className="py-3 px-4 text-center">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          contact.status === 'active'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-400'
                        }`}
                      >
                        {contact.status}
                      </span>
                    </td>

                    <td className="py-3 px-4 text-center">
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          onClick={() => {
                            setEditingContact(contact);
                            setIsModalOpen(true);
                          }}
                          className="p-1 text-blue-500 hover:text-blue-700 rounded hover:bg-blue-50 dark:hover:bg-blue-950/40"
                          title="Edit Contact"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDelete(contact)}
                          className="p-1 text-rose-500 hover:text-rose-700 rounded hover:bg-rose-50 dark:hover:bg-rose-950/40"
                          title="Delete Contact"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {pagination.pages > 1 && (
          <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
            <span>
              Showing {contacts.length} of {pagination.total} records
            </span>
            <div className="flex items-center gap-2">
              <button
                disabled={pagination.page <= 1}
                onClick={() => fetchContacts(pagination.page - 1)}
                className="px-2.5 py-1 border border-slate-300 dark:border-slate-700 rounded disabled:opacity-40"
              >
                Previous
              </button>
              <span>
                Page {pagination.page} of {pagination.pages}
              </span>
              <button
                disabled={pagination.page >= pagination.pages}
                onClick={() => fetchContacts(pagination.page + 1)}
                className="px-2.5 py-1 border border-slate-300 dark:border-slate-700 rounded disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modal */}
      <ContactModal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setEditingContact(null);
        }}
        companyId={companyId}
        selectedBranchId={selectedBranch}
        editingContact={editingContact}
        onSaved={() => fetchContacts(pagination.page)}
      />
    </div>
  );
}
