import React, { useState, useEffect } from 'react';
import {
  FileText,
  Building2,
  Calendar,
  AlertCircle,
  Percent,
  Plus,
  Trash2,
  Calculator,
  ShieldAlert,
  Layers,
  ArrowRight,
} from 'lucide-react';
import Modal from '../../components/common/Modal.jsx';
import { serviceOrderRecordsApi } from '../../api/serviceOrderRecords.js';
import { branchesApi } from '../../api/branches.js';
import { listLedgers } from '../../api/ledgers.js';
import { costCentresApi } from '../../api/costCentres.js';
import { costCategoriesApi } from '../../api/costCategories.js';
import { useSyncNotification } from '../../context/NotificationContext.jsx';
import { normalizeIndianState } from '../../utils/gstUtils.js';
import { todayInput } from '../../utils/localDate.js';
import StepperForm, { FormReview, FormStep, StepperActions } from '../../components/common/StepperForm.jsx';

const SOR_STEPS = [
  { id: 'order', title: 'Order & Provider', subtitle: 'Branch, dates, vendor' },
  { id: 'service', title: 'Service & GST', subtitle: 'SAC, amount and tax' },
  { id: 'allocation', title: 'TDS & Cost Centres', subtitle: 'Deduction and split' },
  { id: 'review', title: 'Review & Save', subtitle: 'Check and save' },
];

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

