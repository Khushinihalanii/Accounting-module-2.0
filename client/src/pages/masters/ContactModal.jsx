import React, { useState, useEffect } from 'react';
import {
  X,
  User,
  Building2,
  Phone,
  Mail,
  MapPin,
  Briefcase,
  AlertCircle,
  CheckCircle2,
  Star,
  Layers,
  ArrowRight,
} from 'lucide-react';
import { contactsApi } from '../../api/contacts.js';
import { branchesApi } from '../../api/branches.js';
import { listLedgers } from '../../api/ledgers.js';

export const PARTY_TYPE_OPTIONS = [
  { value: 'Customer', label: 'Customer / Buyer' },
  { value: 'Vendor', label: 'Vendor / Supplier' },
  { value: 'Contractor', label: 'Contractor' },
  { value: 'Transporter', label: 'Transporter / Logistics' },
  { value: 'Agent', label: 'Agent / Broker' },
  { value: 'Internal', label: 'Internal Staff / Management' },
  { value: 'Other', label: 'Other External Contact' },
];

export default function ContactModal({
  isOpen,
  onClose,
  companyId,
  selectedBranchId,
  editingContact = null,
  onSaved,
}) {
  const [branches, setBranches] = useState([]);
  const [ledgers, setLedgers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Form Fields
  const [branch, setBranch] = useState(selectedBranchId || '');
  const [contactCode, setContactCode] = useState('');
  const [name, setName] = useState('');
  const [designation, setDesignation] = useState('');
  const [department, setDepartment] = useState('');
  const [linkedPartyType, setLinkedPartyType] = useState('Customer');
  const [linkedParty, setLinkedParty] = useState('');
  const [mobile, setMobile] = useState('');
  const [alternateMobile, setAlternateMobile] = useState('');
  const [email, setEmail] = useState('');
  const [street, setStreet] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [pincode, setPincode] = useState('');
  const [isPrimary, setIsPrimary] = useState(false);
  const [status, setStatus] = useState('active');
  const [notes, setNotes] = useState('');

  // Load prerequisites
  useEffect(() => {
    if (!isOpen || !companyId) return;

    let mounted = true;
    setLoading(true);

    Promise.all([
      branchesApi.list(companyId).catch(() => ({ data: [] })),
      listLedgers(companyId, { limit: 1000 }).catch(() => ({ data: [] })),
    ])
      .then(([branchRes, ledgerRes]) => {
        if (!mounted) return;
        const bList = branchRes.data?.branches || branchRes.data || [];
        setBranches(bList);
        if (!branch && bList.length > 0) {
          setBranch(selectedBranchId || bList[0]._id);
        }

        const lList = ledgerRes.data?.ledgers || ledgerRes.data || [];
        setLedgers(lList);

        if (!editingContact) {
          contactsApi.getNextCode(companyId).then((codeRes) => {
            if (mounted && codeRes?.data?.nextCode) {
              setContactCode(codeRes.data.nextCode);
            }
          });
        }
      })
      .catch((err) => {
        if (mounted) setError(err.message || 'Failed to load master data');
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [isOpen, companyId, selectedBranchId, editingContact]);

  // Load editing contact
  useEffect(() => {
    if (!editingContact) return;
    setBranch(editingContact.branch?._id || editingContact.branch || '');
    setContactCode(editingContact.contactCode || '');
    setName(editingContact.name || '');
    setDesignation(editingContact.designation || '');
    setDepartment(editingContact.department || '');
    setLinkedPartyType(editingContact.linkedPartyType || 'Customer');
    setLinkedParty(editingContact.linkedParty?._id || editingContact.linkedParty || '');
    setMobile(editingContact.mobile || '');
    setAlternateMobile(editingContact.alternateMobile || '');
    setEmail(editingContact.email || '');
    setStreet(editingContact.address?.street || '');
    setCity(editingContact.address?.city || '');
    setState(editingContact.address?.state || '');
    setPincode(editingContact.address?.pincode || '');
    setIsPrimary(Boolean(editingContact.isPrimary));
    setStatus(editingContact.status || 'active');
    setNotes(editingContact.notes || '');
  }, [editingContact]);

  // Filter ledgers by selected linkedPartyType
  const filteredLedgers = ledgers.filter((l) => {
    if (linkedPartyType === 'Other' || linkedPartyType === 'Internal') return true;
    const accType = (l.accountType || '').toLowerCase();
    const grp = (l.group?.name || '').toLowerCase();
    const typeLower = linkedPartyType.toLowerCase();

    if (typeLower === 'customer') {
      return accType === 'customer' || grp.includes('debtor') || grp.includes('customer');
    }
    if (typeLower === 'vendor') {
      return accType === 'vendor' || grp.includes('creditor') || grp.includes('vendor') || grp.includes('supplier');
    }
    if (typeLower === 'contractor') {
      return accType === 'contractor' || grp.includes('contractor');
    }
    if (typeLower === 'transporter') {
      return accType === 'transporter' || grp.includes('transporter');
    }
    if (typeLower === 'agent') {
      return accType === 'agent' || grp.includes('agent') || grp.includes('broker');
    }
    return true;
  });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!name.trim()) {
      setError('Contact Name is required.');
      return;
    }
    if (mobile && !/^[0-9]{10,12}$/.test(mobile.trim())) {
      setError('Mobile number must be 10 to 12 digits.');
      return;
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Please enter a valid email address.');
      return;
    }

    try {
      setLoading(true);
      const payload = {
        branch: branch || null,
        contactCode: contactCode.trim().toUpperCase(),
        name: name.trim(),
        designation: designation.trim(),
        department: department.trim(),
        linkedPartyType,
        linkedParty: linkedParty || null,
        mobile: mobile.trim(),
        alternateMobile: alternateMobile.trim(),
        email: email.trim().toLowerCase(),
        address: {
          street: street.trim(),
          city: city.trim(),
          state: state.trim(),
          pincode: pincode.trim(),
        },
        isPrimary,
        status,
        notes: notes.trim(),
      };

      if (editingContact) {
        await contactsApi.update(companyId, editingContact._id, payload);
      } else {
        await contactsApi.create(companyId, payload);
      }

      onSaved();
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to save contact record');
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col border border-slate-200 dark:border-slate-800 animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 rounded-t-xl">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-indigo-100 dark:bg-indigo-900/50 text-indigo-600 dark:text-indigo-400 rounded-lg">
              <User className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                {editingContact ? 'Edit Contact Person' : 'New Contact Directory Entry'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Commercial, operational and administrative contact mapping
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Error Alert */}
        {error && (
          <div className="mx-6 mt-4 p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 rounded-lg flex items-center gap-3 text-rose-700 dark:text-rose-300 text-xs">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Row 1: Code, Branch, Status */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Contact Code <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={contactCode}
                onChange={(e) => setContactCode(e.target.value)}
                placeholder="CNT-0001"
                className="w-full text-xs font-mono uppercase font-bold border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Branch Context
              </label>
              <select
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                className="w-full text-xs border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              >
                <option value="">All Branches / Global</option>
                {branches.map((b) => (
                  <option key={b._id || b.id} value={b._id || b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="w-full text-xs border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          </div>

          {/* Row 2: Name, Designation, Department */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Contact Full Name <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Rajesh Sharma"
                className="w-full text-xs border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Designation / Role
              </label>
              <input
                type="text"
                value={designation}
                onChange={(e) => setDesignation(e.target.value)}
                placeholder="e.g. Accounts Manager / Director"
                className="w-full text-xs border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Department
              </label>
              <input
                type="text"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                placeholder="e.g. Procurement / Finance"
                className="w-full text-xs border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          {/* Row 3: Linked Party Mapping */}
          <div className="p-4 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 flex items-center gap-2">
              <Building2 className="w-4 h-4 text-indigo-500" />
              Party Association & Representation
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Party Classification
                </label>
                <select
                  value={linkedPartyType}
                  onChange={(e) => {
                    setLinkedPartyType(e.target.value);
                    setLinkedParty('');
                  }}
                  className="w-full text-xs border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                >
                  {PARTY_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Associated Ledger / Entity
                </label>
                <select
                  value={linkedParty}
                  onChange={(e) => setLinkedParty(e.target.value)}
                  className="w-full text-xs border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                >
                  <option value="">None / Standalone Individual</option>
                  {filteredLedgers.map((l) => (
                    <option key={l._id || l.id} value={l._id || l.id}>
                      {l.name} ({l.code || l.accountType || 'Party'})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="pt-2">
              <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={isPrimary}
                  onChange={(e) => setIsPrimary(e.target.checked)}
                  className="w-4 h-4 text-indigo-600 rounded border-slate-300 focus:ring-indigo-500"
                />
                <span className="flex items-center gap-1.5">
                  <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                  Primary Point of Contact for this Party
                </span>
              </label>
            </div>
          </div>

          {/* Row 4: Phone & Email */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Mobile Number
              </label>
              <input
                type="tel"
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
                placeholder="9876543210"
                className="w-full text-xs font-mono border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Alternate Phone
              </label>
              <input
                type="tel"
                value={alternateMobile}
                onChange={(e) => setAlternateMobile(e.target.value)}
                placeholder="022-2847192"
                className="w-full text-xs font-mono border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Email Address
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="contact@company.com"
                className="w-full text-xs border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          {/* Row 5: Postal Address */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="col-span-2">
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Street / Office Address
              </label>
              <input
                type="text"
                value={street}
                onChange={(e) => setStreet(e.target.value)}
                placeholder="Plot No. 12, MIDC Industrial Area"
                className="w-full border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">City</label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Pune"
                className="w-full border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Pincode</label>
              <input
                type="text"
                value={pincode}
                onChange={(e) => setPincode(e.target.value)}
                placeholder="411019"
                className="w-full border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
              />
            </div>
          </div>

          {/* Notes */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Internal Notes / Remarks
            </label>
            <textarea
              rows="2"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Key decision maker for quarterly pricing reviews..."
              className="w-full text-xs border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            />
          </div>
        </form>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 rounded-b-xl">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800 rounded-lg transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={loading}
            className="px-5 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 rounded-lg shadow-sm flex items-center gap-1.5 transition-colors"
          >
            {loading ? 'Saving...' : editingContact ? 'Update Contact' : 'Save Contact'}
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
