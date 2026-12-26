import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  X,
  Calculator,
  ArrowRight,
  Coins,
  CheckCircle2,
  Info,
  AlertTriangle,
  ShieldCheck,
  FileText,
  Save,
  Send,
  Eye,
  History,
  Link2,
  RefreshCw,
} from 'lucide-react';
import { tdsConfigurationsApi } from '../../api/tdsConfigurations.js';
import { billAllocationsApi } from '../../api/billAllocations.js';
import { listLedgers } from '../../api/ledgers.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useBranch } from '../../context/BranchContext.jsx';
import { notify } from '../../utils/notificationStore.js';
import { todayInput } from '../../utils/localDate.js';

const formatINR = (val) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(val) || 0);

const makeIdempotencyKey = () =>
  `ADV-TDS-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

/**
 * Complete TDS on Advance Payment Workflow Modal:
 * 1. Financial-Year-Aware TDS Calculator (Normal / Agreed Gross & Gross-Up modes,
 *    Income-tax Act 2025 Sec 393(1) Table Sl. No. 6(i) on/after 01-Apr-2026 & Act 1961 pre-01-Apr-2026)
 * 2. Create Advance Payment / Save as Draft / Post Payment / View TDS Details
 * 3. Party Prior Advances & Purchase Invoice Linking (prevents duplicate adjustment)
 * 4. Advance Payment & TDS Deduction Audit History
 */
export default function AdvanceTdsCalculatorModal({
  isOpen,
  onClose,
  companyId,
  initialAmount = 50000,
  partyId = null,
  initialDate = '',
  initialBankLedgerId = '',
  paymentMode = 'All', // 'All' | 'Bank' | 'Cash'
  branchId = null,
  onApply = null,
  onTransactionSuccess = null,
  onAdvanceLinked = null,
  initialTab = 'calculator',
}) {
  const dialogRef = useRef(null);
  const { hasPermission, isSuperAdmin } = useAuth();
  const { selectedBranch, authorizedBranches = [] } = useBranch() || {};

  const canCreateAdvance = isSuperAdmin || hasPermission('vouchers.create');
  const canPostAdvance = isSuperAdmin || (hasPermission('vouchers.create') && hasPermission('vouchers.post'));
  const canPostDraft = isSuperAdmin || hasPermission('vouchers.post');
  const canLinkAdvance = isSuperAdmin || hasPermission('bill_allocations.allocate', 'vouchers.create', 'vouchers.update');

  const [activeTab, setActiveTab] = useState(initialTab); // 'calculator' | 'advances' | 'history'
  const [calculationMode, setCalculationMode] = useState('Normal'); // 'Normal' | 'GrossUp'
  const [transactionDate, setTransactionDate] = useState(
    () => initialDate || todayInput()
  );
  const [amount, setAmount] = useState(initialAmount || 50000);
  const [selectedVendorId, setSelectedVendorId] = useState(partyId || '');
  const [partyType, setPartyType] = useState('Company / Firm / Other');
  const [vendorPanOverride, setVendorPanOverride] = useState('');
  const [tdsSectionCode, setTdsSectionCode] = useState('');
  const [tdsRate, setTdsRate] = useState(2);
  const [isRateManuallyEdited, setIsRateManuallyEdited] = useState(false);
  const [applyThresholdCheck, setApplyThresholdCheck] = useState(false);

  // Payment & Accounting Ledgers
  const [ledgers, setLedgers] = useState([]);
  const [paymentAccountLedgerId, setPaymentAccountLedgerId] = useState(initialBankLedgerId || '');
  const [advanceLedgerId, setAdvanceLedgerId] = useState('');
  const [tdsPayableLedgerId, setTdsPayableLedgerId] = useState('');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [instrumentNumber, setInstrumentNumber] = useState('');
  const [narration, setNarration] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState(makeIdempotencyKey);

  // FY-aware sections & compliance metadata from backend
  const [sectionOptionsMeta, setSectionOptionsMeta] = useState({
    financialYear: '',
    actName: '',
    isPost2025Act: true,
    sections: [],
    vendorContext: null,
    defaultTdsPayableLedger: null,
  });
  const [loadingSections, setLoadingSections] = useState(false);

  // Server-validated calculation result
  const [calcResult, setCalcResult] = useState(null);
  const [calcError, setCalcError] = useState('');

  // Created/Posted Transaction State & Details View
  const [submitting, setSubmitting] = useState(false);
  const [actionMessage, setActionMessage] = useState(null); // { type: 'success'|'error', text: string }
  const [activeVoucher, setActiveVoucher] = useState(null); // recently created/posted voucher
  const [detailsModalData, setDetailsModalData] = useState(null); // { voucher, auditHistory } or preview details
  const [loadingDetails, setLoadingDetails] = useState(false);

  // Party Prior Advances & Purchase Invoice Linking
  const [advances, setAdvances] = useState([]);
  const [openBills, setOpenBills] = useState([]);
  const [loadingAdvances, setLoadingAdvances] = useState(false);
  const [selectedLinkAdvanceId, setSelectedLinkAdvanceId] = useState('');
  const [linkBillAllocMap, setLinkBillAllocMap] = useState({});
  const [linkingAdvance, setLinkingAdvance] = useState(false);

  // Advance Payment & TDS History
  const [historyList, setHistoryList] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const effectiveBranchId = useMemo(() => {
    if (branchId) return branchId;
    if (selectedBranch?._id) return selectedBranch._id;
    if (authorizedBranches.length === 1) return authorizedBranches[0]._id;
    return null;
  }, [branchId, selectedBranch, authorizedBranches]);

  // Sync dialog open/close
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen) {
      if (!dialog.open && typeof dialog.showModal === 'function') {
        dialog.showModal();
      }
    } else if (dialog.open && typeof dialog.close === 'function') {
      dialog.close();
    }
  }, [isOpen]);

  // Reset form context when opening
  useEffect(() => {
    if (!isOpen) return;
    setActiveTab(initialTab || 'calculator');
    if (partyId) setSelectedVendorId(partyId);
    if (initialDate) setTransactionDate(initialDate);
    if (initialBankLedgerId) setPaymentAccountLedgerId(initialBankLedgerId);
    if (initialAmount) setAmount(initialAmount);
    setActionMessage(null);
    setCalcError('');
    setActiveVoucher(null);
    setDetailsModalData(null);
    setIdempotencyKey(makeIdempotencyKey());
  }, [isOpen, partyId, initialDate, initialBankLedgerId, initialAmount, initialTab]);

  // Light-dismiss backdrop handler
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || !isOpen) return;
    let pressedOutside = false;
    const isOutside = (e) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    const onPointerDown = (e) => { pressedOutside = isOutside(e); };
    const onPointerUp = (e) => {
      if (pressedOutside && isOutside(e)) onClose();
      pressedOutside = false;
    };
    dialog.addEventListener('pointerdown', onPointerDown);
    dialog.addEventListener('pointerup', onPointerUp);
    return () => {
      dialog.removeEventListener('pointerdown', onPointerDown);
      dialog.removeEventListener('pointerup', onPointerUp);
    };
  }, [isOpen, onClose]);

  // Load company ledgers for Vendor, Bank/Cash, Advance & TDS Payable dropdowns
  useEffect(() => {
    if (!isOpen || !companyId) return;
    listLedgers(companyId, { limit: 1000, isActive: true })
      .then((res) => {
        const list = res?.data?.ledgers || res?.ledgers || (Array.isArray(res) ? res : []);
        setLedgers(Array.isArray(list) ? list : []);
      })
      .catch(() => setLedgers([]));
  }, [isOpen, companyId]);

  const vendorLedgers = useMemo(() => {
    return ledgers.filter((l) => {
      const aType = (l.accountType || '').toLowerCase();
      const gName = (l.group?.name || l.groupName || '').toLowerCase();
      return (
        aType === 'vendor' ||
        gName.includes('creditor') ||
        gName.includes('vendor') ||
        gName.includes('payable') ||
        gName.includes('supplier') ||
        gName.includes('contractor')
      );
    });
  }, [ledgers]);

  const paymentLedgers = useMemo(() => {
    return ledgers.filter((l) => {
      const aType = (l.accountType || '').toLowerCase();
      const gName = (l.group?.name || l.groupName || '').toLowerCase();
      const name = (l.name || '').toLowerCase();
      // The bank details of a supplier, buyer or employee are not one of the company's accounts
      const isParty = ['vendor', 'customer', 'employee'].includes(aType) || /sundry (creditors|debtors)/.test(gName);
      const isBank = aType === 'bank' || gName.includes('bank') || (!isParty && Boolean(l.bankingDetails?.accountNumber));
      const isCash = aType === 'cash' || gName.includes('cash') || name === 'cash';
      if (paymentMode === 'Bank') return isBank;
      if (paymentMode === 'Cash') return isCash;
      return isBank || isCash;
    });
  }, [ledgers, paymentMode]);

  const tdsPayableLedgers = useMemo(() => {
    return ledgers.filter((l) => {
      const gName = (l.group?.name || l.groupName || '').toLowerCase();
      const name = (l.name || '').toLowerCase();
      return l.taxDetails?.taxType === 'TDS' || (name.includes('tds') && (gName.includes('duties') || gName.includes('liabilit') || name.includes('payable')));
    });
  }, [ledgers]);

  const advanceAccountLedgers = useMemo(() => {
    return ledgers.filter((l) => {
      const aType = (l.accountType || '').toLowerCase();
      const gName = (l.group?.name || l.groupName || '').toLowerCase();
      const isCashOrBank = aType === 'bank' || aType === 'cash' || gName.includes('bank') || gName.includes('cash');
      if (isCashOrBank) return false;
      return aType === 'vendor' || /advance|vendor|creditor|contractor/i.test(`${l.name} ${gName}`);
    });
  }, [ledgers]);

  // Auto-select default payment ledger if unset
  useEffect(() => {
    if (!isOpen || paymentLedgers.length === 0) return;
    if (!paymentAccountLedgerId || !paymentLedgers.some((l) => l._id === paymentAccountLedgerId)) {
      setPaymentAccountLedgerId(initialBankLedgerId || paymentLedgers[0]._id);
    }
  }, [isOpen, paymentLedgers, paymentAccountLedgerId, initialBankLedgerId]);

  // Fetch FY-aware TDS sections & Vendor compliance metadata whenever date or vendor changes
  const fetchAdvanceSections = useCallback(async () => {
    if (!isOpen || !companyId) return;
    setLoadingSections(true);
    try {
      const res = await tdsConfigurationsApi.getAdvanceSections(companyId, {
        date: transactionDate,
        vendorLedgerId: selectedVendorId || undefined,
      });
      const data = res?.data || res || {};
      const sections = Array.isArray(data.sections) ? data.sections : [];
      setSectionOptionsMeta({
        financialYear: data.financialYear || '',
        actName: data.actName || '',
        isPost2025Act: Boolean(data.isPost2025Act),
        sections,
        vendorContext: data.vendorContext || null,
        defaultTdsPayableLedger: data.defaultTdsPayableLedger || null,
      });

      if (data.vendorContext?.partyType) {
        setPartyType(data.vendorContext.partyType);
      }

      // Ensure currently selected section exists in current Financial Year's valid sections
      const stillValid = sections.find((s) => s.code === tdsSectionCode);
      if (!stillValid && sections.length > 0) {
        const contractorMatch =
          sections.find(
            (s) =>
              s.transactionType === 'Contract' &&
              (!data.vendorContext?.partyType || s.partyType === data.vendorContext.partyType)
          ) || sections[0];
        setTdsSectionCode(contractorMatch.code);
        if (!isRateManuallyEdited) {
          const autoRate =
            data.vendorContext && !data.vendorContext.isPanValid
              ? Math.max(contractorMatch.rate, contractorMatch.nonPanRate || 20)
              : contractorMatch.rate;
          setTdsRate(autoRate);
        }
        if (contractorMatch.tdsPayableLedger?._id && !tdsPayableLedgerId) {
          setTdsPayableLedgerId(contractorMatch.tdsPayableLedger._id);
        }
      } else if (!tdsPayableLedgerId && data.defaultTdsPayableLedger?._id) {
        setTdsPayableLedgerId(data.defaultTdsPayableLedger._id);
      }
    } catch (err) {
      setCalcError(err?.message || 'Failed to load financial-year TDS sections.');
    } finally {
      setLoadingSections(false);
    }
  }, [isOpen, companyId, transactionDate, selectedVendorId]);

  useEffect(() => {
    fetchAdvanceSections();
  }, [fetchAdvanceSections]);

  const currentSectionObj = useMemo(
    () => sectionOptionsMeta.sections.find((s) => s.code === tdsSectionCode) || null,
    [sectionOptionsMeta.sections, tdsSectionCode]
  );

  // Sync rate & payable ledger when section changes
  const handleSectionSelect = (newCode) => {
    setTdsSectionCode(newCode);
    setIsRateManuallyEdited(false);
    const sec = sectionOptionsMeta.sections.find((s) => s.code === newCode);
    if (sec) {
      const vc = sectionOptionsMeta.vendorContext;
      const panValid = vc ? vc.isPanValid : true;
      const effectiveRate = !panValid ? Math.max(sec.rate, sec.nonPanRate || 20) : sec.rate;
      setTdsRate(effectiveRate);
      if (sec.tdsPayableLedger?._id) {
        setTdsPayableLedgerId(sec.tdsPayableLedger._id);
      }
      if (sec.partyType && sec.partyType !== 'All') {
        setPartyType(sec.partyType);
      }
    }
  };

  // Run backend-validated TDS calculation whenever inputs change
  useEffect(() => {
    if (!isOpen || !companyId || !tdsSectionCode) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        setCalcError('');
        const res = await tdsConfigurationsApi.calculateAdvanceTds(companyId, {
          date: transactionDate,
          vendorLedgerId: selectedVendorId || null,
          tdsSection: tdsSectionCode,
          tdsConfigurationId: currentSectionObj?.tdsConfigurationId || null,
          calculationMode,
          amount: parseFloat(amount) || 0,
          tdsRate: isRateManuallyEdited ? parseFloat(tdsRate) || 0 : undefined,
          partyType,
          vendorPan: vendorPanOverride || undefined,
          applyThresholdCheck,
        });
        if (!cancelled) {
          const data = res?.data || res;
          setCalcResult(data);
          if (!isRateManuallyEdited && data?.tdsRate !== undefined) {
            setTdsRate(data.tdsRate);
          }
        }
      } catch (err) {
        if (!cancelled) {
          setCalcError(err?.message || 'TDS calculation validation failed.');
        }
      }
    }, 150);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    isOpen,
    companyId,
    transactionDate,
    selectedVendorId,
    tdsSectionCode,
    currentSectionObj?.tdsConfigurationId,
    calculationMode,
    amount,
    tdsRate,
    isRateManuallyEdited,
    partyType,
    vendorPanOverride,
    applyThresholdCheck,
  ]);

  // Fetch party prior advances and open purchase invoices
  const fetchPartyAdvancesAndBills = useCallback(async () => {
    if (!isOpen || !companyId || !selectedVendorId) {
      setAdvances([]);
      setOpenBills([]);
      return;
    }
    setLoadingAdvances(true);
    try {
      const [advRes, billsRes] = await Promise.all([
        tdsConfigurationsApi.getPartyAdvancesWithTds(companyId, selectedVendorId),
        billAllocationsApi.getPartyBills(companyId, selectedVendorId),
      ]);
      const advList = Array.isArray(advRes) ? advRes : advRes?.data || [];
      setAdvances(Array.isArray(advList) ? advList : []);
      const bData = billsRes?.data || billsRes || {};
      const eligibleBills = (bData.openBills || []).filter((b) => (b.remainingAmount || 0) > 0);
      setOpenBills(eligibleBills);
      if (advList.length > 0 && !selectedLinkAdvanceId) {
        setSelectedLinkAdvanceId(advList[0]._id);
      }
    } catch {
      setAdvances([]);
      setOpenBills([]);
    } finally {
      setLoadingAdvances(false);
    }
  }, [isOpen, companyId, selectedVendorId, selectedLinkAdvanceId]);

  useEffect(() => {
    if (activeTab === 'advances' || selectedVendorId) {
      fetchPartyAdvancesAndBills();
    }
  }, [activeTab, selectedVendorId, fetchPartyAdvancesAndBills]);

  // Fetch advance payment & TDS deduction history
  const fetchAdvanceHistory = useCallback(async () => {
    if (!isOpen || !companyId) return;
    setLoadingHistory(true);
    try {
      const res = await tdsConfigurationsApi.listAdvancePayments(companyId, {
        ...(selectedVendorId ? { vendorLedgerId: selectedVendorId } : {}),
        limit: 50,
      });
      const data = res?.data || res || {};
      setHistoryList(Array.isArray(data.items) ? data.items : []);
    } catch {
      setHistoryList([]);
    } finally {
      setLoadingHistory(false);
    }
  }, [isOpen, companyId, selectedVendorId]);

  useEffect(() => {
    if (activeTab === 'history') {
      fetchAdvanceHistory();
    }
  }, [activeTab, fetchAdvanceHistory]);

  // Create Draft or Post Advance Payment directly to General Ledger
  const handleCreateOrPostAdvance = async (targetStatus = 'draft') => {
    setActionMessage(null);
    if (!selectedVendorId) {
      setActionMessage({ type: 'error', text: 'Please select a Vendor / Party ledger before creating an advance payment.' });
      return;
    }
    if (!paymentAccountLedgerId) {
      setActionMessage({ type: 'error', text: 'Please select a Bank or Cash payment ledger.' });
      return;
    }
    if (!(parseFloat(amount) > 0)) {
      setActionMessage({ type: 'error', text: 'Advance amount must be greater than zero.' });
      return;
    }

    // If we already saved a Draft in this modal session and user now clicks "Post Payment", post that draft!
    if (targetStatus === 'posted' && activeVoucher?._id && activeVoucher.status === 'draft') {
      await handlePostSavedDraft(activeVoucher._id);
      return;
    }

    setSubmitting(true);
    try {
      const res = await tdsConfigurationsApi.createAdvancePayment(companyId, {
        branchId: effectiveBranchId,
        date: transactionDate,
        vendorLedgerId: selectedVendorId,
        advanceLedgerId: advanceLedgerId || null,
        paymentAccountLedgerId,
        tdsPayableLedgerId: tdsPayableLedgerId || calcResult?.tdsPayableLedger?._id || null,
        tdsConfigurationId: currentSectionObj?.tdsConfigurationId || null,
        tdsSection: tdsSectionCode,
        calculationMode,
        amount: parseFloat(amount) || 0,
        tdsRate: isRateManuallyEdited ? parseFloat(tdsRate) || 0 : undefined,
        partyType,
        vendorPan: vendorPanOverride || undefined,
        applyThresholdCheck,
        referenceNumber,
        instrumentNumber,
        narration,
        status: targetStatus,
        idempotencyKey,
      });

      const payload = res?.data || res;
      const savedVoucher = payload?.voucher || payload;
      setActiveVoucher(savedVoucher);
      const successText =
        targetStatus === 'posted'
          ? `Advance Payment #${savedVoucher?.voucherNumber} posted to General Ledger.`
          : `Advance Payment #${savedVoucher?.voucherNumber} saved as Draft (ledger balances unchanged until posted).`;
      setActionMessage({ type: 'success', text: successText });
      notify.success(successText);

      // Refresh history & advances
      await Promise.all([fetchPartyAdvancesAndBills(), fetchAdvanceHistory(), fetchAdvanceSections()]);
      onTransactionSuccess?.(savedVoucher);
    } catch (err) {
      const msg = err?.message || 'Failed to save advance payment.';
      setActionMessage({ type: 'error', text: msg });
      notify.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  // Post an existing draft voucher (prevents duplicate posting)
  const handlePostSavedDraft = async (voucherId) => {
    setSubmitting(true);
    setActionMessage(null);
    try {
      const res = await tdsConfigurationsApi.postAdvancePayment(companyId, voucherId);
      const postedVoucher = res?.data?.voucher || res?.voucher || res?.data || res;
      if (activeVoucher?._id === voucherId) {
        setActiveVoucher(postedVoucher);
      }
      const msg = `Draft Advance Payment #${postedVoucher?.voucherNumber} posted successfully to General Ledger.`;
      setActionMessage({ type: 'success', text: msg });
      notify.success(msg);
      await Promise.all([fetchPartyAdvancesAndBills(), fetchAdvanceHistory(), fetchAdvanceSections()]);
      onTransactionSuccess?.(postedVoucher);
    } catch (err) {
      const msg = err?.message || 'Failed to post draft advance payment.';
      setActionMessage({ type: 'error', text: msg });
      notify.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  // View complete TDS & audit details
  const handleViewTdsDetails = async (voucherId = null) => {
    if (voucherId) {
      setLoadingDetails(true);
      try {
        const res = await tdsConfigurationsApi.getAdvancePaymentDetails(companyId, voucherId);
        setDetailsModalData(res?.data || res);
      } catch (err) {
        notify.error(err?.message || 'Failed to load TDS details.');
      } finally {
        setLoadingDetails(false);
      }
    } else if (activeVoucher?._id) {
      await handleViewTdsDetails(activeVoucher._id);
    } else if (calcResult) {
      setDetailsModalData({ preview: calcResult, voucher: null, auditHistory: [] });
    }
  };

  // Reset form to start a fresh advance payment
  const handleNewAdvanceEntry = () => {
    setActiveVoucher(null);
    setActionMessage(null);
    setIdempotencyKey(makeIdempotencyKey());
  };

  // Link selected prior advance to selected open purchase invoice(s)
  const selectedAdvanceForLink = useMemo(
    () => advances.find((a) => String(a._id) === String(selectedLinkAdvanceId)) || null,
    [advances, selectedLinkAdvanceId]
  );

  const totalBillLinkInput = useMemo(
    () =>
      Math.round(
        Object.values(linkBillAllocMap).reduce((sum, v) => sum + (parseFloat(v) || 0), 0) * 100
      ) / 100,
    [linkBillAllocMap]
  );

  const handleLinkAdvanceToBills = async () => {
    if (!selectedVendorId || !selectedAdvanceForLink) {
      notify.error('Please select a vendor and an unadjusted prior advance.');
      return;
    }

    const allocations = [];
    for (const bill of openBills) {
      const billKey = bill.voucherId || bill.id;
      const amt = Math.round((parseFloat(linkBillAllocMap[billKey]) || 0) * 100) / 100;
      if (amt > 0) {
        if (bill.isPaymentHold) {
          notify.error(`Bill "${bill.billReference}" is on Payment Hold and cannot be adjusted.`);
          return;
        }
        allocations.push({
          billVoucher: bill.voucherId || null,
          billReference: bill.billReference,
          allocatedAmount: amt,
        });
      }
    }

    if (allocations.length === 0 || totalBillLinkInput <= 0) {
      notify.error('Enter an adjustment amount greater than zero against at least one open purchase invoice.');
      return;
    }
    if (totalBillLinkInput > selectedAdvanceForLink.availableAdvance + 0.01) {
      notify.error(
        `Total linked amount (${formatINR(totalBillLinkInput)}) exceeds remaining unadjusted advance (${formatINR(selectedAdvanceForLink.availableAdvance)}).`
      );
      return;
    }

    setLinkingAdvance(true);
    try {
      await tdsConfigurationsApi.linkPartyAdvanceToBills(companyId, selectedVendorId, {
        allocations,
        advanceAdjustments: [
          {
            advanceVoucher: selectedAdvanceForLink._id,
            adjustedAmount: totalBillLinkInput,
          },
        ],
        remarks: `Linked advance ${selectedAdvanceForLink.voucherNumber} (${selectedAdvanceForLink.tdsSection || 'TDS'}) to invoice(s)`,
      });
      notify.success(`Linked ${formatINR(totalBillLinkInput)} from ${selectedAdvanceForLink.voucherNumber} to selected purchase invoice(s).`);
      setLinkBillAllocMap({});
      await fetchPartyAdvancesAndBills();
      onAdvanceLinked?.();
    } catch (err) {
      notify.error(err?.message || 'Failed to link prior advance.');
    } finally {
      setLinkingAdvance(false);
    }
  };

  if (!isOpen) return null;

  const grossDisplay = calcResult?.grossAmount ?? (parseFloat(amount) || 0);
  const tdsDisplay = calcResult?.tdsAmount ?? 0;
  const netDisplay = calcResult?.netDisbursedAmount ?? (parseFloat(amount) || 0);
  const vc = sectionOptionsMeta.vendorContext;

  return (
    <dialog
      ref={dialogRef}
      className="tds-calc-dialog"
      aria-labelledby="tds-calc-title"
      closedby="any"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClose={() => {
        if (isOpen) onClose();
      }}
    >
      {/* Header */}
      <div className="tds-calc-header">
        <div className="tds-calc-header-left">
          <div className="tds-calc-icon-box" aria-hidden="true">
            <Calculator size={19} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <h1 id="tds-calc-title" className="tds-calc-title">
                TDS on Advance Payment Workflow
              </h1>
              {sectionOptionsMeta.financialYear && (
                <span
                  style={{
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    padding: '2px 8px',
                    borderRadius: '9999px',
                    backgroundColor: sectionOptionsMeta.isPost2025Act ? '#eef2ff' : '#fef3c7',
                    color: sectionOptionsMeta.isPost2025Act ? '#4338ca' : '#92400e',
                    border: `1px solid ${sectionOptionsMeta.isPost2025Act ? '#c7d2fe' : '#fde68a'}`,
                  }}
                >
                  FY {sectionOptionsMeta.financialYear} • {sectionOptionsMeta.actName}
                </span>
              )}
            </div>
            <p className="tds-calc-subtitle">
              Calculate TDS, save drafts, post advance vouchers to General Ledger &amp; link prior advances to invoices
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="tds-calc-close-btn"
          aria-label="Close TDS Advance Payment Workflow"
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      {/* Tab Switcher */}
      <div className="tds-calc-tabs" role="tablist" aria-label="TDS Advance Workflow Tabs">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'calculator'}
          onClick={() => setActiveTab('calculator')}
          className={`tds-calc-tab ${activeTab === 'calculator' ? 'is-active' : ''}`}
        >
          <Calculator size={15} aria-hidden="true" />
          <span>Calculator &amp; Create Advance</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'advances'}
          onClick={() => setActiveTab('advances')}
          className={`tds-calc-tab ${activeTab === 'advances' ? 'is-active' : ''}`}
        >
          <Coins size={15} aria-hidden="true" />
          <span>Party Prior Advances ({advances.length})</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'history'}
          onClick={() => setActiveTab('history')}
          className={`tds-calc-tab ${activeTab === 'history' ? 'is-active' : ''}`}
        >
          <History size={15} aria-hidden="true" />
          <span>Advance &amp; TDS History</span>
        </button>
      </div>

      {/* Body */}
      <div className="tds-calc-body">
        {/* Shared Vendor Selection Strip across Calculator & Prior Advances */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(220px, 1.4fr) minmax(150px, 0.8fr) minmax(150px, 0.8fr)',
            gap: '0.75rem',
            padding: '0.75rem',
            backgroundColor: '#f8fafc',
            borderRadius: '8px',
            border: '1px solid #e2e8f0',
          }}
        >
          <div>
            <label htmlFor="tds-adv-vendor" className="tds-calc-label">
              Vendor / Contractor Ledger *
            </label>
            <select
              id="tds-adv-vendor"
              value={selectedVendorId}
              onChange={(e) => {
                setSelectedVendorId(e.target.value);
                setIsRateManuallyEdited(false);
                setActiveVoucher(null);
              }}
              className="tds-calc-input"
            >
              <option value="">-- Select Vendor Ledger --</option>
              {vendorLedgers.map((v) => (
                <option key={v._id} value={v._id}>
                  {v.name} {v.code ? `(${v.code})` : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="tds-adv-date" className="tds-calc-label">
              Payment Date (FY Aware)
            </label>
            <input
              id="tds-adv-date"
              type="date"
              value={transactionDate}
              onChange={(e) => {
                setTransactionDate(e.target.value);
                setIsRateManuallyEdited(false);
              }}
              className="tds-calc-input"
            />
          </div>

          <div>
            <label htmlFor="tds-adv-party-type" className="tds-calc-label">
              Party Type
            </label>
            <select
              id="tds-adv-party-type"
              value={partyType}
              onChange={(e) => setPartyType(e.target.value)}
              className="tds-calc-input"
            >
              <option value="Individual / HUF">Individual / HUF</option>
              <option value="Company / Firm / Other">Company / Firm / Other</option>
            </select>
          </div>
        </div>

        {/* Details Drawer / Overlay Card if user clicked View TDS Details */}
        {detailsModalData && (
          <div
            style={{
              backgroundColor: '#f8fafc',
              border: '1.5px solid #6366f1',
              borderRadius: '10px',
              padding: '0.9rem 1rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.6rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: 700, color: '#312e81', fontSize: '0.9rem' }}>
                <FileText size={16} />
                <span>
                  TDS &amp; Audit Details
                  {detailsModalData.voucher?.voucherNumber ? ` — ${detailsModalData.voucher.voucherNumber}` : ' (Preview)'}
                </span>
              </div>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setDetailsModalData(null)}
                style={{ padding: '2px 8px', fontSize: '0.75rem' }}
              >
                Hide Details
              </button>
            </div>

            {(() => {
              const v = detailsModalData.voucher;
              const p = detailsModalData.preview;
              const gross = v ? (v.grossAdvanceAmount || v.docValue || v.totalDebit) : p?.grossAmount;
              const tds = v ? v.tdsDeductedOnAdvance : p?.tdsAmount;
              const net = v ? v.netDisbursedAmount : p?.netDisbursedAmount;
              const sec = v ? v.tdsSection : p?.tdsSection;
              const rate = v ? v.tdsRate : p?.tdsRate;
              const act = v ? v.tdsAct : p?.actName;
              const fyStr = v ? v.tdsFinancialYear : p?.financialYear;
              const pan = v ? v.tdsVendorPan : p?.vendorPan;
              const panValid = v ? v.tdsPanAvailable : p?.isPanValid;
              return (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.5rem', fontSize: '0.76rem' }}>
                    <div style={{ background: '#fff', padding: '0.45rem 0.6rem', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                      <div style={{ color: '#64748b' }}>Act &amp; FY</div>
                      <strong>{act || 'Income-tax Act'} ({fyStr || '-'})</strong>
                    </div>
                    <div style={{ background: '#fff', padding: '0.45rem 0.6rem', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                      <div style={{ color: '#64748b' }}>TDS Section &amp; Rate</div>
                      <strong>{sec || '-'} @ {rate ?? 0}%</strong>
                    </div>
                    <div style={{ background: '#fff', padding: '0.45rem 0.6rem', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                      <div style={{ color: '#64748b' }}>Vendor PAN</div>
                      <strong style={{ color: panValid ? '#059669' : '#b45309' }}>
                        {pan || 'Missing'} ({panValid ? 'Valid' : 'Non-PAN Rate'})
                      </strong>
                    </div>
                    <div style={{ background: '#fff', padding: '0.45rem 0.6rem', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                      <div style={{ color: '#64748b' }}>Gross / TDS / Net</div>
                      <strong>{formatINR(gross)} / {formatINR(tds)} / {formatINR(net)}</strong>
                    </div>
                  </div>
                  {v && (
                    <div style={{ display: 'flex', gap: '1.25rem', flexWrap: 'wrap', fontSize: '0.75rem', color: '#475569' }}>
                      <span><strong>Status:</strong> {String(v.status || '').toUpperCase()}</span>
                      <span><strong>Created By:</strong> {v.createdBy?.name || 'System'} ({v.createdAt ? new Date(v.createdAt).toLocaleString('en-IN') : '-'})</span>
                      <span><strong>Posted By:</strong> {v.postedBy?.name || (v.status === 'posted' ? 'System' : 'Pending Post')} {v.postedAt ? `(${new Date(v.postedAt).toLocaleString('en-IN')})` : ''}</span>
                      <span><strong>Unadjusted Balance:</strong> {formatINR(v.advanceRemaining || 0)}</span>
                    </div>
                  )}
                  {v?.entries?.length > 0 && (
                    <div style={{ fontSize: '0.75rem', background: '#fff', padding: '0.5rem 0.65rem', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                      <div style={{ fontWeight: 700, marginBottom: '0.25rem', color: '#334155' }}>Ledger Posting Breakdown:</div>
                      {v.entries.map((ent, idx) => (
                        <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', padding: '0.15rem 0' }}>
                          <span>{ent.type} — {ent.ledger?.name || 'Ledger'}</span>
                          <strong style={{ fontFamily: 'monospace' }}>{formatINR(ent.amount)}</strong>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              );
            })()}
          </div>
        )}

        {activeTab === 'calculator' && (
          <>
            {/* Vendor PAN & Threshold Compliance Banner */}
            {vc && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '0.5rem',
                  padding: '0.55rem 0.85rem',
                  borderRadius: '8px',
                  fontSize: '0.76rem',
                  backgroundColor: vc.isPanValid ? '#ecfdf5' : '#fffbeb',
                  border: `1px solid ${vc.isPanValid ? '#a7f3d0' : '#fde68a'}`,
                  color: vc.isPanValid ? '#065f46' : '#92400e',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                  {vc.isPanValid ? <ShieldCheck size={15} /> : <AlertTriangle size={15} />}
                  <span>
                    <strong>PAN:</strong> {vc.pan || 'Not Recorded'}{' '}
                    {vc.isPanValid ? '(Valid)' : '(Missing/Invalid — Higher Rate Applies)'}
                  </span>
                  <span>|</span>
                  <span>
                    <strong>Prior FY Cumulative:</strong> {formatINR(vc.priorCumulativeAmount)}
                  </span>
                  {calcResult && (
                    <>
                      <span>|</span>
                      <span>
                        <strong>Threshold:</strong>{' '}
                        {calcResult.thresholdCrossed ? 'Crossed / Applicable' : 'Within Limit'}
                      </span>
                    </>
                  )}
                </div>
                {!vc.isPanPresent && (
                  <input
                    type="text"
                    maxLength={10}
                    placeholder="Enter 10-char PAN..."
                    value={vendorPanOverride}
                    onChange={(e) => setVendorPanOverride(e.target.value.toUpperCase())}
                    style={{
                      padding: '2px 8px',
                      fontSize: '0.75rem',
                      borderRadius: '4px',
                      border: '1px solid #d97706',
                      fontFamily: 'monospace',
                      width: '130px',
                    }}
                  />
                )}
              </div>
            )}

            {/* Calculation Mode Selector */}
            <div>
              <span className="tds-calc-label">Calculation Mode</span>
              <div className="tds-calc-mode-grid">
                <button
                  type="button"
                  onClick={() => setCalculationMode('Normal')}
                  className={`tds-calc-mode-card ${calculationMode === 'Normal' ? 'is-active' : ''}`}
                >
                  <div className="tds-calc-mode-head">
                    <span>Agreed Gross Payment (Normal)</span>
                    {calculationMode === 'Normal' && (
                      <CheckCircle2 size={15} color="#4f46e5" aria-hidden="true" />
                    )}
                  </div>
                  <p className="tds-calc-mode-desc">
                    Enter Gross Advance. TDS is deducted and Vendor receives remaining Net.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setCalculationMode('GrossUp')}
                  className={`tds-calc-mode-card ${calculationMode === 'GrossUp' ? 'is-active' : ''}`}
                >
                  <div className="tds-calc-mode-head">
                    <span>Gross-Up (Net in Hand)</span>
                    {calculationMode === 'GrossUp' && (
                      <CheckCircle2 size={15} color="#4f46e5" aria-hidden="true" />
                    )}
                  </div>
                  <p className="tds-calc-mode-desc">
                    Vendor demands exact Net in hand. Gross Advance is stepped up for TDS.
                  </p>
                </button>
              </div>
            </div>

            {/* Amount & FY-Aware TDS Section Inputs */}
            <div className="tds-calc-inputs-grid">
              <div>
                <label htmlFor="tds-calc-amount" className="tds-calc-label">
                  {calculationMode === 'GrossUp' ? 'Desired Net Disbursed (₹) *' : 'Gross Advance Amount (₹) *'}
                </label>
                <input
                  id="tds-calc-amount"
                  type="number"
                  min="1"
                  step="0.01"
                  value={amount}
                  autoFocus
                  onChange={(e) => setAmount(e.target.value)}
                  className="tds-calc-input tds-calc-input--mono"
                />
              </div>

              <div>
                <label htmlFor="tds-calc-section" className="tds-calc-label">
                  TDS Section ({sectionOptionsMeta.actName || 'FY-Aware'}) {loadingSections ? '...' : ''}
                </label>
                <select
                  id="tds-calc-section"
                  value={tdsSectionCode}
                  onChange={(e) => handleSectionSelect(e.target.value)}
                  className="tds-calc-input"
                >
                  {sectionOptionsMeta.sections.map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.label} ({s.rate}%)
                    </option>
                  ))}
                  <option value="CUSTOM">Custom TDS Rate</option>
                </select>
              </div>
            </div>

            {/* Applicable Rate & Threshold Toggle */}
            <div className="tds-calc-rate-row">
              <label htmlFor="tds-calc-rate" className="tds-calc-rate-label">
                Applicable Rate (%):
              </label>
              <input
                id="tds-calc-rate"
                type="number"
                min="0"
                max="99.99"
                step="0.01"
                value={tdsRate}
                onChange={(e) => {
                  setIsRateManuallyEdited(true);
                  setTdsRate(e.target.value);
                }}
                className="tds-calc-input tds-calc-input--mono tds-calc-input--rate"
              />
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.75rem', color: '#475569', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={applyThresholdCheck}
                  onChange={(e) => setApplyThresholdCheck(e.target.checked)}
                />
                <span>Exempt below threshold</span>
              </label>
              <span className="tds-calc-formula">
                {calculationMode === 'GrossUp'
                  ? `Gross = Net ÷ (1 - ${(Number(tdsRate) / 100).toFixed(4)})`
                  : `TDS = Gross × ${(Number(tdsRate) / 100).toFixed(4)}`}
              </span>
            </div>

            {/* Calculation Warnings / Validation Errors */}
            {(calcError || (calcResult?.warnings || []).length > 0) && (
              <div
                style={{
                  padding: '0.55rem 0.75rem',
                  borderRadius: '6px',
                  fontSize: '0.76rem',
                  backgroundColor: calcError ? '#fef2f2' : '#fffbeb',
                  border: `1px solid ${calcError ? '#fecaca' : '#fde68a'}`,
                  color: calcError ? '#b91c1c' : '#92400e',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.2rem',
                }}
              >
                {calcError && <div>{calcError}</div>}
                {(calcResult?.warnings || []).map((w, idx) => (
                  <div key={idx}>{w}</div>
                ))}
              </div>
            )}

            {/* Payment & GL Posting Mapping */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
                gap: '0.65rem',
                padding: '0.75rem',
                backgroundColor: '#ffffff',
                borderRadius: '8px',
                border: '1px solid #e2e8f0',
              }}
            >
              <div>
                <label htmlFor="tds-adv-bank" className="tds-calc-label">
                  Bank / Cash Account (Cr) *
                </label>
                <select
                  id="tds-adv-bank"
                  value={paymentAccountLedgerId}
                  onChange={(e) => setPaymentAccountLedgerId(e.target.value)}
                  className="tds-calc-input"
                >
                  <option value="">-- Select Bank / Cash --</option>
                  {paymentLedgers.map((l) => (
                    <option key={l._id} value={l._id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="tds-adv-tds-ledger" className="tds-calc-label">
                  TDS Payable Ledger (Cr)
                </label>
                <select
                  id="tds-adv-tds-ledger"
                  value={tdsPayableLedgerId}
                  onChange={(e) => setTdsPayableLedgerId(e.target.value)}
                  className="tds-calc-input"
                >
                  <option value="">
                    {calcResult?.tdsPayableLedger?.name || 'Auto: TDS Payable A/c'}
                  </option>
                  {tdsPayableLedgers.map((l) => (
                    <option key={l._id} value={l._id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="tds-adv-debit-ledger" className="tds-calc-label">
                  Vendor Advance Debit Ledger (Dr)
                </label>
                <select
                  id="tds-adv-debit-ledger"
                  value={advanceLedgerId}
                  onChange={(e) => setAdvanceLedgerId(e.target.value)}
                  className="tds-calc-input"
                >
                  <option value="">Selected Vendor Ledger (Default)</option>
                  {advanceAccountLedgers.map((l) => (
                    <option key={l._id} value={l._id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="tds-adv-ref" className="tds-calc-label">
                  UTR / Cheque / Ref #
                </label>
                <input
                  id="tds-adv-ref"
                  type="text"
                  placeholder="Optional ref / UTR #"
                  value={instrumentNumber}
                  onChange={(e) => {
                    setInstrumentNumber(e.target.value);
                    setReferenceNumber(e.target.value);
                  }}
                  className="tds-calc-input"
                />
              </div>
            </div>

            <div>
              <input
                type="text"
                placeholder="Narration / Payment remarks (optional)..."
                value={narration}
                onChange={(e) => setNarration(e.target.value)}
                className="tds-calc-input"
              />
            </div>

            {/* Live Result & Double-Entry Preview Card */}
            <div className="tds-calc-summary">
              <div className="tds-calc-summary-row">
                <span>Dr Vendor Advance (Gross Advance):</span>
                <span className="tds-calc-summary-val">{formatINR(grossDisplay)}</span>
              </div>

              <div className="tds-calc-summary-row">
                <span>
                  Cr TDS Payable ({calcResult?.tdsSection || tdsSectionCode} @ {calcResult?.tdsRate ?? tdsRate}%):
                </span>
                <span className="tds-calc-summary-val tds-calc-summary-val--tds">
                  {formatINR(tdsDisplay)}
                </span>
              </div>

              <div className="tds-calc-summary-total">
                <span>Cr Bank / Cash (Net Disbursed to Vendor):</span>
                <span className="tds-calc-summary-net">{formatINR(netDisplay)}</span>
              </div>
            </div>

            {/* Action Status Message */}
            {actionMessage && (
              <div
                style={{
                  padding: '0.6rem 0.85rem',
                  borderRadius: '8px',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  backgroundColor: actionMessage.type === 'success' ? '#ecfdf5' : '#fef2f2',
                  border: `1px solid ${actionMessage.type === 'success' ? '#a7f3d0' : '#fecaca'}`,
                  color: actionMessage.type === 'success' ? '#065f46' : '#b91c1c',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '0.5rem',
                }}
              >
                <span>{actionMessage.text}</span>
                {activeVoucher && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={handleNewAdvanceEntry}
                    style={{ padding: '2px 8px', fontSize: '0.72rem' }}
                  >
                    New Entry
                  </button>
                )}
              </div>
            )}

            {/* Statutory Note */}
            <div className="tds-calc-note">
              <Info size={16} style={{ flexShrink: 0, marginTop: '2px' }} aria-hidden="true" />
              <span>
                Calculation alone creates no accounting entry. Use <strong>Save as Draft</strong> to stage or{' '}
                <strong>Post Payment</strong> to update Vendor Advance, Bank/Cash, and TDS Payable balances in the General Ledger.
              </span>
            </div>
          </>
        )}

        {activeTab === 'advances' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <p style={{ margin: 0, fontSize: '0.8rem', color: '#64748b' }}>
                Eligible posted advance vouchers for the selected vendor &amp; purchase invoice linking:
              </p>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={fetchPartyAdvancesAndBills}
                style={{ padding: '4px 10px', fontSize: '0.75rem', display: 'flex', alignItems: 'center', gap: '4px' }}
              >
                <RefreshCw size={13} /> Refresh
              </button>
            </div>

            {!selectedVendorId ? (
              <div className="tds-calc-empty">Select a Vendor Ledger above to view prior advances and link invoices.</div>
            ) : loadingAdvances ? (
              <div className="tds-calc-empty">Loading party prior advances...</div>
            ) : advances.length === 0 ? (
              <div className="tds-calc-empty">No open unadjusted advances found for this vendor.</div>
            ) : (
              <>
                <div className="tds-calc-advances-wrap">
                  <table className="erp-table">
                    <thead>
                      <tr>
                        <th scope="col">Select</th>
                        <th scope="col">Advance Ref #</th>
                        <th scope="col">Date</th>
                        <th scope="col" className="num-col">Gross Amount</th>
                        <th scope="col" className="num-col">TDS Deducted</th>
                        <th scope="col" className="num-col">Unadjusted Balance</th>
                        <th scope="col">Details</th>
                      </tr>
                    </thead>
                    <tbody>
                      {advances.map((adv) => {
                        const isSel = String(adv._id) === String(selectedLinkAdvanceId);
                        return (
                          <tr key={adv._id} style={{ backgroundColor: isSel ? '#eff6ff' : undefined }}>
                            <td>
                              <input
                                type="radio"
                                name="selectedLinkAdvance"
                                checked={isSel}
                                onChange={() => {
                                  setSelectedLinkAdvanceId(adv._id);
                                  setLinkBillAllocMap({});
                                }}
                              />
                            </td>
                            <td style={{ fontFamily: 'monospace', fontWeight: 700 }}>{adv.voucherNumber}</td>
                            <td style={{ color: '#64748b' }}>
                              {adv.date ? new Date(adv.date).toLocaleDateString('en-IN') : '-'}
                            </td>
                            <td className="num-col" style={{ fontFamily: 'monospace' }}>
                              {formatINR(adv.grossAdvanceAmount)}
                            </td>
                            <td className="num-col" style={{ fontFamily: 'monospace', color: '#4f46e5', fontWeight: 700 }}>
                              {formatINR(adv.tdsDeductedOnAdvance)}
                              {adv.tdsSection && (
                                <span style={{ display: 'block', fontSize: '0.68rem', color: '#64748b', fontFamily: 'inherit', fontWeight: 500 }}>
                                  {adv.tdsSection} ({adv.tdsRate}%)
                                </span>
                              )}
                            </td>
                            <td className="num-col" style={{ fontFamily: 'monospace', color: '#059669', fontWeight: 700 }}>
                              {formatINR(adv.availableAdvance)}
                            </td>
                            <td>
                              <button
                                type="button"
                                className="btn btn-secondary"
                                onClick={() => handleViewTdsDetails(adv._id)}
                                style={{ padding: '2px 7px', fontSize: '0.72rem' }}
                              >
                                View
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Link Selected Advance with Purchase Invoices */}
                {selectedAdvanceForLink && (
                  <div style={{ border: '1px solid #cbd5e1', borderRadius: '8px', padding: '0.85rem', backgroundColor: '#f8fafc' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                      <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                        <Link2 size={15} color="#2563eb" />
                        <span>
                          Link Advance <strong>{selectedAdvanceForLink.voucherNumber}</strong> (Available:{' '}
                          {formatINR(selectedAdvanceForLink.availableAdvance)}) to Purchase Invoices
                        </span>
                      </div>
                      <span style={{ fontSize: '0.76rem', fontWeight: 600, color: totalBillLinkInput > selectedAdvanceForLink.availableAdvance ? '#dc2626' : '#059669' }}>
                        Total to Link: {formatINR(totalBillLinkInput)}
                      </span>
                    </div>

                    {openBills.length === 0 ? (
                      <div style={{ fontSize: '0.78rem', color: '#64748b', padding: '0.5rem 0' }}>
                        No open unpaid purchase invoices found for this vendor.
                      </div>
                    ) : (
                      <>
                        <div className="tds-calc-advances-wrap" style={{ maxHeight: '190px', overflowY: 'auto' }}>
                          <table className="erp-table">
                            <thead>
                              <tr>
                                <th>Invoice / Bill Ref</th>
                                <th>Date</th>
                                <th className="num-col">Pending Balance</th>
                                <th className="num-col">Adjust Amount (₹)</th>
                              </tr>
                            </thead>
                            <tbody>
                              {openBills.map((b) => {
                                const key = b.voucherId || b.id;
                                const maxCap = Math.min(b.remainingAmount || 0, selectedAdvanceForLink.availableAdvance || 0);
                                return (
                                  <tr key={key}>
                                    <td style={{ fontWeight: 600 }}>
                                      {b.billReference}
                                      {b.isPaymentHold && (
                                        <span style={{ marginLeft: 6, fontSize: '0.68rem', color: '#dc2626' }}>(On Hold)</span>
                                      )}
                                    </td>
                                    <td style={{ color: '#64748b' }}>
                                      {b.billDate ? new Date(b.billDate).toLocaleDateString('en-IN') : '-'}
                                    </td>
                                    <td className="num-col" style={{ fontFamily: 'monospace' }}>
                                      {formatINR(b.remainingAmount)}
                                    </td>
                                    <td className="num-col">
                                      <input
                                        type="number"
                                        min="0"
                                        max={maxCap}
                                        step="0.01"
                                        disabled={b.isPaymentHold || !canLinkAdvance}
                                        value={linkBillAllocMap[key] ?? ''}
                                        onChange={(e) => {
                                          const raw = e.target.value;
                                          setLinkBillAllocMap((prev) => ({
                                            ...prev,
                                            [key]: raw === '' ? '' : Math.min(maxCap, Math.max(0, parseFloat(raw) || 0)),
                                          }));
                                        }}
                                        placeholder="0.00"
                                        style={{ width: '115px', textAlign: 'right', padding: '3px 6px', borderRadius: '4px', border: '1px solid #cbd5e1', fontFamily: 'monospace' }}
                                      />
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                        {canLinkAdvance && (
                          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '0.6rem' }}>
                            <button
                              type="button"
                              className="btn btn-primary"
                              disabled={linkingAdvance || totalBillLinkInput <= 0}
                              onClick={handleLinkAdvanceToBills}
                              style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.8rem' }}
                            >
                              <Link2 size={14} />
                              <span>{linkingAdvance ? 'Linking...' : 'Link Advance to Purchase Invoice(s)'}</span>
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {activeTab === 'history' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <p style={{ margin: 0, fontSize: '0.8rem', color: '#64748b' }}>
                Advance Payment &amp; TDS Deduction History {selectedVendorId ? '(Filtered by Selected Vendor)' : '(All Vendors)'}:
              </p>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={fetchAdvanceHistory}
                style={{ padding: '4px 10px', fontSize: '0.75rem', display: 'flex', alignItems: 'center', gap: '4px' }}
              >
                <RefreshCw size={13} /> Refresh
              </button>
            </div>

            {loadingHistory ? (
              <div className="tds-calc-empty">Loading advance payment &amp; TDS deduction history...</div>
            ) : historyList.length === 0 ? (
              <div className="tds-calc-empty">No advance payment transactions recorded yet.</div>
            ) : (
              <div className="tds-calc-advances-wrap" style={{ maxHeight: '320px', overflowY: 'auto' }}>
                <table className="erp-table">
                  <thead>
                    <tr>
                      <th>Voucher #</th>
                      <th>Date / FY</th>
                      <th>Vendor</th>
                      <th>TDS Provision</th>
                      <th className="num-col">Gross</th>
                      <th className="num-col">TDS</th>
                      <th className="num-col">Net Paid</th>
                      <th>Status &amp; Audit</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {historyList.map((item) => (
                      <tr key={item._id}>
                        <td style={{ fontFamily: 'monospace', fontWeight: 700 }}>{item.voucherNumber}</td>
                        <td>
                          <div>{item.date ? new Date(item.date).toLocaleDateString('en-IN') : '-'}</div>
                          <span style={{ fontSize: '0.68rem', color: '#64748b' }}>{item.tdsFinancialYear || '-'}</span>
                        </td>
                        <td>{item.party?.name || '-'}</td>
                        <td>
                          <div style={{ fontWeight: 600, fontSize: '0.75rem' }}>{item.tdsSection || '-'}</div>
                          <span style={{ fontSize: '0.68rem', color: '#64748b' }}>
                            {item.tdsRate || 0}% • {item.tdsCalculationMode || 'Normal'}
                          </span>
                        </td>
                        <td className="num-col" style={{ fontFamily: 'monospace' }}>
                          {formatINR(item.grossAdvanceAmount || item.docValue || item.totalDebit)}
                        </td>
                        <td className="num-col" style={{ fontFamily: 'monospace', color: '#4f46e5', fontWeight: 700 }}>
                          {formatINR(item.tdsDeductedOnAdvance)}
                        </td>
                        <td className="num-col" style={{ fontFamily: 'monospace', color: '#059669', fontWeight: 700 }}>
                          {formatINR(item.netDisbursedAmount)}
                        </td>
                        <td>
                          <span
                            style={{
                              fontSize: '0.68rem',
                              fontWeight: 700,
                              padding: '2px 6px',
                              borderRadius: '9999px',
                              backgroundColor: item.status === 'posted' ? '#dcfce7' : item.status === 'cancelled' ? '#fee2e2' : '#fef3c7',
                              color: item.status === 'posted' ? '#166534' : item.status === 'cancelled' ? '#991b1b' : '#92400e',
                            }}
                          >
                            {String(item.status || '').toUpperCase()}
                          </span>
                          <div style={{ fontSize: '0.67rem', color: '#64748b', marginTop: '2px' }}>
                            By: {item.postedBy?.name || item.createdBy?.name || 'System'}
                          </div>
                        </td>
                        <td>
                          <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              onClick={() => handleViewTdsDetails(item._id)}
                              style={{ padding: '2px 7px', fontSize: '0.7rem' }}
                              title="View TDS Details"
                            >
                              <Eye size={12} />
                            </button>
                            {item.status === 'draft' && canPostDraft && (
                              <button
                                type="button"
                                className="btn btn-primary"
                                disabled={submitting}
                                onClick={() => handlePostSavedDraft(item._id)}
                                style={{ padding: '2px 8px', fontSize: '0.7rem' }}
                                title="Post Draft Advance Payment"
                              >
                                Post
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="tds-calc-footer" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
        <button type="button" onClick={onClose} className="btn btn-secondary">
          Close
        </button>

        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginLeft: 'auto' }}>
          <button
            type="button"
            onClick={() => handleViewTdsDetails(activeVoucher?._id || null)}
            disabled={loadingDetails || (!calcResult && !activeVoucher)}
            className="btn btn-secondary"
            style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}
          >
            <Eye size={14} aria-hidden="true" />
            <span>View TDS Details</span>
          </button>

          {activeTab === 'calculator' && canCreateAdvance && (!activeVoucher || activeVoucher.status === 'draft') && (
            <button
              type="button"
              onClick={() => handleCreateOrPostAdvance('draft')}
              disabled={submitting || Boolean(calcError) || Boolean(activeVoucher?.status === 'draft')}
              className="btn btn-secondary"
              style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}
            >
              <Save size={14} aria-hidden="true" />
              <span>{activeVoucher?.status === 'draft' ? 'Saved as Draft' : 'Save as Draft'}</span>
            </button>
          )}

          {activeTab === 'calculator' && (canPostAdvance || (activeVoucher?.status === 'draft' && canPostDraft)) && (
            <button
              type="button"
              onClick={() => handleCreateOrPostAdvance('posted')}
              disabled={submitting || Boolean(calcError) || activeVoucher?.status === 'posted'}
              className="btn btn-primary"
              style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', backgroundColor: '#059669', borderColor: '#059669' }}
            >
              <Send size={14} aria-hidden="true" />
              <span>
                {activeVoucher?.status === 'posted'
                  ? 'Posted'
                  : activeVoucher?.status === 'draft'
                  ? 'Post Payment'
                  : 'Create & Post Advance'}
              </span>
            </button>
          )}

          {onApply && activeTab === 'calculator' && (
            <button
              type="button"
              onClick={() => {
                onApply({
                  vendorLedgerId: selectedVendorId || null,
                  date: transactionDate,
                  calculationMode,
                  tdsSection: calcResult?.tdsSection || tdsSectionCode,
                  tdsSectionCode,
                  tdsRate: calcResult?.tdsRate ?? tdsRate,
                  grossAmount: grossDisplay,
                  tdsAmount: tdsDisplay,
                  netDisbursedAmount: netDisplay,
                  tdsPayableLedgerId: tdsPayableLedgerId || calcResult?.tdsPayableLedger?._id || null,
                  tdsConfigurationId: currentSectionObj?.tdsConfigurationId || null,
                  tdsAct: calcResult?.actName || sectionOptionsMeta.actName,
                  tdsFinancialYear: calcResult?.financialYear || sectionOptionsMeta.financialYear,
                  tdsPartyType: calcResult?.partyType || partyType,
                  tdsVendorPan: calcResult?.vendorPan || vendorPanOverride,
                  tdsPanAvailable: calcResult?.isPanValid ?? true,
                  tdsThresholdAmount: calcResult?.aggregateThresholdAmount || 0,
                  tdsPriorCumulativeAmount: calcResult?.priorCumulativeAmount || 0,
                  tdsThresholdCrossed: calcResult?.thresholdCrossed ?? true,
                  tdsCalculationDetails: calcResult || null,
                });
                onClose();
              }}
              className="btn btn-primary"
            >
              <span>Apply to Voucher</span>
              <ArrowRight size={14} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </dialog>
  );
}