const readVendorDetails = (ledger) => {
  const gstin = ledger.taxDetails?.gstin || '';
  return {
    name: ledger.name || '',
    gstin,
    stateCode: normalizeIndianState(ledger.mailingDetails?.state || '', gstin).code,
  };
};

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

  useSyncNotification(error, 'error', 'Service Order Validation');

  // Form State
  const [branch, setBranch] = useState(selectedBranchId || '');
  const [sorNumber, setSorNumber] = useState('');
  const [suggestedNumber, setSuggestedNumber] = useState('');
  const [orderDate, setOrderDate] = useState(todayInput());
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

    let isMounted = true;
    const fetchDependencies = async () => {
      try {
        const [branchRes, ledgersRes, ccRes, catRes] = await Promise.all([
          branchesApi.listByCompany(companyId).catch(() => ({ branches: [] })),
          listLedgers(companyId, { limit: 1000 }).catch(() => ({ ledgers: [] })),
          costCentresApi.list(companyId, { status: 'active' }).catch(() => ({ centres: [] })),
          costCategoriesApi.list(companyId, { status: 'active' }).catch(() => ({ categories: [] })),
        ]);

        if (!isMounted) return;

        const bList = branchRes?.branches || branchRes?.data?.branches || branchRes?.data || [];
        setBranches(Array.isArray(bList) ? bList : []);
        if (!branch && bList.length > 0) {
          setBranch(selectedBranchId || bList[0]._id || bList[0].id);
        }

        const lList = ledgersRes?.ledgers || ledgersRes?.data || [];
        // Inactive suppliers cannot be picked; the one already on this order stays visible
        const currentVendorId = String(editingSor?.vendor?._id || editingSor?.vendor || '');
        const vendorList = lList.filter(
          (l) =>
            (l.isActive !== false || String(l._id) === currentVendorId) &&
            (l.group?.code === 'SUNDRY_CREDITORS' ||
              l.group?.name?.toLowerCase().includes('creditor') ||
              l.accountType === 'Vendor')
        );
        const expList = lList.filter(
          (l) =>
            l.group?.code === 'DIRECT_EXPENSES' ||
            l.group?.code === 'INDIRECT_EXPENSES' ||
            l.group?.name?.toLowerCase().includes('expense') ||
            l.groupType === 'Expense' ||
            l.type === 'Expense'
        );

        setVendors(vendorList);
        setExpenseLedgers(expList.length > 0 ? expList : lList);

        setCostCentres(ccRes?.centres || ccRes?.data || []);
        setCostCategories(catRes?.categories || catRes?.data || []);
      } catch (err) {
        console.error('Error loading SOR dependencies:', err);
      }
    };

    fetchDependencies();
    return () => {
      isMounted = false;
    };
  }, [isOpen, companyId, selectedBranchId]);

  // Set next SOR Number if new
  useEffect(() => {
    if (!isOpen || editingSor || !companyId) return;

    const generateNextSor = async () => {
      try {
        const res = await serviceOrderRecordsApi.getNextNumber(companyId, branch);
        setSuggestedNumber(res?.nextNumber || '');
      } catch {
        setSuggestedNumber('');
      }
    };

    generateNextSor();
  }, [isOpen, companyId, branch, editingSor]);

  // Initialize form when editing
  useEffect(() => {
    if (!editingSor) return;

    setBranch(editingSor.branch?._id || editingSor.branch || '');
    setSorNumber(editingSor.sorNumber || '');
    setOrderDate(
      editingSor.orderDate
        ? new Date(editingSor.orderDate).toISOString().slice(0, 10)
        : todayInput()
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
    setGstExemptionReason(editingSor.exemptionReason || '');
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
      setVendorDetails(readVendorDetails(found));

      const vendorSection = found.taxDetails?.isTdsApplicable ? found.taxDetails.tdsSection : '';
      if (TDS_SECTION_OPTIONS.some((o) => o.value === vendorSection)) {
        handleTdsSectionChange(vendorSection);
      }
    }
  };

  // Older records were saved without the vendor's state
  useEffect(() => {
    if (!vendor || vendorDetails.stateCode) return;
    const found = vendors.find((v) => (v._id || v.id) === vendor);
    if (found) setVendorDetails(readVendorDetails(found));
  }, [vendors, vendor]);

  // When quantity or rate changes, update taxableAmount
  useEffect(() => {
    const q = parseFloat(quantity) || 0;
    const r = parseFloat(rate) || 0;
    const computed = Math.round(q * r * 100) / 100;
    setTaxableAmount(computed);
  }, [quantity, rate]);

  // Calculate taxes locally
  useEffect(() => {
    const selectedBranchDoc = branches.find((b) => (b._id || b.id) === branch);
    const branchStateCode = normalizeIndianState(
      selectedBranchDoc?.stateCode || selectedBranchDoc?.state || '',
      selectedBranchDoc?.gstin || ''
    ).code;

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

  const handleTdsSectionChange = (secVal) => {
    setTdsSection(secVal);
    const opt = TDS_SECTION_OPTIONS.find((o) => o.value === secVal);
    if (opt) {
      setTdsRate(opt.defaultRate);
    }
  };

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

  // The rules of handleSubmit, tied to their fields
  const collectErrors = () => {
    const errs = {};
    if (!sacCode.trim()) errs.sacCode = 'SAC Code is required for service expenses.';
    if (!taxableAmount || taxableAmount <= 0) errs.taxableAmount = 'Taxable amount must be greater than 0.';
    if (costCentreAllocations.length > 0) {
      const allocated = costCentreAllocations.reduce((sum, a) => sum + (parseFloat(a.amount) || 0), 0);
      if (Math.abs(allocated - taxableAmount) > 0.05) {
        errs.costCentres = `Cost Centre allocations (₹${allocated.toFixed(2)}) must match the Taxable Amount (₹${Number(taxableAmount).toFixed(2)}).`;
      }
    }
    return errs;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!branch) {
      setError('Please select a Branch.');
      return;
    }
    if (!vendor) {
      setError('Please select a Service Provider / Vendor.');
      return;
    }
    if (!expenseLedger) {
      setError('Please select an Expense Head Ledger.');
      return;
    }
    if (!sacCode.trim()) {
      setError('SAC Code is required for service expenses.');
      return;
    }
    if (!taxableAmount || taxableAmount <= 0) {
      setError('Taxable amount must be greater than 0.');
      return;
    }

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

  const labelStyle = {
    display: 'block',
    fontSize: '0.8125rem',
    fontWeight: 600,
    color: '#334155',
    marginBottom: '0.35rem',
  };

  const inputStyle = {
    width: '100%',
    padding: '0.5rem 0.75rem',
    borderRadius: '6px',
    border: '1px solid #cbd5e1',
    fontSize: '0.875rem',
    color: '#1e293b',
    backgroundColor: '#ffffff',
    outline: 'none',
    boxSizing: 'border-box',
  };

  const sectionBoxStyle = {
    backgroundColor: '#f8fafc',
    padding: '1rem',
    borderRadius: '8px',
    border: '1px solid #e2e8f0',
    display: 'flex',
    flexDirection: 'column',
    gap: '0.75rem',
  };

  const sectionHeaderStyle = {
    fontSize: '0.8125rem',
    fontWeight: 700,
    color: '#1e293b',
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <FileText size={18} color="#4f46e5" />
          <span>{editingSor ? 'Edit Service Order Record (SOR)' : 'New Service Order Record (SOR)'}</span>
        </div>
      }
      maxWidth="880px"
    >
      <StepperForm steps={SOR_STEPS} getErrors={collectErrors} onSubmit={handleSubmit}>
        <div className="modal-body">
        {error && (
          <div
            style={{
              padding: '0.75rem 1rem',
              backgroundColor: '#fef2f2',
              border: '1px solid #fecaca',
              borderRadius: '6px',
              color: '#991b1b',
              fontSize: '0.875rem',
              marginBottom: '1rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            <AlertCircle size={18} />
            <span>{error}</span>
          </div>
        )}

          <FormStep id="order" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {/* Order Header Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.75rem' }}>
            <div>
              <label style={labelStyle}>
                Branch <span style={{ color: '#ef4444' }}>*</span>
              </label>
              <select
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                style={inputStyle}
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
              <label style={labelStyle}>
                SOR Number
              </label>
              <input
                type="text"
                value={sorNumber}
                onChange={(e) => setSorNumber(e.target.value)}
                placeholder={suggestedNumber ? `Automatic (${suggestedNumber})` : 'Automatic'}
                style={{ ...inputStyle, fontFamily: 'monospace', fontWeight: 600 }}
              />
            </div>

            <div>
              <label style={labelStyle}>
                Order Date <span style={{ color: '#ef4444' }}>*</span>
              </label>
              <input
                type="date"
                value={orderDate}
                onChange={(e) => setOrderDate(e.target.value)}
                style={inputStyle}
                required
              />
            </div>

            <div>
              <label style={labelStyle}>Target Completion Date</label>
              <input
                type="date"
                value={completionDate}
                onChange={(e) => setCompletionDate(e.target.value)}
                style={inputStyle}
              />
            </div>
          </div>

          {/* Service Provider & Expense Ledger */}
          <div style={sectionBoxStyle}>
            <div style={sectionHeaderStyle}>
              <Building2 size={16} color="#4f46e5" />
              <span>Service Provider & Expense Ledger Routing</span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '0.75rem' }}>
              <div>
                <label style={labelStyle}>
                  Service Provider / Vendor <span style={{ color: '#ef4444' }}>*</span>
                </label>
                <select
                  value={vendor}
                  onChange={(e) => handleVendorChange(e.target.value)}
                  style={inputStyle}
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
                  <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '0.25rem', fontFamily: 'monospace' }}>
                    GSTIN: {vendorDetails.gstin} | State Code: {vendorDetails.stateCode || 'NA'}
                  </div>
                )}
              </div>

              <div>
                <label style={labelStyle}>
                  Expense Head / Ledger <span style={{ color: '#ef4444' }}>*</span>
                </label>
                <select
                  value={expenseLedger}
                  onChange={(e) => setExpenseLedger(e.target.value)}
                  style={inputStyle}
                  required
                >
                  <option value="">Select Expense Account</option>
                  {expenseLedgers.map((l) => (
                    <option key={l._id || l.id} value={l._id || l.id}>
                      {l.name} ({l.group?.name || 'Expense'})
                    </option>
                  ))}
                </select>
                <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '0.25rem' }}>
                  The P&L expense head debited for this service order.
                </div>
              </div>
            </div>
          </div>
          </FormStep>

          <FormStep id="service" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {/* Service Particulars & SAC Code */}
          <div style={sectionBoxStyle}>
            <div style={sectionHeaderStyle}>
              <Layers size={16} color="#0284c7" />
              <span>Service Scope & SAC Code</span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '0.75rem' }}>
              <div>
                <label style={labelStyle}>
                  SAC Code <span style={{ color: '#ef4444' }}>*</span>
                </label>
                <input
                  type="text"
                  data-field="sacCode"
                  value={sacCode}
                  onChange={(e) => setSacCode(e.target.value)}
                  placeholder="e.g. 998311"
                  list="modal-sac-presets-list"
                  style={{ ...inputStyle, fontFamily: 'monospace' }}
                  required
                />
                <datalist id="modal-sac-presets-list">
                  {SAC_PRESETS.map((p) => (
                    <option key={p.code} value={p.code}>
                      {p.code} - {p.label}
                    </option>
                  ))}
                </datalist>
              </div>

              <div>
                <label style={labelStyle}>Scope / Work Description</label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="e.g. Annual software subscription, electrical maintenance, legal advisory"
                  style={inputStyle}
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.75rem' }}>
              <div>
                <label style={labelStyle}>Quantity</label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  style={inputStyle}
                  required
                />
              </div>

              <div>
                <label style={labelStyle}>UOM</label>
                <select
                  value={uom}
                  onChange={(e) => setUom(e.target.value)}
                  style={inputStyle}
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
                <label style={labelStyle}>Rate (₹)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={rate}
                  onChange={(e) => setRate(e.target.value)}
                  style={inputStyle}
                  required
                />
              </div>

              <div>
                <label style={labelStyle}>
                  Taxable Amount (₹) <span style={{ color: '#ef4444' }}>*</span>
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  data-field="taxableAmount"
                  value={taxableAmount}
                  onChange={(e) => setTaxableAmount(parseFloat(e.target.value) || 0)}
                  style={{ ...inputStyle, fontWeight: 700, backgroundColor: '#f1f5f9' }}
                  required
                />
              </div>
            </div>
          </div>

          {/* GST Configuration & RCM */}
          <div style={sectionBoxStyle}>
            <div style={sectionHeaderStyle}>
              <Percent size={16} color="#16a34a" />
              <span>GST Configuration & Reverse Charge (RCM)</span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', alignItems: 'center' }}>
              <div>
                <label style={labelStyle}>GST Rate (%)</label>
                <select
                  value={gstRate}
                  onChange={(e) => setGstRate(parseFloat(e.target.value))}
                  disabled={isGstExempt}
                  style={inputStyle}
                >
                  <option value={0}>0% (Nil / Exempt)</option>
                  <option value={5}>5%</option>
                  <option value={12}>12%</option>
                  <option value={18}>18% (Standard Services)</option>
                  <option value={28}>28%</option>
                </select>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '1.5rem', paddingTop: '1.25rem' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.875rem', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={isGstExempt}
                    onChange={(e) => setIsGstExempt(e.target.checked)}
                  />
                  <span>GST Exempt</span>
                </label>

                <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.875rem', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={isRcm}
                    onChange={(e) => setIsRcm(e.target.checked)}
                  />
                  <span>Reverse Charge (RCM)</span>
                </label>
              </div>
            </div>

            {isGstExempt && (
              <div>
                <label style={labelStyle}>
                  Exemption Reason <span style={{ color: '#ef4444' }}>*</span>
                </label>
                <input
                  type="text"
                  value={gstExemptionReason}
                  onChange={(e) => setGstExemptionReason(e.target.value)}
                  placeholder="e.g. Notification No. 12/2017 - Central Tax (Rate)"
                  style={inputStyle}
                  required={isGstExempt}
                />
              </div>
            )}

            {!isGstExempt && (
              <div
                style={{
                  backgroundColor: '#ffffff',
                  border: '1px solid #cbd5e1',
                  borderRadius: '6px',
                  padding: '0.5rem 0.75rem',
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: '0.8125rem',
                  fontFamily: 'monospace',
                }}
              >
                <div>CGST: <strong>₹{taxSummary.cgstAmount.toFixed(2)}</strong></div>
                <div>SGST: <strong>₹{taxSummary.sgstAmount.toFixed(2)}</strong></div>
                <div>IGST: <strong>₹{taxSummary.igstAmount.toFixed(2)}</strong></div>
                <div style={{ color: '#16a34a' }}>Total GST: <strong>₹{taxSummary.totalGstAmount.toFixed(2)}</strong></div>
                {isRcm && <span style={{ color: '#d97706', fontWeight: 600 }}>RCM Applicable</span>}
              </div>
            )}
          </div>
          </FormStep>

          <FormStep id="allocation" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {/* TDS Configuration */}
          <div style={sectionBoxStyle}>
            <div style={sectionHeaderStyle}>
              <ShieldAlert size={16} color="#9333ea" />
              <span>TDS Deduction Configuration</span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: '0.75rem' }}>
              <div>
                <label style={labelStyle}>TDS Section</label>
                <select
                  value={tdsSection}
                  onChange={(e) => handleTdsSectionChange(e.target.value)}
                  style={inputStyle}
                >
                  {TDS_SECTION_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label style={labelStyle}>TDS Rate (%)</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.01"
                  value={tdsRate}
                  onChange={(e) => setTdsRate(parseFloat(e.target.value) || 0)}
                  disabled={tdsSection === 'None'}
                  style={inputStyle}
                />
              </div>

              <div>
                <label style={labelStyle}>TDS Amount (₹)</label>
                <input
                  type="text"
                  readOnly
                  value={`₹ ${taxSummary.tdsAmount.toFixed(2)}`}
                  style={{ ...inputStyle, fontFamily: 'monospace', fontWeight: 600, color: '#9333ea', backgroundColor: '#f5f3ff' }}
                />
              </div>
            </div>
          </div>

          {/* Cost Centre Allocations */}
          <div style={sectionBoxStyle} data-field="costCentres">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={sectionHeaderStyle}>
                <Calculator size={16} color="#2563eb" />
                <span>Cost Centre Allocations (Optional)</span>
              </div>
              <button
                type="button"
                onClick={handleAddCostCentre}
                className="btn btn-secondary"
                style={{ fontSize: '0.75rem', padding: '0.25rem 0.5rem', display: 'flex', alignItems: 'center', gap: '0.25rem' }}
              >
                <Plus size={14} /> Add Row
              </button>
            </div>

            {costCentreAllocations.length > 0 ? (
              <table className="erp-table" aria-label="Cost Centre Allocations" style={{ fontSize: '0.8125rem', marginTop: '0.25rem' }}>
                <thead>
                  <tr>
                    <th>Category</th>
                    <th>Cost Centre</th>
                    <th>Amount (₹)</th>
                    <th>% Share</th>
                    <th style={{ width: '40px' }}></th>
                  </tr>
                </thead>
                <tbody>
                  {costCentreAllocations.map((alloc, idx) => (
                    <tr key={idx}>
                      <td>
                        <select
                          value={alloc.costCategory || ''}
                          onChange={(e) => handleUpdateCostCentre(idx, 'costCategory', e.target.value)}
                          style={{ width: '100%', padding: '0.25rem', fontSize: '0.8125rem' }}
                        >
                          <option value="">None / Primary</option>
                          {costCategories.map((c) => (
                            <option key={c._id || c.id} value={c._id || c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <select
                          value={alloc.costCentre || ''}
                          onChange={(e) => handleUpdateCostCentre(idx, 'costCentre', e.target.value)}
                          style={{ width: '100%', padding: '0.25rem', fontSize: '0.8125rem' }}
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
                      <td>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={alloc.amount}
                          onChange={(e) => handleUpdateCostCentre(idx, 'amount', e.target.value)}
                          style={{ width: '100%', padding: '0.25rem', fontSize: '0.8125rem', fontFamily: 'monospace' }}
                          required
                        />
                      </td>
                      <td>
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.1"
                          value={alloc.percentage}
                          onChange={(e) => handleUpdateCostCentre(idx, 'percentage', e.target.value)}
                          style={{ width: '80px', padding: '0.25rem', fontSize: '0.8125rem', fontFamily: 'monospace' }}
                        />
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <button
                          type="button"
                          onClick={() => handleRemoveCostCentre(idx)}
                          style={{ border: 'none', background: 'transparent', color: '#ef4444', cursor: 'pointer' }}
                        >
                          <Trash2 size={16} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div style={{ fontSize: '0.75rem', color: '#64748b', fontStyle: 'italic' }}>
                No cost centre allocations specified. Expense will be debited entirely to the expense ledger.
              </div>
            )}
          </div>

          {/* Remarks */}
          <div>
            <label style={labelStyle}>Remarks / Narration</label>
            <textarea
              rows="2"
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="Internal notes or service contract reference details..."
              style={{ ...inputStyle, resize: 'vertical' }}
            />
          </div>
          </FormStep>

          <FormStep id="review" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <FormReview />
          {/* Financial Settlement Live Summary */}
          <div
            style={{
              backgroundColor: '#eff6ff',
              border: '1px solid #bfdbfe',
              borderRadius: '8px',
              padding: '1rem',
            }}
          >
            <div style={{ fontSize: '0.8125rem', fontWeight: 700, color: '#1e40af', marginBottom: '0.5rem', display: 'flex', justifyContent: 'space-between' }}>
              <span>FINANCIAL SETTLEMENT SUMMARY</span>
              <span style={{ fontSize: '0.75rem', fontWeight: 400, color: '#64748b' }}>Automatic Breakdown</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.75rem', fontSize: '0.8125rem' }}>
              <div>
                <div style={{ color: '#64748b', fontSize: '0.75rem' }}>Taxable Amount</div>
                <div style={{ fontSize: '1rem', fontWeight: 700, color: '#1e293b' }}>
                  ₹{taxableAmount.toFixed(2)}
                </div>
              </div>
              <div>
                <div style={{ color: '#64748b', fontSize: '0.75rem' }}>Total GST ({gstRate}%)</div>
                <div style={{ fontSize: '1rem', fontWeight: 700, color: '#16a34a' }}>
                  + ₹{taxSummary.totalGstAmount.toFixed(2)}
                </div>
              </div>
              <div>
                <div style={{ color: '#64748b', fontSize: '0.75rem' }}>TDS Deduction ({tdsRate}%)</div>
                <div style={{ fontSize: '1rem', fontWeight: 700, color: '#9333ea' }}>
                  - ₹{taxSummary.tdsAmount.toFixed(2)}
                </div>
              </div>
              <div>
                <div style={{ color: '#64748b', fontSize: '0.75rem' }}>Net Payable to Vendor</div>
                <div style={{ fontSize: '1.125rem', fontWeight: 800, color: '#2563eb' }}>
                  ₹{taxSummary.netPayableAmount.toFixed(2)}
                </div>
              </div>
            </div>
          </div>
          </FormStep>
        </div>

          {/* Form Actions Footer */}
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <StepperActions disabled={loading}>
              <button type="submit" className="btn btn-primary" disabled={loading}>
                {loading ? 'Saving...' : editingSor ? 'Update Service Order' : 'Create Service Order'}
              </button>
            </StepperActions>
          </div>
      </StepperForm>
    </Modal>
  );
}
