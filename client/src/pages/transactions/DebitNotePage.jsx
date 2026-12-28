import React, { useState, useEffect, useMemo, useCallback } from 'react';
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
  getVoucher,
} from '../../api/vouchers.js';
import { listVoucherTypes } from '../../api/voucherTypes.js';
import { listLedgers } from '../../api/ledgers.js';
import NarrationField from '../../components/common/NarrationField.jsx';
import BillAllocationSection from '../../components/common/BillAllocationSection.jsx';
import { useSyncNotification } from '../../context/NotificationContext.jsx';
import { notify } from '../../utils/notificationStore.js';
import {
  FileText,
  FileMinus,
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
  RefreshCw,
  Clock,
  Layers,
  Coins,
  BadgePercent,
  Receipt,
  FileCheck,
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
import LockedVoucherNotice from '../../components/common/LockedVoucherNotice.jsx';

const DEBIT_NOTE_REFERENCES = [
  'CREDITORS DEBIT NOTE',
  'PURCHASE RETURN',
  'RATE DIFFERENCE / PRICE ADJUSTMENT',
  'POST PURCHASE DISCOUNT / REBATE',
  'DEFECTIVE GOODS REJECTION',
  'SHORTAGE / TRANSIT DAMAGE',
  'CORRECTION IN PURCHASE BILL',
  'OTHER DEBIT NOTE',
];

const GST_RATES = [0, 5, 12, 18, 28];

export default function DebitNotePage() {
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
  const [debitNoteRef, setDebitNoteRef] = useState('');
  const [voucherDate, setVoucherDate] = useState(todayInput);
  const [refDate, setRefDate] = useState(todayInput);
  const [reference, setReference] = useState('CREDITORS DEBIT NOTE');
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

  // Accounting Rows: In Debit Note (Accounts Payable), Row 1 is Dr (Creditor/Supplier) and Row 2 is Cr (Purchase Return/Expense)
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
  const branchName =
    authorizedBranches.find((b) => b._id === effectiveBranchId)?.name ||
    selectedBranch?.name ||
    (needsBranch ? 'Select a branch' : 'Main Branch');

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

      // Prefer Debit Note voucher type, or generic Journal / Debit Note category
      const defaultVt =
        vTypes.find((vt) => vt.name?.toLowerCase().includes('debit note')) ||
        vTypes.find((vt) => vt.category === 'Debit Note') ||
        vTypes[0];

      if (defaultVt && !voucherTypeId) {
        setVoucherTypeId(defaultVt._id);
      }

      const rawLedg = ledgRes?.data !== undefined ? ledgRes.data : ledgRes;
      const ledgerList = Array.isArray(rawLedg) ? rawLedg : rawLedg?.ledgers || [];
      setLedgers(ledgerList);
    } catch (err) {
      console.error('Failed to load masters for Debit Note:', err);
      setMessage({ type: 'error', text: err.message || 'Failed to load initial masters' });
    } finally {
      setLoadingInit(false);
    }
  }, [selectedCompany, voucherTypeId]);

  useEffect(() => {
    loadMasters();
  }, [loadMasters]);

  // Fetch Next Voucher Number
  const fetchVoucherNumber = useCallback(async () => {
    if (!selectedCompany?._id || !voucherTypeId || loadedVoucherId) return;
    try {
      const res = await getNextVoucherNumber(
        selectedCompany._id,
        voucherTypeId,
        voucherDate,
        effectiveBranchId || undefined
      );
      const num = res?.voucherNumber || res?.nextNumber || res?.data?.voucherNumber || '';
      if (num) {
        setVoucherNumber(num);
      }
    } catch (err) {
      console.warn('Could not auto-generate voucher number:', err.message);
    }
  }, [selectedCompany, voucherTypeId, effectiveBranchId, voucherDate, loadedVoucherId]);

  useEffect(() => {
    fetchVoucherNumber();
  }, [fetchVoucherNumber]);

  // Row Manipulation
  const addRow = () => {
    const balancing = getBalancingRowDefaults(rows);
    setRows((prev) => [
      ...prev,
      {
        id: Date.now() + Math.random(),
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

  const removeRow = (index) => {
    if (rows.length <= 2) {
      setMessage({ type: 'error', text: 'At least two ledger rows are required for double-entry bookkeeping.' });
      return;
    }
    setRows((prev) => prev.filter((_, i) => i !== index));
  };

  const blankRows = () => [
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
  ];

  // The party is the first debit row; its bills are settled by everything debited to it
  const partyLedgerId = rows.find((r) => r.type === 'Dr')?.ledgerId || '';
  const allocationParty = useMemo(
    () => ledgers.find((l) => l._id === partyLedgerId) || partyLedgerId,
    [ledgers, partyLedgerId]
  );
  const partyAmount = rows
    .filter((r) => r.type === 'Dr' && r.ledgerId === partyLedgerId)
    .reduce((sum, r) => sum + parseAmount(r.debit), 0);

  const clearGrid = () => {
    setRows(blankRows());
    setDocValue('');
    setFormKey((key) => key + 1);
    setMessage(null);
  };

  const handleRowTypeChange = (index, newType) => {
    setRows((prev) => {
      const copy = [...prev];
      const r = copy[index];
      let newDebit = r.debit;
      let newCredit = r.credit;

      if (newType === 'Dr') {
        newDebit = r.credit || r.debit || '';
        newCredit = '';
      } else {
        newCredit = r.debit || r.credit || '';
        newDebit = '';
      }

      copy[index] = { ...r, type: newType, debit: newDebit, credit: newCredit, isManual: true, isAutoBalanced: false };
      return copy;
    });
  };

  const handleRowAmountChange = (index, field, val) => {
    setRows((prev) => {
      const balanced = applySmartAutoBalance(prev, index, field, val);
      return balanced.map((r) => {
        const numAmt = parseFloat(r.debit || r.credit) || 0;
        let newTax = 0;
        let newRcm = 0;
        if (r.gstRate > 0 && numAmt > 0) {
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
    setRows((prev) => {
      const copy = [...prev];
      copy[index] = { ...copy[index], hsnCode: val };
      return copy;
    });
  };

  const handleAccountCodeInput = (index, codeVal) => {
    const trimmed = codeVal.trim();
    setRows((prev) => {
      const copy = [...prev];
      const matched = ledgers.find((l) => (l.code || '').toLowerCase() === trimmed.toLowerCase());
      copy[index] = {
        ...copy[index],
        accountCode: codeVal,
        accountHead: matched ? matched.name : copy[index].accountHead,
        ledgerId: matched ? matched._id : copy[index].ledgerId,
        hsnCode: matched?.hsnCode || copy[index].hsnCode,
        gstRate: matched?.gstRate !== undefined ? matched.gstRate : copy[index].gstRate,
      };
      return copy;
    });
  };

  // Select Ledger from Search Modal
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
          if (!copy[0].debit && !copy[0].credit) {
            copy[0] = { ...copy[0], debit: String(num), credit: '' };
          }
          if (!copy[1].debit && !copy[1].credit) {
            copy[1] = { ...copy[1], credit: String(num), debit: '' };
          }
          return copy;
        }
        return prev;
      });
    }
  };

  // Load Existing Vouchers
  const loadPageVouchers = async (search) => {
    if (!selectedCompany?._id) return;
    try {
      setLoadingExisting(true);
      setExistingVouchers(
        await listPageVouchers(selectedCompany._id, voucherTypes, { category: 'Debit Note', search })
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

  // Load specific voucher
  const handleLoadVoucher = async (vId) => {
    try {
      setLoadingInit(true);
      const res = await getVoucher(selectedCompany._id, vId);
      const v = res?.voucher || res?.data?.voucher || res?.data || res;
      if (!v?._id) throw new Error('Voucher data not found');

      setLoadedVoucherId(v._id);
      setLoadedVoucherStatus(v.status);
      setLoadedVoucherLabel(describeVoucher(v));
      setIsManualNumberOverride(false);
      setLoadedAllocation({ allocationMethod: v.allocationMethod, billAllocations: v.billAllocations || [] });
      setFormKey((key) => key + 1);
      setVoucherNumber(v.voucherNumber);
      setVoucherTypeId(v.voucherType?._id || v.voucherType || '');
      setDebitNoteRef(v.debitNoteNumber || v.referenceNumber || '');
      setVoucherDate(v.date ? new Date(v.date).toISOString().split('T')[0] : '');
      setRefDate(v.referenceDate ? new Date(v.referenceDate).toISOString().split('T')[0] : '');
      setReference(v.referenceType || 'CREDITORS DEBIT NOTE');
      setDocValue(v.docValue ? String(v.docValue) : '');
      setNarration(v.narration || '');
      setBranchId(v.branch?._id || v.branch || '');

      if (Array.isArray(v.entries) && v.entries.length > 0) {
        setRows(
          v.entries.map((entry, idx) => ({
            id: entry._id || idx + 1,
            type: entry.type,
            ledgerId: entry.ledger?._id || entry.ledger || '',
            accountCode: entry.ledger?.code || '',
            accountHead: entry.ledger?.name || '',
            hsnCode: entry.hsnCode || '',
            debit: entry.type === 'Dr' ? String(entry.amount) : '',
            credit: entry.type === 'Cr' ? String(entry.amount) : '',
            gstRate: entry.gstRate || 0,
            taxAmount: entry.taxAmount || 0,
            isRcm: Boolean(entry.isRcm),
            rcmAmount: entry.rcmAmount || 0,
          }))
        );
      }

      setViewModalOpen(false);
      setMessage({ type: 'success', text: `Loaded Debit Note Voucher #${v.voucherNumber} successfully.` });
    } catch (err) {
      console.error('Failed to load voucher:', err);
      setMessage({ type: 'error', text: err.message || 'Failed to load voucher details.' });
    } finally {
      setLoadingInit(false);
    }
  };

  // Reset Form
  const resetForm = () => {
    if (loadedVoucherId) setVoucherTypeId('');
    setLoadedVoucherId(null);
    setLoadedVoucherStatus(null);
    setLoadedVoucherLabel('');
    setIsManualNumberOverride(false);
    setBranchId('');
    setDebitNoteRef('');
    setReference('CREDITORS DEBIT NOTE');
    setDocValue('');
    setNarration('');
    setVoucherDate(todayInput());
    setRefDate(todayInput());
    setRows(blankRows());
    setLoadedAllocation(null);
    setBillAllocationData(null);
    setFormKey((key) => key + 1);
    renewIdempotencyKey();
    fetchVoucherNumber();
  };

  const handleResetForm = () => {
    resetForm();
    setMessage(null);
  };

  // Save / Post Voucher
  const handleSave = (isDraft = false) => runLocked(async () => {
    if (!selectedCompany?._id) {
      setMessage({ type: 'error', text: 'No active company selected. Please select a company.' });
      return;
    }
    const blocked = saveBlockReason({ rights, post: !isDraft, needsBranch, rows, allocation: billAllocationData });
    if (blocked) {
      setMessage({ type: 'error', text: blocked });
      return;
    }
    if (!voucherTypeId) {
      setMessage({ type: 'error', text: 'Voucher Type is required. Please select a valid Debit Note voucher type.' });
      return;
    }
    if (!voucherDate) {
      setMessage({ type: 'error', text: 'Voucher Date is required.' });
      return;
    }

    // Validate entries
    const processedEntries = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (!r.ledgerId) {
        setMessage({ type: 'error', text: `Row ${i + 1}: Please select a valid Account Head / Ledger.` });
        return;
      }
      const amountVal = r.type === 'Dr' ? parseFloat(r.debit) : parseFloat(r.credit);
      if (isNaN(amountVal) || amountVal <= 0) {
        setMessage({ type: 'error', text: `Row ${i + 1}: Please enter a valid positive ${r.type === 'Dr' ? 'Debit' : 'Credit'} amount.` });
        return;
      }
      processedEntries.push({
        ledger: r.ledgerId,
        type: r.type,
        amount: Math.round(amountVal * 100) / 100,
        hsnCode: (r.hsnCode || '').trim(),
        gstRate: Number(r.gstRate) || 0,
        taxAmount: Number(r.taxAmount) || 0,
        isRcm: Boolean(r.isRcm),
        rcmAmount: Number(r.rcmAmount) || 0,
      });
    }

    if (processedEntries.length < 2) {
      setMessage({ type: 'error', text: 'At least two valid ledger rows are required for double-entry bookkeeping.' });
      return;
    }

    // Validate Dr = Cr for posted vouchers
    if (!isDraft && !isBalanced) {
      setMessage({
        type: 'error',
        text: `Debit and Credit are unbalanced by ₹${difference.toFixed(2)}. Total Dr must equal Total Cr before posting.`,
      });
      return;
    }

    try {
      setSubmitting(true);
      setMessage(null);

      const partyRow = rows.find((r) => r.type === 'Dr') || rows[0];
      const payload = {
        companyId: selectedCompany._id,
        branch: effectiveBranchId,
        voucherType: voucherTypeId,
        party: partyRow.ledgerId,
        allocationMethod: billAllocationData?.allocationMethod || 'None',
        billAllocations: billAllocationData?.billAllocations || [],
        voucherNumber: voucherNumber.trim(),
        isManualNumberOverride: Boolean(isManualNumberOverride),
        date: voucherDate,
        referenceDate: refDate || undefined,
        referenceType: reference,
        referenceNumber: debitNoteRef.trim(),
        debitNoteNumber: debitNoteRef.trim(),
        docValue: docValue ? parseFloat(docValue) : totalDebit,
        taxAmount: totalTaxAmount,
        rcmAmount: totalRcmAmount,
        status: isDraft ? 'draft' : 'posted',
        entries: processedEntries,
        narration: narration.trim(),
      };

      let result;
      if (loadedVoucherId) {
        result = await updateVoucher(selectedCompany._id, loadedVoucherId, payload);
      } else {
        result = await createVoucher(selectedCompany._id, { ...payload, idempotencyKey: idempotencyKeyRef.current });
      }

      const savedVoucher = result?.voucher || result?.data?.voucher || result?.data || result;
      const savedNum = savedVoucher?.voucherNumber || voucherNumber;
      const warnings = saveWarnings(result);
      if (warnings) notify.warning(warnings, { duration: 12000 });

      setMessage({
        type: 'success',
        text: `Debit Note Voucher #${savedNum} has been successfully ${isDraft ? 'saved as Draft' : 'posted'}.`,
      });

      setVoucherToPrint({
        ...payload,
        _id: savedVoucher?._id || loadedVoucherId,
        voucherNumber: savedNum,
        totalDebit,
        totalCredit,
        totalTaxAmount,
        totalRcmAmount,
        companyName: selectedCompany.name,
        branchName,
        date: voucherDate,
        entries: rows.map((r) => ({
          type: r.type,
          accountCode: r.accountCode,
          accountHead: r.accountHead,
          hsnCode: r.hsnCode,
          debit: r.debit,
          credit: r.credit,
          gstRate: r.gstRate,
          taxAmount: r.taxAmount,
        })),
      });

      resetForm();
    } catch (err) {
      console.error('Failed to save Debit Note voucher:', err);
      setMessage({ type: 'error', text: err.message || 'Failed to save voucher. Please check inputs and retry.' });
    } finally {
      setSubmitting(false);
    }
  });

  // Delete Voucher
  const handleDeleteVoucher = () =>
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

  // Print Preview Trigger
  const handleOpenPrintPreview = () => {
    if (!totalDebit || totalDebit <= 0) {
      setMessage({ type: 'error', text: 'Please enter valid voucher amounts before generating print preview.' });
      return;
    }

    setVoucherToPrint({
      voucherNumber: voucherNumber || 'DRAFT-DN',
      date: voucherDate,
      referenceDate: refDate,
      referenceType: reference,
      debitNoteRef: debitNoteRef || 'N/A',
      docValue: docValue || totalDebit,
      totalDebit,
      totalCredit,
      totalTaxAmount,
      totalRcmAmount,
      companyName: selectedCompany?.name || 'Enterprise Company',
      branchName,
      narration: narration || '',
      entries: rows.map((r) => ({
        type: r.type,
        accountCode: r.accountCode,
        accountHead: r.accountHead,
        hsnCode: r.hsnCode,
        debit: r.debit,
        credit: r.credit,
        gstRate: r.gstRate,
        taxAmount: r.taxAmount,
      })),
    });
    setPrintModalOpen(true);
  };

  const isBlank = totalDebit === 0 && totalCredit === 0;

  // Filtered Ledgers for Modal Search
  const filteredLedgersForModal = useMemo(() => {
    if (!ledgerSearchTerm.trim()) return ledgers;
    const term = ledgerSearchTerm.toLowerCase();
    return ledgers.filter(
      (l) =>
        (l.name || '').toLowerCase().includes(term) ||
        (l.code || '').toLowerCase().includes(term) ||
        (l.group?.name || l.groupName || '').toLowerCase().includes(term)
    );
  }, [ledgers, ledgerSearchTerm]);

  return (
    <div style={{ padding: '1rem', maxWidth: '1440px', margin: '0 auto', color: '#1e293b' }}>
      {/* Top Header / Context Banner */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '1rem',
          padding: '0.85rem 1.25rem',
          backgroundColor: '#ffffff',
          borderRadius: '12px',
          border: '1px solid #e2e8f0',
          boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
          marginBottom: '1rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <div
            style={{
              width: '42px',
              height: '42px',
              borderRadius: '10px',
              backgroundColor: '#b91c1c',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#ffffff',
              boxShadow: '0 2px 4px rgba(185, 28, 28, 0.25)',
            }}
          >
            <FileMinus size={22} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <h1 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 700, color: '#0f172a' }}>
                Debit Note Voucher
              </h1>
              <span
                style={{
                  fontSize: '0.72rem',
                  fontWeight: 600,
                  backgroundColor: '#fee2e2',
                  color: '#991b1b',
                  padding: '0.15rem 0.5rem',
                  borderRadius: '999px',
                }}
              >
                Accounts Payable
              </span>
              {loadedVoucherId && (
                <span
                  style={{
                    fontSize: '0.72rem',
                    fontWeight: 700,
                    backgroundColor: loadedVoucherStatus === 'draft' ? '#fef3c7' : '#ecfdf5',
                    color: loadedVoucherStatus === 'draft' ? '#b45309' : '#047857',
                    padding: '0.15rem 0.5rem',
                    borderRadius: '999px',
                    textTransform: 'uppercase',
                  }}
                >
                  {loadedVoucherStatus}
                </span>
              )}
            </div>
            <p style={{ margin: '0.15rem 0 0', fontSize: '0.82rem', color: '#64748b' }}>
              Creditors Debit Note &amp; Purchase Return Voucher with Dynamic GST Calculation
            </p>
          </div>
        </div>

        {/* Company & Branch Context Pills */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.4rem',
              padding: '0.35rem 0.65rem',
              backgroundColor: '#f8fafc',
              border: '1px solid #cbd5e1',
              borderRadius: '8px',
              fontSize: '0.8rem',
              fontWeight: 500,
              color: '#334155',
            }}
          >
            <Building2 size={14} color="#b91c1c" />
            <span>{selectedCompany?.name || 'No Company Selected'}</span>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.4rem',
              padding: '0.35rem 0.65rem',
              backgroundColor: '#f8fafc',
              border: '1px solid #cbd5e1',
              borderRadius: '8px',
              fontSize: '0.8rem',
              fontWeight: 500,
              color: '#334155',
            }}
          >
            <GitBranch size={14} color="#b91c1c" />
            <span>{branchName}</span>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.4rem',
              padding: '0.35rem 0.65rem',
              backgroundColor: '#f0fdf4',
              border: '1px solid #bbf7d0',
              borderRadius: '8px',
              fontSize: '0.8rem',
              fontWeight: 600,
              color: '#15803d',
            }}
          >
            <Calendar size={14} />
            <span>{fyString}</span>
          </div>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleOpenViewModal}
            style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', padding: '0.35rem 0.75rem', fontSize: '0.8rem' }}
          >
            <Eye size={14} />
            <span>View Vouchers</span>
          </button>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => navigate('/transaction/accounts-payable')}
            style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', padding: '0.35rem 0.75rem', fontSize: '0.8rem' }}
          >
            <LogOut size={14} />
            <span>Back to AP</span>
          </button>
        </div>
      </div>

      {/* Message Banner */}
      {message && (
        <div
          style={{
            padding: '0.75rem 1rem',
            borderRadius: '8px',
            marginBottom: '1rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: '0.85rem',
            fontWeight: 500,
            backgroundColor: message.type === 'error' ? '#fef2f2' : '#f0fdf4',
            border: `1px solid ${message.type === 'error' ? '#fecaca' : '#bbf7d0'}`,
            color: message.type === 'error' ? '#b91c1c' : '#15803d',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            {message.type === 'error' ? <AlertCircle size={16} /> : <CheckCircle2 size={16} />}
            <span>{message.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setMessage(null)}
            style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'inherit' }}
          >
            <X size={15} />
          </button>
        </div>
      )}

      <LockedVoucherNotice
        status={loadedVoucherId ? loadedVoucherStatus : null}
        voucherId={loadedVoucherId}
        label={loadedVoucherLabel}
        canCorrect={rights.canCorrect}
      />

      {/* Main Content Form Card */}
      <div
        style={{
          backgroundColor: '#ffffff',
          borderRadius: '12px',
          border: '1px solid #e2e8f0',
          boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
          overflow: 'hidden',
          marginBottom: '1.5rem',
        }}
      >
        <fieldset disabled={rights.locked} style={{ display: 'contents' }}>
        {/* SECTION A: General Info */}
        <div style={{ padding: '1.25rem', borderBottom: '1px solid #f1f5f9' }}>
          <div
            style={{
              fontSize: '0.85rem',
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
              color: '#b91c1c',
              marginBottom: '1rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem',
            }}
          >
            <FileText size={15} />
            <span>General Information</span>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
              gap: '1rem 1.25rem',
            }}
          >
            {/* 1. Voucher Type Dropdown */}
            <div>
              <label className="form-label required" style={{ fontSize: '0.8rem', fontWeight: 600, color: '#475569' }}>
                Voucher Type
              </label>
              <select
                className="form-input"
                style={{ fontSize: '0.83rem', fontWeight: 600, backgroundColor: '#fef2f2', borderColor: '#fca5a5' }}
                value={voucherTypeId}
                onChange={(e) => setVoucherTypeId(e.target.value)}
                disabled={Boolean(loadedVoucherId && loadedVoucherStatus === 'posted')}
              >
                <option value="">-- Select Voucher Type --</option>
                {voucherTypes.map((vt) => (
                  <option key={vt._id} value={vt._id}>
                    {vt.name} ({vt.category})
                  </option>
                ))}
              </select>
            </div>

            {/* 2. Voucher Number with View Button */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.25rem' }}>
                <label className="form-label required" style={{ fontSize: '0.8rem', fontWeight: 600, color: '#475569', margin: 0 }}>
                  Voucher Number
                </label>
                {!loadedVoucherId && (
                  <button
                    type="button"
                    onClick={() => setIsManualNumberOverride((prev) => !prev)}
                    title={isManualNumberOverride ? 'Switch to auto-generated sequence' : 'Unlock to enter custom voucher number'}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.25rem',
                      background: isManualNumberOverride ? '#fef3c7' : '#f1f5f9',
                      border: '1px solid ' + (isManualNumberOverride ? '#f59e0b' : '#cbd5e1'),
                      color: isManualNumberOverride ? '#92400e' : '#475569',
                      cursor: 'pointer',
                      fontSize: '0.68rem',
                      fontWeight: 600,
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
                  className="form-input"
                  style={{
                    fontSize: '0.83rem',
                    fontWeight: 700,
                    backgroundColor: !isManualNumberOverride && !loadedVoucherId ? '#f8fafc' : '#ffffff',
                    flex: 1,
                  }}
                  value={voucherNumber}
                  onChange={(e) => {
                    setVoucherNumber(e.target.value);
                    setIsManualNumberOverride(true);
                  }}
                  placeholder="Auto-generated"
                  readOnly={!isManualNumberOverride && !loadedVoucherId}
                />
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={handleOpenViewModal}
                  title="Search & View Previously Saved Debit Notes"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.3rem',
                    padding: '0.4rem 0.65rem',
                    fontSize: '0.8rem',
                    backgroundColor: '#f1f5f9',
                    border: '1px solid #cbd5e1',
                  }}
                >
                  <Eye size={14} color="#b91c1c" />
                  <span>View</span>
                </button>
              </div>
            </div>

            {/* 3. Debit Note Number / Reference Input */}
            <div>
              <label className="form-label" style={{ fontSize: '0.8rem', fontWeight: 600, color: '#475569' }}>
                Debit Note No. / Ref
              </label>
              <div style={{ position: 'relative' }}>
                <input
                  type="text"
                  className="form-input"
                  style={{ fontSize: '0.83rem', paddingLeft: '2rem' }}
                  value={debitNoteRef}
                  onChange={(e) => setDebitNoteRef(e.target.value)}
                  placeholder="e.g. DN-2026-001"
                />
                <Hash
                  size={14}
                  color="#94a3b8"
                  style={{ position: 'absolute', left: '0.65rem', top: '50%', transform: 'translateY(-50%)' }}
                />
              </div>
            </div>

            {/* 4. Voucher Date */}
            <div>
              <label className="form-label required" style={{ fontSize: '0.8rem', fontWeight: 600, color: '#475569' }}>
                Voucher Date
              </label>
              <div style={{ position: 'relative' }}>
                <input
                  type="date"
                  className="form-input"
                  style={{ fontSize: '0.83rem', paddingLeft: '2rem' }}
                  value={voucherDate}
                  onChange={(e) => setVoucherDate(e.target.value)}
                  required
                />
                <Calendar
                  size={14}
                  color="#94a3b8"
                  style={{ position: 'absolute', left: '0.65rem', top: '50%', transform: 'translateY(-50%)' }}
                />
              </div>
            </div>

            {/* 5. Reference Date */}
            <div>
              <label className="form-label" style={{ fontSize: '0.8rem', fontWeight: 600, color: '#475569' }}>
                Reference Date
              </label>
              <div style={{ position: 'relative' }}>
                <input
                  type="date"
                  className="form-input"
                  style={{ fontSize: '0.83rem', paddingLeft: '2rem' }}
                  value={refDate}
                  onChange={(e) => setRefDate(e.target.value)}
                />
                <Calendar
                  size={14}
                  color="#94a3b8"
                  style={{ position: 'absolute', left: '0.65rem', top: '50%', transform: 'translateY(-50%)' }}
                />
              </div>
            </div>

            {/* 6. Reference Dropdown */}
            <div>
              <label className="form-label" style={{ fontSize: '0.8rem', fontWeight: 600, color: '#475569' }}>
                Reference Purpose
              </label>
              <select
                className="form-input"
                style={{ fontSize: '0.83rem' }}
                value={reference}
                onChange={(e) => setReference(e.target.value)}
              >
                {DEBIT_NOTE_REFERENCES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            {/* 7. Doc. Value */}
            <div>
              <label className="form-label" style={{ fontSize: '0.8rem', fontWeight: 600, color: '#475569' }}>
                Doc. Value (₹)
              </label>
              <AmountInput
                className="form-input"
                style={{ fontSize: '0.83rem', fontWeight: 600 }}
                value={docValue}
                onChange={handleDocValueChange}
                placeholder="0.00"
              />
            </div>
          </div>
        </div>

        {/* SECTION B: Account Information Grid (Double-Entry Table) */}
        <div style={{ padding: '1.25rem' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: '0.85rem',
              flexWrap: 'wrap',
              gap: '0.5rem',
            }}
          >
            <div
              style={{
                fontSize: '0.85rem',
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.05em',
                color: '#b91c1c',
                display: 'flex',
                alignItems: 'center',
                gap: '0.45rem',
              }}
            >
              <Layers size={15} />
              <span>Account Information Grid</span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={addRow}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  padding: '0.35rem 0.75rem',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  color: '#b91c1c',
                  borderColor: '#fca5a5',
                  backgroundColor: '#fef2f2',
                }}
              >
                <Plus size={14} />
                <span>Add Row</span>
              </button>

              <button
                type="button"
                className="btn btn-secondary"
                onClick={clearGrid}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  padding: '0.35rem 0.75rem',
                  fontSize: '0.8rem',
                }}
              >
                <RotateCcw size={14} />
                <span>Clear</span>
              </button>
            </div>
          </div>

          {/* Dynamic Table */}
          <div
            style={{
              border: '1px solid #e2e8f0',
              borderRadius: '8px',
              overflowX: 'auto',
              backgroundColor: '#ffffff',
            }}
          >
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.83rem' }}>
              <thead>
                <tr style={{ backgroundColor: '#f8fafc', borderBottom: '2px solid #e2e8f0', color: '#475569' }}>
                  <th style={{ padding: '0.65rem 0.75rem', width: '70px', textAlign: 'center' }}>#</th>
                  <th style={{ padding: '0.65rem 0.75rem', width: '115px' }}>Type</th>
                  <th style={{ padding: '0.65rem 0.75rem', width: '130px' }}>Account Code</th>
                  <th style={{ padding: '0.65rem 0.75rem', minWidth: '240px' }}>Account Head</th>
                  <th style={{ padding: '0.65rem 0.75rem', width: '110px' }}>HSN/SAC</th>
                  <th style={{ padding: '0.65rem 0.75rem', width: '140px', textAlign: 'right' }}>Debit (₹)</th>
                  <th style={{ padding: '0.65rem 0.75rem', width: '140px', textAlign: 'right' }}>Credit (₹)</th>
                  <th style={{ padding: '0.65rem 0.75rem', width: '110px', textAlign: 'center' }}>Tax</th>
                  <th style={{ padding: '0.65rem 0.75rem', width: '60px', textAlign: 'center' }}>Action</th>
                </tr>
              </thead>
              <tbody key={formKey}>
                {rows.map((row, index) => {
                  const isCredit = row.type === 'Cr';
                  return (
                    <tr
                      key={row.id || index}
                      style={{
                        borderBottom: '1px solid #f1f5f9',
                        backgroundColor: index % 2 === 0 ? '#ffffff' : '#fafafa',
                      }}
                    >
                      {/* Row Index */}
                      <td style={{ padding: '0.5rem 0.75rem', textAlign: 'center', fontWeight: 600, color: '#64748b' }}>
                        {index + 1}
                      </td>

                      {/* Type (Dr/Cr) */}
                      <td style={{ padding: '0.5rem 0.75rem' }}>
                        <select
                          className="form-input"
                          style={{
                            padding: '0.35rem 0.5rem',
                            fontSize: '0.82rem',
                            fontWeight: 700,
                            color: isCredit ? '#0369a1' : '#b91c1c',
                            backgroundColor: isCredit ? '#f0f9ff' : '#fef2f2',
                            borderColor: isCredit ? '#bae6fd' : '#fecaca',
                          }}
                          value={row.type}
                          onChange={(e) => handleRowTypeChange(index, e.target.value)}
                        >
                          <option value="Dr">Dr</option>
                          <option value="Cr">Cr</option>
                        </select>
                      </td>

                      {/* Account Code */}
                      <td style={{ padding: '0.5rem 0.75rem' }}>
                        <input
                          type="text"
                          className="form-input"
                          style={{ padding: '0.35rem 0.5rem', fontSize: '0.82rem', fontFamily: 'monospace' }}
                          placeholder="Code"
                          value={row.accountCode}
                          onChange={(e) => handleAccountCodeInput(index, e.target.value)}
                        />
                      </td>

                      {/* Account Head */}
                      <td style={{ padding: '0.5rem 0.75rem' }}>
                        <div style={{ display: 'flex', gap: '0.35rem', alignItems: 'center' }}>
                          <input
                            type="text"
                            className="form-input"
                            style={{
                              padding: '0.35rem 0.5rem',
                              fontSize: '0.82rem',
                              fontWeight: 500,
                              flex: 1,
                              backgroundColor: row.accountHead ? '#ffffff' : '#fffbeb',
                            }}
                            placeholder="Click Search to Select Ledger Head..."
                            value={row.accountHead}
                            readOnly
                            onClick={() => {
                              if (rights.locked) return;
                              setLedgerModalRowIndex(index);
                              setLedgerSearchTerm('');
                            }}
                          />
                          <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={() => {
                              if (rights.locked) return;
                              setLedgerModalRowIndex(index);
                              setLedgerSearchTerm('');
                            }}
                            title="Search Chart of Accounts"
                            style={{
                              padding: '0.35rem 0.55rem',
                              fontSize: '0.75rem',
                              backgroundColor: '#f8fafc',
                              borderColor: '#cbd5e1',
                            }}
                          >
                            <Search size={13} color="#b91c1c" />
                          </button>
                        </div>
                      </td>

                      {/* HSN/SAC */}
                      <td style={{ padding: '0.5rem 0.75rem' }}>
                        <input
                          type="text"
                          className="form-input"
                          style={{ padding: '0.35rem 0.5rem', fontSize: '0.82rem' }}
                          placeholder="HSN/SAC"
                          value={row.hsnCode}
                          onChange={(e) => handleRowHsnChange(index, e.target.value)}
                        />
                      </td>

                      {/* Debit */}
                      <td style={{ padding: '0.5rem 0.75rem', textAlign: 'right' }}>
                        <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                          <AmountInput
                            className="form-input"
                            style={{
                              width: '100%',
                              padding: '0.35rem 0.5rem',
                              fontSize: '0.82rem',
                              textAlign: 'right',
                              fontWeight: 600,
                              backgroundColor: row.type === 'Dr' ? '#ffffff' : '#f8fafc',
                              color: row.type === 'Dr' ? '#0f172a' : '#94a3b8',
                            }}
                            disabled={row.type === 'Cr'}
                            value={row.debit}
                            onChange={(amount) => handleRowAmountChange(index, 'debit', amount)}
                            placeholder="0.00"
                          />
                        </div>
                      </td>

                      {/* Credit */}
                      <td style={{ padding: '0.5rem 0.75rem', textAlign: 'right' }}>
                        <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                          <AmountInput
                            className="form-input"
                            style={{
                              width: '100%',
                              padding: '0.35rem 0.5rem',
                              fontSize: '0.82rem',
                              textAlign: 'right',
                              fontWeight: 600,
                              backgroundColor: row.type === 'Cr' ? '#ffffff' : '#f8fafc',
                              color: row.type === 'Cr' ? '#0f172a' : '#94a3b8',
                            }}
                            disabled={row.type === 'Dr'}
                            value={row.credit}
                            onChange={(amount) => handleRowAmountChange(index, 'credit', amount)}
                            placeholder="0.00"
                          />
                        </div>
                      </td>

                      {/* Tax Action Button */}
                      <td style={{ padding: '0.5rem 0.75rem', textAlign: 'center' }}>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => handleOpenTaxModal(index)}
                          style={{
                            padding: '0.25rem 0.55rem',
                            fontSize: '0.75rem',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.25rem',
                            backgroundColor: row.gstRate > 0 ? '#f0fdf4' : '#f8fafc',
                            borderColor: row.gstRate > 0 ? '#86efac' : '#cbd5e1',
                            color: row.gstRate > 0 ? '#15803d' : '#475569',
                            fontWeight: row.gstRate > 0 ? 600 : 400,
                          }}
                        >
                          <BadgePercent size={13} />
                          <span>{row.gstRate > 0 ? `${row.gstRate}%` : 'Tax'}</span>
                        </button>
                      </td>

                      {/* Delete Action */}
                      <td style={{ padding: '0.5rem 0.75rem', textAlign: 'center' }}>
                        <button
                          type="button"
                          onClick={() => removeRow(index)}
                          title="Delete row"
                          disabled={rows.length <= 2}
                          style={{
                            background: 'transparent',
                            border: 'none',
                            cursor: rows.length <= 2 ? 'not-allowed' : 'pointer',
                            color: rows.length <= 2 ? '#cbd5e1' : '#ef4444',
                            padding: '0.25rem',
                          }}
                        >
                          <Trash2 size={15} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div style={{ padding: '0 1.25rem 1.25rem' }}>
          {/* Bill Allocation */}
          <BillAllocationSection
            key={formKey}
            initialData={loadedAllocation}
            party={allocationParty}
            ledgers={ledgers}
            partyType="Vendor"
            voucherAmount={partyAmount}
            voucherDate={voucherDate}
            onChange={setBillAllocationData}
            readOnly={rights.locked}
          />
        </div>

        {/* SECTION C: Bottom Summary Section */}
        <div
          style={{
            padding: '1.25rem',
            borderTop: '1px solid #e2e8f0',
            backgroundColor: '#f8fafc',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
            gap: '1rem',
          }}
        >
          {/* 1. Total Debit */}
          <div
            style={{
              padding: '0.85rem 1rem',
              backgroundColor: '#ffffff',
              borderRadius: '8px',
              border: '1px solid #e2e8f0',
            }}
          >
            <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>
              Total Debit
            </div>
            <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#0f172a', marginTop: '0.2rem' }}>
              ₹{totalDebit.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
          </div>

          {/* 2. Total Credit */}
          <div
            style={{
              padding: '0.85rem 1rem',
              backgroundColor: '#ffffff',
              borderRadius: '8px',
              border: '1px solid #e2e8f0',
            }}
          >
            <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>
              Total Credit
            </div>
            <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#0f172a', marginTop: '0.2rem' }}>
              ₹{totalCredit.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
          </div>

          {/* 3. Tax Amount */}
          <div
            style={{
              padding: '0.85rem 1rem',
              backgroundColor: '#ffffff',
              borderRadius: '8px',
              border: '1px solid #e2e8f0',
            }}
          >
            <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>
              Tax Amount
            </div>
            <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#059669', marginTop: '0.2rem' }}>
              ₹{totalTaxAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
          </div>

          {/* 4. RCM Amount */}
          <div
            style={{
              padding: '0.85rem 1rem',
              backgroundColor: '#ffffff',
              borderRadius: '8px',
              border: '1px solid #e2e8f0',
            }}
          >
            <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>
              RCM Amount
            </div>
            <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#b45309', marginTop: '0.2rem' }}>
              ₹{totalRcmAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
          </div>

          {/* 5. Document Value */}
          <div
            style={{
              padding: '0.85rem 1rem',
              backgroundColor: '#ffffff',
              borderRadius: '8px',
              border: '1px solid #e2e8f0',
            }}
          >
            <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>
              Document Value
            </div>
            <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#b91c1c', marginTop: '0.2rem' }}>
              ₹{(docValue ? parseFloat(docValue) || totalDebit : totalDebit).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
          </div>
        </div>

        {/* SECTION D: Balance Status & Narration */}
        <div style={{ padding: '1rem 1.25rem', borderTop: '1px solid #f1f5f9' }}>
          {/* Balance Indicator */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '0.55rem 0.85rem',
              borderRadius: '8px',
              marginBottom: '1rem',
              backgroundColor: isBalanced ? '#f0fdf4' : isBlank ? '#f8fafc' : '#fef2f2',
              border: `1px solid ${isBalanced ? '#bbf7d0' : isBlank ? '#e2e8f0' : '#fecaca'}`,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem' }}>
              {isBalanced ? (
                <>
                  <CheckCircle2 size={16} color="#16a34a" />
                  <span style={{ color: '#15803d', fontWeight: 600 }}>
                    Balanced: Total Debit equals Total Credit (₹{totalDebit.toFixed(2)})
                  </span>
                </>
              ) : isBlank ? (
                <span style={{ color: '#64748b' }}>Enter the debit and credit amounts.</span>
              ) : (
                <>
                  <AlertCircle size={16} color="#dc2626" />
                  <span style={{ color: '#b91c1c', fontWeight: 600 }}>
                    Unbalanced: Difference of ₹{difference.toFixed(2)} between Debit and Credit.
                  </span>
                </>
              )}
            </div>

            {(totalDebit > 0 || totalCredit > 0) && (
              <div style={{ fontSize: '0.78rem', color: '#475569', fontStyle: 'italic' }}>
                Amount in Words: {numberToWords(isBalanced ? totalDebit : totalDebit > 0 ? totalDebit : totalCredit)}
              </div>
            )}
          </div>

          {/* Narration Field */}
          <div>
            <NarrationField
              value={narration}
              onChange={(val) => setNarration(val)}
              placeholder="Enter Debit Note narration (e.g. Being debit note issued to supplier towards purchase return of defective goods)..."
              quickTemplates={[
                'Debit note issued to supplier against purchase return of defective items.',
                'Rate difference / overcharge debit claim issued to vendor.',
                'Post-purchase discount and rebate settlement adjusted in ledger.',
                'Rejection of short supplied goods recorded via debit note.',
              ]}
            />
          </div>
        </div>

        </fieldset>

        {/* SECTION E: Footer Actions */}
        <div
          style={{
            padding: '1rem 1.25rem',
            backgroundColor: '#f8fafc',
            borderTop: '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <span style={{ fontSize: '0.78rem', color: '#64748b' }}>
              Shortcut: <strong>F6</strong> to Save & Post | <strong>Esc</strong> to Exit
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
            {/* Clear Button */}
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleResetForm}
              disabled={submitting}
              style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.83rem', padding: '0.5rem 0.9rem' }}
            >
              <RotateCcw size={15} />
              <span>Clear</span>
            </button>

            {/* Delete / Cancel Button */}
            {rights.canRemove && (
              <button
                type="button"
                className="btn btn-danger"
                onClick={handleDeleteVoucher}
                disabled={submitting}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  fontSize: '0.83rem',
                  padding: '0.5rem 0.9rem',
                  backgroundColor: '#ef4444',
                  borderColor: '#ef4444',
                  color: '#ffffff',
                }}
              >
                <Trash2 size={15} />
                <span>{loadedVoucherStatus === 'draft' ? 'Delete Draft' : 'Cancel Voucher'}</span>
              </button>
            )}

            {/* Print Button */}
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleOpenPrintPreview}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
                fontSize: '0.83rem',
                padding: '0.5rem 0.9rem',
                backgroundColor: '#ffffff',
                borderColor: '#cbd5e1',
                color: '#334155',
              }}
            >
              <Printer size={15} />
              <span>Print</span>
            </button>

            {/* Save as Draft */}
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => handleSave(true)}
              disabled={submitting || !rights.canDraft}
              title={rights.canDraft ? 'Save without posting' : rights.lockReason}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
                fontSize: '0.83rem',
                padding: '0.5rem 0.9rem',
                backgroundColor: '#f1f5f9',
                borderColor: '#cbd5e1',
                fontWeight: 600,
              }}
            >
              <Clock size={15} />
              <span>Save as Draft</span>
            </button>

            {/* Save & Post (Primary Action) */}
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => handleSave(false)}
              disabled={submitting || !canPostNow}
              title={rights.canPost ? 'Post the voucher (F6)' : 'You do not have permission to post this voucher'}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
                fontSize: '0.83rem',
                padding: '0.5rem 1.15rem',
                fontWeight: 600,
                backgroundColor: canPostNow ? '#b91c1c' : '#94a3b8',
                borderColor: canPostNow ? '#b91c1c' : '#94a3b8',
                cursor: canPostNow ? 'pointer' : 'not-allowed',
                boxShadow: canPostNow ? '0 2px 4px rgba(185, 28, 28, 0.25)' : 'none',
              }}
            >
              <Save size={15} />
              <span>{submitting ? 'Posting...' : loadedVoucherId ? 'Update & Post' : 'Save & Post (F6)'}</span>
            </button>

            {/* Exit Button */}
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => navigate('/transaction/accounts-payable')}
              style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.83rem', padding: '0.5rem 0.9rem' }}
            >
              <LogOut size={15} />
              <span>Exit</span>
            </button>
          </div>
        </div>
      </div>

      {/* MODAL 1: Search & Load Previously Saved Vouchers */}
      {viewModalOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.6)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '1rem',
          }}
        >
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '12px',
              width: '100%',
              maxWidth: '850px',
              maxHeight: '85vh',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '0 20px 25px -5px rgba(0,0,0,0.2)',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                padding: '1rem 1.25rem',
                borderBottom: '1px solid #e2e8f0',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Eye size={18} color="#b91c1c" />
                <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: '#0f172a' }}>
                  Select Saved Debit Note Voucher
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setViewModalOpen(false)}
                style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: '#64748b' }}
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ padding: '0.85rem 1.25rem', borderBottom: '1px solid #f1f5f9', backgroundColor: '#f8fafc' }}>
              <div style={{ position: 'relative' }}>
                <input
                  type="text"
                  className="form-input"
                  style={{ paddingLeft: '2.2rem', fontSize: '0.85rem' }}
                  placeholder="Voucher number, party, debit note ref or narration (Enter searches all vouchers)"
                  value={viewSearchQuery}
                  onChange={(e) => setViewSearchQuery(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && loadPageVouchers(viewSearchQuery)}
                />
                <Search
                  size={15}
                  color="#94a3b8"
                  style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)' }}
                />
              </div>
            </div>

            <div style={{ padding: '0.75rem 1.25rem', overflowY: 'auto', flex: 1 }}>
              {loadingExisting ? (
                <div style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>
                  <RefreshCw size={24} className="spin" style={{ margin: '0 auto 0.5rem' }} />
                  <p>Loading vouchers from database...</p>
                </div>
              ) : existingVouchers.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>
                  <FileText size={32} style={{ margin: '0 auto 0.5rem', opacity: 0.4 }} />
                  <p>No vouchers found for this company/branch.</p>
                </div>
              ) : (
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
                  <thead>
                    <tr style={{ backgroundColor: '#f1f5f9', borderBottom: '1px solid #cbd5e1', color: '#475569' }}>
                      <th style={{ padding: '0.5rem 0.75rem', textAlign: 'left' }}>Voucher No.</th>
                      <th style={{ padding: '0.5rem 0.75rem', textAlign: 'left' }}>Date</th>
                      <th style={{ padding: '0.5rem 0.75rem', textAlign: 'left' }}>Type / Party</th>
                      <th style={{ padding: '0.5rem 0.75rem', textAlign: 'left' }}>Narration</th>
                      <th style={{ padding: '0.5rem 0.75rem', textAlign: 'right' }}>Amount (₹)</th>
                      <th style={{ padding: '0.5rem 0.75rem', textAlign: 'center' }}>Status</th>
                      <th style={{ padding: '0.5rem 0.75rem', textAlign: 'center' }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {existingVouchers
                      .filter((v) => matchesVoucherSearch(v, viewSearchQuery))
                      .map((v) => (
                        <tr
                          key={v._id}
                          style={{
                            borderBottom: '1px solid #f1f5f9',
                            cursor: 'pointer',
                          }}
                        >
                          <td style={{ padding: '0.5rem 0.75rem', fontWeight: 600, color: '#b91c1c' }}>
                            {v.voucherNumber}
                          </td>
                          <td style={{ padding: '0.5rem 0.75rem' }}>
                            {v.date ? new Date(v.date).toLocaleDateString('en-IN') : '-'}
                          </td>
                          <td style={{ padding: '0.5rem 0.75rem' }}>
                            <div>{voucherPartyName(v) || '-'}</div>
                            <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                              {[v.voucherType?.name, v.debitNoteNumber || v.referenceNumber].filter(Boolean).join(' · ')}
                            </div>
                          </td>
                          <td style={{ padding: '0.5rem 0.75rem', maxWidth: '200px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {v.narration || '-'}
                          </td>
                          <td style={{ padding: '0.5rem 0.75rem', textAlign: 'right', fontWeight: 600 }}>
                            ₹{(v.totalDebit || v.docValue || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </td>
                          <td style={{ padding: '0.5rem 0.75rem', textAlign: 'center' }}>
                            <span
                              style={{
                                fontSize: '0.7rem',
                                fontWeight: 700,
                                padding: '0.15rem 0.45rem',
                                borderRadius: '999px',
                                textTransform: 'uppercase',
                                backgroundColor: v.status === 'draft' ? '#fef3c7' : v.status === 'cancelled' ? '#fef2f2' : '#ecfdf5',
                                color: v.status === 'draft' ? '#b45309' : v.status === 'cancelled' ? '#b91c1c' : '#047857',
                              }}
                            >
                              {v.status}
                            </span>
                          </td>
                          <td style={{ padding: '0.5rem 0.75rem', textAlign: 'center' }}>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{ padding: '0.25rem 0.55rem', fontSize: '0.75rem' }}
                              onClick={() => handleLoadVoucher(v._id)}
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

            <div
              style={{
                padding: '0.75rem 1.25rem',
                borderTop: '1px solid #e2e8f0',
                backgroundColor: '#f8fafc',
                display: 'flex',
                justifyContent: 'flex-end',
              }}
            >
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setViewModalOpen(false)}
                style={{ fontSize: '0.8rem', padding: '0.4rem 0.85rem' }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: Searchable Ledger Selector */}
      {ledgerModalRowIndex !== null && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.6)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '1rem',
          }}
        >
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '12px',
              width: '100%',
              maxWidth: '650px',
              maxHeight: '80vh',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '0 20px 25px -5px rgba(0,0,0,0.2)',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                padding: '1rem 1.25rem',
                borderBottom: '1px solid #e2e8f0',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Search size={18} color="#b91c1c" />
                <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: '#0f172a' }}>
                  Select Ledger Head for Row #{ledgerModalRowIndex + 1}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setLedgerModalRowIndex(null)}
                style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: '#64748b' }}
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ padding: '0.85rem 1.25rem', borderBottom: '1px solid #f1f5f9', backgroundColor: '#f8fafc' }}>
              <input
                type="text"
                className="form-input"
                style={{ fontSize: '0.85rem' }}
                placeholder="Search ledger by name, group, or account code..."
                value={ledgerSearchTerm}
                onChange={(e) => setLedgerSearchTerm(e.target.value)}
                autoFocus
              />
            </div>

            <div style={{ padding: '0.5rem 1.25rem', overflowY: 'auto', flex: 1 }}>
              {filteredLedgersForModal.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>
                  No matching ledgers found in Chart of Accounts.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                  {filteredLedgersForModal.map((l) => (
                    <div
                      key={l._id}
                      onClick={() => handleSelectLedgerForRow(l)}
                      style={{
                        padding: '0.55rem 0.75rem',
                        borderRadius: '6px',
                        border: '1px solid #e2e8f0',
                        backgroundColor: '#ffffff',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#fef2f2')}
                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#ffffff')}
                    >
                      <div>
                        <div style={{ fontWeight: 600, fontSize: '0.84rem', color: '#0f172a' }}>
                          {l.name}
                        </div>
                        <div style={{ fontSize: '0.74rem', color: '#64748b' }}>
                          Group: {l.group?.name || l.groupName || 'Primary Group'} | Code: {l.code || 'None'}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ padding: '0.25rem 0.5rem', fontSize: '0.75rem' }}
                      >
                        Select
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div
              style={{
                padding: '0.75rem 1.25rem',
                borderTop: '1px solid #e2e8f0',
                backgroundColor: '#f8fafc',
                display: 'flex',
                justifyContent: 'flex-end',
              }}
            >
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setLedgerModalRowIndex(null)}
                style={{ fontSize: '0.8rem', padding: '0.4rem 0.85rem' }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: Tax Calculation / Configuration Modal */}
      {taxModalRowIndex !== null && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.6)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '1rem',
          }}
        >
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '12px',
              width: '100%',
              maxWidth: '460px',
              boxShadow: '0 20px 25px -5px rgba(0,0,0,0.2)',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                padding: '1rem 1.25rem',
                borderBottom: '1px solid #e2e8f0',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Calculator size={18} color="#b91c1c" />
                <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: '#0f172a' }}>
                  GST / Tax Configuration (Row #{taxModalRowIndex + 1})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setTaxModalRowIndex(null)}
                style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: '#64748b' }}
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label className="form-label" style={{ fontSize: '0.8rem', fontWeight: 600 }}>
                  GST Slab Rate (%)
                </label>
                <select
                  className="form-input"
                  style={{ fontSize: '0.85rem' }}
                  value={taxModalConfig.gstRate}
                  onChange={(e) =>
                    setTaxModalConfig((prev) => ({ ...prev, gstRate: Number(e.target.value) }))
                  }
                >
                  {GST_RATES.map((rate) => (
                    <option key={rate} value={rate}>
                      {rate}% GST {rate === 18 ? '(Standard)' : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.85rem' }}>
                  <input
                    type="checkbox"
                    checked={taxModalConfig.isInterstate}
                    onChange={(e) =>
                      setTaxModalConfig((prev) => ({ ...prev, isInterstate: e.target.checked }))
                    }
                  />
                  <span>Interstate Transaction (IGST)</span>
                </label>
              </div>

              <div>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.85rem' }}>
                  <input
                    type="checkbox"
                    checked={taxModalConfig.isRcm}
                    onChange={(e) =>
                      setTaxModalConfig((prev) => ({ ...prev, isRcm: e.target.checked }))
                    }
                  />
                  <span>Reverse Charge Mechanism (RCM Applicable)</span>
                </label>
              </div>

              {/* Tax preview summary */}
              <div
                style={{
                  padding: '0.75rem',
                  backgroundColor: '#f8fafc',
                  borderRadius: '6px',
                  border: '1px solid #e2e8f0',
                  fontSize: '0.8rem',
                }}
              >
                {(() => {
                  const r = rows[taxModalRowIndex];
                  const base = r.type === 'Dr' ? parseFloat(r.debit) || 0 : parseFloat(r.credit) || 0;
                  const rate = Number(taxModalConfig.gstRate) || 0;
                  const calcTax = rate > 0 ? (base * rate) / 100 : 0;
                  return (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span>Base Amount:</span>
                        <strong>₹{base.toFixed(2)}</strong>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span>Tax ({rate}%):</span>
                        <strong style={{ color: '#059669' }}>₹{calcTax.toFixed(2)}</strong>
                      </div>
                      {taxModalConfig.isRcm && (
                        <div style={{ display: 'flex', justifyContent: 'space-between', color: '#b45309' }}>
                          <span>RCM Liability:</span>
                          <strong>₹{calcTax.toFixed(2)}</strong>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            </div>

            <div
              style={{
                padding: '0.75rem 1.25rem',
                borderTop: '1px solid #e2e8f0',
                backgroundColor: '#f8fafc',
                display: 'flex',
                justifyContent: 'flex-end',
                gap: '0.5rem',
              }}
            >
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setTaxModalRowIndex(null)}
                style={{ fontSize: '0.8rem', padding: '0.4rem 0.85rem' }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleApplyTaxModal}
                style={{
                  fontSize: '0.8rem',
                  padding: '0.4rem 0.85rem',
                  backgroundColor: '#b91c1c',
                  borderColor: '#b91c1c',
                }}
              >
                Apply Tax
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 4: Printable Debit Note Voucher Slip */}
      {printModalOpen && voucherToPrint && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.7)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1100,
            padding: '1.5rem',
          }}
        >
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '12px',
              width: '100%',
              maxWidth: '800px',
              maxHeight: '90vh',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '0 25px 50px -12px rgba(0,0,0,0.25)',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                padding: '0.85rem 1.25rem',
                borderBottom: '1px solid #e2e8f0',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                backgroundColor: '#f8fafc',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontWeight: 600, fontSize: '0.9rem' }}>
                <Printer size={16} color="#b91c1c" />
                <span>Debit Note Voucher Printable Slip</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => window.print()}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    fontSize: '0.8rem',
                    padding: '0.35rem 0.75rem',
                    backgroundColor: '#b91c1c',
                    borderColor: '#b91c1c',
                  }}
                >
                  <Printer size={14} />
                  <span>Print Document</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPrintModalOpen(false)}
                  style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: '#64748b' }}
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            <div
              style={{
                padding: '2rem',
                overflowY: 'auto',
                backgroundColor: '#ffffff',
                fontFamily: 'serif',
                color: '#000000',
              }}
            >
              <div style={{ textAlign: 'center', borderBottom: '2px solid #000', paddingBottom: '0.75rem', marginBottom: '1rem' }}>
                <h2 style={{ margin: '0 0 0.25rem', fontSize: '1.4rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  {voucherToPrint.companyName}
                </h2>
                <div style={{ fontSize: '0.85rem', color: '#333' }}>
                  Branch: {voucherToPrint.branchName}
                </div>
                <div
                  style={{
                    display: 'inline-block',
                    marginTop: '0.5rem',
                    padding: '0.2rem 1rem',
                    border: '1px solid #000',
                    fontWeight: 700,
                    fontSize: '0.95rem',
                    letterSpacing: '0.1em',
                    textTransform: 'uppercase',
                  }}
                >
                  DEBIT NOTE VOUCHER
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', fontSize: '0.85rem', marginBottom: '1rem' }}>
                <div><strong>Voucher No:</strong> {voucherToPrint.voucherNumber}</div>
                <div><strong>Date:</strong> {voucherToPrint.date}</div>
                <div><strong>Debit Note Ref:</strong> {voucherToPrint.debitNoteRef}</div>
                <div><strong>Reference Date:</strong> {voucherToPrint.referenceDate || '-'}</div>
                <div><strong>Reference:</strong> {voucherToPrint.referenceType}</div>
                <div><strong>Doc Value:</strong> ₹{parseFloat(voucherToPrint.docValue).toFixed(2)}</div>
              </div>

              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem', marginBottom: '1rem' }}>
                <thead>
                  <tr style={{ borderTop: '1px solid #000', borderBottom: '1px solid #000' }}>
                    <th style={{ padding: '0.4rem', textAlign: 'left', width: '50px' }}>Type</th>
                    <th style={{ padding: '0.4rem', textAlign: 'left', width: '80px' }}>Code</th>
                    <th style={{ padding: '0.4rem', textAlign: 'left' }}>Particulars / Ledger Head</th>
                    <th style={{ padding: '0.4rem', textAlign: 'left', width: '90px' }}>HSN</th>
                    <th style={{ padding: '0.4rem', textAlign: 'right', width: '100px' }}>Debit (₹)</th>
                    <th style={{ padding: '0.4rem', textAlign: 'right', width: '100px' }}>Credit (₹)</th>
                  </tr>
                </thead>
                <tbody>
                  {voucherToPrint.entries.map((e, idx) => (
                    <tr key={idx} style={{ borderBottom: '1px dotted #ccc' }}>
                      <td style={{ padding: '0.4rem', fontWeight: 600 }}>{e.type}</td>
                      <td style={{ padding: '0.4rem' }}>{e.accountCode || '-'}</td>
                      <td style={{ padding: '0.4rem' }}>{e.accountHead}</td>
                      <td style={{ padding: '0.4rem' }}>{e.hsnCode || '-'}</td>
                      <td style={{ padding: '0.4rem', textAlign: 'right' }}>{e.debit ? parseFloat(e.debit).toFixed(2) : ''}</td>
                      <td style={{ padding: '0.4rem', textAlign: 'right' }}>{e.credit ? parseFloat(e.credit).toFixed(2) : ''}</td>
                    </tr>
                  ))}
                  <tr style={{ borderTop: '1px solid #000', borderBottom: '2px solid #000', fontWeight: 700 }}>
                    <td colSpan={4} style={{ padding: '0.5rem', textAlign: 'right' }}>Total:</td>
                    <td style={{ padding: '0.5rem', textAlign: 'right' }}>₹{voucherToPrint.totalDebit.toFixed(2)}</td>
                    <td style={{ padding: '0.5rem', textAlign: 'right' }}>₹{voucherToPrint.totalCredit.toFixed(2)}</td>
                  </tr>
                </tbody>
              </table>

              <div style={{ fontSize: '0.85rem', marginBottom: '0.75rem', padding: '0.5rem', backgroundColor: '#f9f9f9', border: '1px solid #eee' }}>
                <strong>Amount in Words:</strong> {numberToWords(voucherToPrint.totalDebit)}
              </div>

              <div style={{ display: 'flex', gap: '2rem', fontSize: '0.85rem', marginBottom: '0.75rem' }}>
                <div><strong>Tax Amount:</strong> ₹{voucherToPrint.totalTaxAmount.toFixed(2)}</div>
                <div><strong>RCM Amount:</strong> ₹{voucherToPrint.totalRcmAmount.toFixed(2)}</div>
              </div>

              <div style={{ fontSize: '0.85rem', marginBottom: '2.5rem' }}>
                <strong>Narration:</strong> {voucherToPrint.narration || 'N/A'}
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', textAlign: 'center', fontSize: '0.8rem', marginTop: '3rem' }}>
                <div style={{ borderTop: '1px solid #000', width: '180px', paddingTop: '0.35rem' }}>
                  Prepared By
                </div>
                <div style={{ borderTop: '1px solid #000', width: '180px', paddingTop: '0.35rem' }}>
                  Verified By
                </div>
                <div style={{ borderTop: '1px solid #000', width: '180px', paddingTop: '0.35rem' }}>
                  Authorized Signatory
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
