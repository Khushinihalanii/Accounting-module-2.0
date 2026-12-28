import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Modal from '../../components/common/Modal.jsx';
import BillAllocationMethodSelect from '../../components/common/BillAllocationMethodSelect.jsx';
import SearchableSelect from '../../components/common/SearchableSelect.jsx';
import NarrationField from '../../components/common/NarrationField.jsx';
import { receivableInvoicesApi } from '../../api/receivableInvoices.js';
import { listLedgers } from '../../api/ledgers.js';
import { customersApi } from '../../api/customers.js';
import { gstConfigurationsApi } from '../../api/gstConfigurations.js';
import { listBranches } from '../../api/branches.js';
import { outstandingApi } from '../../api/outstanding.js';
import { normalizeIndianState } from '../../utils/gstUtils.js';
import { formatINR } from '../../utils/currency.js';
import { useSyncNotification } from '../../context/NotificationContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import {
  FileText,
  Users,
  Calculator,
  Percent,
  CheckCircle2,
  AlertCircle,
  Plus,
  Trash2,
  ChevronRight,
  ChevronLeft,
  Check,
  Upload,
  Paperclip,
  Lock,
  Unlock,
  ShieldAlert,
  Building2,
  Download,
  Printer,
  Eye,
} from 'lucide-react';
import { todayInput } from '../../utils/localDate.js';
import { BILL_ALLOCATION, billAllocationLabel } from '../../utils/billAllocation.js';

const STEPS = [
  { id: 1, label: 'Customer & Header', icon: Users, subtitle: 'Party, Dates & Supply' },
  { id: 2, label: 'Items & Pricing', icon: Calculator, subtitle: 'Line Items & Charges' },
  { id: 3, label: 'GST & Attachment', icon: Percent, subtitle: 'Tax Rules & Remarks' },
  { id: 4, label: 'Review & Post', icon: CheckCircle2, subtitle: 'Ledger Impact & Confirm' },
];

const UNITS = ['NOS', 'KG', 'TON', 'LTR', 'PCS', 'BOX', 'BAG', 'JOB', 'HRS', 'MONTHS', 'UNITS'];

const createDefaultItem = () => ({
  id: Date.now() + Math.random(),
  itemName: '',
  description: '',
  hsnSacCode: '',
  quantity: 1,
  unit: 'NOS',
  rate: 0,
  discountPercent: 0,
  discountAmount: 0,
  gstRate: 0,
});

function formatDefaultPartyAddress(master, ledger) {
  if (master) {
    const parts = [
      master.address,
      master.addressLine2,
      [master.city, master.state, master.pinCode].filter(Boolean).join(', '),
      master.country && master.country !== 'India' ? master.country : '',
    ].filter((x) => x && String(x).trim());
    if (parts.length > 0) return parts.join(', ');
  }
  const md = ledger?.mailingDetails;
  if (md) {
    const parts = [
      md.address,
      md.addressLine2,
      [md.city, md.state, md.pincode].filter(Boolean).join(', '),
      md.country && md.country !== 'India' ? md.country : '',
    ].filter((x) => x && String(x).trim());
    if (parts.length > 0) return parts.join(', ');
  }
  return '';
}

