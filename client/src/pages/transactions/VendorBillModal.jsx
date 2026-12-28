import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Modal from '../../components/common/Modal.jsx';
import BillAllocationMethodSelect from '../../components/common/BillAllocationMethodSelect.jsx';
import SearchableSelect from '../../components/common/SearchableSelect.jsx';
import NarrationField from '../../components/common/NarrationField.jsx';
import { vendorBillsApi } from '../../api/vendorBills.js';
import { listLedgers } from '../../api/ledgers.js';
import { vendorsApi } from '../../api/vendors.js';
import { gstConfigurationsApi } from '../../api/gstConfigurations.js';
import { tdsConfigurationsApi } from '../../api/tdsConfigurations.js';
import { listBranches } from '../../api/branches.js';
import { normalizeIndianState } from '../../utils/gstUtils.js';
import { formatINR } from '../../utils/currency.js';
import { useSyncNotification } from '../../context/NotificationContext.jsx';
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
} from 'lucide-react';
import { todayInput } from '../../utils/localDate.js';
import { BILL_ALLOCATION, billAllocationLabel } from '../../utils/billAllocation.js';

const STEPS = [
  { id: 1, label: 'Vendor & Header', icon: Users, subtitle: 'Supplier, Bill # & Dates' },
  { id: 2, label: 'Purchase Items', icon: Calculator, subtitle: 'Line Items & Charges' },
  { id: 3, label: 'GST, TDS & Files', icon: Percent, subtitle: 'Tax, TDS & Attachment' },
  { id: 4, label: 'Review & Post', icon: CheckCircle2, subtitle: 'Ledger Impact & Confirm' },
];

const UNITS = ['NOS', 'KG', 'TON', 'LTR', 'PCS', 'BOX', 'BAG', 'JOB', 'HRS', 'MONTHS', 'UNITS'];

const createDefaultItem = () => ({
  id: Date.now() + Math.random(),
  description: '',
  hsnSacCode: '',
  quantity: 1,
  unit: 'NOS',
  rate: 0,
  discountPercent: 0,
  discountAmount: 0,
  gstRate: 0,
});

