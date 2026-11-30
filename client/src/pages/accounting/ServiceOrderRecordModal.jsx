import React, { useState, useEffect } from 'react';
import {
  X,
  FileText,
  Building2,
  Calendar,
  AlertCircle,
  CheckCircle2,
  Percent,
  Plus,
  Trash2,
  Calculator,
  ShieldAlert,
  Layers,
  ArrowRight,
} from 'lucide-react';
import { serviceOrderRecordsApi } from '../../api/serviceOrderRecords.js';
import { branchesApi } from '../../api/branches.js';
import { listLedgers } from '../../api/ledgers.js';
import { costCentresApi } from '../../api/costCentres.js';
import { costCategoriesApi } from '../../api/costCategories.js';

export const SAC_PRESETS = [
  { code: '998311', label: 'Management consulting and management services' },
  { code: '998313', label: 'Information technology (IT) consulting and support services' },
  { code: '998719', label: 'Maintenance and repair services of other equipment' },
  { code: '995411', label: 'General construction services of buildings' },
  { code: '998599', label: 'Other support services nowhere else classified' },
  { code: '996511', label: 'Road transport services of goods' },
  { code: '998222', label: 'Legal advisory and representation services' },
  { code: '998231', label: 'Accounting, auditing and bookkeeping services' },
  { code: '998519', label: 'Other security services' },
];

export const TDS_SECTION_OPTIONS = [
  { value: 'None', label: 'None / Not Applicable', defaultRate: 0 },
  { value: '194C_INDIVIDUAL', label: '194C - Contractor (Individual/HUF - 1%)', defaultRate: 1 },
  { value: '194C_OTHER', label: '194C - Contractor (Company/Firm - 2%)', defaultRate: 2 },
  { value: '194J_TECH', label: '194J - Technical Services (2%)', defaultRate: 2 },
  { value: '194J_PROF', label: '194J - Professional Services (10%)', defaultRate: 10 },
  { value: '194H', label: '194H - Commission / Brokerage (5%)', defaultRate: 5 },
  { value: '194I_PLANT', label: '194I - Plant & Machinery Rent (2%)', defaultRate: 2 },
  { value: '194I_LAND', label: '194I - Land & Building Rent (10%)', defaultRate: 10 },
  { value: '194Q', label: '194Q - Purchase of Goods (0.1%)', defaultRate: 0.1 },
  { value: 'Other', label: 'Other Applicable Section', defaultRate: 0 },
];