export default function ReceivableInvoiceModal({
  isOpen,
  onClose,
  companyId,
  selectedCompany,
  selectedBranchId = '',
  editingInvoice = null,
  onSaved,
  onViewPostedInvoice,
}) {
  const isEditing = Boolean(editingInvoice?._id);
  const draftStorageKey = companyId ? `fids_ar_invoice_form_${companyId}` : '';

  const [currentStep, setCurrentStep] = useState(1);
  const [loadingInit, setLoadingInit] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [restoredDraftNotice, setRestoredDraftNotice] = useState(false);

  useSyncNotification(error, 'error', 'Receivable Invoice Validation');

  // Reference Data
  const [branches, setBranches] = useState([]);
  const [ledgers, setLedgers] = useState([]);
  const [customersMaster, setCustomersMaster] = useState([]);
  const [gstConfigs, setGstConfigs] = useState([]);

  // Step 1: Header & Customer
  const [branch, setBranch] = useState(selectedBranchId || '');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [isManualNumber, setIsManualNumber] = useState(false);
  const [invoiceDate, setInvoiceDate] = useState(() => todayInput());
  const [dueDate, setDueDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return d.toISOString().slice(0, 10);
  });
  const [billingType, setBillingType] = useState(BILL_ALLOCATION.AGAINST_BILL);
  const [referenceNumber, setReferenceNumber] = useState('');
  const [customerLedger, setCustomerLedger] = useState('');
  const [supplyTypeOverride, setSupplyTypeOverride] = useState(''); // '' = auto
  const [billingAddress, setBillingAddress] = useState('');
  const [shippingAddress, setShippingAddress] = useState('');
  const [postedResult, setPostedResult] = useState(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfError, setPdfError] = useState('');

  // Step 2: Sales Ledger & Items
  const [salesLedger, setSalesLedger] = useState('');
  const [items, setItems] = useState([createDefaultItem()]);
  const [otherCharges, setOtherCharges] = useState(0);
  const [otherChargesLedger, setOtherChargesLedger] = useState('');
  const [otherChargesDescription, setOtherChargesDescription] = useState('');
  const [roundOff, setRoundOff] = useState(0);

  // Step 3: GST, Narration, Attachment
  const [gstConfiguration, setGstConfiguration] = useState('');
  const [isGstExempt, setIsGstExempt] = useState(false);
  const [narration, setNarration] = useState('');
  const [attachment, setAttachment] = useState(null);

  // Step 4: Credit limit & idempotency
  const [creditLimitInfo, setCreditLimitInfo] = useState(null);
  const [overrideCreditLimit, setOverrideCreditLimit] = useState(false);
  const [overrideReason, setOverrideReason] = useState('');
  const { hasPermission, isSuperAdmin } = useAuth() || {};
  const canOverrideCredit =
    Boolean(isSuperAdmin || hasPermission?.('credit_limits.override')) && creditLimitInfo?.allowCreditOverride !== false;
  const [idempotencyKey, setIdempotencyKey] = useState(() => `inv_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);

  // Derived Customer Ledgers (Debtors)
  const customerLedgerOptions = useMemo(() => {
    const masterByLedger = new Map();
    customersMaster.forEach((c) => {
      const lid = c.linkedLedgerId?._id || c.linkedLedgerId;
      if (lid) masterByLedger.set(lid.toString(), c);
    });

    return ledgers
      .filter((l) => {
        const accType = (l.accountType || '').toLowerCase();
        const gName = (l.group?.name || '').toLowerCase();
        return (
          accType === 'customer' ||
          gName.includes('debtor') ||
          gName.includes('customer') ||
          gName.includes('receivable')
        );
      })
      .map((l) => {
        const cm = masterByLedger.get((l._id || l.id).toString());
        const gstin = cm?.gstin || l.taxDetails?.gstin || '';
        return {
          value: l._id || l.id,
          label: `${l.name}${l.code ? ` (${l.code})` : ''}${gstin ? ` — ${gstin}` : ''}`,
          ledger: l,
          master: cm || null,
        };
      });
  }, [ledgers, customersMaster]);

  // Derived Sales / Income Ledgers
  const salesLedgerOptions = useMemo(() => {
    const filtered = ledgers.filter((l) => {
      const gName = (l.group?.name || '').toLowerCase();
      const gNature = (l.group?.nature || '').toLowerCase();
      return (
        gName.includes('sales') ||
        gName.includes('income') ||
        gName.includes('revenue') ||
        gNature === 'income'
      );
    });
    const source = filtered.length > 0 ? filtered : ledgers;
    return source.map((l) => ({
      value: l._id || l.id,
      label: `${l.name}${l.code ? ` (${l.code})` : ''}${l.group?.name ? ` [${l.group.name}]` : ''}`,
    }));
  }, [ledgers]);

  const selectedCustomerObj = useMemo(() => {
    return customerLedgerOptions.find((o) => o.value === customerLedger) || null;
  }, [customerLedgerOptions, customerLedger]);

  // Auto-detect Intrastate vs Interstate
  const supplyDetails = useMemo(() => {
    const branchObj = branches.find((b) => (b._id || b.id) === branch);
    const originState = branchObj?.state || selectedCompany?.state || '';
    const originGstin = branchObj?.gstin || selectedCompany?.gstNumber || selectedCompany?.gstin || '';
    const originNorm = normalizeIndianState(originState, originGstin);

    const custGstin =
      selectedCustomerObj?.master?.gstin ||
      selectedCustomerObj?.ledger?.taxDetails?.gstin ||
      '';
    const custState =
      selectedCustomerObj?.master?.state ||
      selectedCustomerObj?.ledger?.mailingDetails?.state ||
      '';
    const custNorm = normalizeIndianState(custState, custGstin);

    let autoType = 'Intrastate';
    if (originNorm.code && custNorm.code) {
      autoType = originNorm.code === custNorm.code ? 'Intrastate' : 'Interstate';
    } else if (originNorm.name && custNorm.name) {
      autoType = originNorm.name.toLowerCase() === custNorm.name.toLowerCase() ? 'Intrastate' : 'Interstate';
    }

    const effectiveSupplyType = supplyTypeOverride || autoType;
    return {
      supplyType: effectiveSupplyType,
      placeOfSupplyState: custNorm.name || originNorm.name || '',
      placeOfSupplyCode: custNorm.code || originNorm.code || '',
      custGstin,
    };
  }, [branches, branch, selectedCompany, selectedCustomerObj, supplyTypeOverride]);

  const selectedGstConfig = useMemo(() => {
    return gstConfigs.find((g) => g._id === gstConfiguration) || null;
  }, [gstConfigs, gstConfiguration]);

  // Live Totals Calculation
  const totals = useMemo(() => {
    const supplyType = supplyDetails.supplyType;
    let subtotal = 0;
    let discountTotal = 0;
    let taxableTotal = 0;
    let cgstTotal = 0;
    let sgstTotal = 0;
    let igstTotal = 0;

    const computedItems = items.map((row) => {
      const qty = Math.max(0, Number(row.quantity) || 0);
      const rate = Math.max(0, Number(row.rate) || 0);
      const gross = Math.round(qty * rate * 100) / 100;
      const discPct = Math.max(0, Math.min(100, Number(row.discountPercent) || 0));
      const discAmt =
        discPct > 0
          ? Math.round(((gross * discPct) / 100) * 100) / 100
          : Math.min(gross, Math.max(0, Math.round((Number(row.discountAmount) || 0) * 100) / 100));
      const taxable = Math.max(0, Math.round((gross - discAmt) * 100) / 100);

      let gstRate = 0;
      let cgstRate = 0;
      let sgstRate = 0;
      let igstRate = 0;

      if (!isGstExempt) {
        if (selectedGstConfig) {
          gstRate = Number(selectedGstConfig.gstRate) || 0;
          if (supplyType === 'Intrastate') {
            cgstRate = selectedGstConfig.cgstRate > 0 ? Number(selectedGstConfig.cgstRate) : gstRate / 2;
            sgstRate = selectedGstConfig.sgstRate > 0 ? Number(selectedGstConfig.sgstRate) : gstRate / 2;
          } else {
            igstRate = selectedGstConfig.igstRate > 0 ? Number(selectedGstConfig.igstRate) : gstRate;
          }
        } else if (Number(row.gstRate) > 0) {
          gstRate = Number(row.gstRate);
          if (supplyType === 'Intrastate') {
            cgstRate = gstRate / 2;
            sgstRate = gstRate / 2;
          } else {
            igstRate = gstRate;
          }
        }
      }

      const cgstAmt = supplyType === 'Intrastate' ? Math.round(((taxable * cgstRate) / 100) * 100) / 100 : 0;
      const sgstAmt = supplyType === 'Intrastate' ? Math.round(((taxable * sgstRate) / 100) * 100) / 100 : 0;
      const igstAmt = supplyType === 'Interstate' ? Math.round(((taxable * igstRate) / 100) * 100) / 100 : 0;
      const gstAmt = Math.round((cgstAmt + sgstAmt + igstAmt) * 100) / 100;

      subtotal = Math.round((subtotal + gross) * 100) / 100;
      discountTotal = Math.round((discountTotal + discAmt) * 100) / 100;
      taxableTotal = Math.round((taxableTotal + taxable) * 100) / 100;
      cgstTotal = Math.round((cgstTotal + cgstAmt) * 100) / 100;
      sgstTotal = Math.round((sgstTotal + sgstAmt) * 100) / 100;
      igstTotal = Math.round((igstTotal + igstAmt) * 100) / 100;

      return {
        ...row,
        gross,
        discAmt,
        taxable,
        gstRate,
        cgstAmt,
        sgstAmt,
        igstAmt,
        gstAmt,
        lineTotal: Math.round((taxable + gstAmt) * 100) / 100,
      };
    });

    const gstTotal = Math.round((cgstTotal + sgstTotal + igstTotal) * 100) / 100;
    const oc = Math.max(0, Math.round((Number(otherCharges) || 0) * 100) / 100);
    const ro = Math.round((Number(roundOff) || 0) * 100) / 100;
    const totalAmount = Math.max(0, Math.round((taxableTotal + gstTotal + oc + ro) * 100) / 100);

    return {
      computedItems,
      subtotal,
      discountTotal,
      taxableTotal,
      cgstTotal,
      sgstTotal,
      igstTotal,
      gstTotal,
      otherCharges: oc,
      roundOff: ro,
      totalAmount,
    };
  }, [items, supplyDetails.supplyType, selectedGstConfig, isGstExempt, otherCharges, roundOff]);

  // Load masters when modal opens
  useEffect(() => {
    if (!isOpen || !companyId) return;
    let active = true;

    const loadAll = async () => {
      setLoadingInit(true);
      try {
        const [brRes, ledRes, custRes, gstRes] = await Promise.all([
          listBranches(companyId).catch(() => []),
          listLedgers(companyId, { limit: 1000, isActive: true }).catch(() => []),
          customersApi.list(companyId, { limit: 1000, status: 'Active' }).catch(() => ({ data: { customers: [] } })),
          gstConfigurationsApi.list(companyId, { status: 'Active', limit: 200 }).catch(() => ({ data: [] })),
        ]);
        if (!active) return;

        const brList = Array.isArray(brRes) ? brRes : brRes?.branches || brRes?.data || [];
        setBranches(brList);

        const ledList = Array.isArray(ledRes) ? ledRes : ledRes?.ledgers || ledRes?.data || [];
        setLedgers(ledList);

        const custList = custRes?.data?.customers || custRes?.customers || [];
        setCustomersMaster(custList);

        const gList = gstRes?.data || gstRes?.gstConfigurations || [];
        setGstConfigs(Array.isArray(gList) ? gList : []);

        // Default Sales Ledger if not set
        const defaultSales =
          ledList.find((l) => l.name?.toLowerCase().includes('sales')) ||
          ledList.find((l) => (l.group?.nature || '').toLowerCase() === 'income');

        if (editingInvoice) {
          setPostedResult(null);
          setPdfError('');
          setBranch(editingInvoice.branch?._id || editingInvoice.branch || '');
          setInvoiceNumber(editingInvoice.invoiceNumber || '');
          setInvoiceDate(editingInvoice.invoiceDate ? new Date(editingInvoice.invoiceDate).toISOString().slice(0, 10) : todayInput());
          setDueDate(editingInvoice.dueDate ? new Date(editingInvoice.dueDate).toISOString().slice(0, 10) : todayInput());
          setBillingType(billAllocationLabel(editingInvoice.billingType) || BILL_ALLOCATION.AGAINST_BILL);
          setReferenceNumber(editingInvoice.referenceNumber || '');
          setCustomerLedger(editingInvoice.customerLedger?._id || editingInvoice.customerLedger || '');
          setBillingAddress(editingInvoice.billingAddress || '');
          setShippingAddress(editingInvoice.shippingAddress || '');
          setSalesLedger(editingInvoice.salesLedger?._id || editingInvoice.salesLedger || defaultSales?._id || '');
          setSupplyTypeOverride(editingInvoice.supplyType || '');
          setGstConfiguration(editingInvoice.gstConfiguration?._id || editingInvoice.gstConfiguration || '');
          setIsGstExempt(Boolean(editingInvoice.isGstExempt));
          setOtherCharges(editingInvoice.otherCharges || 0);
          setOtherChargesLedger(editingInvoice.otherChargesLedger?._id || editingInvoice.otherChargesLedger || '');
          setOtherChargesDescription(editingInvoice.otherChargesDescription || '');
          setRoundOff(editingInvoice.roundOff || 0);
          setNarration(editingInvoice.narration || '');
          setAttachment(editingInvoice.attachment || null);
          setItems(
            Array.isArray(editingInvoice.items) && editingInvoice.items.length > 0
              ? editingInvoice.items.map((it, idx) => ({
                  id: it._id || idx + 1,
                  itemName: it.itemName || '',
                  description: it.description || '',
                  hsnSacCode: it.hsnSacCode || '',
                  quantity: it.quantity || 1,
                  unit: it.unit || 'NOS',
                  rate: it.rate || 0,
                  discountPercent: it.discountPercent || 0,
                  discountAmount: it.discountAmount || 0,
                  gstRate: it.gstRate || 0,
                }))
              : [createDefaultItem()]
          );
        } else {
          setPostedResult(null);
          setPdfError('');
          // Check localStorage for unsaved form recovery on refresh
          let restored = false;
          if (draftStorageKey) {
            try {
              const savedRaw = localStorage.getItem(draftStorageKey);
              if (savedRaw) {
                const parsed = JSON.parse(savedRaw);
                if (parsed && (parsed.customerLedger || parsed.items?.some((i) => i.itemName || i.description || Number(i.rate) > 0))) {
                  setBranch(parsed.branch ?? (selectedBranchId || ''));
                  setInvoiceDate(parsed.invoiceDate || todayInput());
                  setDueDate(parsed.dueDate || todayInput());
                  setBillingType(billAllocationLabel(parsed.billingType) || BILL_ALLOCATION.AGAINST_BILL);
                  setReferenceNumber(parsed.referenceNumber || '');
                  setCustomerLedger(parsed.customerLedger || '');
                  setBillingAddress(parsed.billingAddress || '');
                  setShippingAddress(parsed.shippingAddress || '');
                  setSalesLedger(parsed.salesLedger || defaultSales?._id || '');
                  setSupplyTypeOverride(parsed.supplyTypeOverride || '');
                  setGstConfiguration(parsed.gstConfiguration || '');
                  setIsGstExempt(Boolean(parsed.isGstExempt));
                  setItems(parsed.items?.length ? parsed.items : [createDefaultItem()]);
                  setOtherCharges(parsed.otherCharges || 0);
                  setOtherChargesLedger(parsed.otherChargesLedger || '');
                  setOtherChargesDescription(parsed.otherChargesDescription || '');
                  setRoundOff(parsed.roundOff || 0);
                  setNarration(parsed.narration || '');
                  setRestoredDraftNotice(true);
                  restored = true;
                }
              }
            } catch {}
          }

          if (!restored) {
            setBranch(selectedBranchId || brList[0]?._id || '');
            if (defaultSales?._id) setSalesLedger(defaultSales._id);
          }
        }
      } finally {
        if (active) setLoadingInit(false);
      }
    };

    loadAll();
    return () => {
      active = false;
    };
  }, [isOpen, companyId, editingInvoice, selectedBranchId, draftStorageKey]);

  // Fetch auto-generated invoice number for new invoices
  useEffect(() => {
    if (!isOpen || isEditing || isManualNumber || !companyId) return;
    receivableInvoicesApi
      .getNextNumber(companyId, branch, invoiceDate)
      .then((res) => {
        const nextNum = res?.data?.nextNumber || res?.nextNumber;
        if (nextNum) setInvoiceNumber(nextNum);
      })
      .catch(() => {});
  }, [isOpen, isEditing, isManualNumber, companyId, branch, invoiceDate]);

  // Persist unsaved form state safely across browser refreshes
  useEffect(() => {
    if (!isOpen || isEditing || !draftStorageKey) return;
    try {
      const payload = {
        branch,
        invoiceDate,
        dueDate,
        billingType,
        referenceNumber,
        customerLedger,
        billingAddress,
        shippingAddress,
        salesLedger,
        supplyTypeOverride,
        gstConfiguration,
        isGstExempt,
        items,
        otherCharges,
        otherChargesLedger,
        otherChargesDescription,
        roundOff,
        narration,
      };
      localStorage.setItem(draftStorageKey, JSON.stringify(payload));
    } catch {}
  }, [
    isOpen,
    isEditing,
    draftStorageKey,
    branch,
    invoiceDate,
    dueDate,
    billingType,
    referenceNumber,
    customerLedger,
    billingAddress,
    shippingAddress,
    salesLedger,
    supplyTypeOverride,
    gstConfiguration,
    isGstExempt,
    items,
    otherCharges,
    otherChargesLedger,
    otherChargesDescription,
    roundOff,
    narration,
  ]);

  // Auto-adjust dueDate & billing/shipping addresses when customer changes (new invoice)
  const handleCustomerChange = (val) => {
    setCustomerLedger(val);
    setSupplyTypeOverride('');
    const opt = customerLedgerOptions.find((o) => o.value === val);
    if (opt) {
      const addr = formatDefaultPartyAddress(opt.master, opt.ledger);
      if (addr) {
        setBillingAddress(addr);
        setShippingAddress(addr);
      }
      if (!isEditing) {
        const creditDays = opt?.master?.creditPeriod ?? opt?.ledger?.defaultCreditPeriod ?? 30;
        const base = new Date(invoiceDate || Date.now());
        if (!isNaN(base.getTime())) {
          base.setDate(base.getDate() + (Number(creditDays) || 0));
          setDueDate(base.toISOString().slice(0, 10));
        }
      }
    }
  };

  // Check Credit Limit when arriving at Step 4
  useEffect(() => {
    if (!isOpen || currentStep !== 4 || !companyId || !customerLedger || totals.totalAmount <= 0) {
      setCreditLimitInfo(null);
      return;
    }
    outstandingApi
      .checkCreditLimit(companyId, customerLedger, totals.totalAmount, invoiceDate)
      .then((res) => {
        setCreditLimitInfo(res?.data || res || null);
      })
      .catch(() => setCreditLimitInfo(null));
  }, [isOpen, currentStep, companyId, customerLedger, totals.totalAmount, invoiceDate]);

  const clearSavedFormDraft = useCallback(() => {
    if (draftStorageKey) {
      try {
        localStorage.removeItem(draftStorageKey);
      } catch {}
    }
    setRestoredDraftNotice(false);
  }, [draftStorageKey]);

  const handleResetForm = () => {
    clearSavedFormDraft();
    setCurrentStep(1);
    setCustomerLedger('');
    setBillingAddress('');
    setShippingAddress('');
    setReferenceNumber('');
    setItems([createDefaultItem()]);
    setOtherCharges(0);
    setRoundOff(0);
    setGstConfiguration('');
    setIsGstExempt(false);
    setNarration('');
    setAttachment(null);
    setPostedResult(null);
    setPdfError('');
    setError('');
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1.5 * 1024 * 1024) {
      setError('Attachment file size must not exceed 1.5 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setAttachment({
        fileName: file.name,
        mimeType: file.type,
        size: file.size,
        dataUrl: reader.result,
      });
      setError('');
    };
    reader.readAsDataURL(file);
  };

  const validateStep = (step) => {
    setError('');
    if (step === 1) {
      if (!invoiceNumber.trim()) return setError('Invoice number is required.'), false;
      if (!invoiceDate) return setError('Invoice date is required.'), false;
      if (!dueDate) return setError('Due date is required.'), false;
      if (new Date(dueDate) < new Date(invoiceDate)) return setError('Due date cannot be earlier than invoice date.'), false;
      if (!customerLedger) return setError('Please select a Customer / Debtor Ledger.'), false;
    } else if (step === 2) {
      if (!salesLedger) return setError('Please select a Sales / Income Ledger.'), false;
      if (!items.length) return setError('At least one line item is required.'), false;
      for (let i = 0; i < items.length; i++) {
        if (!String(items[i].itemName || '').trim() && !String(items[i].description || '').trim()) {
          return setError(`Line #${i + 1}: Item/Service name or description is required.`), false;
        }
        if (!(Number(items[i].quantity) > 0)) {
          return setError(`Line #${i + 1}: Quantity must be greater than zero.`), false;
        }
        if (Number(items[i].rate) < 0) {
          return setError(`Line #${i + 1}: Rate cannot be negative.`), false;
        }
      }
    }
    return true;
  };

  const handleNext = () => {
    if (validateStep(currentStep)) {
      setCurrentStep((s) => Math.min(4, s + 1));
    }
  };

  const handleSubmit = async (targetStatus = 'posted') => {
    setError('');
    if (!validateStep(1) || !validateStep(2)) return;

    if (targetStatus === 'posted' && totals.totalAmount <= 0) {
      setError('Posted invoice total amount must be greater than zero.');
      return;
    }

    if (targetStatus === 'posted' && creditLimitInfo?.requiresOverride && (!overrideCreditLimit || !overrideReason.trim())) {
      setError(
        canOverrideCredit
          ? 'Credit limit exceeded for this customer. Please check "Authorize Override" and provide a reason.'
          : 'Credit limit exceeded for this customer. You cannot override it; save the invoice as a draft or ask an authorised user.'
      );
      return;
    }

    const payload = {
      branch: branch || null,
      invoiceNumber: invoiceNumber.trim(),
      invoiceDate,
      dueDate,
      billingType,
      referenceNumber: referenceNumber.trim(),
      customerLedger,
      billingAddress: billingAddress.trim(),
      shippingAddress: shippingAddress.trim(),
      salesLedger,
      supplyType: supplyDetails.supplyType,
      placeOfSupplyState: supplyDetails.placeOfSupplyState,
      gstConfiguration: gstConfiguration || null,
      isGstExempt,
      items: items.map((r) => ({
        itemName: String(r.itemName || r.description || '').trim(),
        description: String(r.description || r.itemName || '').trim(),
        hsnSacCode: String(r.hsnSacCode || '').trim(),
        quantity: Number(r.quantity),
        unit: r.unit || 'NOS',
        rate: Number(r.rate),
        discountPercent: Number(r.discountPercent) || 0,
        discountAmount: Number(r.discountAmount) || 0,
        gstRate: isGstExempt ? 0 : (selectedGstConfig ? Number(selectedGstConfig.gstRate) : Number(r.gstRate) || 0),
        gstConfiguration: gstConfiguration || null,
      })),
      otherCharges: Number(otherCharges) || 0,
      otherChargesLedger: otherChargesLedger || null,
      otherChargesDescription: otherChargesDescription.trim(),
      roundOff: Number(roundOff) || 0,
      narration: narration.trim(),
      attachment,
      status: targetStatus,
      idempotencyKey: isEditing ? '' : idempotencyKey,
      overrideCreditLimit,
      overrideReason: overrideReason.trim(),
    };

    try {
      setSubmitting(true);
      let res;
      if (isEditing) {
        res = await receivableInvoicesApi.update(companyId, editingInvoice._id, payload);
      } else {
        res = await receivableInvoicesApi.create(companyId, payload);
      }

      const savedInv = res?.data?.invoice || res?.invoice || res;
      clearSavedFormDraft();
      setIdempotencyKey(`inv_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
      onSaved?.(savedInv);

      if (targetStatus === 'posted' && savedInv?._id) {
        setPostedResult(savedInv);
      } else {
        onClose();
      }
    } catch (err) {
      setError(err?.message || 'Failed to save Receivable Invoice.');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePostedPdfAction = async (mode) => {
    if (!postedResult?._id) return;
    setPdfError('');
    setPdfBusy(true);
    try {
      if (mode === 'preview') {
        await receivableInvoicesApi.previewPdf(companyId, postedResult._id);
      } else if (mode === 'download') {
        await receivableInvoicesApi.downloadPdf(companyId, postedResult._id, postedResult.invoiceNumber);
      } else if (mode === 'print') {
        await receivableInvoicesApi.printPdf(companyId, postedResult._id);
      }
    } catch (err) {
      setPdfError(
        err?.message ||
          'Your invoice was posted safely, but generating the invoice PDF failed. You can retry or download later from Accounts Receivable.'
      );
    } finally {
      setPdfBusy(false);
    }
  };

  const labelStyle = { display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.3rem' };
  const inputStyle = {
    width: '100%',
    padding: '0.48rem 0.7rem',
    borderRadius: '6px',
    border: '1px solid #cbd5e1',
    fontSize: '0.85rem',
    color: '#0f172a',
    backgroundColor: '#ffffff',
    boxSizing: 'border-box',
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
          <FileText size={18} color="#2563eb" />
          <span>{isEditing ? `Edit Draft Invoice (${editingInvoice.invoiceNumber})` : 'New Receivable Invoice (Customer Billing)'}</span>
        </div>
      }
      maxWidth="960px"
    >
      <div style={{ maxHeight: 'calc(90vh - 70px)', overflowY: 'auto', padding: '1.25rem' }}>
        {/* Stepper Header */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, 1fr)',
            gap: '0.5rem',
            marginBottom: '1.15rem',
            backgroundColor: '#f8fafc',
            padding: '0.65rem',
            borderRadius: '8px',
            border: '1px solid #e2e8f0',
          }}
        >
          {STEPS.map((st) => {
            const Icon = st.icon;
            const isActive = currentStep === st.id;
            const isDone = currentStep > st.id;
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => {
                  if (st.id < currentStep || validateStep(currentStep)) setCurrentStep(st.id);
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.55rem',
                  padding: '0.5rem 0.65rem',
                  borderRadius: '6px',
                  border: isActive ? '1px solid #2563eb' : '1px solid transparent',
                  backgroundColor: isActive ? '#eff6ff' : isDone ? '#ecfdf5' : 'transparent',
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
              >
                <div
                  style={{
                    width: '26px',
                    height: '26px',
                    borderRadius: '50%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: isActive ? '#2563eb' : isDone ? '#059669' : '#e2e8f0',
                    color: isActive || isDone ? '#ffffff' : '#64748b',
                    flexShrink: 0,
                    fontSize: '0.75rem',
                    fontWeight: 700,
                  }}
                >
                  {isDone ? <Check size={14} /> : <Icon size={14} />}
                </div>
                <div>
                  <div style={{ fontSize: '0.78rem', fontWeight: 700, color: isActive ? '#1e40af' : '#1e293b' }}>
                    {st.label}
                  </div>
                  <div style={{ fontSize: '0.68rem', color: '#64748b' }}>{st.subtitle}</div>
                </div>
              </button>
            );
          })}
        </div>

        {restoredDraftNotice && !isEditing && (
          <div
            style={{
              padding: '0.55rem 0.85rem',
              backgroundColor: '#eff6ff',
              border: '1px solid #bfdbfe',
              borderRadius: '6px',
              marginBottom: '0.9rem',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontSize: '0.8rem',
              color: '#1e40af',
            }}
          >
            <span>Unsaved invoice draft restored from your previous session.</span>
            <button
              type="button"
              onClick={handleResetForm}
              style={{ background: 'none', border: 'none', color: '#dc2626', fontWeight: 600, cursor: 'pointer', fontSize: '0.78rem' }}
            >
              Discard & Reset
            </button>
          </div>
        )}

        {error && (
          <div
            style={{
              padding: '0.7rem 0.9rem',
              backgroundColor: '#fef2f2',
              border: '1px solid #fecaca',
              borderRadius: '6px',
              color: '#991b1b',
              fontSize: '0.83rem',
              marginBottom: '1rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}

        {loadingInit ? (
          <div style={{ padding: '2.5rem', textAlign: 'center', color: '#64748b' }}>Loading company masters...</div>
        ) : postedResult ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', padding: '0.5rem 0' }}>
            <div style={{ backgroundColor: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: '10px', padding: '1.15rem 1.25rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <CheckCircle2 size={28} color="#059669" />
                <div>
                  <div style={{ fontSize: '1.05rem', fontWeight: 700, color: '#065f46' }}>
                    Invoice {postedResult.invoiceNumber} Posted Successfully
                  </div>
                  <div style={{ fontSize: '0.82rem', color: '#047857', marginTop: '0.15rem' }}>
                    Customer: <strong>{postedResult.customerName}</strong> • Grand Total: <strong>{formatINR(postedResult.totalAmount)}</strong>
                    {postedResult.voucherNumber ? ` • Sales Voucher #${postedResult.voucherNumber}` : ''}
                  </div>
                </div>
              </div>
              <span style={{ padding: '0.25rem 0.7rem', borderRadius: '999px', backgroundColor: '#d1fae5', color: '#065f46', fontSize: '0.75rem', fontWeight: 700 }}>
                POSTED TO LEDGER
              </span>
            </div>

            {pdfError && (
              <div style={{ padding: '0.7rem 0.9rem', backgroundColor: '#fffbeb', border: '1px solid #fde68a', borderRadius: '8px', color: '#92400e', fontSize: '0.82rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <AlertCircle size={16} />
                <span>{pdfError}</span>
              </div>
            )}

            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', paddingTop: '0.5rem', borderTop: '1px solid #e2e8f0' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.55rem' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={pdfBusy}
                  onClick={() => handlePostedPdfAction('preview')}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
                >
                  <Eye size={15} /> Preview PDF
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={pdfBusy}
                  onClick={() => handlePostedPdfAction('download')}
                  style={{ backgroundColor: '#2563eb', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
                >
                  <Download size={15} /> Download PDF
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={pdfBusy}
                  onClick={() => handlePostedPdfAction('print')}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
                >
                  <Printer size={15} /> Print Invoice
                </button>
                {onViewPostedInvoice && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => {
                      const inv = postedResult;
                      setPostedResult(null);
                      onClose();
                      onViewPostedInvoice(inv);
                    }}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
                  >
                    <FileText size={15} /> View Invoice & Voucher Impact
                  </button>
                )}
              </div>

              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setPostedResult(null);
                  onClose();
                }}
                style={{ backgroundColor: '#0f172a', borderColor: '#0f172a' }}
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* STEP 1 */}
            {currentStep === 1 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <div
                  style={{
                    backgroundColor: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    borderRadius: '8px',
                    padding: '0.85rem 1rem',
                    display: 'grid',
                    gridTemplateColumns: 'repeat(3, 1fr)',
                    gap: '0.85rem',
                  }}
                >
                  <div>
                    <label style={labelStyle}>Company</label>
                    <div style={{ ...inputStyle, backgroundColor: '#f1f5f9', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                      <Building2 size={14} color="#475569" />
                      <span>{selectedCompany?.name || 'Active Company'}</span>
                    </div>
                  </div>
                  <div>
                    <label style={labelStyle}>Branch</label>
                    <select value={branch} onChange={(e) => { setBranch(e.target.value); setSupplyTypeOverride(''); }} style={inputStyle}>
                      <option value="">Head Office / Consolidated</option>
                      {branches.map((b) => (
                        <option key={b._id} value={b._id}>
                          {b.name} ({b.code})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label style={labelStyle}>Bill Allocation</label>
                    <BillAllocationMethodSelect value={billingType} onChange={setBillingType} className="" style={inputStyle} />
                    {billingType === BILL_ALLOCATION.ADVANCE && (
                      <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '0.2rem' }}>
                        After posting, set the earlier advance against this invoice in Manual Bill Allocation.
                      </div>
                    )}
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.85rem' }}>
                  <div>
                    <label style={{ ...labelStyle, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span>Invoice Number *</span>
                      {!isEditing && (
                        <button
                          type="button"
                          onClick={() => setIsManualNumber((p) => !p)}
                          style={{ background: 'none', border: 'none', color: '#2563eb', fontSize: '0.72rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}
                        >
                          {isManualNumber ? <Unlock size={11} /> : <Lock size={11} />}
                          {isManualNumber ? 'Auto' : 'Manual'}
                        </button>
                      )}
                    </label>
                    <input
                      type="text"
                      value={invoiceNumber}
                      onChange={(e) => setInvoiceNumber(e.target.value.toUpperCase())}
                      readOnly={!isManualNumber && !isEditing}
                      style={{
                        ...inputStyle,
                        fontFamily: 'monospace',
                        fontWeight: 700,
                        backgroundColor: !isManualNumber && !isEditing ? '#f8fafc' : '#ffffff',
                      }}
                      placeholder="INV-2026-0001"
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Invoice Date *</label>
                    <input type="date" value={invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)} style={inputStyle} />
                  </div>
                  <div>
                    <label style={labelStyle}>Due Date *</label>
                    <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} style={inputStyle} />
                  </div>
                  <div>
                    <label style={labelStyle}>Reference / PO #</label>
                    <input
                      type="text"
                      value={referenceNumber}
                      onChange={(e) => setReferenceNumber(e.target.value)}
                      placeholder="Optional PO / Ref #"
                      style={inputStyle}
                    />
                  </div>
                </div>

                <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '1rem' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '0.85rem' }}>
                    <div>
                      <label style={labelStyle}>Customer / Debtor Ledger *</label>
                      <SearchableSelect
                        value={customerLedger}
                        onChange={handleCustomerChange}
                        options={customerLedgerOptions}
                        placeholder="Select Customer / Sundry Debtor Ledger..."
                        searchPlaceholder="Search customer name, code, GSTIN..."
                      />
                    </div>
                    <div>
                      <label style={labelStyle}>Supply Type (Tax Jurisdiction)</label>
                      <select
                        value={supplyTypeOverride || supplyDetails.supplyType}
                        onChange={(e) => setSupplyTypeOverride(e.target.value)}
                        style={inputStyle}
                      >
                        <option value="Intrastate">Intrastate (CGST + SGST)</option>
                        <option value="Interstate">Interstate (IGST)</option>
                      </select>
                    </div>
                  </div>
                  {selectedCustomerObj && (
                    <div
                      style={{
                        marginTop: '0.75rem',
                        padding: '0.55rem 0.75rem',
                        backgroundColor: '#f8fafc',
                        borderRadius: '6px',
                        fontSize: '0.78rem',
                        color: '#475569',
                        display: 'flex',
                        gap: '1.5rem',
                        flexWrap: 'wrap',
                      }}
                    >
                      <span><strong>GSTIN:</strong> {supplyDetails.custGstin || 'Unregistered'}</span>
                      <span><strong>Place of Supply:</strong> {supplyDetails.placeOfSupplyState || 'Company State'} {supplyDetails.placeOfSupplyCode ? `(${supplyDetails.placeOfSupplyCode})` : ''}</span>
                      <span><strong>Credit Limit:</strong> {selectedCustomerObj.ledger.creditLimit > 0 ? formatINR(selectedCustomerObj.ledger.creditLimit) : 'No Limit'}</span>
                    </div>
                  )}

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem', marginTop: '0.85rem' }}>
                    <div>
                      <label style={labelStyle}>Billing Address</label>
                      <textarea
                        rows={2}
                        value={billingAddress}
                        onChange={(e) => setBillingAddress(e.target.value)}
                        placeholder="Customer billing street, city, state, PIN..."
                        style={{ ...inputStyle, resize: 'vertical', fontFamily: 'inherit' }}
                      />
                    </div>
                    <div>
                      <label style={labelStyle}>Shipping Address (if applicable)</label>
                      <textarea
                        rows={2}
                        value={shippingAddress}
                        onChange={(e) => setShippingAddress(e.target.value)}
                        placeholder="Delivery / consignee address (defaults to billing address)..."
                        style={{ ...inputStyle, resize: 'vertical', fontFamily: 'inherit' }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* STEP 2 */}
            {currentStep === 2 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem' }}>
                  <div>
                    <label style={labelStyle}>Sales / Income Ledger *</label>
                    <SearchableSelect
                      value={salesLedger}
                      onChange={setSalesLedger}
                      options={salesLedgerOptions}
                      placeholder="Select Sales / Income Ledger..."
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>GST Rate Slab (Optional — From Tax Master)</label>
                    <select
                      value={gstConfiguration}
                      onChange={(e) => {
                        setGstConfiguration(e.target.value);
                        if (e.target.value) setIsGstExempt(false);
                      }}
                      style={inputStyle}
                    >
                      <option value="">None / Custom / 0% GST</option>
                      {gstConfigs.map((g) => (
                        <option key={g._id} value={g._id}>
                          {g.taxName} ({g.gstRate}% — {g.taxCode})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                    <span style={{ fontSize: '0.82rem', fontWeight: 700, color: '#1e293b' }}>Invoice Line Items *</span>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => setItems((prev) => [...prev, createDefaultItem()])}
                      style={{ fontSize: '0.78rem', padding: '0.3rem 0.65rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}
                    >
                      <Plus size={14} /> Add Line Item
                    </button>
                  </div>

                  <div style={{ border: '1px solid #e2e8f0', borderRadius: '8px', overflowX: 'auto' }}>
                    <table className="erp-table" style={{ fontSize: '0.78rem', minWidth: '880px' }}>
                      <thead>
                        <tr>
                          <th style={{ width: '18%' }}>Item / Service Name *</th>
                          <th style={{ width: '18%' }}>Description</th>
                          <th style={{ width: '10%' }}>HSN/SAC</th>
                          <th style={{ width: '8%' }}>Qty *</th>
                          <th style={{ width: '9%' }}>Unit</th>
                          <th style={{ width: '10%' }}>Rate (₹) *</th>
                          <th style={{ width: '7%' }}>Disc %</th>
                          <th style={{ width: '10%', textAlign: 'right' }}>Taxable (₹)</th>
                          <th style={{ width: '10%', textAlign: 'right' }}>Total (₹)</th>
                          <th style={{ width: '4%' }}></th>
                        </tr>
                      </thead>
                      <tbody>
                        {items.map((row, idx) => {
                          const comp = totals.computedItems[idx];
                          return (
                            <tr key={row.id}>
                              <td>
                                <input
                                  type="text"
                                  value={row.itemName || ''}
                                  onChange={(e) =>
                                    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, itemName: e.target.value } : it)))
                                  }
                                  placeholder="Item or service title"
                                  style={{ ...inputStyle, padding: '0.32rem 0.5rem', fontSize: '0.78rem' }}
                                />
                              </td>
                              <td>
                                <input
                                  type="text"
                                  value={row.description}
                                  onChange={(e) =>
                                    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, description: e.target.value } : it)))
                                  }
                                  placeholder="Particulars / specs"
                                  style={{ ...inputStyle, padding: '0.32rem 0.5rem', fontSize: '0.78rem' }}
                                />
                              </td>
                              <td>
                                <input
                                  type="text"
                                  value={row.hsnSacCode}
                                  onChange={(e) =>
                                    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, hsnSacCode: e.target.value } : it)))
                                  }
                                  placeholder={selectedGstConfig?.hsnSacCode || 'HSN'}
                                  style={{ ...inputStyle, padding: '0.32rem 0.45rem', fontSize: '0.76rem', fontFamily: 'monospace' }}
                                />
                              </td>
                              <td>
                                <input
                                  type="number"
                                  min="0.01"
                                  step="0.01"
                                  value={row.quantity}
                                  onChange={(e) =>
                                    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, quantity: e.target.value } : it)))
                                  }
                                  style={{ ...inputStyle, padding: '0.32rem 0.45rem', fontSize: '0.78rem' }}
                                />
                              </td>
                              <td>
                                <select
                                  value={row.unit}
                                  onChange={(e) =>
                                    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, unit: e.target.value } : it)))
                                  }
                                  style={{ ...inputStyle, padding: '0.32rem 0.35rem', fontSize: '0.76rem' }}
                                >
                                  {UNITS.map((u) => (
                                    <option key={u} value={u}>{u}</option>
                                  ))}
                                </select>
                              </td>
                              <td>
                                <input
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  value={row.rate}
                                  onChange={(e) =>
                                    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, rate: e.target.value } : it)))
                                  }
                                  style={{ ...inputStyle, padding: '0.32rem 0.45rem', fontSize: '0.78rem', fontFamily: 'monospace' }}
                                />
                              </td>
                              <td>
                                <input
                                  type="number"
                                  min="0"
                                  max="100"
                                  step="0.01"
                                  value={row.discountPercent}
                                  onChange={(e) =>
                                    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, discountPercent: e.target.value } : it)))
                                  }
                                  style={{ ...inputStyle, padding: '0.32rem 0.45rem', fontSize: '0.78rem' }}
                                />
                              </td>
                              <td style={{ textAlign: 'right', fontFamily: 'monospace', fontWeight: 600 }}>
                                {formatINR(comp?.taxable || 0)}
                              </td>
                              <td style={{ textAlign: 'right', fontFamily: 'monospace', fontWeight: 700, color: '#1d4ed8' }}>
                                {formatINR(comp?.lineTotal || 0)}
                                <div style={{ fontSize: '0.68rem', fontWeight: 500, color: '#64748b' }}>
                                  {comp?.gstRate || 0}% GST
                                </div>
                              </td>
                              <td style={{ textAlign: 'center' }}>
                                {items.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                                    style={{ border: 'none', background: 'none', color: '#dc2626', cursor: 'pointer' }}
                                  >
                                    <Trash2 size={15} />
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div
                  style={{
                    backgroundColor: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    borderRadius: '8px',
                    padding: '0.85rem 1rem',
                    display: 'grid',
                    gridTemplateColumns: '1fr 1.2fr 1fr 0.8fr',
                    gap: '0.75rem',
                  }}
                >
                  <div>
                    <label style={labelStyle}>Other Charges (₹)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={otherCharges}
                      onChange={(e) => setOtherCharges(e.target.value)}
                      style={inputStyle}
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Other Charges Ledger</label>
                    <select value={otherChargesLedger} onChange={(e) => setOtherChargesLedger(e.target.value)} style={inputStyle}>
                      <option value="">Same as Sales Ledger</option>
                      {salesLedgerOptions.map((o) => (
                        <option key={o.value} value={o.value}>{o.label}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label style={labelStyle}>Charges Description</label>
                    <input
                      type="text"
                      value={otherChargesDescription}
                      onChange={(e) => setOtherChargesDescription(e.target.value)}
                      placeholder="Freight / Packing"
                      style={inputStyle}
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Round Off (₹)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={roundOff}
                      onChange={(e) => setRoundOff(e.target.value)}
                      style={inputStyle}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* STEP 3 */}
            {currentStep === 3 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <div style={{ backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '1rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                    <span style={{ fontSize: '0.85rem', fontWeight: 700, color: '#1e293b' }}>
                      GST Tax Breakdown ({supplyDetails.supplyType})
                    </span>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.82rem', cursor: 'pointer' }}>
                      <input type="checkbox" checked={isGstExempt} onChange={(e) => setIsGstExempt(e.target.checked)} />
                      <span>Exempt / Zero-Rated Supply (0% GST)</span>
                    </label>
                  </div>

                  {!isGstExempt && gstConfigs.length === 0 && (
                    <div style={{ padding: '0.6rem 0.75rem', backgroundColor: '#fffbeb', border: '1px solid #fde68a', borderRadius: '6px', fontSize: '0.78rem', color: '#92400e', marginBottom: '0.75rem' }}>
                      No active GST Tax Configurations found for this company. You can add slabs under Master Records → Configurations → GST / Tax Configuration, or specify line-level GST % directly.
                    </div>
                  )}

                  {!isGstExempt && !selectedGstConfig && (
                    <div style={{ marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                      <label style={{ fontSize: '0.8rem', fontWeight: 600, color: '#334155' }}>Quick Apply Line GST % (Optional):</label>
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="0.01"
                        value={items[0]?.gstRate || 0}
                        onChange={(e) => {
                          const r = e.target.value;
                          setItems((prev) => prev.map((it) => ({ ...it, gstRate: r })));
                        }}
                        style={{ ...inputStyle, width: '110px' }}
                      />
                    </div>
                  )}

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.75rem', backgroundColor: '#fff', padding: '0.75rem', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                    <div>
                      <div style={{ fontSize: '0.72rem', color: '#64748b' }}>Taxable Value</div>
                      <div style={{ fontSize: '0.95rem', fontWeight: 700, fontFamily: 'monospace' }}>{formatINR(totals.taxableTotal)}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                        CGST + SGST {supplyDetails.supplyType === 'Interstate' ? '(N/A)' : '(Intrastate)'}
                      </div>
                      <div style={{ fontSize: '0.95rem', fontWeight: 700, fontFamily: 'monospace', opacity: supplyDetails.supplyType === 'Interstate' ? 0.45 : 1 }}>
                        {formatINR(totals.cgstTotal)} + {formatINR(totals.sgstTotal)}
                      </div>
                    </div>
                    <div>
                      <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                        IGST {supplyDetails.supplyType === 'Intrastate' ? '(N/A)' : '(Interstate)'}
                      </div>
                      <div style={{ fontSize: '0.95rem', fontWeight: 700, fontFamily: 'monospace', opacity: supplyDetails.supplyType === 'Intrastate' ? 0.45 : 1 }}>
                        {formatINR(totals.igstTotal)}
                      </div>
                    </div>
                    <div>
                      <div style={{ fontSize: '0.72rem', color: '#64748b' }}>Total Invoice Amount</div>
                      <div style={{ fontSize: '1.05rem', fontWeight: 800, color: '#2563eb', fontFamily: 'monospace' }}>{formatINR(totals.totalAmount)}</div>
                    </div>
                  </div>
                </div>

                <NarrationField
                  value={narration}
                  onChange={setNarration}
                  label="Invoice Narration / Terms"
                  placeholder="Being goods/services billed to customer against invoice..."
                  quickTemplates={[
                    'Being goods supplied as per customer purchase order.',
                    'Being service charges billed for the period.',
                  ]}
                />

                <div style={{ backgroundColor: '#f8fafc', border: '1px dashed #cbd5e1', borderRadius: '8px', padding: '0.85rem 1rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.82rem', color: '#334155', fontWeight: 600 }}>
                      <Paperclip size={15} />
                      <span>Supporting Document / PO Attachment (Optional, Max 1.5 MB)</span>
                    </div>
                    <label
                      style={{
                        padding: '0.35rem 0.75rem',
                        borderRadius: '6px',
                        backgroundColor: '#eff6ff',
                        color: '#2563eb',
                        fontSize: '0.78rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.35rem',
                      }}
                    >
                      <Upload size={13} /> {attachment ? 'Replace File' : 'Upload File'}
                      <input type="file" onChange={handleFileChange} style={{ display: 'none' }} accept=".pdf,.png,.jpg,.jpeg,.xlsx,.csv" />
                    </label>
                  </div>
                  {attachment && (
                    <div style={{ marginTop: '0.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.78rem', color: '#059669' }}>
                      <span>Attached: <strong>{attachment.fileName}</strong> ({Math.round((attachment.size || 0) / 1024)} KB)</span>
                      <button type="button" onClick={() => setAttachment(null)} style={{ background: 'none', border: 'none', color: '#dc2626', cursor: 'pointer', fontSize: '0.75rem' }}>
                        Remove
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* STEP 4 */}
            {currentStep === 4 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                {creditLimitInfo?.requiresOverride && (
                  <div style={{ padding: '0.85rem 1rem', backgroundColor: '#fef2f2', border: '1px solid #fecaca', borderRadius: '8px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: 700, color: '#991b1b', fontSize: '0.85rem', marginBottom: '0.35rem' }}>
                      <ShieldAlert size={16} />
                      <span>Customer Credit Limit Exceeded</span>
                    </div>
                    <div style={{ fontSize: '0.78rem', color: '#7f1d1d', marginBottom: '0.5rem' }}>
                      Limit: {formatINR(creditLimitInfo.creditLimit)} | Current: {formatINR(creditLimitInfo.currentOutstanding)} | Projected: {formatINR(creditLimitInfo.projectedOutstanding)}
                    </div>
                    {canOverrideCredit && (
                      <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.8rem', fontWeight: 600, color: '#991b1b', marginBottom: '0.4rem' }}>
                        <input type="checkbox" checked={overrideCreditLimit} onChange={(e) => setOverrideCreditLimit(e.target.checked)} />
                        <span>Authorize Credit Limit Override for this Invoice</span>
                      </label>
                    )}
                    {canOverrideCredit && overrideCreditLimit && (
                      <input
                        type="text"
                        value={overrideReason}
                        onChange={(e) => setOverrideReason(e.target.value)}
                        placeholder="Mandatory approval / override reason..."
                        style={inputStyle}
                      />
                    )}
                  </div>
                )}

                <div style={{ backgroundColor: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '8px', padding: '1rem' }}>
                  <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#1e40af', marginBottom: '0.6rem' }}>
                    INVOICE SUMMARY — {invoiceNumber}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.75rem', fontSize: '0.8rem' }}>
                    <div><span style={{ color: '#64748b' }}>Customer:</span><br /><strong>{selectedCustomerObj?.ledger?.name}</strong></div>
                    <div><span style={{ color: '#64748b' }}>Invoice / Due Date:</span><br /><strong>{invoiceDate} → {dueDate}</strong></div>
                    <div><span style={{ color: '#64748b' }}>Taxable + Other:</span><br /><strong>{formatINR(totals.taxableTotal + totals.otherCharges)}</strong></div>
                    <div><span style={{ color: '#64748b' }}>Grand Total (INR):</span><br /><strong style={{ fontSize: '1.05rem', color: '#1d4ed8' }}>{formatINR(totals.totalAmount)}</strong></div>
                  </div>
                </div>

                <div>
                  <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#1e293b', marginBottom: '0.45rem' }}>
                    Double-Entry Accounting Posting Preview (Balanced)
                  </div>
                  <table className="erp-table" style={{ fontSize: '0.8rem' }}>
                    <thead>
                      <tr>
                        <th>Account Head</th>
                        <th>Dr / Cr</th>
                        <th style={{ textAlign: 'right' }}>Debit (₹)</th>
                        <th style={{ textAlign: 'right' }}>Credit (₹)</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td><strong>{selectedCustomerObj?.ledger?.name || 'Customer Ledger'}</strong></td>
                        <td><span style={{ color: '#2563eb', fontWeight: 700 }}>Dr</span></td>
                        <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{formatINR(totals.totalAmount)}</td>
                        <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>—</td>
                      </tr>
                      <tr>
                        <td>{salesLedgerOptions.find((o) => o.value === salesLedger)?.label || 'Sales Account'}</td>
                        <td><span style={{ color: '#059669', fontWeight: 700 }}>Cr</span></td>
                        <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>—</td>
                        <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{formatINR(totals.taxableTotal)}</td>
                      </tr>
                      {totals.otherCharges > 0 && (
                        <tr>
                          <td>Other Charges Income</td>
                          <td><span style={{ color: '#059669', fontWeight: 700 }}>Cr</span></td>
                          <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>—</td>
                          <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{formatINR(totals.otherCharges)}</td>
                        </tr>
                      )}
                      {totals.cgstTotal > 0 && (
                        <tr>
                          <td>Output CGST</td>
                          <td><span style={{ color: '#059669', fontWeight: 700 }}>Cr</span></td>
                          <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>—</td>
                          <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{formatINR(totals.cgstTotal)}</td>
                        </tr>
                      )}
                      {totals.sgstTotal > 0 && (
                        <tr>
                          <td>Output SGST</td>
                          <td><span style={{ color: '#059669', fontWeight: 700 }}>Cr</span></td>
                          <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>—</td>
                          <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{formatINR(totals.sgstTotal)}</td>
                        </tr>
                      )}
                      {totals.igstTotal > 0 && (
                        <tr>
                          <td>Output IGST</td>
                          <td><span style={{ color: '#059669', fontWeight: 700 }}>Cr</span></td>
                          <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>—</td>
                          <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{formatINR(totals.igstTotal)}</td>
                        </tr>
                      )}
                      {Math.abs(totals.roundOff) >= 0.01 && (
                        <tr>
                          <td>Round-Off Adjustment</td>
                          <td>
                            <span style={{ color: totals.roundOff > 0 ? '#059669' : '#2563eb', fontWeight: 700 }}>
                              {totals.roundOff > 0 ? 'Cr' : 'Dr'}
                            </span>
                          </td>
                          <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>
                            {totals.roundOff < 0 ? formatINR(Math.abs(totals.roundOff)) : '—'}
                          </td>
                          <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>
                            {totals.roundOff > 0 ? formatINR(totals.roundOff) : '—'}
                          </td>
                        </tr>
                      )}
                      <tr style={{ backgroundColor: '#f8fafc', fontWeight: 700 }}>
                        <td colSpan={2}>Total Balanced Impact</td>
                        <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>
                          {formatINR(totals.totalAmount + (totals.roundOff < 0 ? Math.abs(totals.roundOff) : 0))}
                        </td>
                        <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>
                          {formatINR(totals.totalAmount + (totals.roundOff < 0 ? Math.abs(totals.roundOff) : 0))}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Footer Controls */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginTop: '1.25rem',
                paddingTop: '0.9rem',
                borderTop: '1px solid #e2e8f0',
              }}
            >
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                {currentStep > 1 && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setCurrentStep((s) => s - 1)}
                    style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}
                  >
                    <ChevronLeft size={15} /> Previous
                  </button>
                )}
                <button type="button" className="btn btn-secondary" onClick={onClose}>
                  Cancel
                </button>
              </div>

              <div style={{ display: 'flex', gap: '0.6rem' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={submitting}
                  onClick={() => handleSubmit('draft')}
                >
                  Save as Draft
                </button>

                {currentStep < 4 ? (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={handleNext}
                    style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}
                  >
                    Next Step <ChevronRight size={15} />
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={submitting}
                    onClick={() => handleSubmit('posted')}
                    style={{ backgroundColor: '#2563eb', display: 'flex', alignItems: 'center', gap: '0.35rem' }}
                  >
                    <CheckCircle2 size={15} />
                    {submitting ? 'Posting Invoice...' : 'Submit & Post Invoice'}
                  </button>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