export default function VendorBillModal({
  isOpen,
  onClose,
  companyId,
  selectedCompany,
  selectedBranchId = '',
  editingBill = null,
  onSaved,
}) {
  const isEditing = Boolean(editingBill?._id);
  const draftStorageKey = companyId ? `fids_ap_bill_form_${companyId}` : '';

  const [currentStep, setCurrentStep] = useState(1);
  const [loadingInit, setLoadingInit] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [restoredDraftNotice, setRestoredDraftNotice] = useState(false);

  useSyncNotification(error, 'error', 'Vendor Bill Validation');

  // Masters
  const [branches, setBranches] = useState([]);
  const [ledgers, setLedgers] = useState([]);
  const [vendorsMaster, setVendorsMaster] = useState([]);
  const [gstConfigs, setGstConfigs] = useState([]);
  const [tdsRules, setTdsRules] = useState([]);

  // Step 1
  const [branch, setBranch] = useState(selectedBranchId || '');
  const [billNumber, setBillNumber] = useState('');
  const [isManualNumber, setIsManualNumber] = useState(false);
  const [vendorInvoiceNumber, setVendorInvoiceNumber] = useState('');
  const [billDate, setBillDate] = useState(() => todayInput());
  const [dueDate, setDueDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return d.toISOString().slice(0, 10);
  });
  const [billingType, setBillingType] = useState(BILL_ALLOCATION.AGAINST_BILL);
  const [vendorLedger, setVendorLedger] = useState('');
  const [supplyTypeOverride, setSupplyTypeOverride] = useState('');

  // Step 2
  const [purchaseLedger, setPurchaseLedger] = useState('');
  const [items, setItems] = useState([createDefaultItem()]);
  const [otherCharges, setOtherCharges] = useState(0);
  const [otherChargesLedger, setOtherChargesLedger] = useState('');
  const [otherChargesDescription, setOtherChargesDescription] = useState('');
  const [roundOff, setRoundOff] = useState(0);

  // Step 3
  const [gstConfiguration, setGstConfiguration] = useState('');
  const [isGstExempt, setIsGstExempt] = useState(false);
  const [isRcm, setIsRcm] = useState(false);
  const [tdsApplicable, setTdsApplicable] = useState(false);
  const [tdsConfiguration, setTdsConfiguration] = useState('');
  const [tdsPreview, setTdsPreview] = useState(null);
  const [loadingTds, setLoadingTds] = useState(false);
  const [tdsAmountOverride, setTdsAmountOverride] = useState('');
  const [narration, setNarration] = useState('');
  const [attachment, setAttachment] = useState(null);

  const [idempotencyKey, setIdempotencyKey] = useState(() => `bill_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);

  // Vendor / Creditor Ledger Options
  const vendorLedgerOptions = useMemo(() => {
    const masterByLedger = new Map();
    vendorsMaster.forEach((v) => {
      const lid = v.linkedLedgerId?._id || v.linkedLedgerId;
      if (lid) masterByLedger.set(lid.toString(), v);
    });

    return ledgers
      .filter((l) => {
        const accType = (l.accountType || '').toLowerCase();
        const gName = (l.group?.name || '').toLowerCase();
        return (
          accType === 'vendor' ||
          gName.includes('creditor') ||
          gName.includes('vendor') ||
          gName.includes('payable') ||
          gName.includes('supplier')
        );
      })
      .map((l) => {
        const vm = masterByLedger.get((l._id || l.id).toString());
        const gstin = vm?.gstin || l.taxDetails?.gstin || '';
        return {
          value: l._id || l.id,
          label: `${l.name}${l.code ? ` (${l.code})` : ''}${gstin ? ` — ${gstin}` : ''}`,
          ledger: l,
          master: vm || null,
        };
      });
  }, [ledgers, vendorsMaster]);

  // Purchase / Expense Ledger Options
  const purchaseLedgerOptions = useMemo(() => {
    const filtered = ledgers.filter((l) => {
      const gName = (l.group?.name || '').toLowerCase();
      const gNature = (l.group?.nature || '').toLowerCase();
      return (
        gName.includes('purchase') ||
        gName.includes('expense') ||
        gNature === 'expenses'
      );
    });
    const source = filtered.length > 0 ? filtered : ledgers;
    return source.map((l) => ({
      value: l._id || l.id,
      label: `${l.name}${l.code ? ` (${l.code})` : ''}${l.group?.name ? ` [${l.group.name}]` : ''}`,
    }));
  }, [ledgers]);

  const selectedVendorObj = useMemo(() => {
    return vendorLedgerOptions.find((o) => o.value === vendorLedger) || null;
  }, [vendorLedgerOptions, vendorLedger]);

  // Auto-detect Intrastate vs Interstate
  const supplyDetails = useMemo(() => {
    const branchObj = branches.find((b) => (b._id || b.id) === branch);
    const originState = branchObj?.state || selectedCompany?.state || '';
    const originGstin = branchObj?.gstin || selectedCompany?.gstNumber || selectedCompany?.gstin || '';
    const originNorm = normalizeIndianState(originState, originGstin);

    const vendGstin =
      selectedVendorObj?.master?.gstin ||
      selectedVendorObj?.ledger?.taxDetails?.gstin ||
      '';
    const vendPan =
      selectedVendorObj?.master?.pan ||
      selectedVendorObj?.ledger?.taxDetails?.panNumber ||
      '';
    const vendState =
      selectedVendorObj?.master?.state ||
      selectedVendorObj?.ledger?.mailingDetails?.state ||
      '';
    const vendNorm = normalizeIndianState(vendState, vendGstin);

    let autoType = 'Intrastate';
    if (originNorm.code && vendNorm.code) {
      autoType = originNorm.code === vendNorm.code ? 'Intrastate' : 'Interstate';
    } else if (originNorm.name && vendNorm.name) {
      autoType = originNorm.name.toLowerCase() === vendNorm.name.toLowerCase() ? 'Intrastate' : 'Interstate';
    }

    return {
      supplyType: supplyTypeOverride || autoType,
      placeOfSupplyState: vendNorm.name || originNorm.name || '',
      placeOfSupplyCode: vendNorm.code || originNorm.code || '',
      vendGstin,
      vendPan,
    };
  }, [branches, branch, selectedCompany, selectedVendorObj, supplyTypeOverride]);

  const selectedGstConfig = useMemo(() => {
    return gstConfigs.find((g) => g._id === gstConfiguration) || null;
  }, [gstConfigs, gstConfiguration]);

  const selectedTdsRule = useMemo(() => {
    return tdsRules.find((r) => r._id === tdsConfiguration) || null;
  }, [tdsRules, tdsConfiguration]);

  const validTdsRules = useMemo(
    () =>
      tdsRules.filter(
        (r) =>
          (!r.effectiveFrom || String(r.effectiveFrom).slice(0, 10) <= billDate) &&
          (!r.effectiveTo || String(r.effectiveTo).slice(0, 10) >= billDate)
      ),
    [tdsRules, billDate]
  );
  const isSelectedTdsRuleInvalid = Boolean(selectedTdsRule) && !validTdsRules.includes(selectedTdsRule);

  // Live Line Item + GST Totals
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
    const vendorGrossPayable = isRcm
      ? Math.max(0, Math.round((taxableTotal + oc + ro) * 100) / 100)
      : totalAmount;

    const effectiveTdsAmount = !tdsApplicable
      ? 0
      : tdsAmountOverride !== '' && tdsPreview?.details?.allowManualOverride !== false
      ? Math.max(0, Math.round((Number(tdsAmountOverride) || 0) * 100) / 100)
      : Number(tdsPreview?.tdsAmount || 0);

    const netPayableAmount = Math.max(0, Math.round((vendorGrossPayable - effectiveTdsAmount) * 100) / 100);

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
      vendorGrossPayable,
      effectiveTdsAmount,
      netPayableAmount,
    };
  }, [
    items,
    supplyDetails.supplyType,
    selectedGstConfig,
    isGstExempt,
    otherCharges,
    roundOff,
    isRcm,
    tdsApplicable,
    tdsAmountOverride,
    tdsPreview,
  ]);

  // Load masters when modal opens
  useEffect(() => {
    if (!isOpen || !companyId) return;
    let active = true;

    const loadAll = async () => {
      setLoadingInit(true);
      try {
        const [brRes, ledRes, vendRes, gstRes, tdsRes] = await Promise.all([
          listBranches(companyId).catch(() => []),
          listLedgers(companyId, { limit: 1000, isActive: true }).catch(() => []),
          vendorsApi.list(companyId, { limit: 1000, status: 'Active' }).catch(() => ({ data: { vendors: [] } })),
          gstConfigurationsApi.list(companyId, { status: 'Active', limit: 200 }).catch(() => ({ data: [] })),
          tdsConfigurationsApi.listRules(companyId, { status: 'active', limit: 100 }).catch(() => ({ data: { rules: [] } })),
        ]);
        if (!active) return;

        const brList = Array.isArray(brRes) ? brRes : brRes?.branches || brRes?.data || [];
        setBranches(brList);

        const ledList = Array.isArray(ledRes) ? ledRes : ledRes?.ledgers || ledRes?.data || [];
        setLedgers(ledList);

        const vendList = vendRes?.data?.vendors || vendRes?.vendors || [];
        setVendorsMaster(vendList);

        const gList = gstRes?.data || gstRes?.gstConfigurations || [];
        setGstConfigs(Array.isArray(gList) ? gList : []);

        const tList = tdsRes?.data?.rules || tdsRes?.rules || [];
        setTdsRules(Array.isArray(tList) ? tList : []);

        const defaultPurchase =
          ledList.find((l) => l.name?.toLowerCase().includes('purchase')) ||
          ledList.find((l) => (l.group?.nature || '').toLowerCase() === 'expenses');

        if (editingBill) {
          setBranch(editingBill.branch?._id || editingBill.branch || '');
          setBillNumber(editingBill.billNumber || '');
          setVendorInvoiceNumber(editingBill.vendorInvoiceNumber || '');
          setBillDate(editingBill.billDate ? new Date(editingBill.billDate).toISOString().slice(0, 10) : todayInput());
          setDueDate(editingBill.dueDate ? new Date(editingBill.dueDate).toISOString().slice(0, 10) : todayInput());
          setBillingType(billAllocationLabel(editingBill.billingType) || BILL_ALLOCATION.AGAINST_BILL);
          setVendorLedger(editingBill.vendorLedger?._id || editingBill.vendorLedger || '');
          setPurchaseLedger(editingBill.purchaseLedger?._id || editingBill.purchaseLedger || defaultPurchase?._id || '');
          setSupplyTypeOverride(editingBill.supplyType || '');
          setGstConfiguration(editingBill.gstConfiguration?._id || editingBill.gstConfiguration || '');
          setIsGstExempt(Boolean(editingBill.isGstExempt));
          setIsRcm(Boolean(editingBill.isRcm));
          setTdsApplicable(Boolean(editingBill.tdsApplicable));
          setTdsConfiguration(editingBill.tdsConfiguration?._id || editingBill.tdsConfiguration || '');
          setTdsAmountOverride(editingBill.tdsAmountOverride ?? '');
          setOtherCharges(editingBill.otherCharges || 0);
          setOtherChargesLedger(editingBill.otherChargesLedger?._id || editingBill.otherChargesLedger || '');
          setOtherChargesDescription(editingBill.otherChargesDescription || '');
          setRoundOff(editingBill.roundOff || 0);
          setNarration(editingBill.narration || '');
          setAttachment(editingBill.attachment || null);
          setItems(
            Array.isArray(editingBill.items) && editingBill.items.length > 0
              ? editingBill.items.map((it, idx) => ({
                  id: it._id || idx + 1,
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
          let restored = false;
          if (draftStorageKey) {
            try {
              const savedRaw = localStorage.getItem(draftStorageKey);
              if (savedRaw) {
                const parsed = JSON.parse(savedRaw);
                if (parsed && (parsed.vendorLedger || parsed.items?.some((i) => i.description || Number(i.rate) > 0))) {
                  setBranch(parsed.branch ?? (selectedBranchId || ''));
                  setVendorInvoiceNumber(parsed.vendorInvoiceNumber || '');
                  setBillDate(parsed.billDate || todayInput());
                  setDueDate(parsed.dueDate || todayInput());
                  setBillingType(billAllocationLabel(parsed.billingType) || BILL_ALLOCATION.AGAINST_BILL);
                  setVendorLedger(parsed.vendorLedger || '');
                  setPurchaseLedger(parsed.purchaseLedger || defaultPurchase?._id || '');
                  setSupplyTypeOverride(parsed.supplyTypeOverride || '');
                  setGstConfiguration(parsed.gstConfiguration || '');
                  setIsGstExempt(Boolean(parsed.isGstExempt));
                  setIsRcm(Boolean(parsed.isRcm));
                  setTdsApplicable(Boolean(parsed.tdsApplicable));
                  setTdsConfiguration(parsed.tdsConfiguration || '');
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
            if (defaultPurchase?._id) setPurchaseLedger(defaultPurchase._id);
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
  }, [isOpen, companyId, editingBill, selectedBranchId, draftStorageKey]);

  // Fetch auto-generated Bill Number
  useEffect(() => {
    if (!isOpen || isEditing || isManualNumber || !companyId) return;
    vendorBillsApi
      .getNextNumber(companyId, branch, billDate)
      .then((res) => {
        const nextNum = res?.data?.nextNumber || res?.nextNumber;
        if (nextNum) setBillNumber(nextNum);
      })
      .catch(() => {});
  }, [isOpen, isEditing, isManualNumber, companyId, branch, billDate]);

  // Live server-side TDS Preview from TdsConfiguration + FY Cumulative engine
  useEffect(() => {
    if (!isOpen || !companyId || !tdsApplicable || !tdsConfiguration) {
      setTdsPreview(null);
      return;
    }

    let cancelled = false;
    setLoadingTds(true);
    vendorBillsApi
      .previewTds(companyId, {
        vendorLedger,
        tdsConfiguration,
        billDate,
        taxableAmount: totals.taxableTotal + totals.otherCharges,
        gstAmount: totals.gstTotal,
        isRcm,
        excludeBillId: editingBill?._id || null,
      })
      .then((res) => {
        if (!cancelled) setTdsPreview(res?.data || res || null);
      })
      .catch(() => {
        if (!cancelled) setTdsPreview(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingTds(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    isOpen,
    companyId,
    tdsApplicable,
    tdsConfiguration,
    vendorLedger,
    billDate,
    totals.taxableTotal,
    totals.otherCharges,
    totals.gstTotal,
    isRcm,
    editingBill,
  ]);

  // Save unsaved form draft across refreshes
  useEffect(() => {
    if (!isOpen || isEditing || !draftStorageKey) return;
    try {
      localStorage.setItem(
        draftStorageKey,
        JSON.stringify({
          branch,
          vendorInvoiceNumber,
          billDate,
          dueDate,
          billingType,
          vendorLedger,
          purchaseLedger,
          supplyTypeOverride,
          gstConfiguration,
          isGstExempt,
          isRcm,
          tdsApplicable,
          tdsConfiguration,
          items,
          otherCharges,
          otherChargesLedger,
          otherChargesDescription,
          roundOff,
          narration,
        })
      );
    } catch {}
  }, [
    isOpen,
    isEditing,
    draftStorageKey,
    branch,
    vendorInvoiceNumber,
    billDate,
    dueDate,
    billingType,
    vendorLedger,
    purchaseLedger,
    supplyTypeOverride,
    gstConfiguration,
    isGstExempt,
    isRcm,
    tdsApplicable,
    tdsConfiguration,
    items,
    otherCharges,
    otherChargesLedger,
    otherChargesDescription,
    roundOff,
    narration,
  ]);

  const handleVendorChange = (val) => {
    setVendorLedger(val);
    setSupplyTypeOverride('');
    if (!isEditing) {
      const opt = vendorLedgerOptions.find((o) => o.value === val);
      const creditDays = opt?.master?.creditPeriod ?? opt?.ledger?.defaultCreditPeriod ?? 30;
      const base = new Date(billDate || Date.now());
      if (!isNaN(base.getTime())) {
        base.setDate(base.getDate() + (Number(creditDays) || 0));
        setDueDate(base.toISOString().slice(0, 10));
      }

      // Auto-select TDS rule if vendor master or ledger has TDS configured
      const hasTds = opt?.master?.tdsApplicable || opt?.ledger?.taxDetails?.isTdsApplicable;
      const sec = opt?.master?.tdsSection || opt?.ledger?.taxDetails?.tdsSection || '';
      if (hasTds && validTdsRules.length > 0) {
        setTdsApplicable(true);
        const matchingRule =
          (sec && validTdsRules.find((r) => (r.tdsNature || '').toLowerCase() === sec.toLowerCase())) ||
          validTdsRules[0];
        if (matchingRule) setTdsConfiguration(matchingRule._id);
      }
    }
  };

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
    setVendorLedger('');
    setVendorInvoiceNumber('');
    setItems([createDefaultItem()]);
    setOtherCharges(0);
    setRoundOff(0);
    setGstConfiguration('');
    setIsGstExempt(false);
    setIsRcm(false);
    setTdsApplicable(false);
    setTdsConfiguration('');
    setTdsAmountOverride('');
    setNarration('');
    setAttachment(null);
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
      if (!billNumber.trim()) return setError('Bill number is required.'), false;
      if (!billDate) return setError('Bill date is required.'), false;
      if (!dueDate) return setError('Due date is required.'), false;
      if (new Date(dueDate) < new Date(billDate)) return setError('Due date cannot be earlier than bill date.'), false;
      if (!vendorLedger) return setError('Please select a Vendor / Creditor Ledger.'), false;
    } else if (step === 2) {
      if (!purchaseLedger) return setError('Please select a Purchase / Expense Ledger.'), false;
      if (!items.length) return setError('At least one line item is required.'), false;
      for (let i = 0; i < items.length; i++) {
        if (!String(items[i].description || '').trim()) {
          return setError(`Line #${i + 1}: Item/Service description is required.`), false;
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
      setError('Posted vendor bill amount must be greater than zero.');
      return;
    }

    if (tdsApplicable && !tdsConfiguration) {
      setError('Please select a TDS Configuration rule or uncheck TDS Applicable.');
      return;
    }

    const payload = {
      branch: branch || null,
      billNumber: billNumber.trim(),
      vendorInvoiceNumber: vendorInvoiceNumber.trim(),
      billDate,
      dueDate,
      billingType,
      vendorLedger,
      purchaseLedger,
      supplyType: supplyDetails.supplyType,
      placeOfSupplyState: supplyDetails.placeOfSupplyState,
      gstConfiguration: gstConfiguration || null,
      isGstExempt,
      isRcm,
      tdsApplicable,
      tdsConfiguration: tdsApplicable ? tdsConfiguration : null,
      tdsAmountOverride: tdsApplicable && tdsAmountOverride !== '' ? Number(tdsAmountOverride) : null,
      items: items.map((r) => ({
        description: r.description.trim(),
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
    };

    try {
      setSubmitting(true);
      let res;
      if (isEditing) {
        res = await vendorBillsApi.update(companyId, editingBill._id, payload);
      } else {
        res = await vendorBillsApi.create(companyId, payload);
      }

      clearSavedFormDraft();
      setIdempotencyKey(`bill_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
      onSaved?.(res?.data?.bill || res?.bill || res);
      onClose();
    } catch (err) {
      setError(err?.message || 'Failed to save Vendor Bill.');
    } finally {
      setSubmitting(false);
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
          <FileText size={18} color="#dc2626" />
          <span>{isEditing ? `Edit Draft Vendor Bill (${editingBill.billNumber})` : 'New Vendor Bill (Supplier Purchase / Expense)'}</span>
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
                  border: isActive ? '1px solid #dc2626' : '1px solid transparent',
                  backgroundColor: isActive ? '#fef2f2' : isDone ? '#ecfdf5' : 'transparent',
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
                    backgroundColor: isActive ? '#dc2626' : isDone ? '#059669' : '#e2e8f0',
                    color: isActive || isDone ? '#ffffff' : '#64748b',
                    flexShrink: 0,
                    fontSize: '0.75rem',
                    fontWeight: 700,
                  }}
                >
                  {isDone ? <Check size={14} /> : <Icon size={14} />}
                </div>
                <div>
                  <div style={{ fontSize: '0.78rem', fontWeight: 700, color: isActive ? '#991b1b' : '#1e293b' }}>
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
              backgroundColor: '#fff7ed',
              border: '1px solid #fed7aa',
              borderRadius: '6px',
              marginBottom: '0.9rem',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontSize: '0.8rem',
              color: '#9a3412',
            }}
          >
            <span>Unsaved vendor bill draft restored from your previous session.</span>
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
          <div style={{ padding: '2.5rem', textAlign: 'center', color: '#64748b' }}>Loading vendor & tax masters...</div>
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
                        After posting, set the earlier advance against this bill in Manual Bill Allocation.
                      </div>
                    )}
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.85rem' }}>
                  <div>
                    <label style={{ ...labelStyle, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span>Internal Bill Number *</span>
                      {!isEditing && (
                        <button
                          type="button"
                          onClick={() => setIsManualNumber((p) => !p)}
                          style={{ background: 'none', border: 'none', color: '#dc2626', fontSize: '0.72rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}
                        >
                          {isManualNumber ? <Unlock size={11} /> : <Lock size={11} />}
                          {isManualNumber ? 'Auto' : 'Manual'}
                        </button>
                      )}
                    </label>
                    <input
                      type="text"
                      value={billNumber}
                      onChange={(e) => setBillNumber(e.target.value.toUpperCase())}
                      readOnly={!isManualNumber && !isEditing}
                      style={{
                        ...inputStyle,
                        fontFamily: 'monospace',
                        fontWeight: 700,
                        backgroundColor: !isManualNumber && !isEditing ? '#f8fafc' : '#ffffff',
                      }}
                      placeholder="BILL-2026-0001"
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Vendor Invoice Number</label>
                    <input
                      type="text"
                      value={vendorInvoiceNumber}
                      onChange={(e) => setVendorInvoiceNumber(e.target.value)}
                      placeholder="Supplier's Inv #"
                      style={inputStyle}
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Bill Date *</label>
                    <input type="date" value={billDate} onChange={(e) => setBillDate(e.target.value)} style={inputStyle} />
                  </div>
                  <div>
                    <label style={labelStyle}>Due Date *</label>
                    <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} style={inputStyle} />
                  </div>
                </div>

                <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '1rem' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '0.85rem' }}>
                    <div>
                      <label style={labelStyle}>Vendor / Creditor Ledger *</label>
                      <SearchableSelect
                        value={vendorLedger}
                        onChange={handleVendorChange}
                        options={vendorLedgerOptions}
                        placeholder="Select Vendor / Sundry Creditor Ledger..."
                        searchPlaceholder="Search vendor name, code, GSTIN..."
                      />
                    </div>
                    <div>
                      <label style={labelStyle}>Supply Type (Tax Jurisdiction)</label>
                      <select
                        value={supplyTypeOverride || supplyDetails.supplyType}
                        onChange={(e) => setSupplyTypeOverride(e.target.value)}
                        style={inputStyle}
                      >
                        <option value="Intrastate">Intrastate (Input CGST + SGST)</option>
                        <option value="Interstate">Interstate (Input IGST)</option>
                      </select>
                    </div>
                  </div>

                  {selectedVendorObj && (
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
                      <span><strong>GSTIN:</strong> {supplyDetails.vendGstin || 'Unregistered'}</span>
                      <span><strong>PAN:</strong> {supplyDetails.vendPan || 'Not Available (Higher TDS 206AA may apply)'}</span>
                      <span><strong>State:</strong> {supplyDetails.placeOfSupplyState || 'Company State'}</span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* STEP 2 */}
            {currentStep === 2 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem' }}>
                  <div>
                    <label style={labelStyle}>Purchase / Expense Ledger *</label>
                    <SearchableSelect
                      value={purchaseLedger}
                      onChange={setPurchaseLedger}
                      options={purchaseLedgerOptions}
                      placeholder="Select Purchase / Expense Ledger..."
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>GST Tax Configuration (From Tax Master)</label>
                    <select
                      value={gstConfiguration}
                      onChange={(e) => {
                        setGstConfiguration(e.target.value);
                        if (e.target.value) {
                          setIsGstExempt(false);
                          const cfg = gstConfigs.find((g) => g._id === e.target.value);
                          if (cfg?.isRcmApplicable) setIsRcm(true);
                        }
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
                    <span style={{ fontSize: '0.82rem', fontWeight: 700, color: '#1e293b' }}>Vendor Bill Line Items *</span>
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
                    <table className="erp-table" style={{ fontSize: '0.8rem', minWidth: '760px' }}>
                      <thead>
                        <tr>
                          <th style={{ width: '28%' }}>Item / Service Description *</th>
                          <th style={{ width: '11%' }}>HSN/SAC</th>
                          <th style={{ width: '9%' }}>Qty *</th>
                          <th style={{ width: '10%' }}>Unit</th>
                          <th style={{ width: '12%' }}>Rate (₹) *</th>
                          <th style={{ width: '9%' }}>Disc %</th>
                          <th style={{ width: '14%', textAlign: 'right' }}>Taxable (₹)</th>
                          <th style={{ width: '7%' }}></th>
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
                                  value={row.description}
                                  onChange={(e) =>
                                    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, description: e.target.value } : it)))
                                  }
                                  placeholder="Raw materials, feed, or services"
                                  style={{ ...inputStyle, padding: '0.32rem 0.5rem', fontSize: '0.8rem' }}
                                />
                              </td>
                              <td>
                                <input
                                  type="text"
                                  value={row.hsnSacCode}
                                  onChange={(e) =>
                                    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, hsnSacCode: e.target.value } : it)))
                                  }
                                  placeholder={selectedGstConfig?.hsnSacCode || 'HSN/SAC'}
                                  style={{ ...inputStyle, padding: '0.32rem 0.45rem', fontSize: '0.78rem', fontFamily: 'monospace' }}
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
                                  style={{ ...inputStyle, padding: '0.32rem 0.45rem', fontSize: '0.8rem' }}
                                />
                              </td>
                              <td>
                                <select
                                  value={row.unit}
                                  onChange={(e) =>
                                    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, unit: e.target.value } : it)))
                                  }
                                  style={{ ...inputStyle, padding: '0.32rem 0.35rem', fontSize: '0.78rem' }}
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
                                  style={{ ...inputStyle, padding: '0.32rem 0.45rem', fontSize: '0.8rem', fontFamily: 'monospace' }}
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
                                  style={{ ...inputStyle, padding: '0.32rem 0.45rem', fontSize: '0.8rem' }}
                                />
                              </td>
                              <td style={{ textAlign: 'right', fontFamily: 'monospace', fontWeight: 700 }}>
                                {formatINR(comp?.taxable || 0)}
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
                    <input type="number" min="0" step="0.01" value={otherCharges} onChange={(e) => setOtherCharges(e.target.value)} style={inputStyle} />
                  </div>
                  <div>
                    <label style={labelStyle}>Other Charges Ledger</label>
                    <select value={otherChargesLedger} onChange={(e) => setOtherChargesLedger(e.target.value)} style={inputStyle}>
                      <option value="">Same as Purchase Ledger</option>
                      {purchaseLedgerOptions.map((o) => (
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
                      placeholder="Transport / Loading"
                      style={inputStyle}
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Round Off (₹)</label>
                    <input type="number" step="0.01" value={roundOff} onChange={(e) => setRoundOff(e.target.value)} style={inputStyle} />
                  </div>
                </div>
              </div>
            )}

            {/* STEP 3 */}
            {currentStep === 3 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                {/* GST Section */}
                <div style={{ backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '1rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                    <span style={{ fontSize: '0.85rem', fontWeight: 700, color: '#1e293b' }}>
                      Input GST & Reverse Charge ({supplyDetails.supplyType})
                    </span>
                    <div style={{ display: 'flex', gap: '1rem', fontSize: '0.82rem' }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', cursor: 'pointer' }}>
                        <input type="checkbox" checked={isGstExempt} onChange={(e) => setIsGstExempt(e.target.checked)} />
                        <span>Exempt / 0% GST</span>
                      </label>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', cursor: 'pointer' }}>
                        <input type="checkbox" checked={isRcm} onChange={(e) => setIsRcm(e.target.checked)} />
                        <span>Reverse Charge (RCM)</span>
                      </label>
                    </div>
                  </div>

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
                      <div style={{ fontSize: '0.72rem', color: '#64748b' }}>CGST + SGST</div>
                      <div style={{ fontSize: '0.95rem', fontWeight: 700, fontFamily: 'monospace' }}>
                        {formatINR(totals.cgstTotal)} + {formatINR(totals.sgstTotal)}
                      </div>
                    </div>
                    <div>
                      <div style={{ fontSize: '0.72rem', color: '#64748b' }}>IGST</div>
                      <div style={{ fontSize: '0.95rem', fontWeight: 700, fontFamily: 'monospace' }}>{formatINR(totals.igstTotal)}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: '0.72rem', color: '#64748b' }}>Total Bill Amount</div>
                      <div style={{ fontSize: '1rem', fontWeight: 800, color: '#0f172a', fontFamily: 'monospace' }}>{formatINR(totals.totalAmount)}</div>
                    </div>
                  </div>
                </div>

                {/* TDS Configuration Section */}
                <div style={{ backgroundColor: '#faf5ff', border: '1px solid #e9d5ff', borderRadius: '8px', padding: '1rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.85rem', fontWeight: 700, color: '#6b21a8' }}>
                      <ShieldAlert size={16} />
                      <span>TDS Deduction (From TDS Configuration Master)</span>
                    </div>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.82rem', fontWeight: 600, color: '#581c87', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={tdsApplicable}
                        onChange={(e) => {
                          setTdsApplicable(e.target.checked);
                          if (e.target.checked && !tdsConfiguration && validTdsRules.length > 0) {
                            setTdsConfiguration(validTdsRules[0]._id);
                          }
                        }}
                      />
                      <span>Apply TDS Configuration</span>
                    </label>
                  </div>

                  {tdsApplicable && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '0.75rem' }}>
                        <div>
                          <label style={labelStyle}>Select Active TDS Rule *</label>
                          <select
                            value={tdsConfiguration}
                            onChange={(e) => {
                              setTdsConfiguration(e.target.value);
                              setTdsAmountOverride('');
                            }}
                            style={inputStyle}
                          >
                            <option value="">Select TDS Configuration Rule...</option>
                            {isSelectedTdsRuleInvalid && (
                              <option value={selectedTdsRule._id}>
                                {selectedTdsRule.ruleName} (not valid on the bill date)
                              </option>
                            )}
                            {validTdsRules.map((r) => (
                              <option key={r._id} value={r._id}>
                                {r.ruleName} (Sec {r.tdsNature} @ {r.tdsPercentage}% — Threshold {formatINR(r.thresholdAmount, 0)})
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label style={labelStyle}>
                            TDS Amount (₹) {selectedTdsRule?.allowManualOverride !== false ? '(Editable)' : '(Locked)'}
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={tdsAmountOverride !== '' ? tdsAmountOverride : (tdsPreview?.tdsAmount ?? 0)}
                            onChange={(e) => setTdsAmountOverride(e.target.value)}
                            disabled={selectedTdsRule?.allowManualOverride === false}
                            style={{ ...inputStyle, fontFamily: 'monospace', fontWeight: 700, color: '#7e22ce' }}
                          />
                        </div>
                      </div>

                      {loadingTds ? (
                        <div style={{ fontSize: '0.78rem', color: '#6b21a8' }}>Evaluating FY cumulative threshold...</div>
                      ) : tdsPreview ? (
                        <div style={{ backgroundColor: '#ffffff', border: '1px solid #e9d5ff', borderRadius: '6px', padding: '0.65rem 0.85rem', fontSize: '0.77rem', color: '#475569', display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.5rem' }}>
                          <div>
                            <span style={{ color: '#64748b' }}>Prior FY Cumulative:</span><br />
                            <strong>{formatINR(tdsPreview.details?.previousCumulative || 0)}</strong>
                          </div>
                          <div>
                            <span style={{ color: '#64748b' }}>Threshold / Status:</span><br />
                            <strong>
                              {formatINR(tdsPreview.details?.thresholdAmount || 0, 0)} ({tdsPreview.details?.thresholdExceeded ? 'Crossed' : 'Within'})
                            </strong>
                          </div>
                          <div>
                            <span style={{ color: '#64748b' }}>Eligible Base / Rate:</span><br />
                            <strong>{formatINR(tdsPreview.tdsBaseAmount || 0)} @ {tdsPreview.tdsRate}%</strong>
                          </div>
                          <div>
                            <span style={{ color: '#64748b' }}>Net Payable to Vendor:</span><br />
                            <strong style={{ color: '#dc2626', fontSize: '0.9rem' }}>{formatINR(totals.netPayableAmount)}</strong>
                          </div>
                          {tdsPreview.details?.earlierBillsIncluded > 0 && (
                            <div style={{ gridColumn: '1 / -1' }}>
                              Includes earlier bills of this year with no TDS deducted, base amount: <strong>{formatINR(tdsPreview.details.earlierBillsIncluded)}</strong>
                            </div>
                          )}
                          {tdsPreview.tdsAdvanceCredit > 0 && (
                            <div style={{ gridColumn: '1 / -1' }}>
                              TDS due <strong>{formatINR(tdsPreview.tdsGrossAmount)}</strong>, less already deducted on advances <strong>{formatINR(tdsPreview.tdsAdvanceCredit)}</strong> ({(tdsPreview.tdsAdvanceCredits || []).map((c) => c.voucherNumber).join(', ')})
                            </div>
                          )}
                        </div>
                      ) : null}
                    </div>
                  )}
                </div>

                <NarrationField
                  value={narration}
                  onChange={setNarration}
                  label="Bill Narration / Remarks"
                  placeholder="Being goods/services purchased against vendor invoice..."
                  quickTemplates={[
                    'Being raw materials/feed purchased against supplier invoice.',
                    'Being service expenses accounted with applicable GST & TDS.',
                  ]}
                />

                <div style={{ backgroundColor: '#f8fafc', border: '1px dashed #cbd5e1', borderRadius: '8px', padding: '0.85rem 1rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.82rem', color: '#334155', fontWeight: 600 }}>
                      <Paperclip size={15} />
                      <span>Supplier Invoice Copy / Attachment (Optional, Max 1.5 MB)</span>
                    </div>
                    <label
                      style={{
                        padding: '0.35rem 0.75rem',
                        borderRadius: '6px',
                        backgroundColor: '#fef2f2',
                        color: '#dc2626',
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
                <div style={{ backgroundColor: '#fef2f2', border: '1px solid #fecaca', borderRadius: '8px', padding: '1rem' }}>
                  <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#991b1b', marginBottom: '0.6rem' }}>
                    VENDOR BILL SUMMARY — {billNumber} {vendorInvoiceNumber ? `(Supplier Inv: ${vendorInvoiceNumber})` : ''}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.75rem', fontSize: '0.8rem' }}>
                    <div><span style={{ color: '#64748b' }}>Vendor:</span><br /><strong>{selectedVendorObj?.ledger?.name}</strong></div>
                    <div><span style={{ color: '#64748b' }}>Gross Bill Total:</span><br /><strong>{formatINR(totals.totalAmount)}</strong></div>
                    <div><span style={{ color: '#64748b' }}>TDS Deducted:</span><br /><strong style={{ color: '#7e22ce' }}>- {formatINR(totals.effectiveTdsAmount)}</strong></div>
                    <div><span style={{ color: '#64748b' }}>Net Vendor Payable:</span><br /><strong style={{ fontSize: '1.05rem', color: '#dc2626' }}>{formatINR(totals.netPayableAmount)}</strong></div>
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
                        <td>{purchaseLedgerOptions.find((o) => o.value === purchaseLedger)?.label || 'Purchase / Expense Account'}</td>
                        <td><span style={{ color: '#2563eb', fontWeight: 700 }}>Dr</span></td>
                        <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{formatINR(totals.taxableTotal)}</td>
                        <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>—</td>
                      </tr>
                      {totals.otherCharges > 0 && (
                        <tr>
                          <td>Other Charges</td>
                          <td><span style={{ color: '#2563eb', fontWeight: 700 }}>Dr</span></td>
                          <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{formatINR(totals.otherCharges)}</td>
                          <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>—</td>
                        </tr>
                      )}
                      {totals.cgstTotal > 0 && (
                        <tr>
                          <td>Input CGST</td>
                          <td><span style={{ color: '#2563eb', fontWeight: 700 }}>Dr</span></td>
                          <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{formatINR(totals.cgstTotal)}</td>
                          <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>—</td>
                        </tr>
                      )}
                      {totals.sgstTotal > 0 && (
                        <tr>
                          <td>Input SGST</td>
                          <td><span style={{ color: '#2563eb', fontWeight: 700 }}>Dr</span></td>
                          <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{formatINR(totals.sgstTotal)}</td>
                          <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>—</td>
                        </tr>
                      )}
                      {totals.igstTotal > 0 && (
                        <tr>
                          <td>Input IGST</td>
                          <td><span style={{ color: '#2563eb', fontWeight: 700 }}>Dr</span></td>
                          <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{formatINR(totals.igstTotal)}</td>
                          <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>—</td>
                        </tr>
                      )}
                      {isRcm && totals.gstTotal > 0 && (
                        <tr>
                          <td>RCM Output GST Payable</td>
                          <td><span style={{ color: '#059669', fontWeight: 700 }}>Cr</span></td>
                          <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>—</td>
                          <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{formatINR(totals.gstTotal)}</td>
                        </tr>
                      )}
                      {totals.effectiveTdsAmount > 0 && (
                        <tr>
                          <td>{tdsPreview?.tdsPayableLedger?.name || 'TDS Payable A/c'}</td>
                          <td><span style={{ color: '#059669', fontWeight: 700 }}>Cr</span></td>
                          <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>—</td>
                          <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{formatINR(totals.effectiveTdsAmount)}</td>
                        </tr>
                      )}
                      <tr>
                        <td><strong>{selectedVendorObj?.ledger?.name || 'Vendor Ledger'}</strong></td>
                        <td><span style={{ color: '#059669', fontWeight: 700 }}>Cr</span></td>
                        <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>—</td>
                        <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{formatINR(totals.netPayableAmount)}</td>
                      </tr>
                      <tr style={{ backgroundColor: '#f8fafc', fontWeight: 700 }}>
                        <td colSpan={2}>Total Balanced Impact</td>
                        <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{formatINR(totals.totalAmount)}</td>
                        <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{formatINR(totals.totalAmount)}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Footer */}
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
                    style={{ backgroundColor: '#dc2626', borderColor: '#dc2626', display: 'flex', alignItems: 'center', gap: '0.35rem' }}
                  >
                    Next Step <ChevronRight size={15} />
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={submitting}
                    onClick={() => handleSubmit('posted')}
                    style={{ backgroundColor: '#dc2626', borderColor: '#dc2626', display: 'flex', alignItems: 'center', gap: '0.35rem' }}
                  >
                    <CheckCircle2 size={15} />
                    {submitting ? 'Posting Bill...' : 'Submit & Post Vendor Bill'}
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