export default function ServiceOrderRecordModal({
  isOpen,
  onClose,
  companyId,
  selectedBranchId,
  editingSor = null,
  onSaved,
}) {
  const [branches, setBranches] = useState([]);
  const [vendors, setVendors] = useState([]);
  const [expenseLedgers, setExpenseLedgers] = useState([]);
  const [costCentres, setCostCentres] = useState([]);
  const [costCategories, setCostCategories] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Form State
  const [branch, setBranch] = useState(selectedBranchId || '');
  const [sorNumber, setSorNumber] = useState('');
  const [orderDate, setOrderDate] = useState(new Date().toISOString().slice(0, 10));
  const [completionDate, setCompletionDate] = useState('');
  const [vendor, setVendor] = useState('');
  const [vendorDetails, setVendorDetails] = useState({ gstin: '', stateCode: '', name: '' });
  const [expenseLedger, setExpenseLedger] = useState('');
  const [sacCode, setSacCode] = useState('');
  const [description, setDescription] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [uom, setUom] = useState('JOB');
  const [rate, setRate] = useState(0);
  const [taxableAmount, setTaxableAmount] = useState(0);
  const [gstRate, setGstRate] = useState(18);
  const [isGstExempt, setIsGstExempt] = useState(false);
  const [gstExemptionReason, setGstExemptionReason] = useState('');
  const [isRcm, setIsRcm] = useState(false);
  const [tdsSection, setTdsSection] = useState('None');
  const [tdsRate, setTdsRate] = useState(0);
  const [costCentreAllocations, setCostCentreAllocations] = useState([]);
  const [remarks, setRemarks] = useState('');

  // Auto-calculated taxes
  const [taxSummary, setTaxSummary] = useState({
    cgstAmount: 0,
    sgstAmount: 0,
    igstAmount: 0,
    totalGstAmount: 0,
    totalAmount: 0,
    tdsAmount: 0,
    netPayableAmount: 0,
  });

  // Load masters on open
  useEffect(() => {
    if (!isOpen || !companyId) return;

    let mounted = true;
    async function loadData() {
      try {
        setLoading(true);
        const [branchRes, ledgersRes, ccRes, catRes] = await Promise.all([
          branchesApi.list(companyId).catch(() => ({ success: true, data: [] })),
          listLedgers(companyId).catch(() => ({ success: true, data: [] })),
          costCentresApi.list(companyId).catch(() => ({ success: true, data: [] })),
          costCategoriesApi.list(companyId).catch(() => ({ success: true, data: [] })),
        ]);

        if (!mounted) return;

        const bList = branchRes.data?.branches || branchRes.data || [];
        setBranches(bList);
        if (!branch && bList.length > 0) {
          setBranch(selectedBranchId || bList[0]._id);
        }

        const allLedgers = ledgersRes.data || [];
        // Filter vendors / suppliers / contractors / sundry creditors
        const vList = allLedgers.filter((l) => {
          const cat = (l.accountType || '').toLowerCase();
          const gName = (l.group?.name || '').toLowerCase();
          return (
            cat === 'vendor' ||
            cat === 'contractor' ||
            cat === 'transporter' ||
            cat === 'agent' ||
            gName.includes('creditor') ||
            gName.includes('payable')
          );
        });
        setVendors(vList.length > 0 ? vList : allLedgers);

        // Filter expense ledgers
        const expList = allLedgers.filter((l) => {
          const cat = (l.accountType || '').toLowerCase();
          const gName = (l.group?.name || '').toLowerCase();
          return (
            cat === 'expense' ||
            cat === 'indirect expense' ||
            cat === 'direct expense' ||
            gName.includes('expense') ||
            gName.includes('charge') ||
            gName.includes('service')
          );
        });
        setExpenseLedgers(expList.length > 0 ? expList : allLedgers);

        setCostCentres(ccRes.data?.costCentres || ccRes.data || []);
        setCostCategories(catRes.data?.costCategories || catRes.data || []);

        // Next number if new
        if (!editingSor) {
          try {
            const nextRes = await serviceOrderRecordsApi.getNextNumber(companyId);
            if (nextRes?.data?.nextNumber) {
              setSorNumber(nextRes.data.nextNumber);
            }
          } catch {
            setSorNumber(`SOR-${new Date().getFullYear()}-0001`);
          }
        }
      } catch (err) {
        if (mounted) setError(err.message || 'Failed to load form prerequisites');
      } finally {
        if (mounted) setLoading(false);
      }
    }

    loadData();
    return () => {
      mounted = false;
    };
  }, [isOpen, companyId, selectedBranchId, editingSor]);

  // Load editing SOR data
  useEffect(() => {
    if (!editingSor) return;
    setBranch(editingSor.branch?._id || editingSor.branch || '');
    setSorNumber(editingSor.sorNumber || '');
    setOrderDate(
      editingSor.orderDate
        ? new Date(editingSor.orderDate).toISOString().slice(0, 10)
        : new Date().toISOString().slice(0, 10)
    );
    setCompletionDate(
      editingSor.completionDate
        ? new Date(editingSor.completionDate).toISOString().slice(0, 10)
        : ''
    );
    setVendor(editingSor.vendor?._id || editingSor.vendor || '');
    setVendorDetails({
      name: editingSor.vendorName || '',
      gstin: editingSor.vendorGstin || '',
      stateCode: editingSor.vendorStateCode || '',
    });
    setExpenseLedger(editingSor.expenseLedger?._id || editingSor.expenseLedger || '');
    setSacCode(editingSor.sacCode || '');
    setDescription(editingSor.description || '');
    setQuantity(editingSor.quantity || 1);
    setUom(editingSor.uom || 'JOB');
    setRate(editingSor.rate || 0);
    setTaxableAmount(editingSor.taxableAmount || 0);
    setGstRate(editingSor.gstRate ?? 18);
    setIsGstExempt(Boolean(editingSor.isGstExempt));
    setGstExemptionReason(editingSor.gstExemptionReason || '');
    setIsRcm(Boolean(editingSor.isRcm));
    setTdsSection(editingSor.tdsSection || 'None');
    setTdsRate(editingSor.tdsRate || 0);
    setCostCentreAllocations(editingSor.costCentreAllocations || []);
    setRemarks(editingSor.remarks || '');
  }, [editingSor]);

  // When vendor changes, sync details
  const handleVendorChange = (vendorId) => {
    setVendor(vendorId);
    const found = vendors.find((v) => (v._id || v.id) === vendorId);
    if (found) {
      const gstin = found.taxNumber || found.gstNumber || found.gstin || '';
      const stateCode = gstin ? gstin.slice(0, 2) : found.stateCode || '';
      setVendorDetails({
        name: found.name || '',
        gstin,
        stateCode,
      });

      // If vendor has default TDS rate/section
      if (found.tdsSection && found.tdsSection !== 'None') {
        setTdsSection(found.tdsSection);
        setTdsRate(found.tdsRate || 2);
      }
    }
  };

  // When quantity or rate changes, update taxableAmount
  useEffect(() => {
    const q = parseFloat(quantity) || 0;
    const r = parseFloat(rate) || 0;
    const computed = Math.round(q * r * 100) / 100;
    setTaxableAmount(computed);
  }, [quantity, rate]);

  // Calculate taxes locally or via backend helper
  useEffect(() => {
    const selectedBranchDoc = branches.find((b) => (b._id || b.id) === branch);
    const branchStateCode = selectedBranchDoc?.gstNumber
      ? selectedBranchDoc.gstNumber.slice(0, 2)
      : selectedBranchDoc?.stateCode || '';

    const taxable = Math.max(0, parseFloat(taxableAmount) || 0);
    const rateVal = isGstExempt ? 0 : Math.max(0, parseFloat(gstRate) || 0);

    let cgst = 0;
    let sgst = 0;
    let igst = 0;

    if (rateVal > 0 && !isGstExempt) {
      const vCode = String(vendorDetails.stateCode || '').trim();
      const bCode = String(branchStateCode || '').trim();
      const isIntra = vCode && bCode && vCode === bCode;

      if (isIntra) {
        cgst = Math.round(((taxable * (rateVal / 2)) / 100) * 100) / 100;
        sgst = Math.round(((taxable * (rateVal / 2)) / 100) * 100) / 100;
      } else {
        igst = Math.round(((taxable * rateVal) / 100) * 100) / 100;
      }
    }

    const totalGst = Math.round((cgst + sgst + igst) * 100) / 100;
    const total = isRcm ? taxable : Math.round((taxable + totalGst) * 100) / 100;

    const tRate = tdsSection !== 'None' ? Math.max(0, parseFloat(tdsRate) || 0) : 0;
    const tds = tRate > 0 ? Math.round(((taxable * tRate) / 100) * 100) / 100 : 0;
    const net = Math.max(0, Math.round((total - tds) * 100) / 100);

    setTaxSummary({
      cgstAmount: cgst,
      sgstAmount: sgst,
      igstAmount: igst,
      totalGstAmount: totalGst,
      totalAmount: total,
      tdsAmount: tds,
      netPayableAmount: net,
    });
  }, [
    taxableAmount,
    gstRate,
    isGstExempt,
    isRcm,
    vendorDetails.stateCode,
    branch,
    branches,
    tdsSection,
    tdsRate,
  ]);

  // Handle TDS section dropdown change
  const handleTdsSectionChange = (secVal) => {
    setTdsSection(secVal);
    const opt = TDS_SECTION_OPTIONS.find((o) => o.value === secVal);
    if (opt) {
      setTdsRate(opt.defaultRate);
    }
  };

  // Cost Centre Allocation helpers
  const handleAddCostCentre = () => {
    setCostCentreAllocations((prev) => [
      ...prev,
      {
        costCategory: costCategories[0]?._id || null,
        costCentre: costCentres[0]?._id || '',
        amount: 0,
        percentage: 100,
      },
    ]);
  };

  const handleRemoveCostCentre = (idx) => {
    setCostCentreAllocations((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleUpdateCostCentre = (idx, field, val) => {
    setCostCentreAllocations((prev) => {
      const copy = [...prev];
      copy[idx] = { ...copy[idx], [field]: val };
      if (field === 'amount') {
        const amt = parseFloat(val) || 0;
        const tax = parseFloat(taxableAmount) || 1;
        copy[idx].percentage = Math.round((amt / tax) * 10000) / 100;
      } else if (field === 'percentage') {
        const pct = parseFloat(val) || 0;
        const tax = parseFloat(taxableAmount) || 0;
        copy[idx].amount = Math.round(((tax * pct) / 100) * 100) / 100;
      }
      return copy;
    });
  };

  // Handle Form Submission
  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!branch) {
      setError('Please select a Branch.');
      return;
    }
    if (!sorNumber.trim()) {
      setError('SOR Number is required.');
      return;
    }
    if (!vendor) {
      setError('Please select a Service Provider / Vendor.');
      return;
    }
    if (!expenseLedger) {
      setError('Please select an Expense Head / Ledger.');
      return;
    }
    if (!sacCode.trim()) {
      setError('SAC Code is required for Service Order Record.');
      return;
    }
    if (parseFloat(taxableAmount) <= 0) {
      setError('Taxable Amount must be greater than zero.');
      return;
    }
    if (isGstExempt && !gstExemptionReason.trim()) {
      setError('Please provide a reason for GST exemption.');
      return;
    }

    // Validate cost centres if any allocated
    if (costCentreAllocations.length > 0) {
      const allocatedSum = costCentreAllocations.reduce(
        (sum, a) => sum + (parseFloat(a.amount) || 0),
        0
      );
      if (Math.abs(allocatedSum - taxableAmount) > 0.05) {
        setError(
          `Cost Centre allocations (₹${allocatedSum.toFixed(2)}) must match the Taxable Amount (₹${taxableAmount.toFixed(2)}).`
        );
        return;
      }
    }

    try {
      setLoading(true);
      const payload = {
        branch,
        sorNumber: sorNumber.trim(),
        orderDate,
        completionDate: completionDate || null,
        vendor,
        vendorName: vendorDetails.name,
        vendorGstin: vendorDetails.gstin,
        vendorStateCode: vendorDetails.stateCode,
        expenseLedger,
        sacCode: sacCode.trim(),
        description: description.trim(),
        quantity: parseFloat(quantity) || 1,
        uom,
        rate: parseFloat(rate) || 0,
        taxableAmount: parseFloat(taxableAmount) || 0,
        gstRate: isGstExempt ? 0 : parseFloat(gstRate) || 0,
        isGstExempt,
        gstExemptionReason: isGstExempt ? gstExemptionReason.trim() : '',
        isRcm,
        tdsSection,
        tdsRate: tdsSection !== 'None' ? parseFloat(tdsRate) || 0 : 0,
        costCentreAllocations: costCentreAllocations.map((a) => ({
          costCategory: a.costCategory || null,
          costCentre: a.costCentre,
          amount: parseFloat(a.amount) || 0,
          percentage: parseFloat(a.percentage) || 0,
        })),
        remarks: remarks.trim(),
      };

      if (editingSor) {
        await serviceOrderRecordsApi.update(companyId, editingSor._id, payload);
      } else {
        await serviceOrderRecordsApi.create(companyId, payload);
      }

      onSaved();
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to save Service Order Record');
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col border border-slate-200 dark:border-slate-800 animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 rounded-t-xl">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-indigo-100 dark:bg-indigo-900/50 text-indigo-600 dark:text-indigo-400 rounded-lg">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                {editingSor ? 'Edit Service Order Record (SOR)' : 'New Service Order Record (SOR)'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Mandatory service expense routing with SAC, inline taxes & TDS deduction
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
          <div className="mx-6 mt-4 p-3.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 rounded-lg flex items-center gap-3 text-rose-700 dark:text-rose-300 text-sm">
            <AlertCircle className="w-5 h-5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Section 1: Order Header */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Branch <span className="text-rose-500">*</span>
              </label>
              <select
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                className="w-full text-sm border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500"
                required
              >
                <option value="">Select Branch</option>
                {branches.map((b) => (
                  <option key={b._id || b.id} value={b._id || b.id}>
                    {b.name} ({b.code || 'BR'})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                SOR Number <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={sorNumber}
                onChange={(e) => setSorNumber(e.target.value)}
                placeholder="SOR-2026-0001"
                className="w-full text-sm font-mono uppercase font-semibold border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 bg-slate-50 dark:bg-slate-800/80 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Order Date <span className="text-rose-500">*</span>
              </label>
              <input
                type="date"
                value={orderDate}
                onChange={(e) => setOrderDate(e.target.value)}
                className="w-full text-sm border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Target Completion Date
              </label>
              <input
                type="date"
                value={completionDate}
                onChange={(e) => setCompletionDate(e.target.value)}
                className="w-full text-sm border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          {/* Section 2: Parties & Accounting Heads */}
          <div className="p-4 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-200 dark:border-slate-800 space-y-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 flex items-center gap-2">
              <Building2 className="w-4 h-4 text-indigo-500" />
              Service Provider & Expense Ledger Routing
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Service Provider / Vendor <span className="text-rose-500">*</span>
                </label>
                <select
                  value={vendor}
                  onChange={(e) => handleVendorChange(e.target.value)}
                  className="w-full text-sm border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500"
                  required
                >
                  <option value="">Select Vendor / Service Provider</option>
                  {vendors.map((v) => (
                    <option key={v._id || v.id} value={v._id || v.id}>
                      {v.name} ({v.code || 'Party'})
                    </option>
                  ))}
                </select>
                {vendorDetails.gstin && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 font-mono">
                    GSTIN: {vendorDetails.gstin} | State Code: {vendorDetails.stateCode || 'NA'}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Expense Head / Ledger <span className="text-rose-500">*</span>
                </label>
                <select
                  value={expenseLedger}
                  onChange={(e) => setExpenseLedger(e.target.value)}
                  className="w-full text-sm border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500"
                  required
                >
                  <option value="">Select Expense Account</option>
                  {expenseLedgers.map((l) => (
                    <option key={l._id || l.id} value={l._id || l.id}>
                      {l.name} ({l.group?.name || 'Expense'})
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  The profit & loss expense head debited for this service order.
                </p>
              </div>
            </div>
          </div>

          {/* Section 3: Service Scope & Pricing */}
          <div className="space-y-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 flex items-center gap-2">
              <Layers className="w-4 h-4 text-indigo-500" />
              Service Particulars & SAC Code
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  SAC Code <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <input
                    type="text"
                    value={sacCode}
                    onChange={(e) => setSacCode(e.target.value)}
                    placeholder="e.g. 998311"
                    list="sac-presets-list"
                    className="w-full text-sm font-mono border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500"
                    required
                  />
                  <datalist id="sac-presets-list">
                    {SAC_PRESETS.map((p) => (
                      <option key={p.code} value={p.code}>
                        {p.code} - {p.label}
                      </option>
                    ))}
                  </datalist>
                </div>
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Scope / Work Description
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="e.g. Server maintenance, annual software subscription, legal audit fee"
                  className="w-full text-sm border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Quantity
                </label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="w-full text-sm border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  UOM
                </label>
                <select
                  value={uom}
                  onChange={(e) => setUom(e.target.value)}
                  className="w-full text-sm border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="JOB">Job / Contract</option>
                  <option value="HRS">Hours</option>
                  <option value="DAYS">Days</option>
                  <option value="MONTHS">Months</option>
                  <option value="VISITS">Visits</option>
                  <option value="NOS">Numbers</option>
                  <option value="UNITS">Units</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Rate (₹)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={rate}
                  onChange={(e) => setRate(e.target.value)}
                  className="w-full text-sm border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Taxable Amount (₹) <span className="text-rose-500">*</span>
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={taxableAmount}
                  onChange={(e) => setTaxableAmount(parseFloat(e.target.value) || 0)}
                  className="w-full text-sm font-semibold border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500"
                  required
                />
              </div>
            </div>
          </div>

          {/* Section 4: GST & Taxes */}
          <div className="p-4 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-200 dark:border-slate-800 space-y-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 flex items-center gap-2">
              <Percent className="w-4 h-4 text-emerald-500" />
              GST Configuration & Reverse Charge (RCM)
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  GST Rate (%)
                </label>
                <select
                  value={gstRate}
                  onChange={(e) => setGstRate(parseFloat(e.target.value))}
                  disabled={isGstExempt}
                  className="w-full text-sm border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 disabled:opacity-50"
                >
                  <option value={0}>0% (Nil / Exempt)</option>
                  <option value={5}>5%</option>
                  <option value={12}>12%</option>
                  <option value={18}>18% (Standard Services)</option>
                  <option value={28}>28%</option>
                </select>
              </div>

              <div className="flex items-center gap-6 pt-5">
                <label className="flex items-center gap-2 cursor-pointer text-sm text-slate-800 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={isGstExempt}
                    onChange={(e) => setIsGstExempt(e.target.checked)}
                    className="w-4 h-4 text-indigo-600 rounded border-slate-300 focus:ring-indigo-500"
                  />
                  <span>GST Exempt</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer text-sm text-slate-800 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={isRcm}
                    onChange={(e) => setIsRcm(e.target.checked)}
                    className="w-4 h-4 text-indigo-600 rounded border-slate-300 focus:ring-indigo-500"
                  />
                  <span>Reverse Charge (RCM)</span>
                </label>
              </div>

              {isGstExempt && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Exemption Reason <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={gstExemptionReason}
                    onChange={(e) => setGstExemptionReason(e.target.value)}
                    placeholder="e.g. Notification No. 12/2017"
                    className="w-full text-sm border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500"
                    required={isGstExempt}
                  />
                </div>
              )}
            </div>

            {/* GST Split Display */}
            {!isGstExempt && (
              <div className="p-3 bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between text-xs gap-3 font-mono">
                <div>
                  <span className="text-slate-500 dark:text-slate-400">CGST: </span>
                  <span className="font-bold text-slate-900 dark:text-white">
                    ₹{taxSummary.cgstAmount.toFixed(2)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">SGST: </span>
                  <span className="font-bold text-slate-900 dark:text-white">
                    ₹{taxSummary.sgstAmount.toFixed(2)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">IGST: </span>
                  <span className="font-bold text-slate-900 dark:text-white">
                    ₹{taxSummary.igstAmount.toFixed(2)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Total GST: </span>
                  <span className="font-bold text-emerald-600 dark:text-emerald-400">
                    ₹{taxSummary.totalGstAmount.toFixed(2)}
                  </span>
                </div>
                {isRcm && (
                  <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 text-[11px] font-sans">
                    RCM: Paid by Company directly to Govt
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Section 5: TDS Configuration */}
          <div className="p-4 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-200 dark:border-slate-800 space-y-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-purple-500" />
              TDS Deduction Configuration
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  TDS Section
                </label>
                <select
                  value={tdsSection}
                  onChange={(e) => handleTdsSectionChange(e.target.value)}
                  className="w-full text-sm border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500"
                >
                  {TDS_SECTION_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  TDS Rate (%)
                </label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.01"
                  value={tdsRate}
                  onChange={(e) => setTdsRate(parseFloat(e.target.value) || 0)}
                  disabled={tdsSection === 'None'}
                  className="w-full text-sm border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 disabled:opacity-50"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  TDS Deducted Amount (₹)
                </label>
                <input
                  type="text"
                  readOnly
                  value={`₹ ${taxSummary.tdsAmount.toFixed(2)}`}
                  className="w-full text-sm font-semibold font-mono border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 bg-slate-100 dark:bg-slate-800 text-purple-600 dark:text-purple-400 cursor-not-allowed"
                />
              </div>
            </div>
          </div>

          {/* Section 6: Cost Centre Allocations */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 flex items-center gap-2">
                <Calculator className="w-4 h-4 text-blue-500" />
                Cost Centre Allocations (Optional)
              </h3>
              <button
                type="button"
                onClick={handleAddCostCentre}
                className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Add Allocation Row
              </button>
            </div>

            {costCentreAllocations.length > 0 ? (
              <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                    <tr>
                      <th className="p-2.5">Category</th>
                      <th className="p-2.5">Cost Centre</th>
                      <th className="p-2.5">Amount (₹)</th>
                      <th className="p-2.5">% Share</th>
                      <th className="p-2.5 w-10"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {costCentreAllocations.map((alloc, idx) => (
                      <tr key={idx} className="bg-white dark:bg-slate-900">
                        <td className="p-2">
                          <select
                            value={alloc.costCategory || ''}
                            onChange={(e) => handleUpdateCostCentre(idx, 'costCategory', e.target.value)}
                            className="w-full text-xs border border-slate-300 dark:border-slate-700 rounded px-2 py-1 bg-white dark:bg-slate-800"
                          >
                            <option value="">None / Primary</option>
                            {costCategories.map((c) => (
                              <option key={c._id || c.id} value={c._id || c.id}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="p-2">
                          <select
                            value={alloc.costCentre || ''}
                            onChange={(e) => handleUpdateCostCentre(idx, 'costCentre', e.target.value)}
                            className="w-full text-xs border border-slate-300 dark:border-slate-700 rounded px-2 py-1 bg-white dark:bg-slate-800"
                            required
                          >
                            <option value="">Select Centre</option>
                            {costCentres.map((c) => (
                              <option key={c._id || c.id} value={c._id || c.id}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={alloc.amount}
                            onChange={(e) => handleUpdateCostCentre(idx, 'amount', e.target.value)}
                            className="w-full text-xs font-mono border border-slate-300 dark:border-slate-700 rounded px-2 py-1 bg-white dark:bg-slate-800"
                            required
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="0.1"
                            value={alloc.percentage}
                            onChange={(e) => handleUpdateCostCentre(idx, 'percentage', e.target.value)}
                            className="w-20 text-xs font-mono border border-slate-300 dark:border-slate-700 rounded px-2 py-1 bg-white dark:bg-slate-800"
                          />
                        </td>
                        <td className="p-2 text-center">
                          <button
                            type="button"
                            onClick={() => handleRemoveCostCentre(idx)}
                            className="text-rose-500 hover:text-rose-700 p-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-xs text-slate-500 italic">
                No cost centre allocations specified. Full expense will be debited to the selected expense ledger.
              </p>
            )}
          </div>

          {/* Section 7: Live Summary Card */}
          <div className="p-4 bg-gradient-to-br from-indigo-50/80 to-slate-50 dark:from-slate-800/80 dark:to-slate-900 rounded-xl border border-indigo-200 dark:border-indigo-900/50">
            <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-400 mb-3 flex items-center justify-between">
              <span>Financial Settlement Summary</span>
              <span className="text-[11px] font-normal text-slate-500">Live Breakdown</span>
            </h4>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-xs font-mono">
              <div>
                <p className="text-slate-500 dark:text-slate-400">Taxable Amount</p>
                <p className="text-base font-bold text-slate-900 dark:text-white">
                  ₹{taxSummary.taxableAmount?.toFixed(2) || taxableAmount.toFixed(2)}
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">Total GST ({gstRate}%)</p>
                <p className="text-base font-bold text-emerald-600 dark:text-emerald-400">
                  + ₹{taxSummary.totalGstAmount.toFixed(2)}
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">TDS Deduction ({tdsRate}%)</p>
                <p className="text-base font-bold text-purple-600 dark:text-purple-400">
                  - ₹{taxSummary.tdsAmount.toFixed(2)}
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">Net Payable to Vendor</p>
                <p className="text-base font-extrabold text-indigo-600 dark:text-indigo-400">
                  ₹{taxSummary.netPayableAmount.toFixed(2)}
                </p>
              </div>
            </div>
          </div>

          {/* Remarks */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Remarks / Narration
            </label>
            <textarea
              rows="2"
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="Internal audit notes or service contract reference numbers..."
              className="w-full text-sm border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </form>

        {/* Modal Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 rounded-b-xl">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800 rounded-lg transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={loading}
            className="px-6 py-2 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 rounded-lg shadow-sm flex items-center gap-2 transition-colors"
          >
            {loading ? 'Saving...' : editingSor ? 'Update Service Order' : 'Create Service Order'}
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
