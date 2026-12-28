import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useBranch } from '../../context/BranchContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import {
  getNextVoucherNumber,
  createVoucher,
  updateVoucher,
  cancelVoucher,
  deleteDraftVoucher,
} from '../../api/vouchers.js';
import { listVoucherTypes } from '../../api/voucherTypes.js';
import { listLedgers } from '../../api/ledgers.js';
import NarrationField from '../../components/common/NarrationField.jsx';
import { useSyncNotification } from '../../context/NotificationContext.jsx';
import { notify } from '../../utils/notificationStore.js';
import {
  FileText,
  Receipt,
  Plus,
  Trash2,
  RotateCcw,
  Printer,
  Save,
  Eye,
  LogOut,
  Calendar,
  Hash,
  Percent,
  Calculator,
  CheckCircle2,
  AlertCircle,
  Search,
  Building2,
  GitBranch,
  X,
  ArrowRight,
  ShieldCheck,
  Check,
  RefreshCw,
  Clock,
  Layers,
  FileMinus2,
  Coins,
  BadgePercent,
  Lock,
  Unlock,
} from 'lucide-react';
import {
  applySmartAutoBalance,
  getBalancingRowDefaults,
  calculateVoucherTotals,
  parseAmount,
} from '../../utils/voucherBalancing.js';
import { numberToWords } from '../../utils/numberToWords.js';
import { todayInput } from '../../utils/localDate.js';
import {
  askCancelReason,
  describeVoucher,
  listPageVouchers,
  matchesVoucherSearch,
  saveBlockReason,
  saveWarnings,
  voucherPartyName,
  voucherRights,
} from '../../utils/voucherEntry.js';
import { useVoucherSaveGuard } from '../../hooks/useVoucherSaveGuard.js';
import AmountInput from '../../components/common/AmountInput.jsx';
import BillAllocationSection from '../../components/common/BillAllocationSection.jsx';
import LockedVoucherNotice from '../../components/common/LockedVoucherNotice.jsx';

const CREDIT_NOTE_REFERENCES = [
  'CREDITORS CREDIT NOTE',
  'DEBTORS CREDIT NOTE',
  'SALES RETURN',
  'DEFICIENT GOODS / REJECTIONS',
  'RATE DIFFERENCE / PRICE ADJUSTMENT',
  'POST SALE DISCOUNT / REBATE',
  'CORRECTION IN INVOICE',
  'OTHER CREDIT NOTE',
];

const GST_RATES = [0, 5, 12, 18, 28];

export default function CreditNotePage() {
  const navigate = useNavigate();
  const { selectedCompany } = useCompany();
  const { selectedBranch, authorizedBranches = [], hasBranchesInCompany } = useBranch() || {};
  const { hasPermission, isSuperAdmin, user } = useAuth();

  // Reference metadata
  const [voucherTypes, setVoucherTypes] = useState([]);
  const [ledgers, setLedgers] = useState([]);
  const [loadingInit, setLoadingInit] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState(null); // { type: 'success' | 'error', text: '' }
  useSyncNotification(message?.text || '', message?.type || 'info');

  // Header / General Info Form State
  const [voucherTypeId, setVoucherTypeId] = useState('');
  const [voucherNumber, setVoucherNumber] = useState('');
  const [isManualNumberOverride, setIsManualNumberOverride] = useState(false);
  const [creditNoteRef, setCreditNoteRef] = useState('');
  const [voucherDate, setVoucherDate] = useState(todayInput);
  const [refDate, setRefDate] = useState('');
  const [reference, setReference] = useState('CREDITORS CREDIT NOTE');
  const [docValue, setDocValue] = useState('');
  const [narration, setNarration] = useState('');
  const [branchId, setBranchId] = useState('');

  // Loaded existing voucher state (when viewing/editing)
  const [loadedVoucherId, setLoadedVoucherId] = useState(null);
  const [loadedVoucherStatus, setLoadedVoucherStatus] = useState(null);
  const [loadedVoucherLabel, setLoadedVoucherLabel] = useState('');
  const [formKey, setFormKey] = useState(0);
  const [loadedAllocation, setLoadedAllocation] = useState(null);
  const [billAllocationData, setBillAllocationData] = useState(null);
  const rights = voucherRights(hasPermission, { voucherId: loadedVoucherId, status: loadedVoucherStatus });

  // Accounting Rows: Array of { id, type: 'Dr'|'Cr', ledgerId, accountCode, accountHead, hsnCode, debit, credit, gstRate, taxAmount, isRcm, rcmAmount }
  const [rows, setRows] = useState([
    {
      id: 1,
      type: 'Dr',
      ledgerId: '',
      accountCode: '',
      accountHead: '',
      hsnCode: '',
      debit: '',
      credit: '',
      gstRate: 0,
      taxAmount: 0,
      isRcm: false,
      rcmAmount: 0,
    },
    {
      id: 2,
      type: 'Cr',
      ledgerId: '',
      accountCode: '',
      accountHead: '',
      hsnCode: '',
      debit: '',
      credit: '',
      gstRate: 0,
      taxAmount: 0,
      isRcm: false,
      rcmAmount: 0,
    },
  ]);

  // Modals
  const [viewModalOpen, setViewModalOpen] = useState(false);
  const [existingVouchers, setExistingVouchers] = useState([]);
  const [loadingExisting, setLoadingExisting] = useState(false);
  const [viewSearchQuery, setViewSearchQuery] = useState('');

  const [printModalOpen, setPrintModalOpen] = useState(false);
  const [voucherToPrint, setVoucherToPrint] = useState(null);

  // Active ledger selector modal
  const [ledgerModalRowIndex, setLedgerModalRowIndex] = useState(null);
  const [ledgerSearchTerm, setLedgerSearchTerm] = useState('');

  // Tax calculation modal for a specific row
  const [taxModalRowIndex, setTaxModalRowIndex] = useState(null);
  const [taxModalConfig, setTaxModalConfig] = useState({
    gstRate: 18,
    isInterstate: false,
    isRcm: false,
  });

  const effectiveBranchId = useMemo(() => {
    if (branchId) return branchId;
    if (selectedBranch && selectedBranch._id) return selectedBranch._id;
    if (authorizedBranches.length === 1) return authorizedBranches[0]._id;
    return null;
  }, [branchId, selectedBranch, authorizedBranches]);
  const needsBranch = !effectiveBranchId && Boolean(hasBranchesInCompany);

  // Financial Year string
  const fyString = useMemo(() => {
    if (!selectedCompany?.financialYearFrom) return 'FY: 2026-27';
    const startYear = new Date(selectedCompany.financialYearFrom).getFullYear();
    return `FY: ${startYear}-${(startYear + 1).toString().slice(-2)}`;
  }, [selectedCompany]);

  // Load masters (Voucher Types & Ledgers)
  const loadMasters = useCallback(async () => {
    if (!selectedCompany?._id) return;
    try {
      setLoadingInit(true);
      const [vtRes, ledgRes] = await Promise.all([
        listVoucherTypes(selectedCompany._id),
        listLedgers(selectedCompany._id, { limit: 1000, isActive: true }),
      ]);

      const rawVt = vtRes?.data !== undefined ? vtRes.data : vtRes;
      const vTypes = Array.isArray(rawVt) ? rawVt : rawVt?.voucherTypes || [];
      setVoucherTypes(vTypes);

      // Default to Credit Note voucher type
      const defaultVt =
        vTypes.find((vt) => vt.category === 'Credit Note') ||
        vTypes.find((vt) => vt.name?.toLowerCase().includes('credit note')) ||
        vTypes[0];

      if (defaultVt && !voucherTypeId) {
        setVoucherTypeId(defaultVt._id);
      }

      const rawLedg = ledgRes?.data !== undefined ? ledgRes.data : ledgRes;
      const ledgerList = Array.isArray(rawLedg) ? rawLedg : rawLedg?.ledgers || [];
      setLedgers(ledgerList);
    } catch (err) {
      console.error('Failed to load masters for Credit Note:', err);
      setMessage({ type: 'error', text: err.message || 'Failed to load initial masters' });
    } finally {
      setLoadingInit(false);
    }
  }, [selectedCompany, voucherTypeId]);

  useEffect(() => {
    loadMasters();
  }, [loadMasters]);

  // Fetch next voucher number
  const fetchNextNumber = useCallback(async () => {
    if (!selectedCompany?._id || !voucherTypeId || loadedVoucherId) return;
    try {
      const res = await getNextVoucherNumber(selectedCompany._id, voucherTypeId, voucherDate, effectiveBranchId);
      const num = res?.voucherNumber || res?.nextNumber || res?.data?.voucherNumber || '';
      if (num) {
        setVoucherNumber(num);
      }
    } catch (err) {
      console.warn('Could not auto-generate credit note voucher number:', err.message);
    }
  }, [selectedCompany, voucherTypeId, effectiveBranchId, voucherDate, loadedVoucherId]);

  useEffect(() => {
    fetchNextNumber();
  }, [fetchNextNumber]);

  // Row Manipulation Handlers
  const handleAddRow = () => {
    const nextId = rows.length > 0 ? Math.max(...rows.map((r) => r.id)) + 1 : 1;
    const balancing = getBalancingRowDefaults(rows);
    setRows([
      ...rows,
      {
        id: nextId,
        type: balancing.type,
        ledgerId: '',
        accountCode: '',
        accountHead: '',
        hsnCode: '',
        debit: balancing.debit,
        credit: balancing.credit,
        isAutoBalanced: balancing.isAutoBalanced,
        isManual: false,
        gstRate: 0,
        taxAmount: 0,
        isRcm: false,
        rcmAmount: 0,
      },
    ]);
  };

  const handleDeleteRow = (index) => {
    if (rows.length <= 1) {
      alert('Voucher must have at least one entry row.');
      return;
    }
    setRows(rows.filter((_, i) => i !== index));
  };

  const handleClearEntries = () => {
    if (window.confirm('Are you sure you want to clear all entry rows?')) {
      setRows([
        { id: 1, type: 'Dr', ledgerId: '', accountCode: '', accountHead: '', hsnCode: '', debit: docValue || '', credit: '', gstRate: 0, taxAmount: 0, isRcm: false, rcmAmount: 0 },
        { id: 2, type: 'Cr', ledgerId: '', accountCode: '', accountHead: '', hsnCode: '', debit: '', credit: docValue || '', gstRate: 0, taxAmount: 0, isRcm: false, rcmAmount: 0 },
      ]);
    }
  };

  const handleRowTypeChange = (index, newType) => {
    const copy = [...rows];
    const r = copy[index];
    if (newType === 'Dr') {
      copy[index] = { ...r, type: 'Dr', debit: r.credit || r.debit || '', credit: '', isManual: true, isAutoBalanced: false };
    } else {
      copy[index] = { ...r, type: 'Cr', credit: r.debit || r.credit || '', debit: '', isManual: true, isAutoBalanced: false };
    }
    setRows(copy);
  };

  const handleRowAmountChange = (index, field, value) => {
    setRows((prev) => {
      const balanced = applySmartAutoBalance(prev, index, field, value);
      return balanced.map((r) => {
        const numAmt = parseFloat(r.debit || r.credit) || 0;
        let newTax = 0;
        let newRcm = 0;
        if (r.gstRate > 0) {
          newTax = Math.round(((numAmt * r.gstRate) / 100) * 100) / 100;
          if (r.isRcm) newRcm = newTax;
        }
        return {
          ...r,
          taxAmount: newTax,
          rcmAmount: newRcm,
        };
      });
    });
  };

  const handleRowHsnChange = (index, val) => {
    const copy = [...rows];
    copy[index].hsnCode = val;
    setRows(copy);
  };

  // Direct Account Code input handler
  const handleAccountCodeInput = (index, codeVal) => {
    const copy = [...rows];
    // A new row object, so everything that depends on the row sees the party change
    copy[index] = { ...copy[index], accountCode: codeVal };
    const matched = ledgers.find((l) => (l.code || '').toLowerCase() === codeVal.trim().toLowerCase());
    if (matched) {
      copy[index].ledgerId = matched._id;
      copy[index].accountHead = matched.name || '';
      if (matched.hsnCode && !copy[index].hsnCode) {
        copy[index].hsnCode = matched.hsnCode;
      }
      if (matched.gstRate && !copy[index].gstRate) {
        copy[index].gstRate = matched.gstRate;
      }
    }
    setRows(copy);
  };

  // Select ledger from modal
  const handleSelectLedgerForRow = (ledger) => {
    if (ledgerModalRowIndex === null) return;
    const copy = [...rows];
    copy[ledgerModalRowIndex] = {
      ...copy[ledgerModalRowIndex],
      ledgerId: ledger._id,
      accountCode: ledger.code || '',
      accountHead: ledger.name || '',
      hsnCode: ledger.hsnCode || copy[ledgerModalRowIndex].hsnCode || '',
      gstRate: ledger.gstRate !== undefined ? ledger.gstRate : copy[ledgerModalRowIndex].gstRate || 0,
    };
    setRows(copy);
    setLedgerModalRowIndex(null);
    setLedgerSearchTerm('');
  };

  // Open Tax Config Modal for Row
  const handleOpenTaxModal = (index) => {
    const r = rows[index];
    setTaxModalRowIndex(index);
    setTaxModalConfig({
      gstRate: r.gstRate || 18,
      isInterstate: false,
      isRcm: Boolean(r.isRcm),
    });
  };

  // Apply Tax from Modal
  const handleApplyTaxModal = () => {
    if (taxModalRowIndex === null) return;
    const copy = [...rows];
    const r = copy[taxModalRowIndex];
    const baseAmt = r.type === 'Dr' ? parseFloat(r.debit) || 0 : parseFloat(r.credit) || 0;
    const rate = Number(taxModalConfig.gstRate) || 0;
    const taxVal = rate > 0 && baseAmt > 0 ? Math.round(((baseAmt * rate) / 100) * 100) / 100 : 0;
    const rcmVal = taxModalConfig.isRcm ? taxVal : 0;

    copy[taxModalRowIndex] = {
      ...r,
      gstRate: rate,
      isRcm: Boolean(taxModalConfig.isRcm),
      taxAmount: taxVal,
      rcmAmount: rcmVal,
    };
    setRows(copy);
    setTaxModalRowIndex(null);
  };

  // Totals & Double Entry Validation Calculation
  const { totalDebit, totalCredit, totalTaxAmount, totalRcmAmount, difference, isBalanced } = useMemo(() => {
    const baseTotals = calculateVoucherTotals(rows);
    let tax = 0;
    let rcm = 0;
    rows.forEach((r) => {
      tax += r.taxAmount || 0;
      rcm += r.rcmAmount || 0;
    });
    return {
      ...baseTotals,
      totalTaxAmount: Math.round(tax * 100) / 100,
      totalRcmAmount: Math.round(rcm * 100) / 100,
    };
  }, [rows]);

  // Sync Doc Value with Total Debit if empty
  const handleDocValueChange = (val) => {
    setDocValue(val);
    const num = parseFloat(val) || 0;
    if (num > 0) {
      setRows((prev) => {
        if (prev.length >= 2) {
          const copy = [...prev];
          if (copy[0].type === 'Dr' && (!copy[0].debit || parseFloat(copy[0].debit) === 0)) {
            copy[0] = { ...copy[0], debit: num.toString(), credit: '' };
          }
          if (copy[1].type === 'Cr' && (!copy[1].credit || parseFloat(copy[1].credit) === 0)) {
            copy[1] = { ...copy[1], credit: num.toString(), debit: '' };
          }
          return copy;
        }
        return prev;
      });
    }
  };

  const blankRows = () => [
    { id: 1, type: 'Dr', ledgerId: '', accountCode: '', accountHead: '', hsnCode: '', debit: '', credit: '', gstRate: 0, taxAmount: 0, isRcm: false, rcmAmount: 0 },
    { id: 2, type: 'Cr', ledgerId: '', accountCode: '', accountHead: '', hsnCode: '', debit: '', credit: '', gstRate: 0, taxAmount: 0, isRcm: false, rcmAmount: 0 },
  ];

  const resetForm = () => {
    if (loadedVoucherId) {
      setVoucherTypeId('');
      setVoucherDate(todayInput());
    }
    setLoadedVoucherId(null);
    setLoadedVoucherStatus(null);
    setLoadedVoucherLabel('');
    setIsManualNumberOverride(false);
    setBranchId('');
    setCreditNoteRef('');
    setRefDate('');
    setDocValue('');
    setNarration('');
    setRows(blankRows());
    setLoadedAllocation(null);
    setBillAllocationData(null);
    setFormKey((key) => key + 1);
    renewIdempotencyKey();
    fetchNextNumber();
  };

  // The party is the first credit row; its bills are settled by everything credited to it
  const partyLedgerId = rows.find((r) => r.type === 'Cr')?.ledgerId || '';
  const allocationParty = useMemo(
    () => ledgers.find((l) => l._id === partyLedgerId) || partyLedgerId,
    [ledgers, partyLedgerId]
  );
  const partyAmount = rows
    .filter((r) => r.type === 'Cr' && r.ledgerId === partyLedgerId)
    .reduce((sum, r) => sum + parseAmount(r.credit), 0);

  const handleFullClear = () => {
    if (window.confirm('Reset Credit Note form? Any unsaved edits will be discarded.')) {
      resetForm();
      setMessage(null);
    }
  };

  // Load Existing Saved Credit Notes
  const loadPageVouchers = async (search) => {
    if (!selectedCompany?._id) return;
    try {
      setLoadingExisting(true);
      setExistingVouchers(
        await listPageVouchers(selectedCompany._id, voucherTypes, { category: 'Credit Note', search })
      );
    } catch (err) {
      setExistingVouchers([]);
      setMessage({ type: 'error', text: err.message || 'Could not load the saved vouchers.' });
    } finally {
      setLoadingExisting(false);
    }
  };

  const handleOpenViewModal = () => {
    setViewSearchQuery('');
    setViewModalOpen(true);
    loadPageVouchers();
  };

  const handleSelectExistingVoucher = (v) => {
    if (!v) return;
    setLoadedVoucherId(v._id);
    setLoadedVoucherStatus(v.status);
    setLoadedVoucherLabel(describeVoucher(v));
    setIsManualNumberOverride(false);
    setLoadedAllocation({ allocationMethod: v.allocationMethod, billAllocations: v.billAllocations || [] });
    setFormKey((key) => key + 1);
    setVoucherTypeId(v.voucherType?._id || v.voucherType || voucherTypeId);
    setVoucherNumber(v.voucherNumber || '');
    setCreditNoteRef(v.creditNoteNumber || v.referenceNumber || '');
    setVoucherDate(v.date ? new Date(v.date).toISOString().split('T')[0] : '');
    setRefDate(v.referenceDate ? new Date(v.referenceDate).toISOString().split('T')[0] : '');
    setReference(v.referenceType || 'CREDITORS CREDIT NOTE');
    setDocValue(v.docValue ? v.docValue.toString() : (v.totalDebit || '').toString());
    setNarration(v.narration || '');
    if (v.branch) {
      setBranchId(v.branch._id || v.branch);
    }

    if (Array.isArray(v.entries) && v.entries.length > 0) {
      const loadedRows = v.entries.map((entry, idx) => ({
        id: idx + 1,
        type: entry.type || (entry.debit > 0 ? 'Dr' : 'Cr'),
        ledgerId: entry.ledger?._id || entry.ledger || '',
        accountCode: entry.ledger?.code || '',
        accountHead: entry.ledger?.name || entry.accountHead || '',
        hsnCode: entry.hsnCode || '',
        debit: entry.debit ? entry.debit.toString() : (entry.type === 'Dr' ? (entry.amount || '').toString() : ''),
        credit: entry.credit ? entry.credit.toString() : (entry.type === 'Cr' ? (entry.amount || '').toString() : ''),
        gstRate: entry.gstRate || 0,
        taxAmount: entry.taxAmount || 0,
        isRcm: Boolean(entry.isRcm),
        rcmAmount: entry.rcmAmount || 0,
      }));
      setRows(loadedRows);
    }
    setViewModalOpen(false);
    setMessage({ type: 'success', text: `Loaded Voucher ${v.voucherNumber} (${v.status.toUpperCase()})` });
  };

  // Delete / Cancel Loaded Voucher
  const handleDeleteLoadedVoucher = () =>
    runLocked(async () => {
      if (!rights.canRemove) return;
      const isDraft = loadedVoucherStatus === 'draft';
      let reason = null;
      if (isDraft) {
        if (!window.confirm(`Delete the draft ${loadedVoucherLabel}?`)) return;
      } else {
        reason = askCancelReason(loadedVoucherLabel);
        if (!reason) return;
      }
      try {
        setSubmitting(true);
        if (isDraft) {
          await deleteDraftVoucher(selectedCompany._id, loadedVoucherId);
        } else {
          await cancelVoucher(selectedCompany._id, loadedVoucherId, reason);
        }
        resetForm();
        setMessage({ type: 'success', text: `${loadedVoucherLabel} ${isDraft ? 'deleted' : 'cancelled'}.` });
      } catch (err) {
        setMessage({ type: 'error', text: err.message || 'The voucher could not be removed.' });
      } finally {
        setSubmitting(false);
      }
    });

  // Save / Post Credit Note
  const handleSave = (isDraft = false) => runLocked(async () => {
    if (!selectedCompany?._id) {
      alert('Please select an active company.');
      return;
    }
    const blocked = saveBlockReason({ rights, post: !isDraft, needsBranch, rows, allocation: billAllocationData });
    if (blocked) {
      alert(blocked);
      return;
    }
    if (!voucherNumber.trim()) {
      alert('Voucher Number is required.');
      return;
    }
    if (!voucherDate) {
      alert('Voucher Date is required.');
      return;
    }

    const validRows = rows.filter((r) => r.ledgerId && ((parseFloat(r.debit) || 0) > 0 || (parseFloat(r.credit) || 0) > 0));
    if (validRows.length < 2) {
      alert('A valid Credit Note requires at least two balanced ledger entry rows.');
      return;
    }

    if (!isDraft && !isBalanced) {
      alert(`Double-entry unbalanced! Total Debit (₹${totalDebit.toFixed(2)}) must equal Total Credit (₹${totalCredit.toFixed(2)}). Difference is ₹${difference.toFixed(2)}.`);
      return;
    }

    try {
      setSubmitting(true);
      setMessage(null);

      const entriesPayload = validRows.map((r) => {
        const amt = r.type === 'Dr' ? parseFloat(r.debit) || 0 : parseFloat(r.credit) || 0;
        return {
          type: r.type,
          ledger: r.ledgerId,
          amount: amt,
          debit: r.type === 'Dr' ? amt : 0,
          credit: r.type === 'Cr' ? amt : 0,
          hsnCode: r.hsnCode || '',
          gstRate: r.gstRate || 0,
          taxAmount: r.taxAmount || 0,
          isRcm: Boolean(r.isRcm),
          rcmAmount: r.rcmAmount || 0,
        };
      });

      // Party: typically the debtor/customer (Cr entry on credit note)
      const partyEntry = validRows.find((r) => r.type === 'Cr') || validRows[0];

      const payload = {
        voucherType: voucherTypeId,
        voucherNumber: voucherNumber.trim(),
        isManualNumberOverride: Boolean(isManualNumberOverride),
        date: voucherDate,
        branch: effectiveBranchId,
        referenceNumber: creditNoteRef.trim(),
        referenceDate: refDate || null,
        referenceType: reference,
        creditNoteNumber: creditNoteRef.trim(),
        docValue: docValue ? parseFloat(docValue) || 0 : totalDebit,
        taxAmount: totalTaxAmount,
        rcmAmount: totalRcmAmount,
        party: partyEntry ? partyEntry.ledgerId : null,
        allocationMethod: billAllocationData?.allocationMethod || 'None',
        billAllocations: billAllocationData?.billAllocations || [],
        status: isDraft ? 'draft' : 'posted',
        entries: entriesPayload,
        narration: narration.trim(),
      };

      let result;
      if (loadedVoucherId) {
        result = await updateVoucher(selectedCompany._id, loadedVoucherId, payload);
      } else {
        result = await createVoucher(selectedCompany._id, { ...payload, idempotencyKey: idempotencyKeyRef.current });
      }

      const savedVoucher = result?.voucher || result?.data?.voucher || result?.data || result;
      const warnings = saveWarnings(result);
      if (warnings) notify.warning(warnings, { duration: 12000 });
      setMessage({
        type: 'success',
        text: `Credit Note voucher ${savedVoucher.voucherNumber || voucherNumber} ${isDraft ? 'saved as DRAFT' : 'POSTED'} successfully!`,
      });

      if (!isDraft) {
        setVoucherToPrint(savedVoucher);
        setPrintModalOpen(true);
      }

      resetForm();
    } catch (err) {
      console.error('Error saving Credit Note:', err);
      setMessage({ type: 'error', text: err.message || 'Failed to save Credit Note voucher' });
    } finally {
      setSubmitting(false);
    }
  });

  // F6 = Save & Post, Esc = close the open window
  const { runLocked, idempotencyKeyRef, renewIdempotencyKey } = useVoucherSaveGuard({
    onSave: () => handleSave(false),
    onEscape: () => {
      if (viewModalOpen) setViewModalOpen(false);
      if (printModalOpen) setPrintModalOpen(false);
      if (taxModalRowIndex !== null) setTaxModalRowIndex(null);
      if (ledgerModalRowIndex !== null) setLedgerModalRowIndex(null);
    },
    modalOpen: viewModalOpen || printModalOpen || ledgerModalRowIndex !== null || taxModalRowIndex !== null,
  });
  const canPostNow = isBalanced && rights.canPost;

  return (
    <div style={{ padding: '1rem 1.4rem', display: 'flex', flexDirection: 'column', gap: '0.9rem', maxWidth: '1440px', margin: '0 auto' }}>
      {/* 1. Module Breadcrumb & Top Bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.8rem', color: '#64748b' }}>
            <span>Financial Accounting</span>
            <span>/</span>
            <span>Transaction</span>
            <span>/</span>
            <span style={{ color: '#2563eb', cursor: 'pointer' }} onClick={() => navigate('/transaction/accounts-receivable')}>
              Accounts Receivable
            </span>
            <span>/</span>
            <span style={{ fontWeight: 600, color: '#0f172a' }}>Credit Note</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', marginTop: '0.2rem' }}>
            <div
              style={{
                width: '34px',
                height: '34px',
                borderRadius: '8px',
                background: 'linear-gradient(135deg, #7c3aed 0%, #6d28d9 100%)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#fff',
                boxShadow: '0 3px 6px -1px rgba(124, 58, 237, 0.25)',
              }}
            >
              <FileMinus2 size={20} />
            </div>
            <div>
              <h1 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 700, color: '#0f172a', letterSpacing: '-0.01em' }}>
                Credit Note Entry
              </h1>
              <p style={{ margin: 0, fontSize: '0.78rem', color: '#64748b' }}>
                Customer sales returns, price adjustments, GST tax credit & double-entry debtor note adjustments
              </p>
            </div>
          </div>
        </div>

        {/* Badges & Top Action Buttons */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '0.75rem', padding: '0.25rem 0.6rem', borderRadius: '4px', background: '#f5f3ff', color: '#6d28d9', fontWeight: 600, border: '1px solid #ddd6fe' }}>
            {fyString}
          </span>
          <span style={{ fontSize: '0.75rem', padding: '0.25rem 0.6rem', borderRadius: '4px', background: '#f8fafc', color: '#475569', fontWeight: 500, border: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
            <Building2 size={13} />
            <span>{selectedCompany?.name || 'No Company Selected'}</span>
          </span>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleOpenViewModal}
            style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', padding: '0.45rem 0.75rem', fontSize: '0.8rem' }}
            title="Search and view existing Credit Notes"
          >
            <Eye size={14} />
            <span>View Notes</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => navigate('/transaction/accounts-receivable')}
            style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', padding: '0.45rem 0.75rem', fontSize: '0.8rem' }}
          >
            <LogOut size={14} />
            <span>Exit to AR</span>
          </button>
        </div>
      </div>

      {/* Alert Notifications */}
      {message && (
        <div
          style={{
            padding: '0.65rem 0.9rem',
            borderRadius: '6px',
            fontSize: '0.83rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            background: message.type === 'success' ? '#ecfdf5' : '#fef2f2',
            color: message.type === 'success' ? '#065f46' : '#991b1b',
            border: `1px solid ${message.type === 'success' ? '#a7f3d0' : '#fecaca'}`,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            {message.type === 'success' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
            <span style={{ fontWeight: 500 }}>{message.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setMessage(null)}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit' }}
          >
            <X size={14} />
          </button>
        </div>
      )}

      <LockedVoucherNotice
        status={loadedVoucherId ? loadedVoucherStatus : null}
        voucherId={loadedVoucherId}
        label={loadedVoucherLabel}
        canCorrect={rights.canCorrect}
      />

      <fieldset disabled={rights.locked} style={{ display: 'contents' }}>
      {/* 2. Section A: General Info */}
      <div
        style={{
          background: '#ffffff',
          borderRadius: '8px',
          border: '1px solid #e2e8f0',
          padding: '0.9rem 1.1rem',
          boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.05)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.45rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.85rem', fontWeight: 600, color: '#1e293b' }}>
            <FileText size={15} style={{ color: '#7c3aed' }} />
            <span>General Information</span>
          </div>
          {loadedVoucherId && (
            <span style={{ fontSize: '0.73rem', background: '#fef3c7', color: '#92400e', padding: '0.2rem 0.5rem', borderRadius: '4px', fontWeight: 600 }}>
              {rights.locked ? 'Viewing' : 'Editing'}: {voucherNumber} ({loadedVoucherStatus?.toUpperCase()})
            </span>
          )}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.75rem 1rem' }}>
          {/* Voucher (Credit Note Type Dropdown) */}
          <div>
            <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
              Voucher <span style={{ color: '#ef4444' }}>*</span>
            </label>
            <select
              value={voucherTypeId}
              onChange={(e) => setVoucherTypeId(e.target.value)}
              className="form-control"
              style={{
                width: '100%',
                fontSize: '0.82rem',
                padding: '0.4rem 0.6rem',
                borderRadius: '6px',
                border: '1px solid #cbd5e1',
                background: '#f8fafc',
                fontWeight: 600,
                color: '#0f172a',
              }}
            >
              {voucherTypes.map((vt) => (
                <option key={vt._id} value={vt._id}>
                  {vt.name} ({vt.category})
                </option>
              ))}
            </select>
          </div>

          {/* Voucher No. */}
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.25rem' }}>
              <label style={{ fontSize: '0.75rem', fontWeight: 600, color: '#334155', margin: 0 }}>
                Voucher No. <span style={{ color: '#ef4444' }}>*</span>
              </label>
              {!loadedVoucherId && (
                <button
                  type="button"
                  onClick={() => {
                    if (!isManualNumberOverride) {
                      setIsManualNumberOverride(true);
                    } else {
                      setIsManualNumberOverride(false);
                      fetchNextNumber();
                    }
                  }}
                  title={isManualNumberOverride ? 'Revert to auto numbering' : 'Override voucher number manually'}
                  style={{
                    border: 'none',
                    background: isManualNumberOverride ? '#fef3c7' : '#e0f2fe',
                    color: isManualNumberOverride ? '#b45309' : '#0369a1',
                    fontSize: '0.7rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '3px',
                    padding: '1px 5px',
                    borderRadius: '4px',
                  }}
                >
                  {isManualNumberOverride ? <Unlock size={11} /> : <Lock size={11} />}
                  <span>{isManualNumberOverride ? 'Manual' : 'Locked'}</span>
                </button>
              )}
            </div>
            <div style={{ display: 'flex', gap: '0.35rem' }}>
              <input
                type="text"
                value={voucherNumber}
                onChange={(e) => {
                  setVoucherNumber(e.target.value);
                  setIsManualNumberOverride(true);
                }}
                readOnly={!isManualNumberOverride && !loadedVoucherId}
                placeholder="Auto-generated #"
                className="form-control"
                style={{
                  flex: 1,
                  fontSize: '0.82rem',
                  padding: '0.4rem 0.6rem',
                  borderRadius: '6px',
                  border: '1px solid #cbd5e1',
                  fontWeight: 600,
                  color: '#1e293b',
                  backgroundColor: !isManualNumberOverride && !loadedVoucherId ? '#f8fafc' : '#ffffff',
                }}
              />
              <button
                type="button"
                onClick={handleOpenViewModal}
                className="btn btn-secondary"
                style={{ padding: '0.35rem 0.65rem', fontSize: '0.78rem', display: 'flex', alignItems: 'center', gap: '0.25rem' }}
                title="Search existing credit notes"
              >
                <Eye size={13} />
                <span>View</span>
              </button>
            </div>
          </div>

          {/* CreditNote Reference / Number */}
          <div>
            <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
              CreditNote # (Original Ref)
            </label>
            <div style={{ position: 'relative' }}>
              <Hash size={13} style={{ position: 'absolute', left: '0.6rem', top: '0.65rem', color: '#94a3b8' }} />
              <input
                type="text"
                value={creditNoteRef}
                onChange={(e) => setCreditNoteRef(e.target.value)}
                placeholder="e.g. CN-2026-001 or INV/2026/044"
                className="form-control"
                style={{
                  width: '100%',
                  fontSize: '0.82rem',
                  padding: '0.4rem 0.6rem 0.4rem 1.85rem',
                  borderRadius: '6px',
                  border: '1px solid #cbd5e1',
                }}
              />
            </div>
          </div>

          {/* Voucher Date */}
          <div>
            <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
              Voucher Date <span style={{ color: '#ef4444' }}>*</span>
            </label>
            <input
              type="date"
              value={voucherDate}
              onChange={(e) => setVoucherDate(e.target.value)}
              className="form-control"
              style={{
                width: '100%',
                fontSize: '0.82rem',
                padding: '0.4rem 0.6rem',
                borderRadius: '6px',
                border: '1px solid #cbd5e1',
              }}
            />
          </div>

          {/* Ref Date */}
          <div>
            <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
              Ref Date (Original Inv Date)
            </label>
            <input
              type="date"
              value={refDate}
              onChange={(e) => setRefDate(e.target.value)}
              className="form-control"
              style={{
                width: '100%',
                fontSize: '0.82rem',
                padding: '0.4rem 0.6rem',
                borderRadius: '6px',
                border: '1px solid #cbd5e1',
              }}
            />
          </div>

          {/* Reference Dropdown (default CREDITORS CREDIT NOTE) */}
          <div>
            <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
              Reference
            </label>
            <select
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              className="form-control"
              style={{
                width: '100%',
                fontSize: '0.82rem',
                padding: '0.4rem 0.6rem',
                borderRadius: '6px',
                border: '1px solid #cbd5e1',
                background: '#fff',
                fontWeight: 600,
                color: '#334155',
              }}
            >
              {CREDIT_NOTE_REFERENCES.map((ref) => (
                <option key={ref} value={ref}>
                  {ref}
                </option>
              ))}
            </select>
          </div>

          {/* Doc. Value */}
          <div>
            <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
              Doc. Value (₹)
            </label>
            <div style={{ position: 'relative' }}>
              <span style={{ position: 'absolute', left: '0.6rem', top: '0.45rem', fontSize: '0.85rem', color: '#64748b' }}>₹</span>
              <AmountInput
                value={docValue}
                onChange={handleDocValueChange}
                placeholder="0.00"
                className="form-control"
                style={{
                  width: '100%',
                  fontSize: '0.82rem',
                  padding: '0.4rem 0.6rem 0.4rem 1.6rem',
                  borderRadius: '6px',
                  border: '1px solid #cbd5e1',
                  fontWeight: 600,
                  color: '#0f172a',
                }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* 3. Section B: Account Info (Dynamic Grid with HSN/SAC & Tax Buttons) */}
      <div
        style={{
          background: '#ffffff',
          borderRadius: '8px',
          border: '1px solid #e2e8f0',
          padding: '0.9rem 1.1rem',
          boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.05)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.85rem', fontWeight: 600, color: '#1e293b' }}>
            <Layers size={15} style={{ color: '#7c3aed' }} />
            <span>Account Information (Ledger Debits, Credits & GST Breakdown)</span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleClearEntries}
              style={{ fontSize: '0.78rem', padding: '0.35rem 0.65rem' }}
              title="Reset entries to initial state"
            >
              Clear Entries
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleAddRow}
              style={{
                fontSize: '0.78rem',
                padding: '0.35rem 0.75rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.3rem',
                background: '#f5f3ff',
                borderColor: '#ddd6fe',
                color: '#6d28d9',
                fontWeight: 600,
              }}
            >
              <Plus size={14} />
              <span>Add Row</span>
            </button>
          </div>
        </div>

        {/* Dynamic Grid Table */}
        <div style={{ overflowX: 'auto', border: '1px solid #e2e8f0', borderRadius: '6px' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem', textAlign: 'left' }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569', fontWeight: 600 }}>
                <th style={{ padding: '0.55rem 0.65rem', width: '45px', textAlign: 'center' }}>#</th>
                <th style={{ padding: '0.55rem 0.65rem', width: '105px' }}>Type</th>
                <th style={{ padding: '0.55rem 0.65rem', width: '130px' }}>Account Code</th>
                <th style={{ padding: '0.55rem 0.65rem' }}>Account Head (Searchable Ledger)</th>
                <th style={{ padding: '0.55rem 0.65rem', width: '110px' }}>HSN/SAC</th>
                <th style={{ padding: '0.55rem 0.65rem', width: '130px', textAlign: 'right' }}>Debit (₹)</th>
                <th style={{ padding: '0.55rem 0.65rem', width: '130px', textAlign: 'right' }}>Credit (₹)</th>
                <th style={{ padding: '0.55rem 0.65rem', width: '95px', textAlign: 'center' }}>Tax (GST)</th>
                <th style={{ padding: '0.55rem 0.65rem', width: '55px', textAlign: 'center' }}>Action</th>
              </tr>
            </thead>
            <tbody key={formKey}>
              {rows.map((row, idx) => (
                <tr key={row.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                  {/* # */}
                  <td style={{ padding: '0.45rem 0.65rem', textAlign: 'center', color: '#94a3b8', fontSize: '0.78rem' }}>
                    {idx + 1}
                  </td>

                  {/* Dr/Cr Type */}
                  <td style={{ padding: '0.45rem 0.65rem' }}>
                    <select
                      value={row.type}
                      onChange={(e) => handleRowTypeChange(idx, e.target.value)}
                      className="form-control"
                      style={{
                        width: '100%',
                        padding: '0.35rem 0.45rem',
                        fontSize: '0.8rem',
                        fontWeight: 700,
                        borderRadius: '4px',
                        color: row.type === 'Dr' ? '#166534' : '#991b1b',
                        background: row.type === 'Dr' ? '#f0fdf4' : '#fef2f2',
                        borderColor: row.type === 'Dr' ? '#bbf7d0' : '#fecaca',
                      }}
                    >
                      <option value="Dr">Dr</option>
                      <option value="Cr">Cr</option>
                    </select>
                  </td>

                  {/* Account Code */}
                  <td style={{ padding: '0.45rem 0.65rem' }}>
                    <input
                      type="text"
                      value={row.accountCode}
                      onChange={(e) => handleAccountCodeInput(idx, e.target.value)}
                      placeholder="Code..."
                      className="form-control"
                      style={{
                        width: '100%',
                        padding: '0.35rem 0.5rem',
                        fontSize: '0.8rem',
                        borderRadius: '4px',
                        border: '1px solid #cbd5e1',
                        fontFamily: 'monospace',
                      }}
                    />
                  </td>

                  {/* Account Head (Searchable Ledger) */}
                  <td style={{ padding: '0.45rem 0.65rem' }}>
                    <div
                      onClick={() => {
                        if (rights.locked) return;
                        setLedgerModalRowIndex(idx);
                        setLedgerSearchTerm('');
                      }}
                      style={{
                        padding: '0.35rem 0.6rem',
                        border: '1px solid #cbd5e1',
                        borderRadius: '4px',
                        background: row.accountHead ? '#ffffff' : '#f8fafc',
                        color: row.accountHead ? '#0f172a' : '#94a3b8',
                        fontSize: '0.8rem',
                        cursor: 'pointer',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                      }}
                      title="Click to search & select from ledger master"
                    >
                      <span style={{ fontWeight: row.accountHead ? 500 : 400 }}>
                        {row.accountHead || 'Click to select ledger...'}
                      </span>
                      <Search size={13} style={{ color: '#94a3b8', flexShrink: 0 }} />
                    </div>
                  </td>

                  {/* HSN/SAC */}
                  <td style={{ padding: '0.45rem 0.65rem' }}>
                    <input
                      type="text"
                      value={row.hsnCode}
                      onChange={(e) => handleRowHsnChange(idx, e.target.value)}
                      placeholder="HSN/SAC"
                      className="form-control"
                      style={{
                        width: '100%',
                        padding: '0.35rem 0.5rem',
                        fontSize: '0.8rem',
                        borderRadius: '4px',
                        border: '1px solid #cbd5e1',
                        fontFamily: 'monospace',
                      }}
                    />
                  </td>

                  {/* Debit */}
                  <td style={{ padding: '0.45rem 0.65rem', textAlign: 'right' }}>
                    <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                      <AmountInput
                        disabled={row.type !== 'Dr'}
                        value={row.debit}
                        onChange={(amount) => handleRowAmountChange(idx, 'debit', amount)}
                        placeholder="0.00"
                        className="form-control"
                        style={{
                          width: '100%',
                          textAlign: 'right',
                          padding: '0.35rem 0.5rem',
                          fontSize: '0.82rem',
                          fontWeight: row.type === 'Dr' ? 600 : 400,
                          color: row.type === 'Dr' ? '#0f172a' : '#cbd5e1',
                          background: row.type === 'Dr' ? '#ffffff' : '#f8fafc',
                          borderRadius: '4px',
                          border: '1px solid #cbd5e1',
                        }}
                      />
                    </div>
                  </td>

                  {/* Credit */}
                  <td style={{ padding: '0.45rem 0.65rem', textAlign: 'right' }}>
                    <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                      <AmountInput
                        disabled={row.type !== 'Cr'}
                        value={row.credit}
                        onChange={(amount) => handleRowAmountChange(idx, 'credit', amount)}
                        placeholder="0.00"
                        className="form-control"
                        style={{
                          width: '100%',
                          textAlign: 'right',
                          padding: '0.35rem 0.5rem',
                          fontSize: '0.82rem',
                          fontWeight: row.type === 'Cr' ? 600 : 400,
                          color: row.type === 'Cr' ? '#0f172a' : '#cbd5e1',
                          background: row.type === 'Cr' ? '#ffffff' : '#f8fafc',
                          borderRadius: '4px',
                          border: '1px solid #cbd5e1',
                        }}
                      />
                    </div>
                  </td>

                  {/* Tax Button / Action */}
                  <td style={{ padding: '0.45rem 0.65rem', textAlign: 'center' }}>
                    <button
                      type="button"
                      onClick={() => handleOpenTaxModal(idx)}
                      style={{
                        fontSize: '0.75rem',
                        padding: '0.25rem 0.55rem',
                        borderRadius: '4px',
                        border: '1px solid #cbd5e1',
                        background: row.gstRate > 0 ? '#f5f3ff' : '#f8fafc',
                        color: row.gstRate > 0 ? '#6d28d9' : '#64748b',
                        fontWeight: 600,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.25rem',
                      }}
                      title="Configure GST rate and RCM for this row"
                    >
                      <BadgePercent size={13} />
                      <span>{row.gstRate > 0 ? `${row.gstRate}%` : 'Tax'}</span>
                    </button>
                    {row.taxAmount > 0 && (
                      <div style={{ fontSize: '0.68rem', color: '#6d28d9', marginTop: '0.1rem' }}>
                        ₹{row.taxAmount.toFixed(2)}
                      </div>
                    )}
                  </td>

                  {/* Delete Action */}
                  <td style={{ padding: '0.45rem 0.65rem', textAlign: 'center' }}>
                    <button
                      type="button"
                      onClick={() => handleDeleteRow(idx)}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: '#ef4444',
                        cursor: 'pointer',
                        padding: '0.2rem',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                      title="Delete row"
                    >
                      <Trash2 size={15} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bill Allocation */}
      <BillAllocationSection
        key={formKey}
        initialData={loadedAllocation}
        party={allocationParty}
        ledgers={ledgers}
        partyType="Customer"
        voucherAmount={partyAmount}
        voucherDate={voucherDate}
        onChange={setBillAllocationData}
        readOnly={rights.locked}
      />

      {/* 4. Section 5: Tax & Amount Summary Grid */}
      <div
        style={{
          background: '#ffffff',
          borderRadius: '8px',
          border: '1px solid #e2e8f0',
          padding: '0.85rem 1.1rem',
          boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.05)',
        }}
      >
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem 1rem' }}>
          {/* Total Debit */}
          <div style={{ background: '#f8fafc', padding: '0.6rem 0.85rem', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
            <div style={{ fontSize: '0.73rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>Total Debit</div>
            <div style={{ fontSize: '1.05rem', fontWeight: 700, color: '#166534', fontFamily: 'monospace', marginTop: '0.15rem' }}>
              ₹{totalDebit.toFixed(2)}
            </div>
          </div>

          {/* Total Credit */}
          <div style={{ background: '#f8fafc', padding: '0.6rem 0.85rem', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
            <div style={{ fontSize: '0.73rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>Total Credit</div>
            <div style={{ fontSize: '1.05rem', fontWeight: 700, color: '#1e40af', fontFamily: 'monospace', marginTop: '0.15rem' }}>
              ₹{totalCredit.toFixed(2)}
            </div>
          </div>

          {/* Tax Amount */}
          <div style={{ background: '#f8fafc', padding: '0.6rem 0.85rem', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
            <div style={{ fontSize: '0.73rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>Tax Amount</div>
            <div style={{ fontSize: '1.05rem', fontWeight: 700, color: '#7c3aed', fontFamily: 'monospace', marginTop: '0.15rem' }}>
              ₹{totalTaxAmount.toFixed(2)}
            </div>
          </div>

          {/* RCM Amount */}
          <div style={{ background: '#f8fafc', padding: '0.6rem 0.85rem', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
            <div style={{ fontSize: '0.73rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>RCM Amount</div>
            <div style={{ fontSize: '1.05rem', fontWeight: 700, color: '#b45309', fontFamily: 'monospace', marginTop: '0.15rem' }}>
              ₹{totalRcmAmount.toFixed(2)}
            </div>
          </div>

          {/* Doc Value */}
          <div style={{ background: '#f8fafc', padding: '0.6rem 0.85rem', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
            <div style={{ fontSize: '0.73rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>Doc Value</div>
            <div style={{ fontSize: '1.05rem', fontWeight: 700, color: '#0f172a', fontFamily: 'monospace', marginTop: '0.15rem' }}>
              ₹{(docValue ? parseFloat(docValue) || 0 : totalDebit).toFixed(2)}
            </div>
          </div>
        </div>

        {/* Balance Status indicator */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginTop: '0.65rem' }}>
          {(totalDebit > 0 || totalCredit > 0) ? (
            <div style={{ fontSize: '0.78rem', color: '#475569', fontStyle: 'italic' }}>
              Amount in Words: {numberToWords(isBalanced ? totalDebit : totalDebit > 0 ? totalDebit : totalCredit)}
            </div>
          ) : (
            <div />
          )}
          {isBalanced ? (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', color: '#166534', fontSize: '0.78rem', background: '#dcfce7', padding: '0.2rem 0.55rem', borderRadius: '4px', fontWeight: 600 }}>
              <Check size={13} />
              <span>Balanced Double-Entry</span>
            </span>
          ) : (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', color: '#b91c1c', fontSize: '0.78rem', background: '#fee2e2', padding: '0.2rem 0.55rem', borderRadius: '4px', fontWeight: 600 }}>
              <AlertCircle size={13} />
              <span>{difference > 0 ? `Unbalanced by ₹${difference.toFixed(2)}` : 'Enter amounts'}</span>
            </span>
          )}
        </div>
      </div>

      {/* 5. Section 6: Narration */}
      <div
        style={{
          background: '#ffffff',
          borderRadius: '8px',
          border: '1px solid #e2e8f0',
          padding: '0.85rem 1.1rem',
          boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.05)',
        }}
      >
        <NarrationField
          value={narration}
          onChange={(val) => setNarration(val)}
          placeholder="Enter remarks for Credit Note (e.g. Being credit note passed towards defective goods returned by customer against Tax Invoice #)..."
          quickTemplates={[
            'Credit Note issued towards customer sales return',
            'Price difference / rebate allowed against invoice',
            'Credit Note passed for deficient goods rejected by buyer',
            'Volume discount adjustment on customer account',
          ]}
        />
      </div>

      </fieldset>

      {/* 6. Section 7: Action Buttons (Save, Delete, Clear, Print, Exit) */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '0.75rem',
          background: '#ffffff',
          padding: '0.85rem 1.1rem',
          borderRadius: '8px',
          border: '1px solid #e2e8f0',
          boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.05)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
            Shortcut: <kbd style={{ padding: '0.15rem 0.35rem', background: '#f1f5f9', borderRadius: '3px', border: '1px solid #cbd5e1', fontSize: '0.75rem' }}>F6</kbd> Save & Post
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          {/* Delete Button (when loaded existing voucher) */}
          {rights.canRemove && (
            <button
              type="button"
              className="btn btn-danger"
              onClick={handleDeleteLoadedVoucher}
              disabled={submitting}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.35rem',
                padding: '0.45rem 0.85rem',
                fontSize: '0.82rem',
                background: '#dc2626',
                color: '#fff',
                border: 'none',
                borderRadius: '6px',
                cursor: 'pointer',
              }}
              title="Delete or cancel loaded credit note"
            >
              <Trash2 size={14} />
              <span>{loadedVoucherStatus === 'draft' ? 'Delete Draft' : 'Cancel Voucher'}</span>
            </button>
          )}

          {/* Clear Button */}
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleFullClear}
            disabled={submitting}
            style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', padding: '0.45rem 0.85rem', fontSize: '0.82rem' }}
          >
            <RotateCcw size={14} />
            <span>Clear</span>
          </button>

          {/* Print Button */}
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setVoucherToPrint({
                voucherNumber,
                creditNoteNumber: creditNoteRef,
                date: voucherDate,
                referenceDate: refDate,
                referenceType: reference,
                totalDebit,
                totalCredit,
                taxAmount: totalTaxAmount,
                rcmAmount: totalRcmAmount,
                narration,
                entries: rows.map((r) => ({
                  type: r.type,
                  ledger: { name: r.accountHead, code: r.accountCode },
                  hsnCode: r.hsnCode,
                  gstRate: r.gstRate,
                  taxAmount: r.taxAmount,
                  amount: r.type === 'Dr' ? parseFloat(r.debit) || 0 : parseFloat(r.credit) || 0,
                })),
              });
              setPrintModalOpen(true);
            }}
            disabled={submitting || totalDebit === 0}
            style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', padding: '0.45rem 0.85rem', fontSize: '0.82rem' }}
          >
            <Printer size={14} />
            <span>Print</span>
          </button>

          {/* Save as Draft */}
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => handleSave(true)}
            disabled={submitting || !rights.canDraft}
            title={rights.canDraft ? 'Save without posting' : rights.lockReason}
            style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', padding: '0.45rem 0.85rem', fontSize: '0.82rem' }}
          >
            <Clock size={14} />
            <span>Save as Draft</span>
          </button>

          {/* Save & Post (F6) */}
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => handleSave(false)}
            disabled={submitting || !canPostNow}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem',
              padding: '0.45rem 1.15rem',
              fontSize: '0.82rem',
              fontWeight: 600,
              background: canPostNow ? '#7c3aed' : '#94a3b8',
              borderColor: canPostNow ? '#7c3aed' : '#94a3b8',
              cursor: canPostNow ? 'pointer' : 'not-allowed',
              color: '#fff',
              borderRadius: '6px',
            }}
            title={!rights.canPost ? 'You do not have permission to post this voucher' : isBalanced ? 'Post Credit Note voucher (F6)' : 'Debit and Credit must be balanced before posting'}
          >
            <Save size={14} />
            <span>{submitting ? 'Saving...' : 'Save & Post (F6)'}</span>
          </button>

          {/* Exit */}
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => navigate('/transaction/accounts-receivable')}
            style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', padding: '0.45rem 0.75rem', fontSize: '0.82rem' }}
          >
            <LogOut size={14} />
            <span>Exit</span>
          </button>
        </div>
      </div>

      {/* =========================================================================
          MODAL 1: Tax Calculation & Configuration Modal
         ========================================================================= */}
      {taxModalRowIndex !== null && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(3px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1100,
            padding: '1rem',
          }}
          onClick={() => setTaxModalRowIndex(null)}
        >
          <div
            style={{
              background: '#ffffff',
              borderRadius: '10px',
              width: '100%',
              maxWidth: '520px',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.25)',
              overflow: 'hidden',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ padding: '0.85rem 1.2rem', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <BadgePercent size={18} style={{ color: '#7c3aed' }} />
                <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 600, color: '#0f172a' }}>
                  GST Tax Configuration (Row #{taxModalRowIndex + 1})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setTaxModalRowIndex(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ padding: '1rem 1.25rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              {/* Row Base Amount Info */}
              <div style={{ background: '#f8fafc', padding: '0.65rem 0.85rem', borderRadius: '6px', fontSize: '0.8rem', color: '#475569' }}>
                <div><strong>Account:</strong> {rows[taxModalRowIndex]?.accountHead || 'Ledger'}</div>
                <div style={{ marginTop: '0.2rem' }}>
                  <strong>Base Amount:</strong> ₹{parseFloat(rows[taxModalRowIndex]?.type === 'Dr' ? rows[taxModalRowIndex]?.debit || 0 : rows[taxModalRowIndex]?.credit || 0).toFixed(2)}
                </div>
              </div>

              {/* GST Rate Selection */}
              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: '#334155', marginBottom: '0.35rem' }}>
                  GST Slab Rate (%)
                </label>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  {GST_RATES.map((rate) => (
                    <button
                      key={rate}
                      type="button"
                      onClick={() => setTaxModalConfig((prev) => ({ ...prev, gstRate: rate }))}
                      style={{
                        flex: 1,
                        padding: '0.45rem',
                        fontSize: '0.82rem',
                        fontWeight: 600,
                        borderRadius: '6px',
                        border: '1px solid',
                        borderColor: taxModalConfig.gstRate === rate ? '#7c3aed' : '#cbd5e1',
                        background: taxModalConfig.gstRate === rate ? '#7c3aed' : '#ffffff',
                        color: taxModalConfig.gstRate === rate ? '#ffffff' : '#334155',
                        cursor: 'pointer',
                      }}
                    >
                      {rate}%
                    </button>
                  ))}
                </div>
              </div>

              {/* RCM Toggle */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.2rem' }}>
                <input
                  type="checkbox"
                  id="rcm-checkbox"
                  checked={taxModalConfig.isRcm}
                  onChange={(e) => setTaxModalConfig((prev) => ({ ...prev, isRcm: e.target.checked }))}
                  style={{ width: '16px', height: '16px', cursor: 'pointer' }}
                />
                <label htmlFor="rcm-checkbox" style={{ fontSize: '0.82rem', fontWeight: 600, color: '#334155', cursor: 'pointer' }}>
                  Reverse Charge Mechanism (RCM Applicable)
                </label>
              </div>

              {/* Calculated Breakdown Preview */}
              {(() => {
                const base = parseFloat(rows[taxModalRowIndex]?.type === 'Dr' ? rows[taxModalRowIndex]?.debit || 0 : rows[taxModalRowIndex]?.credit || 0);
                const tax = Math.round(((base * taxModalConfig.gstRate) / 100) * 100) / 100;
                return (
                  <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '0.75rem', fontSize: '0.8rem', color: '#334155' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0.2rem 0' }}>
                      <span>Calculated Tax Amount:</span>
                      <strong style={{ color: '#7c3aed' }}>₹{tax.toFixed(2)}</strong>
                    </div>
                    {taxModalConfig.isRcm && (
                      <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0.2rem 0', color: '#b45309' }}>
                        <span>RCM Liability:</span>
                        <strong>₹{tax.toFixed(2)}</strong>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>

            <div style={{ padding: '0.75rem 1.25rem', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', background: '#f8fafc' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setTaxModalRowIndex(null)}
                style={{ fontSize: '0.8rem', padding: '0.35rem 0.75rem' }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleApplyTaxModal}
                style={{ fontSize: '0.8rem', padding: '0.35rem 0.95rem', background: '#7c3aed', borderColor: '#7c3aed' }}
              >
                Apply Tax
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL 2: Search & View Existing Credit Notes
         ========================================================================= */}
      {viewModalOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(3px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1050,
            padding: '1rem',
          }}
          onClick={() => setViewModalOpen(false)}
        >
          <div
            style={{
              background: '#ffffff',
              borderRadius: '10px',
              width: '100%',
              maxWidth: '850px',
              maxHeight: '85vh',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.2)',
              overflow: 'hidden',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ padding: '0.9rem 1.25rem', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <FileMinus2 size={18} style={{ color: '#7c3aed' }} />
                <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 600, color: '#0f172a' }}>
                  Search & View Credit Notes
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setViewModalOpen(false)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ padding: '0.75rem 1.25rem', borderBottom: '1px solid #f1f5f9', background: '#f8fafc' }}>
              <div style={{ position: 'relative' }}>
                <Search size={15} style={{ position: 'absolute', left: '0.75rem', top: '0.65rem', color: '#94a3b8' }} />
                <input
                  type="text"
                  placeholder="Search by voucher #, credit note #, reference, party (Enter searches all vouchers)"
                  value={viewSearchQuery}
                  onChange={(e) => setViewSearchQuery(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && loadPageVouchers(viewSearchQuery)}
                  className="form-control"
                  style={{ width: '100%', padding: '0.45rem 0.65rem 0.45rem 2.2rem', fontSize: '0.85rem', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                />
              </div>
            </div>

            <div style={{ overflowY: 'auto', flex: 1, padding: '0.5rem 1.25rem' }}>
              {loadingExisting ? (
                <div style={{ textAlign: 'center', padding: '2rem', color: '#64748b', fontSize: '0.85rem' }}>
                  Loading saved credit notes...
                </div>
              ) : existingVouchers.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '2.5rem', color: '#94a3b8', fontSize: '0.85rem' }}>
                  No saved credit notes found matching your search.
                </div>
              ) : (
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid #e2e8f0', color: '#475569', textAlign: 'left' }}>
                      <th style={{ padding: '0.5rem' }}>Voucher #</th>
                      <th style={{ padding: '0.5rem' }}>Date</th>
                      <th style={{ padding: '0.5rem' }}>Type / Party</th>
                      <th style={{ padding: '0.5rem' }}>Status</th>
                      <th style={{ padding: '0.5rem', textAlign: 'right' }}>Amount (₹)</th>
                      <th style={{ padding: '0.5rem', textAlign: 'center' }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {existingVouchers
                      .filter((v) => matchesVoucherSearch(v, viewSearchQuery))
                      .map((v) => (
                        <tr key={v._id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                          <td style={{ padding: '0.55rem 0.5rem', fontWeight: 600, color: '#7c3aed' }}>
                            {v.voucherNumber}
                          </td>
                          <td style={{ padding: '0.55rem 0.5rem', color: '#64748b' }}>
                            {v.date ? new Date(v.date).toLocaleDateString('en-IN') : '-'}
                          </td>
                          <td style={{ padding: '0.55rem 0.5rem', color: '#334155' }}>
                            <div>{voucherPartyName(v) || '-'}</div>
                            <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                              {[v.voucherType?.name, v.creditNoteNumber || v.referenceType].filter(Boolean).join(' · ')}
                            </div>
                          </td>
                          <td style={{ padding: '0.55rem 0.5rem' }}>
                            <span
                              style={{
                                fontSize: '0.72rem',
                                padding: '0.15rem 0.45rem',
                                borderRadius: '4px',
                                fontWeight: 600,
                                background: v.status === 'posted' ? '#dcfce7' : v.status === 'draft' ? '#fef3c7' : '#fee2e2',
                                color: v.status === 'posted' ? '#166534' : v.status === 'draft' ? '#92400e' : '#991b1b',
                              }}
                            >
                              {v.status?.toUpperCase()}
                            </span>
                          </td>
                          <td style={{ padding: '0.55rem 0.5rem', textAlign: 'right', fontWeight: 600, fontFamily: 'monospace' }}>
                            ₹{(v.totalDebit || 0).toFixed(2)}
                          </td>
                          <td style={{ padding: '0.55rem 0.5rem', textAlign: 'center' }}>
                            <button
                              type="button"
                              onClick={() => handleSelectExistingVoucher(v)}
                              style={{
                                fontSize: '0.75rem',
                                padding: '0.25rem 0.6rem',
                                background: '#f5f3ff',
                                color: '#6d28d9',
                                border: '1px solid #ddd6fe',
                                borderRadius: '4px',
                                cursor: 'pointer',
                                fontWeight: 600,
                              }}
                            >
                              Load
                            </button>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              )}
            </div>

            <div style={{ padding: '0.75rem 1.25rem', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'flex-end', background: '#f8fafc' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setViewModalOpen(false)}
                style={{ fontSize: '0.82rem', padding: '0.4rem 0.85rem' }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL 3: Searchable Ledger Selector
         ========================================================================= */}
      {ledgerModalRowIndex !== null && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(3px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1100,
            padding: '1rem',
          }}
          onClick={() => setLedgerModalRowIndex(null)}
        >
          <div
            style={{
              background: '#ffffff',
              borderRadius: '10px',
              width: '100%',
              maxWidth: '650px',
              maxHeight: '80vh',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.25)',
              overflow: 'hidden',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ padding: '0.85rem 1.2rem', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <Search size={16} style={{ color: '#7c3aed' }} />
                <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 600, color: '#0f172a' }}>
                  Select Ledger Account (Row #{ledgerModalRowIndex + 1})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setLedgerModalRowIndex(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ padding: '0.65rem 1.2rem', borderBottom: '1px solid #f1f5f9', background: '#f8fafc' }}>
              <input
                type="text"
                autoFocus
                placeholder="Type ledger name, code or group to filter..."
                value={ledgerSearchTerm}
                onChange={(e) => setLedgerSearchTerm(e.target.value)}
                className="form-control"
                style={{ width: '100%', padding: '0.4rem 0.65rem', fontSize: '0.82rem', borderRadius: '6px', border: '1px solid #cbd5e1' }}
              />
            </div>

            <div style={{ overflowY: 'auto', flex: 1, padding: '0.5rem 1.2rem' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                {ledgers
                  .filter((l) => {
                    if (!ledgerSearchTerm) return true;
                    const q = ledgerSearchTerm.toLowerCase();
                    return (
                      (l.name || '').toLowerCase().includes(q) ||
                      (l.code || '').toLowerCase().includes(q) ||
                      (l.group?.name || l.groupName || '').toLowerCase().includes(q)
                    );
                  })
                  .slice(0, 100)
                  .map((ledger) => (
                    <div
                      key={ledger._id}
                      onClick={() => handleSelectLedgerForRow(ledger)}
                      style={{
                        padding: '0.5rem 0.75rem',
                        borderRadius: '6px',
                        border: '1px solid #f1f5f9',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        cursor: 'pointer',
                        transition: 'background 0.15s',
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.background = '#f5f3ff')}
                      onMouseLeave={(e) => (e.currentTarget.style.background = '#ffffff')}
                    >
                      <div>
                        <div style={{ fontWeight: 600, fontSize: '0.82rem', color: '#0f172a' }}>{ledger.name}</div>
                        <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                          Group: {ledger.group?.name || ledger.groupName || 'General'}
                        </div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <span style={{ fontSize: '0.75rem', padding: '0.15rem 0.45rem', borderRadius: '3px', background: '#f1f5f9', color: '#475569', fontFamily: 'monospace' }}>
                          {ledger.code || 'NO-CODE'}
                        </span>
                      </div>
                    </div>
                  ))}
              </div>
            </div>

            <div style={{ padding: '0.65rem 1.2rem', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'flex-end', background: '#f8fafc' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setLedgerModalRowIndex(null)}
                style={{ fontSize: '0.8rem', padding: '0.35rem 0.75rem' }}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL 4: Printable Official Credit Note Voucher
         ========================================================================= */}
      {printModalOpen && voucherToPrint && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.7)',
            backdropFilter: 'blur(3px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1150,
            padding: '1rem',
          }}
          onClick={() => setPrintModalOpen(false)}
        >
          <div
            style={{
              background: '#ffffff',
              borderRadius: '8px',
              width: '100%',
              maxWidth: '850px',
              maxHeight: '90vh',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
              overflow: 'hidden',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Bar */}
            <div style={{ padding: '0.75rem 1.25rem', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#f8fafc' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: 600, fontSize: '0.9rem', color: '#0f172a' }}>
                <Printer size={16} style={{ color: '#7c3aed' }} />
                <span>Credit Note Print Preview</span>
              </div>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => window.print()}
                  style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', padding: '0.4rem 0.85rem', fontSize: '0.82rem', background: '#7c3aed', borderColor: '#7c3aed' }}
                >
                  <Printer size={14} />
                  <span>Print Document</span>
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setPrintModalOpen(false)}
                  style={{ padding: '0.4rem 0.75rem', fontSize: '0.82rem' }}
                >
                  Close
                </button>
              </div>
            </div>

            {/* Printable Area */}
            <div style={{ overflowY: 'auto', flex: 1, padding: '2rem', background: '#fff' }} id="printable-credit-note-area">
              <div style={{ border: '2px solid #0f172a', padding: '1.5rem', borderRadius: '4px' }}>
                {/* Header */}
                <div style={{ textAlign: 'center', borderBottom: '2px solid #0f172a', paddingBottom: '1rem', marginBottom: '1.25rem' }}>
                  <h2 style={{ margin: 0, fontSize: '1.4rem', fontWeight: 800, color: '#0f172a', textTransform: 'uppercase' }}>
                    {selectedCompany?.name || 'FIDS ENTERPRISE ACCOUNTS'}
                  </h2>
                  <div style={{ fontSize: '0.82rem', color: '#475569', marginTop: '0.2rem' }}>
                    {selectedCompany?.address || 'Corporate Headquarters & Registered Office'}
                  </div>
                  {selectedCompany?.gstin && (
                    <div style={{ fontSize: '0.8rem', color: '#334155', fontWeight: 600 }}>
                      GSTIN: {selectedCompany.gstin}
                    </div>
                  )}
                  <div
                    style={{
                      display: 'inline-block',
                      marginTop: '0.75rem',
                      padding: '0.25rem 1.25rem',
                      background: '#7c3aed',
                      color: '#ffffff',
                      fontWeight: 700,
                      fontSize: '0.9rem',
                      letterSpacing: '0.05em',
                      borderRadius: '4px',
                    }}
                  >
                    CREDIT NOTE VOUCHER
                  </div>
                </div>

                {/* Metadata */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', fontSize: '0.83rem', borderBottom: '1px solid #cbd5e1', paddingBottom: '1rem', marginBottom: '1rem' }}>
                  <div>
                    <div><strong>Credit Note #:</strong> {voucherToPrint.voucherNumber || '-'}</div>
                    <div style={{ marginTop: '0.25rem' }}><strong>Date:</strong> {voucherToPrint.date ? new Date(voucherToPrint.date).toLocaleDateString() : '-'}</div>
                    <div style={{ marginTop: '0.25rem' }}><strong>Reference:</strong> {voucherToPrint.referenceType || 'CREDITORS CREDIT NOTE'}</div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div><strong>Original Reference #:</strong> {voucherToPrint.creditNoteNumber || 'N/A'}</div>
                    {voucherToPrint.referenceDate && (
                      <div style={{ marginTop: '0.25rem' }}><strong>Original Ref Date:</strong> {new Date(voucherToPrint.referenceDate).toLocaleDateString()}</div>
                    )}
                  </div>
                </div>

                {/* Line Items Table */}
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem', marginBottom: '1.25rem' }}>
                  <thead>
                    <tr style={{ background: '#f1f5f9', borderTop: '1px solid #0f172a', borderBottom: '1px solid #0f172a' }}>
                      <th style={{ padding: '0.5rem', textAlign: 'left', width: '50px' }}>Type</th>
                      <th style={{ padding: '0.5rem', textAlign: 'left' }}>Particulars / Account Head</th>
                      <th style={{ padding: '0.5rem', textAlign: 'center', width: '90px' }}>HSN/SAC</th>
                      <th style={{ padding: '0.5rem', textAlign: 'center', width: '80px' }}>GST %</th>
                      <th style={{ padding: '0.5rem', textAlign: 'right', width: '110px' }}>Debit (₹)</th>
                      <th style={{ padding: '0.5rem', textAlign: 'right', width: '110px' }}>Credit (₹)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(voucherToPrint.entries || []).map((e, idx) => (
                      <tr key={idx} style={{ borderBottom: '1px solid #e2e8f0' }}>
                        <td style={{ padding: '0.5rem', fontWeight: 600 }}>{e.type}</td>
                        <td style={{ padding: '0.5rem' }}>{e.ledger?.name || 'Account Head'}</td>
                        <td style={{ padding: '0.5rem', textAlign: 'center', fontFamily: 'monospace' }}>{e.hsnCode || '-'}</td>
                        <td style={{ padding: '0.5rem', textAlign: 'center' }}>{e.gstRate ? `${e.gstRate}%` : '-'}</td>
                        <td style={{ padding: '0.5rem', textAlign: 'right', fontFamily: 'monospace' }}>
                          {e.type === 'Dr' ? (e.amount || 0).toFixed(2) : ''}
                        </td>
                        <td style={{ padding: '0.5rem', textAlign: 'right', fontFamily: 'monospace' }}>
                          {e.type === 'Cr' ? (e.amount || 0).toFixed(2) : ''}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr style={{ borderTop: '2px solid #0f172a', fontWeight: 700 }}>
                      <td colSpan={4} style={{ padding: '0.5rem', textAlign: 'right' }}>Total:</td>
                      <td style={{ padding: '0.5rem', textAlign: 'right', fontFamily: 'monospace' }}>
                        ₹{(voucherToPrint.totalDebit || 0).toFixed(2)}
                      </td>
                      <td style={{ padding: '0.5rem', textAlign: 'right', fontFamily: 'monospace' }}>
                        ₹{(voucherToPrint.totalCredit || 0).toFixed(2)}
                      </td>
                    </tr>
                  </tfoot>
                </table>

                {/* Amount in words & Tax summary */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 200px', gap: '1rem', marginBottom: '1rem' }}>
                  <div style={{ background: '#f8fafc', padding: '0.65rem 0.85rem', borderRadius: '4px', fontSize: '0.82rem', borderLeft: '3px solid #7c3aed' }}>
                    <strong>Amount (in words): </strong>
                    <span style={{ fontStyle: 'italic' }}>
                      {numberToWords(voucherToPrint.totalDebit || 0)}
                    </span>
                  </div>
                  <div style={{ background: '#f8fafc', padding: '0.65rem 0.85rem', borderRadius: '4px', fontSize: '0.8rem', textAlign: 'right' }}>
                    <div><strong>Tax Amount:</strong> ₹{(voucherToPrint.taxAmount || 0).toFixed(2)}</div>
                    {voucherToPrint.rcmAmount > 0 && (
                      <div style={{ color: '#b45309', marginTop: '0.15rem' }}><strong>RCM:</strong> ₹{(voucherToPrint.rcmAmount || 0).toFixed(2)}</div>
                    )}
                  </div>
                </div>

                {/* Narration */}
                {voucherToPrint.narration && (
                  <div style={{ fontSize: '0.8rem', color: '#475569', marginBottom: '2.5rem' }}>
                    <strong>Narration:</strong> {voucherToPrint.narration}
                  </div>
                )}

                {/* Signatures */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1.5rem', textAlign: 'center', marginTop: '3.5rem', fontSize: '0.78rem', color: '#334155' }}>
                  <div>
                    <div style={{ borderTop: '1px dashed #64748b', paddingTop: '0.35rem' }}>Prepared By</div>
                  </div>
                  <div>
                    <div style={{ borderTop: '1px dashed #64748b', paddingTop: '0.35rem' }}>Verified By</div>
                  </div>
                  <div>
                    <div style={{ borderTop: '1px dashed #64748b', paddingTop: '0.35rem' }}>Authorized Signatory</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
