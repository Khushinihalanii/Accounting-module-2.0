import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useBranch } from '../../context/BranchContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import {
  getNextVoucherNumber,
  createVoucher,
  updateVoucher,
  correctPostedVoucher,
  cancelVoucher,
  deleteDraftVoucher,
  listVouchers,
  getVoucher,
} from '../../api/vouchers.js';
import { listVoucherTypes } from '../../api/voucherTypes.js';
import { listLedgers } from '../../api/ledgers.js';
import NarrationField from '../../components/common/NarrationField.jsx';
import BillAllocationSection from '../../components/common/BillAllocationSection.jsx';
import { useSyncNotification } from '../../context/NotificationContext.jsx';
import { notify } from '../../utils/notificationStore.js';
import {
  Wallet,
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
  FileText,
  IndianRupee,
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
  Lock,
  Unlock,
  Edit2,
} from 'lucide-react';
import {
  applySmartAutoBalance,
  getBalancingRowDefaults,
  calculateVoucherTotals,
  parseAmount,
} from '../../utils/voucherBalancing.js';

// Common Indian number-to-words helper for official receipt printing
function numberToWords(amount) {
  if (amount === 0 || !amount) return 'Zero Rupees Only';
  const a = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
    'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'
  ];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const num = Math.floor(Math.abs(amount));
  const paise = Math.round((Math.abs(amount) - num) * 100);

  function convertLessThanOneThousand(n) {
    if (n === 0) return '';
    if (n < 20) return a[n] + ' ';
    if (n < 100) return b[Math.floor(n / 10)] + ' ' + (n % 10 !== 0 ? a[n % 10] + ' ' : '');
    return a[Math.floor(n / 100)] + ' Hundred ' + (n % 100 !== 0 ? convertLessThanOneThousand(n % 100) : '');
  }

  let words = '';
  let crore = Math.floor(num / 10000000);
  let lakh = Math.floor((num % 10000000) / 100000);
  let thousand = Math.floor((num % 100000) / 1000);
  let remainder = num % 1000;

  if (crore > 0) words += convertLessThanOneThousand(crore) + 'Crore ';
  if (lakh > 0) words += convertLessThanOneThousand(lakh) + 'Lakh ';
  if (thousand > 0) words += convertLessThanOneThousand(thousand) + 'Thousand ';
  if (remainder > 0) words += convertLessThanOneThousand(remainder);

  words = words.trim() + ' Rupees';
  if (paise > 0) {
    words += ' and ' + convertLessThanOneThousand(paise).trim() + ' Paise';
  }
  return words + ' Only';
}

const REFERENCE_PURPOSES = [
  'Direct Cash Receipt',
  'Credit Note for Debtor',
  'Against Sales Invoice',
  'Advance from Customer',
  'On Account Settlement',
  'Security Deposit / Refund',
  'Other Receipt',
];

export default function CashReceiptPage() {
  const navigate = useNavigate();
  const { selectedCompany } = useCompany();
  const { selectedBranch, authorizedBranches = [] } = useBranch() || {};
  const { hasPermission, isSuperAdmin, user } = useAuth();

  // Reference metadata
  const [voucherTypes, setVoucherTypes] = useState([]);
  const [ledgers, setLedgers] = useState([]);
  const [loadingInit, setLoadingInit] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const submitLockRef = useRef(false);
  const handleSaveRef = useRef(null);
  const [message, setMessage] = useState(null); // { type: 'success' | 'error', text: '' }

  // Sync toast notifications with inline status banner
  useSyncNotification(message?.text || '', message?.type || 'info');

  // Auto-dismiss inline banner after 4s so repeat actions stay clean
  useEffect(() => {
    if (!message || message.type !== 'success') return undefined;
    const timer = setTimeout(() => setMessage(null), 4000);
    return () => clearTimeout(timer);
  }, [message]);

  // Header / General Info Form State
  const [voucherTypeId, setVoucherTypeId] = useState('');
  const [voucherNumber, setVoucherNumber] = useState('');
  const [isManualNumberOverride, setIsManualNumberOverride] = useState(false);
  const [voucherDate, setVoucherDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [refNo, setRefNo] = useState('');
  const [refDate, setRefDate] = useState('');
  const [reference, setReference] = useState('Direct Cash Receipt');
  const [docValue, setDocValue] = useState('');
  const [narration, setNarration] = useState('');
  const [branchId, setBranchId] = useState('');

  // Loaded existing voucher state (when viewing/editing)
  const [loadedVoucherId, setLoadedVoucherId] = useState(null);
  const [loadedVoucherStatus, setLoadedVoucherStatus] = useState(null);
  const [loadedMode, setLoadedMode] = useState('create'); // 'create' | 'view' | 'edit'
  const [loadedVoucherMeta, setLoadedVoucherMeta] = useState(null);
  const [correctionReason, setCorrectionReason] = useState('');
  const [billAllocationData, setBillAllocationData] = useState(null);

  const canUpdate = isSuperAdmin || hasPermission('vouchers.update');
  const canCreate = isSuperAdmin || hasPermission('vouchers.create');
  const canPost = isSuperAdmin || hasPermission('vouchers.post') || canCreate;
  const canCancel = isSuperAdmin || hasPermission('vouchers.cancel');
  const canReverse = isSuperAdmin || hasPermission('vouchers.reverse');
  const canDelete = isSuperAdmin || hasPermission('vouchers.delete');
  const canCorrectPosted = canUpdate && (canCancel || canReverse) && canPost;

  const isViewingExisting = Boolean(loadedVoucherId && loadedMode === 'view');
  const isEditingExisting = Boolean(loadedVoucherId && loadedMode === 'edit');
  const isPostedLoaded = loadedVoucherStatus === 'posted';
  const isCancelledLoaded = loadedVoucherStatus === 'cancelled';
  const hasActiveBillAllocations = Boolean(
    (loadedVoucherMeta?.billAllocations?.length > 0) ||
      (loadedVoucherMeta?.advanceAdjustments?.length > 0)
  );
  const isPostedCorrectionBlocked = Boolean(
    isEditingExisting && isPostedLoaded && (!canCorrectPosted || hasActiveBillAllocations)
  );
  const isFormReadOnly = Boolean(
    isViewingExisting || isCancelledLoaded || isPostedCorrectionBlocked
  );

  // Accounting Rows: Array of { id, type: 'Dr'|'Cr', ledgerId, accountCode, accountHead, debit, credit }
  const [rows, setRows] = useState([
    { id: 1, type: 'Dr', ledgerId: '', accountCode: '', accountHead: '', debit: '', credit: '' },
    { id: 2, type: 'Cr', ledgerId: '', accountCode: '', accountHead: '', debit: '', credit: '' },
  ]);

  // Primary customer / party identification (Credit row in Cash Receipt)
  const partyRow = rows.find((r) => r.type === 'Cr');
  const selectedParty = useMemo(() => {
    if (!partyRow?.ledgerId) return null;
    const lId = typeof partyRow.ledgerId === 'object' ? partyRow.ledgerId._id : partyRow.ledgerId;
    const found = ledgers.find((l) => (l._id || l.id) === lId);
    return found || { _id: lId, name: partyRow.accountHead || 'Customer' };
  }, [partyRow, ledgers]);

  const partyAllocationAmount = useMemo(() => {
    if (partyRow && parseFloat(partyRow.credit) > 0) {
      return parseFloat(partyRow.credit);
    }
    if (docValue && parseFloat(docValue) > 0) {
      return parseFloat(docValue);
    }
    let cTotal = 0;
    rows.forEach((r) => {
      cTotal += parseFloat(r.credit) || 0;
    });
    return cTotal;
  }, [partyRow, docValue, rows]);

  // Synchronize party selection from allocation section back to ledger grid
  const handlePartySelectFromAllocation = (selectedLedger) => {
    if (!selectedLedger) return;
    setRows((prev) => {
      const copy = [...prev];
      const crIdx = copy.findIndex((r) => r.type === 'Cr');
      const targetIdx = crIdx >= 0 ? crIdx : (copy.length > 1 ? 1 : 0);
      copy[targetIdx] = {
        ...copy[targetIdx],
        type: 'Cr',
        ledgerId: selectedLedger._id || selectedLedger.id,
        accountCode: selectedLedger.code || '',
        accountHead: selectedLedger.name || '',
      };
      return copy;
    });
  };

  // Modal States
  const [viewModalOpen, setViewModalOpen] = useState(false);
  const [existingVouchers, setExistingVouchers] = useState([]);
  const [loadingExisting, setLoadingExisting] = useState(false);
  const [viewSearchQuery, setViewSearchQuery] = useState('');
  const [viewModalError, setViewModalError] = useState(null);
  const [loadingVoucherAction, setLoadingVoucherAction] = useState(null);

  const [printModalOpen, setPrintModalOpen] = useState(false);
  const [voucherToPrint, setVoucherToPrint] = useState(null);

  // Active ledger selector modal state
  const [ledgerModalRowIndex, setLedgerModalRowIndex] = useState(null);
  const [ledgerSearchTerm, setLedgerSearchTerm] = useState('');

  const effectiveBranchId = useMemo(() => {
    if (branchId) return branchId;
    if (selectedBranch && selectedBranch._id) return selectedBranch._id;
    if (authorizedBranches.length === 1) return authorizedBranches[0]._id;
    return null;
  }, [branchId, selectedBranch, authorizedBranches]);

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

      // Prefer Receipt voucher type, or fallback to first
      const defaultVt =
        vTypes.find((vt) => vt.name?.toLowerCase().includes('cash receipt')) ||
        vTypes.find((vt) => vt.category === 'Receipt') ||
        vTypes[0];

      if (defaultVt) {
        setVoucherTypeId((prev) => prev || defaultVt._id);
      }

      const rawLedg = ledgRes?.data !== undefined ? ledgRes.data : ledgRes;
      const ledgerList = Array.isArray(rawLedg) ? rawLedg : rawLedg?.ledgers || [];
      setLedgers(ledgerList);

      // Default Row 1 to Cash ledger if available
      const cashLedger =
        ledgerList.find((l) => l.name?.toLowerCase() === 'cash' || l.name?.toLowerCase() === 'cash in hand') ||
        ledgerList.find((l) => l.accountType === 'Cash');

      if (cashLedger) {
        setRows((prev) => {
          if (prev[0] && !prev[0].ledgerId) {
            const next = [...prev];
            next[0] = {
              ...next[0],
              type: 'Dr',
              ledgerId: cashLedger._id,
              accountCode: cashLedger.code || 'CASH',
              accountHead: cashLedger.name,
            };
            return next;
          }
          return prev;
        });
      }
    } catch (err) {
      console.error('Error loading masters for Cash Receipt:', err);
      setMessage({ type: 'error', text: err.message || 'Failed to load voucher masters' });
    } finally {
      setLoadingInit(false);
    }
  }, [selectedCompany]);

  useEffect(() => {
    loadMasters();
  }, [loadMasters]);

  // Fetch next voucher number
  const fetchNextNumber = useCallback(async () => {
    if (!selectedCompany?._id || !voucherTypeId || loadedVoucherId) return;
    try {
      const res = await getNextVoucherNumber(
        selectedCompany._id,
        voucherTypeId,
        voucherDate,
        effectiveBranchId
      );
      const vNum = res?.voucherNumber || res?.data?.voucherNumber || res?.nextNumber || '';
      if (vNum) {
        setVoucherNumber(vNum);
      }
    } catch (err) {
      console.warn('Next voucher number fetch note:', err.message);
    }
  }, [selectedCompany, voucherTypeId, voucherDate, effectiveBranchId, loadedVoucherId]);

  useEffect(() => {
    fetchNextNumber();
  }, [fetchNextNumber]);

  // Safely parse monetary strings/numbers removing commas/spaces
  const parseAmount = (val) => {
    if (typeof val === 'number') return isNaN(val) ? 0 : val;
    if (!val) return 0;
    const cleaned = String(val).replace(/,/g, '').trim();
    const parsed = parseFloat(cleaned);
    return isNaN(parsed) ? 0 : parsed;
  };

  // Totals calculations
  const { totalDebit, totalCredit, difference, isBalanced } = useMemo(
    () => calculateVoucherTotals(rows),
    [rows]
  );

  // Handle row type change
  const handleTypeChange = (index, newType) => {
    setRows((prev) => {
      const next = [...prev];
      const cur = next[index];
      if (newType === 'Dr') {
        next[index] = { ...cur, type: 'Dr', debit: cur.credit || cur.debit || '', credit: '', isManual: true, isAutoBalanced: false };
      } else {
        next[index] = { ...cur, type: 'Cr', credit: cur.debit || cur.credit || '', debit: '', isManual: true, isAutoBalanced: false };
      }
      return next;
    });
  };

  // Handle Debit or Credit input change
  const handleAmountChange = (index, field, val) => {
    setRows((prev) => applySmartAutoBalance(prev, index, field, val));
  };

  // Select ledger for a row
  const handleSelectLedger = (index, selectedL) => {
    setRows((prev) => {
      const next = [...prev];
      next[index] = {
        ...next[index],
        ledgerId: selectedL._id,
        accountCode: selectedL.code || selectedL.alias || '',
        accountHead: selectedL.name,
      };
      return next;
    });
    setLedgerModalRowIndex(null);
    setLedgerSearchTerm('');
  };

  // Handle Account Code manual typing / matching
  const handleCodeChange = (index, codeTyped) => {
    setRows((prev) => {
      const next = [...prev];
      const match = ledgers.find(
        (l) => (l.code && l.code.toLowerCase() === codeTyped.trim().toLowerCase()) ||
          (l.alias && l.alias.toLowerCase() === codeTyped.trim().toLowerCase())
      );
      next[index] = {
        ...next[index],
        accountCode: codeTyped,
        accountHead: match ? match.name : next[index].accountHead,
        ledgerId: match ? match._id : next[index].ledgerId,
      };
      return next;
    });
  };

  // Add Row
  const handleAddRow = () => {
    const balancing = getBalancingRowDefaults(rows);
    setRows((prev) => [
      ...prev,
      {
        id: Date.now() + Math.random(),
        type: balancing.type,
        ledgerId: '',
        accountCode: '',
        accountHead: '',
        debit: balancing.debit,
        credit: balancing.credit,
        isAutoBalanced: balancing.isAutoBalanced,
        isManual: false,
      },
    ]);
  };

  // Delete Row
  const handleDeleteRow = (index) => {
    if (rows.length <= 2) {
      setMessage({ type: 'error', text: 'A double-entry voucher must have at least 2 rows (one Debit, one Credit).' });
      return;
    }
    setRows((prev) => prev.filter((_, i) => i !== index));
  };

  // Clear Entries
  const handleClearEntries = () => {
    const cashLedger = ledgers.find((l) => l.name?.toLowerCase() === 'cash' || l.accountType === 'Cash');
    setRows([
      {
        id: 1,
        type: 'Dr',
        ledgerId: cashLedger?._id || '',
        accountCode: cashLedger?.code || 'CASH',
        accountHead: cashLedger?.name || '',
        debit: '',
        credit: '',
      },
      { id: 2, type: 'Cr', ledgerId: '', accountCode: '', accountHead: '', debit: '', credit: '' },
    ]);
  };

  // Clear entire form
  const handleResetForm = ({ preserveMessage = false } = {}) => {
    setLoadedVoucherId(null);
    setLoadedVoucherStatus(null);
    setLoadedMode('create');
    setLoadedVoucherMeta(null);
    setCorrectionReason('');
    setIsManualNumberOverride(false);
    setBillAllocationData(null);
    setRefNo('');
    setRefDate('');
    setReference('Direct Cash Receipt');
    setDocValue('');
    setNarration('');
    if (!preserveMessage) {
      setMessage(null);
    }
    handleClearEntries();
    fetchNextNumber();
  };

  // Consistent Exit navigation to Accounts Receivable Overview (matching BankReceiptPage & CreditNotePage)
  const handleExit = useCallback(() => {
    if (submitLockRef.current) return;
    navigate('/transaction/accounts-receivable');
  }, [navigate]);

  // Save / Post / Correct Voucher
  const handleSave = async (status = 'posted') => {
    if (!selectedCompany?._id || submitLockRef.current || submitting) return;
    setMessage(null);

    if (isViewingExisting) {
      setMessage({
        type: 'error',
        text: 'Voucher is currently open in Read-Only View mode. Click Edit Voucher to modify.',
      });
      return;
    }

    if (isCancelledLoaded) {
      setMessage({
        type: 'error',
        text: 'Cancelled vouchers cannot be edited or reposted.',
      });
      return;
    }

    if (isEditingExisting && !canUpdate) {
      setMessage({
        type: 'error',
        text: 'You do not have permission to edit vouchers.',
      });
      return;
    }

    if (isEditingExisting && isPostedLoaded) {
      if (status !== 'posted') {
        setMessage({
          type: 'error',
          text: 'Posted vouchers cannot be reverted to draft. Use Reversal & Repost correction.',
        });
        return;
      }
      if (!canCorrectPosted) {
        setMessage({
          type: 'error',
          text: 'You lack required update, cancel/reverse, or post permissions to correct a posted voucher.',
        });
        return;
      }
      if (hasActiveBillAllocations) {
        setMessage({
          type: 'error',
          text: 'This posted voucher has active bill-to-bill allocations or advance adjustments. Revert allocations before correcting.',
        });
        return;
      }
      if (!correctionReason.trim() || correctionReason.trim().length < 3) {
        setMessage({
          type: 'error',
          text: 'Please provide a Correction / Reversal Reason (minimum 3 characters) for posted voucher audit history.',
        });
        return;
      }
    }

    // Validations
    if (!voucherTypeId) {
      setMessage({ type: 'error', text: 'Please select a Voucher Type.' });
      return;
    }
    if (!voucherNumber.trim()) {
      setMessage({ type: 'error', text: 'Voucher Number is required.' });
      return;
    }
    if (!voucherDate) {
      setMessage({ type: 'error', text: 'Voucher Date is required.' });
      return;
    }

    // Double entry validation
    const invalidRow = rows.find((r) => !r.ledgerId);
    if (invalidRow) {
      setMessage({ type: 'error', text: 'All rows must have an Account Head selected.' });
      return;
    }

    if (totalDebit <= 0 || totalCredit <= 0) {
      setMessage({ type: 'error', text: 'Voucher amount must be greater than zero.' });
      return;
    }

    if (difference >= 0.005) {
      setMessage({
        type: 'error',
        text: `Double-entry rule violation: Total Debit (₹${totalDebit.toFixed(2)}) must equal Total Credit (₹${totalCredit.toFixed(2)}). Difference is ₹${difference.toFixed(2)}.`,
      });
      return;
    }

    try {
      submitLockRef.current = true;
      setSubmitting(true);

      const processedEntries = rows.map((r) => ({
        ledger: r.ledgerId,
        type: r.type,
        amount: r.type === 'Dr' ? parseAmount(r.debit) : parseAmount(r.credit),
        narration: r.accountHead ? `Receipt: ${r.accountHead}` : '',
      }));

      // Find primary party (credit ledger representing customer/payer)
      const primaryPartyRow = rows.find((r) => r.type === 'Cr');

      const payload = {
        voucherType: voucherTypeId,
        voucherNumber: voucherNumber.trim(),
        isManualNumberOverride: Boolean(isManualNumberOverride),
        date: voucherDate,
        branch: effectiveBranchId || null,
        referenceNumber: refNo.trim(),
        referenceDate: refDate || null,
        referenceType: reference,
        docValue: docValue ? parseFloat(docValue) || 0 : totalDebit,
        status,
        entries: processedEntries,
        party: primaryPartyRow?.ledgerId || null,
        allocationMethod: billAllocationData?.allocationMethod || 'None',
        billAllocations: billAllocationData?.billAllocations || [],
        advanceAdjustments: billAllocationData?.advanceAdjustments || [],
        narration: narration.trim() || `Cash Receipt Voucher #${voucherNumber.trim()} for ${reference}`,
      };

      const isCorrectingPosted = Boolean(isEditingExisting && isPostedLoaded);
      const isUpdatingDraft = Boolean(isEditingExisting && !isPostedLoaded);

      let apiRes;
      if (isCorrectingPosted) {
        apiRes = await correctPostedVoucher(selectedCompany._id, loadedVoucherId, {
          date: payload.date,
          referenceNumber: payload.referenceNumber,
          referenceDate: payload.referenceDate,
          referenceType: payload.referenceType,
          docValue: payload.docValue,
          party: payload.party,
          allocationMethod: payload.allocationMethod,
          narration: payload.narration,
          entries: payload.entries,
          correctionReason: correctionReason.trim(),
        });
      } else if (isUpdatingDraft) {
        apiRes = await updateVoucher(selectedCompany._id, loadedVoucherId, payload);
      } else {
        apiRes = await createVoucher(selectedCompany._id, payload);
      }

      if (apiRes?.success === false) {
        throw new Error(apiRes?.error?.message || 'Failed to save Cash Receipt voucher.');
      }

      const resultVoucher = apiRes?.voucher || apiRes?.data?.voucher || apiRes?.data || apiRes;
      if (!resultVoucher || (!resultVoucher._id && apiRes?.success !== true)) {
        throw new Error('Unexpected server response while saving Cash Receipt voucher.');
      }

      const successText = isCorrectingPosted
        ? `Posted Cash Receipt #${voucherNumber} reversed and replaced by #${resultVoucher.voucherNumber || ''}.`
        : isUpdatingDraft
          ? status === 'draft'
            ? 'Cash Receipt draft updated successfully.'
            : 'Cash Receipt draft updated and posted successfully.'
          : status === 'draft'
            ? 'Cash Receipt saved as draft.'
            : 'Cash Receipt created and posted successfully.';

      notify.success(successText, { duration: 4000 });
      setMessage({
        type: 'success',
        text: successText,
      });

      if (isCorrectingPosted) {
        setLoadedVoucherId(resultVoucher._id);
        setLoadedVoucherStatus(resultVoucher.status || 'posted');
        setLoadedMode('view');
        setLoadedVoucherMeta({
          voucherType: resultVoucher.voucherType || loadedVoucherMeta?.voucherType,
          branch: resultVoucher.branch || loadedVoucherMeta?.branch,
          billAllocations: resultVoucher.billAllocations || [],
          advanceAdjustments: resultVoucher.advanceAdjustments || [],
        });
        setVoucherNumber(resultVoucher.voucherNumber || voucherNumber);
        setNarration(resultVoucher.narration || narration);
        setCorrectionReason('');
      } else if (isUpdatingDraft) {
        const nextStatus = resultVoucher.status || status;
        setLoadedVoucherStatus(nextStatus);
        if (nextStatus === 'posted') {
          setLoadedMode('view');
        }
      } else {
        // Prepare next receipt while preserving the newly displayed success feedback
        handleResetForm({ preserveMessage: true });
      }
    } catch (err) {
      console.error('Error saving Cash Receipt:', err);
      const errMsg = err?.message || 'Failed to save Cash Receipt voucher';
      notify.error(errMsg);
      setMessage({ type: 'error', text: errMsg });
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  useEffect(() => {
    handleSaveRef.current = handleSave;
  });

  // Keyboard shortcut listener (F6 = Save & Post, Esc = Close open modal)
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'F6') {
        e.preventDefault();
        handleSaveRef.current?.('posted');
      }
      if (e.key === 'Escape') {
        if (viewModalOpen) setViewModalOpen(false);
        if (printModalOpen) setPrintModalOpen(false);
        if (ledgerModalRowIndex !== null) setLedgerModalRowIndex(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [viewModalOpen, printModalOpen, ledgerModalRowIndex]);

  // Open View Existing Vouchers Modal
  const handleOpenViewModal = async () => {
    if (!selectedCompany?._id) return;
    try {
      setViewModalError(null);
      setViewModalOpen(true);
      setLoadingExisting(true);
      const res = await listVouchers(selectedCompany._id, {
        limit: 50,
        branchId: effectiveBranchId || undefined,
      });
      const raw = res?.data !== undefined ? res.data : res;
      const vList = Array.isArray(raw) ? raw : raw?.vouchers || [];
      // Filter vouchers matching Receipt types
      const filtered = vList.filter((v) => {
        const vtName = v.voucherType?.name?.toLowerCase() || '';
        const vtCat = v.voucherType?.category?.toLowerCase() || '';
        return vtName.includes('receipt') || vtCat === 'receipt';
      });
      setExistingVouchers(filtered.length > 0 ? filtered : vList);
    } catch (err) {
      console.error('Error loading existing vouchers:', err);
      const errMsg = 'Could not load existing vouchers: ' + (err?.message || 'Unknown error');
      setViewModalError(errMsg);
      notify.error(errMsg);
      setMessage({ type: 'error', text: errMsg });
    } finally {
      setLoadingExisting(false);
    }
  };

  // Populate Cash Receipt form cleanly for View ('view') or Edit ('edit') using actual voucher _id
  const hydrateCashReceiptForm = useCallback(
    (data, mode = 'view', fallbackSummary = null) => {
      const normalizedStatus = String(
        data?.status || fallbackSummary?.status || 'draft'
      ).toLowerCase();

      setLoadedVoucherId(data._id);
      setLoadedVoucherStatus(normalizedStatus);
      setLoadedMode(mode);
      setLoadedVoucherMeta({
        voucherType: data.voucherType || fallbackSummary?.voucherType || null,
        branch: data.branch || fallbackSummary?.branch || null,
        billAllocations: Array.isArray(data.billAllocations) ? data.billAllocations : [],
        advanceAdjustments: Array.isArray(data.advanceAdjustments) ? data.advanceAdjustments : [],
      });
      setCorrectionReason('');

      const vtId =
        typeof data.voucherType === 'object' ? data.voucherType?._id : data.voucherType;
      if (vtId) setVoucherTypeId(vtId);

      setVoucherNumber(data.voucherNumber || fallbackSummary?.voucherNumber || '');
      setIsManualNumberOverride(true);
      if (data.date) {
        setVoucherDate(new Date(data.date).toISOString().split('T')[0]);
      }
      setRefNo(data.referenceNumber || '');
      setRefDate(data.referenceDate ? new Date(data.referenceDate).toISOString().split('T')[0] : '');
      setReference(data.referenceType || 'Direct Cash Receipt');
      setDocValue(
        data.docValue !== undefined && data.docValue !== null && data.docValue !== ''
          ? String(data.docValue)
          : data.totalDebit
            ? String(data.totalDebit)
            : ''
      );
      setNarration(data.narration || '');
      setBranchId(
        data.branch ? (typeof data.branch === 'object' ? data.branch._id : data.branch) : ''
      );

      if (Array.isArray(data.entries) && data.entries.length > 0) {
        const mappedRows = data.entries.map((e, idx) => {
          const ledgerObj = e.ledger && typeof e.ledger === 'object' ? e.ledger : null;
          const ledgerId = ledgerObj?._id || e.ledger || '';
          const matchedLedger = ledgers.find(
            (l) => String(l._id || l.id) === String(ledgerId)
          );
          return {
            id: idx + 1,
            type: e.type,
            ledgerId,
            accountCode:
              ledgerObj?.code ||
              matchedLedger?.code ||
              ledgerObj?.alias ||
              matchedLedger?.alias ||
              '',
            accountHead: ledgerObj?.name || matchedLedger?.name || 'Ledger Account',
            debit: e.type === 'Dr' ? String(e.amount ?? '') : '',
            credit: e.type === 'Cr' ? String(e.amount ?? '') : '',
            isManual: true,
            isAutoBalanced: false,
          };
        });
        setRows(mappedRows);
      }

      setBillAllocationData({
        allocationMethod: data.allocationMethod || 'None',
        billAllocations: Array.isArray(data.billAllocations) ? data.billAllocations : [],
        advanceAdjustments: Array.isArray(data.advanceAdjustments) ? data.advanceAdjustments : [],
      });

      return normalizedStatus;
    },
    [ledgers]
  );

  // Load or Edit selected existing voucher into form via GET /vouchers/:id
  const handleLoadVoucher = async (v, mode = 'view') => {
    if (!selectedCompany?._id || !v?._id) {
      const errMsg = 'Invalid voucher record selected (missing internal ID).';
      setViewModalError(errMsg);
      notify.error(errMsg);
      return;
    }

    if (mode === 'edit') {
      if (!canUpdate) {
        const errMsg = 'You do not have permission to edit Cash Receipt vouchers.';
        setViewModalError(errMsg);
        notify.error(errMsg);
        return;
      }
      if (String(v.status || '').toLowerCase() === 'cancelled') {
        const errMsg = 'Cancelled vouchers cannot be edited.';
        setViewModalError(errMsg);
        notify.error(errMsg);
        return;
      }
    }

    try {
      setViewModalError(null);
      setLoadingVoucherAction({ id: v._id, mode });
      setSubmitting(true);

      const res = await getVoucher(selectedCompany._id, v._id);
      if (res?.success === false) {
        throw new Error(res?.error?.message || 'Failed to fetch voucher details.');
      }

      const data = res?.voucher || res?.data?.voucher || res?.data || res;
      if (!data || !data._id) {
        throw new Error('Voucher details could not be resolved from server response.');
      }

      const normalizedStatus = String(data.status || v.status || 'draft').toLowerCase();
      if (mode === 'edit' && normalizedStatus === 'cancelled') {
        throw new Error('Cancelled vouchers cannot be edited.');
      }

      hydrateCashReceiptForm(data, mode, v);
      setViewModalOpen(false);

      const actionLabel =
        mode === 'edit'
          ? normalizedStatus === 'posted'
            ? 'Opened Posted Cash Receipt for Reversal & Correction'
            : 'Opened Cash Receipt Draft for Editing'
          : 'Loaded Cash Receipt Details';
      const feedbackMsg = `${actionLabel}: #${data.voucherNumber || v.voucherNumber} (${normalizedStatus.toUpperCase()})`;
      notify.success(feedbackMsg, { duration: 4000 });
      setMessage({ type: 'success', text: feedbackMsg });
    } catch (err) {
      const errMsg = err?.message || 'Error loading voucher details.';
      console.error('Error loading Cash Receipt voucher:', err);
      setViewModalError(errMsg);
      notify.error(errMsg);
      setMessage({ type: 'error', text: errMsg });
    } finally {
      setLoadingVoucherAction(null);
      setSubmitting(false);
    }
  };

  // Delete / Cancel loaded voucher
  const handleDeleteLoadedVoucher = async () => {
    if (!loadedVoucherId || submitLockRef.current || submitting) return;
    const confirmMsg =
      loadedVoucherStatus === 'draft'
        ? `Delete draft voucher #${voucherNumber} permanently?`
        : `Cancel posted voucher #${voucherNumber} and reverse all ledger entries?`;
    if (!window.confirm(confirmMsg)) return;

    try {
      submitLockRef.current = true;
      setSubmitting(true);
      if (loadedVoucherStatus === 'draft') {
        await deleteDraftVoucher(selectedCompany._id, loadedVoucherId);
      } else {
        const reason = window.prompt('Please enter cancellation reason:', 'User requested cancellation in Cash Receipt');
        if (!reason) return;
        await cancelVoucher(selectedCompany._id, loadedVoucherId, reason);
      }
      const deletedMsg = `Voucher #${voucherNumber} successfully ${loadedVoucherStatus === 'draft' ? 'deleted' : 'cancelled'}.`;
      notify.success(deletedMsg, { duration: 4000 });
      setMessage({ type: 'success', text: deletedMsg });
      handleResetForm({ preserveMessage: true });
    } catch (err) {
      setMessage({ type: 'error', text: 'Error deleting voucher: ' + err.message });
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  // Open Print Modal
  const handleOpenPrintModal = () => {
    if (totalDebit <= 0) {
      setMessage({ type: 'error', text: 'Cannot print an empty voucher. Please enter amounts.' });
      return;
    }
    const currentVoucherData = {
      voucherNumber,
      voucherDate,
      refNo,
      refDate,
      reference,
      docValue: docValue || totalDebit,
      totalDebit,
      totalCredit,
      narration,
      rows,
      company: selectedCompany,
      branch: authorizedBranches.find((b) => b._id === effectiveBranchId) || selectedBranch,
      user,
    };
    setVoucherToPrint(currentVoucherData);
    setPrintModalOpen(true);
  };

  // Filtered ledgers for Ledger Search Modal
  const filteredLedgers = useMemo(() => {
    if (!ledgerSearchTerm.trim()) return ledgers;
    const q = ledgerSearchTerm.toLowerCase();
    return ledgers.filter(
      (l) =>
        l.name?.toLowerCase().includes(q) ||
        l.code?.toLowerCase().includes(q) ||
        l.alias?.toLowerCase().includes(q) ||
        l.group?.name?.toLowerCase().includes(q)
    );
  }, [ledgers, ledgerSearchTerm]);

  return (
    <div style={{ padding: '1.25rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
      {/* 1. Header Bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
          <div
            style={{
              width: '38px',
              height: '38px',
              borderRadius: '8px',
              background: 'linear-gradient(135deg, #059669 0%, #047857 100%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#fff',
              boxShadow: '0 4px 6px -1px rgba(5, 150, 105, 0.25)',
            }}
          >
            <Wallet size={20} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <h1 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 700, color: '#0f172a' }}>
                Cash Receipt
              </h1>
              {loadedVoucherId && (
                <span
                  style={{
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    padding: '0.15rem 0.55rem',
                    borderRadius: '999px',
                    backgroundColor:
                      loadedMode === 'view'
                        ? '#eff6ff'
                        : loadedVoucherStatus === 'posted'
                          ? '#ecfdf5'
                          : loadedVoucherStatus === 'cancelled'
                            ? '#fef2f2'
                            : '#fffbeb',
                    color:
                      loadedMode === 'view'
                        ? '#1d4ed8'
                        : loadedVoucherStatus === 'posted'
                          ? '#047857'
                          : loadedVoucherStatus === 'cancelled'
                            ? '#b91c1c'
                            : '#b45309',
                    border: `1px solid ${
                      loadedMode === 'view'
                        ? '#bfdbfe'
                        : loadedVoucherStatus === 'posted'
                          ? '#a7f3d0'
                          : loadedVoucherStatus === 'cancelled'
                            ? '#fecaca'
                            : '#fde68a'
                    }`,
                  }}
                >
                  {loadedMode === 'view'
                    ? `LOADED (${loadedVoucherStatus?.toUpperCase()})`
                    : loadedVoucherStatus === 'posted'
                      ? 'CORRECTING POSTED (REVERSE & REPOST)'
                      : `EDITING ${loadedVoucherStatus?.toUpperCase()}`}
                </span>
              )}
            </div>
            <p style={{ margin: '0.15rem 0 0', fontSize: '0.83rem', color: '#64748b' }}>
              Financial Accounting &gt; Transaction &gt; Accounts Receivable &gt; Cash Receipt Voucher Entry
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleExit}
            style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.83rem', padding: '0.5rem 0.85rem' }}
          >
            <ArrowRight size={14} style={{ transform: 'rotate(180deg)' }} />
            <span>Exit to AR</span>
          </button>
        </div>
      </div>

      {/* Message Banner */}
      {message && (
        <div
          style={{
            padding: '0.75rem 1rem',
            borderRadius: '8px',
            fontSize: '0.85rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.65rem',
            backgroundColor: message.type === 'success' ? '#ecfdf5' : '#fef2f2',
            border: `1px solid ${message.type === 'success' ? '#a7f3d0' : '#fecaca'}`,
            color: message.type === 'success' ? '#047857' : '#b91c1c',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            {message.type === 'success' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
            <span>{message.text}</span>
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

      {/* Loaded Voucher Mode / Posted Voucher Control Banner */}
      {loadedVoucherId && (
        <div
          style={{
            padding: '0.75rem 1rem',
            borderRadius: '8px',
            fontSize: '0.83rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem',
            backgroundColor:
              isViewingExisting
                ? '#eff6ff'
                : isCancelledLoaded
                  ? '#fef2f2'
                  : isPostedLoaded
                    ? '#fffbeb'
                    : '#f0fdf4',
            border: `1px solid ${
              isViewingExisting
                ? '#bfdbfe'
                : isCancelledLoaded
                  ? '#fecaca'
                  : isPostedLoaded
                    ? '#fde68a'
                    : '#bbf7d0'
            }`,
            color:
              isViewingExisting
                ? '#1e40af'
                : isCancelledLoaded
                  ? '#991b1b'
                  : isPostedLoaded
                    ? '#92400e'
                    : '#166534',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flex: 1 }}>
            <ShieldCheck size={16} style={{ flexShrink: 0 }} />
            <span>
              {isViewingExisting ? (
                <>
                  Viewing saved Cash Receipt <strong>#{voucherNumber}</strong> in read-only inspection mode.
                </>
              ) : isCancelledLoaded ? (
                <>
                  Cash Receipt <strong>#{voucherNumber}</strong> is <strong>CANCELLED</strong> and locked against modification.
                </>
              ) : isPostedLoaded ? (
                !canCorrectPosted ? (
                  <>
                    Posted Cash Receipt <strong>#{voucherNumber}</strong> cannot be directly overwritten. You lack update, cancel/reverse, and post permissions to run Reversal &amp; Repost correction.
                  </>
                ) : hasActiveBillAllocations ? (
                  <>
                    Posted Cash Receipt <strong>#{voucherNumber}</strong> has active bill-to-bill allocations or advance adjustments. Revert allocations before correcting.
                  </>
                ) : (
                  <>
                    <strong>Posted Voucher Security Active:</strong> Original posted entries for <strong>#{voucherNumber}</strong> are never overwritten. Saving creates an audited reversal and posts a replacement Cash Receipt voucher.
                  </>
                )
              ) : (
                <>
                  Editing Draft Cash Receipt <strong>#{voucherNumber}</strong>. Voucher Type, Number, and Branch remain locked.
                </>
              )}
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            {isViewingExisting && !isCancelledLoaded && canUpdate && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setLoadedMode('edit')}
                style={{ fontSize: '0.78rem', padding: '0.35rem 0.75rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}
              >
                <Edit2 size={13} />
                <span>{isPostedLoaded ? 'Correct Posted Voucher' : 'Edit Draft'}</span>
              </button>
            )}
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => handleResetForm()}
              style={{ fontSize: '0.78rem', padding: '0.35rem 0.75rem' }}
            >
              New Cash Receipt
            </button>
          </div>
        </div>
      )}

      {/* 2. Main Entry Container */}
      <div
        style={{
          backgroundColor: '#ffffff',
          borderRadius: '10px',
          border: '1px solid #e2e8f0',
          boxShadow: '0 2px 4px rgba(0, 0, 0, 0.04)',
          overflow: 'hidden',
        }}
      >
        {/* A. General Info Card Header */}
        <div
          style={{
            padding: '0.85rem 1.25rem',
            backgroundColor: '#f8fafc',
            borderBottom: '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <FileText size={16} style={{ color: '#2563eb' }} />
            <span style={{ fontSize: '0.9rem', fontWeight: 700, color: '#1e293b' }}>
              General Information
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', fontSize: '0.8rem', color: '#64748b' }}>
            <span>Company: <strong>{selectedCompany?.name}</strong></span>
            <span>•</span>
            <span>{fyString}</span>
          </div>
        </div>

        {/* General Info Form Fields Grid */}
        <div style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
              gap: '1rem',
              alignItems: 'flex-end',
            }}
          >
            {/* Voucher Type */}
            <div>
              <label className="form-label required" style={{ fontSize: '0.8rem', fontWeight: 600, color: '#334155' }}>
                Voucher Type
              </label>
              <select
                className="form-select"
                value={voucherTypeId}
                onChange={(e) => setVoucherTypeId(e.target.value)}
                disabled={Boolean(loadedVoucherId)}
                style={{
                  height: '36px',
                  fontSize: '0.85rem',
                  width: '100%',
                  backgroundColor: loadedVoucherId ? '#f8fafc' : '#ffffff',
                }}
              >
                {voucherTypeId && !voucherTypes.some((vt) => vt._id === voucherTypeId) && (
                  <option value={voucherTypeId}>
                    {loadedVoucherMeta?.voucherType?.name || 'Receipt'} (
                    {loadedVoucherMeta?.voucherType?.category || 'Receipt'})
                  </option>
                )}
                {voucherTypes.map((vt) => (
                  <option key={vt._id} value={vt._id}>
                    {vt.name} ({vt.category})
                  </option>
                ))}
              </select>
            </div>

            {/* Voucher Number + View Button */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.25rem' }}>
                <label className="form-label required" style={{ fontSize: '0.8rem', fontWeight: 600, color: '#334155', margin: 0 }}>
                  Voucher Number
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
              <div style={{ display: 'flex', gap: '0.4rem' }}>
                <input
                  type="text"
                  className="form-input"
                  value={voucherNumber}
                  onChange={(e) => {
                    if (loadedVoucherId) return;
                    setVoucherNumber(e.target.value);
                    setIsManualNumberOverride(true);
                  }}
                  readOnly={Boolean(loadedVoucherId) || !isManualNumberOverride}
                  placeholder="Auto-generated #"
                  style={{
                    height: '36px',
                    fontSize: '0.85rem',
                    fontWeight: 600,
                    color: '#0f172a',
                    flex: 1,
                    backgroundColor: loadedVoucherId || !isManualNumberOverride ? '#f8fafc' : '#ffffff',
                  }}
                />
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={handleOpenViewModal}
                  title="Search & View existing vouchers"
                  style={{
                    height: '36px',
                    padding: '0 0.75rem',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    fontSize: '0.8rem',
                    fontWeight: 600,
                  }}
                >
                  <Eye size={14} />
                  <span>View</span>
                </button>
              </div>
            </div>

            {/* Voucher Date */}
            <div>
              <label className="form-label required" style={{ fontSize: '0.8rem', fontWeight: 600, color: '#334155' }}>
                Voucher Date
              </label>
              <input
                type="date"
                className="form-input"
                value={voucherDate}
                onChange={(e) => setVoucherDate(e.target.value)}
                disabled={isFormReadOnly}
                style={{ height: '36px', fontSize: '0.85rem', width: '100%' }}
              />
            </div>

            {/* Branch Context Selection */}
            {authorizedBranches.length > 1 && (
              <div>
                <label className="form-label" style={{ fontSize: '0.8rem', fontWeight: 600, color: '#334155' }}>
                  Branch Location
                </label>
                <select
                  className="form-select"
                  value={branchId}
                  onChange={(e) => setBranchId(e.target.value)}
                  disabled={Boolean(loadedVoucherId)}
                  style={{
                    height: '36px',
                    fontSize: '0.85rem',
                    width: '100%',
                    backgroundColor: loadedVoucherId ? '#f8fafc' : '#ffffff',
                  }}
                >
                  <option value="">Default Branch ({selectedBranch?.name || 'Primary'})</option>
                  {authorizedBranches.map((b) => (
                    <option key={b._id} value={b._id}>
                      {b.name} ({b.code})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Reference Fields Row */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
              gap: '1rem',
              backgroundColor: '#f8fafc',
              padding: '0.85rem',
              borderRadius: '8px',
              border: '1px solid #e2e8f0',
            }}
          >
            {/* Ref No */}
            <div>
              <label className="form-label" style={{ fontSize: '0.78rem', fontWeight: 600, color: '#475569' }}>
                Ref No (Invoice / Slip #)
              </label>
              <input
                type="text"
                className="form-input"
                placeholder="e.g. INV-2026-0042"
                value={refNo}
                onChange={(e) => setRefNo(e.target.value)}
                disabled={isFormReadOnly}
                style={{ height: '34px', fontSize: '0.83rem', width: '100%' }}
              />
            </div>

            {/* Ref Date */}
            <div>
              <label className="form-label" style={{ fontSize: '0.78rem', fontWeight: 600, color: '#475569' }}>
                Ref Date
              </label>
              <input
                type="date"
                className="form-input"
                value={refDate}
                onChange={(e) => setRefDate(e.target.value)}
                disabled={isFormReadOnly}
                style={{ height: '34px', fontSize: '0.83rem', width: '100%' }}
              />
            </div>

            {/* Reference (Dropdown) */}
            <div>
              <label className="form-label" style={{ fontSize: '0.78rem', fontWeight: 600, color: '#475569' }}>
                Reference Purpose
              </label>
              <select
                className="form-select"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                disabled={isFormReadOnly}
                style={{ height: '34px', fontSize: '0.83rem', width: '100%' }}
              >
                {reference && !REFERENCE_PURPOSES.includes(reference) && (
                  <option value={reference}>{reference}</option>
                )}
                {REFERENCE_PURPOSES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            {/* Doc. Value */}
            <div>
              <label className="form-label" style={{ fontSize: '0.78rem', fontWeight: 600, color: '#475569' }}>
                Doc. Value (₹)
              </label>
              <input
                type="number"
                step="any"
                min="0"
                className="form-input"
                placeholder="0.00"
                value={docValue}
                onChange={(e) => setDocValue(e.target.value)}
                disabled={isFormReadOnly}
                style={{ height: '34px', fontSize: '0.83rem', width: '100%', fontWeight: 600 }}
              />
            </div>
          </div>
        </div>

        {/* B. Account Info (Dynamic Double-Entry Table) */}
        <div style={{ borderTop: '1px solid #e2e8f0', padding: '1.25rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Layers size={16} style={{ color: '#059669' }} />
              <span style={{ fontSize: '0.9rem', fontWeight: 700, color: '#1e293b' }}>
                Account Information (Double-Entry Ledger Allocation)
              </span>
            </div>

            {!isFormReadOnly && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={handleClearEntries}
                  style={{ fontSize: '0.78rem', padding: '0.35rem 0.65rem' }}
                  title="Reset table rows"
                >
                  <RotateCcw size={12} style={{ marginRight: '0.3rem' }} />
                  <span>Clear Entries</span>
                </button>

                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleAddRow}
                  style={{ fontSize: '0.78rem', padding: '0.35rem 0.75rem', backgroundColor: '#059669' }}
                >
                  <Plus size={13} style={{ marginRight: '0.3rem' }} />
                  <span>Add Row</span>
                </button>
              </div>
            )}
          </div>

          {/* Table */}
          <div style={{ border: '1px solid #e2e8f0', borderRadius: '8px', overflow: 'hidden' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
              <thead>
                <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                  <th style={{ width: '90px', padding: '0.65rem 0.75rem', fontWeight: 700, color: '#475569' }}>Type</th>
                  <th style={{ width: '150px', padding: '0.65rem 0.75rem', fontWeight: 700, color: '#475569' }}>Account Code</th>
                  <th style={{ padding: '0.65rem 0.75rem', fontWeight: 700, color: '#475569' }}>Account Head (Searchable Ledger)</th>
                  <th style={{ width: '150px', padding: '0.65rem 0.75rem', textAlign: 'right', fontWeight: 700, color: '#475569' }}>Debit (₹)</th>
                  <th style={{ width: '150px', padding: '0.65rem 0.75rem', textAlign: 'right', fontWeight: 700, color: '#475569' }}>Credit (₹)</th>
                  <th style={{ width: '50px', padding: '0.65rem', textAlign: 'center', color: '#94a3b8' }}></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, idx) => (
                  <tr
                    key={row.id}
                    style={{
                      borderBottom: '1px solid #f1f5f9',
                      backgroundColor: idx % 2 === 0 ? '#ffffff' : '#fafafa',
                    }}
                  >
                    {/* Dr/Cr Dropdown */}
                    <td style={{ padding: '0.5rem 0.75rem' }}>
                      <select
                        className="form-select"
                        value={row.type}
                        disabled={isFormReadOnly}
                        onChange={(e) => handleTypeChange(idx, e.target.value)}
                        style={{
                          height: '32px',
                          fontSize: '0.83rem',
                          fontWeight: 700,
                          color: row.type === 'Dr' ? '#047857' : '#b45309',
                          backgroundColor: row.type === 'Dr' ? '#ecfdf5' : '#fffbeb',
                          borderColor: row.type === 'Dr' ? '#a7f3d0' : '#fde68a',
                        }}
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
                        placeholder="Code..."
                        value={row.accountCode}
                        disabled={isFormReadOnly}
                        onChange={(e) => handleCodeChange(idx, e.target.value)}
                        style={{ height: '32px', fontSize: '0.83rem', fontFamily: 'monospace' }}
                      />
                    </td>

                    {/* Account Head (Searchable Selector) */}
                    <td style={{ padding: '0.5rem 0.75rem' }}>
                      <div style={{ display: 'flex', gap: '0.35rem', alignItems: 'center' }}>
                        <div
                          onClick={() => {
                            if (isFormReadOnly) return;
                            setLedgerModalRowIndex(idx);
                            setLedgerSearchTerm('');
                          }}
                          style={{
                            flex: 1,
                            height: '32px',
                            border: '1px solid #cbd5e1',
                            borderRadius: '6px',
                            padding: '0 0.65rem',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            backgroundColor: isFormReadOnly ? '#f8fafc' : '#ffffff',
                            cursor: isFormReadOnly ? 'default' : 'pointer',
                            fontSize: '0.83rem',
                            color: row.accountHead ? '#0f172a' : '#94a3b8',
                          }}
                        >
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: row.accountHead ? 600 : 400 }}>
                            {row.accountHead || 'Click to select Ledger Head...'}
                          </span>
                          {!isFormReadOnly && <Search size={13} style={{ color: '#94a3b8', flexShrink: 0 }} />}
                        </div>
                      </div>
                    </td>

                    {/* Debit Input */}
                    <td style={{ padding: '0.5rem 0.75rem' }}>
                      <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                        <input
                          type="number"
                          step="any"
                          min="0"
                          placeholder="0.00"
                          disabled={isFormReadOnly || row.type !== 'Dr'}
                          value={row.debit}
                          onChange={(e) => handleAmountChange(idx, 'debit', e.target.value)}
                          style={{
                            height: '32px',
                            fontSize: '0.85rem',
                            textAlign: 'right',
                            fontWeight: 600,
                            width: '100%',
                            backgroundColor: row.type === 'Dr' ? '#ffffff' : '#f1f5f9',
                            borderColor: row.type === 'Dr' ? '#cbd5e1' : '#e2e8f0',
                          }}
                          className="form-input"
                        />
                        {row.type === 'Dr' && row.isAutoBalanced && parseAmount(row.debit) > 0 && (
                          <span
                            title="Auto-balanced amount"
                            style={{
                              position: 'absolute',
                              left: '6px',
                              fontSize: '0.65rem',
                              padding: '1px 4px',
                              borderRadius: '3px',
                              background: '#ecfdf5',
                              color: '#047857',
                              border: '1px solid #a7f3d0',
                              fontWeight: 600,
                              pointerEvents: 'none',
                            }}
                          >
                            ✨ Auto
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Credit Input */}
                    <td style={{ padding: '0.5rem 0.75rem' }}>
                      <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                        <input
                          type="number"
                          step="any"
                          min="0"
                          placeholder="0.00"
                          disabled={isFormReadOnly || row.type !== 'Cr'}
                          value={row.credit}
                          onChange={(e) => handleAmountChange(idx, 'credit', e.target.value)}
                          style={{
                            height: '32px',
                            fontSize: '0.85rem',
                            textAlign: 'right',
                            fontWeight: 600,
                            width: '100%',
                            backgroundColor: row.type === 'Cr' ? '#ffffff' : '#f1f5f9',
                            borderColor: row.type === 'Cr' ? '#cbd5e1' : '#e2e8f0',
                          }}
                          className="form-input"
                        />
                        {row.type === 'Cr' && row.isAutoBalanced && parseAmount(row.credit) > 0 && (
                          <span
                            title="Auto-balanced amount"
                            style={{
                              position: 'absolute',
                              left: '6px',
                              fontSize: '0.65rem',
                              padding: '1px 4px',
                              borderRadius: '3px',
                              background: '#ecfdf5',
                              color: '#047857',
                              border: '1px solid #a7f3d0',
                              fontWeight: 600,
                              pointerEvents: 'none',
                            }}
                          >
                            ✨ Auto
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Delete Action */}
                    <td style={{ padding: '0.5rem', textAlign: 'center' }}>
                      <button
                        type="button"
                        onClick={() => handleDeleteRow(idx)}
                        disabled={isFormReadOnly || rows.length <= 2}
                        title={
                          isFormReadOnly
                            ? 'Read-only mode'
                            : rows.length <= 2
                              ? 'Minimum 2 rows required'
                              : 'Delete row'
                        }
                        style={{
                          border: 'none',
                          background: 'none',
                          cursor: isFormReadOnly || rows.length <= 2 ? 'not-allowed' : 'pointer',
                          color: isFormReadOnly || rows.length <= 2 ? '#cbd5e1' : '#ef4444',
                        }}
                      >
                        <Trash2 size={15} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>

              {/* Table Footer / Summary Row */}
              <tfoot>
                <tr style={{ backgroundColor: '#f8fafc', borderTop: '2px solid #e2e8f0' }}>
                  <td colSpan={3} style={{ padding: '0.75rem', fontWeight: 700, color: '#334155' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <span>Total Voucher Value</span>
                      {isBalanced ? (
                        <span
                          style={{
                            fontSize: '0.78rem',
                            padding: '0.2rem 0.55rem',
                            borderRadius: '999px',
                            backgroundColor: '#ecfdf5',
                            color: '#047857',
                            border: '1px solid #a7f3d0',
                            fontWeight: 600,
                          }}
                        >
                          ✓ Double-Entry Balanced
                        </span>
                      ) : totalDebit === 0 && totalCredit === 0 ? (
                        <span
                          style={{
                            fontSize: '0.78rem',
                            padding: '0.2rem 0.55rem',
                            borderRadius: '999px',
                            backgroundColor: '#f8fafc',
                            color: '#64748b',
                            border: '1px solid #cbd5e1',
                            fontStyle: 'italic',
                          }}
                        >
                          Awaiting ledger entries
                        </span>
                      ) : (
                        <span
                          style={{
                            fontSize: '0.78rem',
                            padding: '0.2rem 0.55rem',
                            borderRadius: '999px',
                            backgroundColor: '#fef2f2',
                            color: '#b91c1c',
                            border: '1px solid #fecaca',
                            fontWeight: 600,
                          }}
                        >
                          ⚠ Out of Balance: ₹{difference.toFixed(2)}
                        </span>
                      )}
                    </div>
                  </td>
                  <td style={{ padding: '0.75rem', textAlign: 'right', fontWeight: 700, fontSize: '0.92rem', color: '#047857' }}>
                    ₹{totalDebit.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </td>
                  <td style={{ padding: '0.75rem', textAlign: 'right', fontWeight: 700, fontSize: '0.92rem', color: '#b45309' }}>
                    ₹{totalCredit.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </td>
                  <td></td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        {/* Bill Allocation & Advance Settlement Section */}
        <div style={{ padding: '0 1.25rem 1.25rem', backgroundColor: '#ffffff' }}>
          <BillAllocationSection
            key={`${loadedVoucherId || 'new'}-${loadedMode}`}
            party={selectedParty}
            onPartySelect={handlePartySelectFromAllocation}
            ledgers={ledgers}
            partyType="Customer"
            voucherAmount={partyAllocationAmount}
            voucherDate={voucherDate}
            initialData={billAllocationData}
            onChange={setBillAllocationData}
            readOnly={Boolean(isFormReadOnly || (loadedVoucherId && loadedVoucherStatus === 'posted'))}
          />
        </div>

        {/* C. Narration Section */}
        <div style={{ borderTop: '1px solid #e2e8f0', padding: '1.25rem', backgroundColor: '#fafafa', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <NarrationField
            value={narration}
            onChange={(val) => setNarration(val)}
            readOnly={isFormReadOnly}
            disabled={isFormReadOnly}
            placeholder={`Being cash received from customer towards ${reference}...`}
            quickTemplates={[
              'Being cash received on account against pending invoices.',
              'Being full and final cash settlement received from customer.',
              'Being advance cash collection received against sales order.',
            ]}
          />

          {isEditingExisting && isPostedLoaded && canCorrectPosted && !hasActiveBillAllocations && (
            <div
              style={{
                padding: '0.85rem 1rem',
                borderRadius: '8px',
                backgroundColor: '#fffbeb',
                border: '1px solid #fde68a',
              }}
            >
              <label
                className="form-label required"
                style={{ fontSize: '0.8rem', fontWeight: 700, color: '#92400e', marginBottom: '0.35rem', display: 'block' }}
              >
                Correction / Reversal Reason (Required for Posted Voucher Audit Trail)
              </label>
              <input
                type="text"
                className="form-input"
                maxLength={500}
                value={correctionReason}
                onChange={(e) => setCorrectionReason(e.target.value)}
                placeholder="e.g. Corrected customer ledger or cash amount after receipt verification"
                style={{ height: '36px', fontSize: '0.85rem', width: '100%', backgroundColor: '#ffffff' }}
              />
            </div>
          )}
        </div>

        {/* D. Footer Actions Bar */}
        <div
          style={{
            padding: '1rem 1.25rem',
            backgroundColor: '#ffffff',
            borderTop: '1px solid #e2e8f0',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.75rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            {/* Delete / Cancel button (only when authorized for loaded draft/posted voucher) */}
            {loadedVoucherId &&
              ((loadedVoucherStatus === 'draft' && canDelete) ||
                (loadedVoucherStatus === 'posted' && canCancel)) && (
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={handleDeleteLoadedVoucher}
                  disabled={submitting}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    fontSize: '0.85rem',
                    padding: '0.55rem 0.9rem',
                  }}
                >
                  <Trash2 size={14} />
                  <span>{loadedVoucherStatus === 'posted' ? 'Cancel Voucher' : 'Delete Draft'}</span>
                </button>
              )}

            {/* Clear Form button */}
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleResetForm}
              disabled={submitting}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
                fontSize: '0.85rem',
                padding: '0.55rem 0.9rem',
              }}
            >
              <RotateCcw size={14} />
              <span>Clear</span>
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            {/* Print button */}
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleOpenPrintModal}
              disabled={totalDebit <= 0}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
                fontSize: '0.85rem',
                padding: '0.55rem 0.95rem',
              }}
            >
              <Printer size={15} />
              <span>Print</span>
            </button>

            {/* Exit button */}
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleExit}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
                fontSize: '0.85rem',
                padding: '0.55rem 0.95rem',
              }}
            >
              <LogOut size={15} />
              <span>Exit</span>
            </button>

            {/* Save as Draft option (for new vouchers or editing existing drafts) */}
            {!isViewingExisting && !isCancelledLoaded && (!isEditingExisting || !isPostedLoaded) && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => handleSave('draft')}
                disabled={submitting || totalDebit <= 0}
                style={{
                  fontSize: '0.85rem',
                  padding: '0.55rem 0.95rem',
                }}
              >
                {isEditingExisting ? 'Update Draft' : 'Save as Draft'}
              </button>
            )}

            {/* Primary Save / Post / Correct button */}
            {!isViewingExisting && !isCancelledLoaded && !isPostedCorrectionBlocked && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => handleSave('posted')}
                disabled={submitting || !isBalanced}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  fontSize: '0.85rem',
                  padding: '0.55rem 1.25rem',
                  fontWeight: 600,
                  backgroundColor: isBalanced ? '#059669' : '#94a3b8',
                  cursor: isBalanced ? 'pointer' : 'not-allowed',
                }}
              >
                <Save size={15} />
                <span>
                  {submitting
                    ? 'Saving...'
                    : isEditingExisting && isPostedLoaded
                      ? 'Reverse & Post Correction'
                      : isEditingExisting
                        ? 'Update & Post'
                        : 'Save & Post (F6)'}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 3. Searchable Ledger Selection Modal */}
      {ledgerModalRowIndex !== null && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '1rem',
          }}
        >
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '12px',
              width: '100%',
              maxWidth: '540px',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1)',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
              maxHeight: '80vh',
            }}
          >
            {/* Modal Header */}
            <div
              style={{
                padding: '1rem 1.25rem',
                borderBottom: '1px solid #e2e8f0',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                backgroundColor: '#f8fafc',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Search size={16} style={{ color: '#059669' }} />
                <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: '#0f172a' }}>
                  Select Account Head (Ledger Master)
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

            {/* Search Input */}
            <div style={{ padding: '0.85rem 1.25rem', borderBottom: '1px solid #f1f5f9' }}>
              <div style={{ position: 'relative' }}>
                <Search
                  size={15}
                  style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }}
                />
                <input
                  type="text"
                  autoFocus
                  className="form-input"
                  placeholder="Type to search by ledger name, code, group..."
                  value={ledgerSearchTerm}
                  onChange={(e) => setLedgerSearchTerm(e.target.value)}
                  style={{ paddingLeft: '2.25rem', height: '36px', fontSize: '0.85rem', width: '100%' }}
                />
              </div>
            </div>

            {/* Ledgers List */}
            <div style={{ overflowY: 'auto', flex: 1, padding: '0.5rem' }}>
              {filteredLedgers.length === 0 ? (
                <div style={{ padding: '2rem', textAlign: 'center', color: '#64748b', fontSize: '0.85rem' }}>
                  No matching ledgers found in Chart of Accounts.
                </div>
              ) : (
                filteredLedgers.map((l) => (
                  <div
                    key={l._id}
                    onClick={() => handleSelectLedger(ledgerModalRowIndex, l)}
                    style={{
                      padding: '0.65rem 0.85rem',
                      borderRadius: '6px',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      borderBottom: '1px solid #f8fafc',
                      transition: 'background-color 0.15s ease',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#f1f5f9')}
                    onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                  >
                    <div>
                      <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#0f172a' }}>
                        {l.name}
                      </div>
                      <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                        Group: {typeof l.group === 'object' ? l.group?.name : 'Primary'} {l.accountType ? `• Type: ${l.accountType}` : ''}
                      </div>
                    </div>
                    {l.code && (
                      <span
                        style={{
                          fontSize: '0.72rem',
                          padding: '0.15rem 0.45rem',
                          borderRadius: '4px',
                          backgroundColor: '#e2e8f0',
                          color: '#334155',
                          fontFamily: 'monospace',
                        }}
                      >
                        {l.code}
                      </span>
                    )}
                  </div>
                ))
              )}
            </div>

            {/* Modal Footer */}
            <div
              style={{
                padding: '0.75rem 1.25rem',
                borderTop: '1px solid #e2e8f0',
                display: 'flex',
                justifyContent: 'flex-end',
                backgroundColor: '#f8fafc',
              }}
            >
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setLedgerModalRowIndex(null)}
                style={{ fontSize: '0.83rem', padding: '0.45rem 0.85rem' }}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4. View Existing Vouchers Modal */}
      {viewModalOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '1rem',
          }}
        >
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '12px',
              width: '100%',
              maxWidth: '800px',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1)',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
              maxHeight: '85vh',
            }}
          >
            {/* Header */}
            <div
              style={{
                padding: '1rem 1.25rem',
                borderBottom: '1px solid #e2e8f0',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                backgroundColor: '#f8fafc',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Eye size={18} style={{ color: '#2563eb' }} />
                <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700, color: '#0f172a' }}>
                  Search &amp; View Cash Receipts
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

            {/* Filter Search + Modal Error Banner */}
            <div style={{ padding: '0.75rem 1.25rem', borderBottom: '1px solid #e2e8f0', backgroundColor: '#ffffff', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
              <div style={{ position: 'relative' }}>
                <Search size={15} style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
                <input
                  type="text"
                  className="form-input"
                  placeholder="Filter by voucher #, reference, party..."
                  value={viewSearchQuery}
                  onChange={(e) => setViewSearchQuery(e.target.value)}
                  style={{ paddingLeft: '2.25rem', height: '36px', fontSize: '0.85rem', width: '100%' }}
                />
              </div>

              {viewModalError && (
                <div
                  style={{
                    padding: '0.6rem 0.85rem',
                    borderRadius: '6px',
                    backgroundColor: '#fef2f2',
                    border: '1px solid #fecaca',
                    color: '#b91c1c',
                    fontSize: '0.8rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.5rem',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                    <AlertCircle size={15} style={{ flexShrink: 0 }} />
                    <span>{viewModalError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setViewModalError(null)}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit' }}
                  >
                    <X size={14} />
                  </button>
                </div>
              )}
            </div>

            {/* List Table */}
            <div style={{ overflowY: 'auto', flex: 1, padding: '0' }}>
              {loadingExisting ? (
                <div style={{ padding: '3rem', textAlign: 'center', color: '#64748b' }}>
                  <RefreshCw size={20} className="spin" style={{ marginBottom: '0.5rem' }} />
                  <div>Loading existing cash receipts...</div>
                </div>
              ) : existingVouchers.length === 0 ? (
                <div style={{ padding: '3rem', textAlign: 'center', color: '#64748b' }}>
                  No existing receipt vouchers found for this company.
                </div>
              ) : (
                <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.83rem' }}>
                  <thead>
                    <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                      <th style={{ padding: '0.65rem 0.85rem' }}>Voucher #</th>
                      <th style={{ padding: '0.65rem 0.85rem' }}>Date</th>
                      <th style={{ padding: '0.65rem 0.85rem' }}>Type</th>
                      <th style={{ padding: '0.65rem 0.85rem' }}>Party / Account Head</th>
                      <th style={{ padding: '0.65rem 0.85rem', textAlign: 'right' }}>Amount</th>
                      <th style={{ padding: '0.65rem 0.85rem', textAlign: 'center' }}>Status</th>
                      <th style={{ padding: '0.65rem 0.85rem', textAlign: 'center' }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {existingVouchers
                      .filter((v) => {
                        if (!viewSearchQuery.trim()) return true;
                        const q = viewSearchQuery.toLowerCase();
                        return (
                          v.voucherNumber?.toLowerCase().includes(q) ||
                          v.referenceNumber?.toLowerCase().includes(q) ||
                          v.party?.name?.toLowerCase().includes(q) ||
                          v.narration?.toLowerCase().includes(q)
                        );
                      })
                      .map((v) => (
                        <tr key={v._id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                          <td style={{ padding: '0.65rem 0.85rem', fontWeight: 600, color: '#0f172a' }}>
                            {v.voucherNumber}
                          </td>
                          <td style={{ padding: '0.65rem 0.85rem', color: '#475569' }}>
                            {v.date ? new Date(v.date).toLocaleDateString('en-IN') : '-'}
                          </td>
                          <td style={{ padding: '0.65rem 0.85rem', color: '#475569' }}>
                            {v.voucherType?.name || 'Receipt'}
                          </td>
                          <td style={{ padding: '0.65rem 0.85rem', color: '#0f172a' }}>
                            {v.party?.name || v.entries?.[1]?.ledger?.name || 'Cash Receipt'}
                          </td>
                          <td style={{ padding: '0.65rem 0.85rem', textAlign: 'right', fontWeight: 600, color: '#059669' }}>
                            ₹{(v.totalDebit || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </td>
                          <td style={{ padding: '0.65rem 0.85rem', textAlign: 'center' }}>
                            <span
                              style={{
                                fontSize: '0.72rem',
                                padding: '0.15rem 0.45rem',
                                borderRadius: '999px',
                                backgroundColor: v.status === 'posted' ? '#ecfdf5' : v.status === 'cancelled' ? '#fef2f2' : '#fffbeb',
                                color: v.status === 'posted' ? '#047857' : v.status === 'cancelled' ? '#b91c1c' : '#b45309',
                                fontWeight: 600,
                              }}
                            >
                              {v.status?.toUpperCase()}
                            </span>
                          </td>
                          <td style={{ padding: '0.65rem 0.85rem', textAlign: 'center' }}>
                            <div
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: '0.4rem',
                              }}
                            >
                              <button
                                type="button"
                                className="btn btn-primary"
                                disabled={Boolean(loadingVoucherAction)}
                                title="Load Cash Receipt details into form"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleLoadVoucher(v, 'view');
                                }}
                                style={{
                                  fontSize: '0.75rem',
                                  padding: '0.25rem 0.6rem',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '0.3rem',
                                  cursor: loadingVoucherAction ? 'wait' : 'pointer',
                                }}
                              >
                                <Eye size={13} />
                                <span>
                                  {loadingVoucherAction?.id === v._id &&
                                  loadingVoucherAction?.mode === 'view'
                                    ? 'Loading...'
                                    : 'Load'}
                                </span>
                              </button>

                              <button
                                type="button"
                                className="btn btn-secondary"
                                disabled={
                                  Boolean(loadingVoucherAction) ||
                                  v.status === 'cancelled' ||
                                  !canUpdate
                                }
                                title={
                                  !canUpdate
                                    ? 'You do not have permission to edit vouchers'
                                    : v.status === 'cancelled'
                                      ? 'Cancelled vouchers cannot be edited'
                                      : v.status === 'posted'
                                        ? 'Correct posted Cash Receipt (Reverse & Repost)'
                                        : 'Edit draft Cash Receipt'
                                }
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleLoadVoucher(v, 'edit');
                                }}
                                style={{
                                  fontSize: '0.75rem',
                                  padding: '0.25rem 0.6rem',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '0.3rem',
                                  borderColor: '#f59e0b',
                                  color: v.status === 'cancelled' || !canUpdate ? '#94a3b8' : '#b45309',
                                  backgroundColor:
                                    v.status === 'cancelled' || !canUpdate ? '#f8fafc' : '#fffbeb',
                                  cursor:
                                    loadingVoucherAction
                                      ? 'wait'
                                      : v.status === 'cancelled' || !canUpdate
                                        ? 'not-allowed'
                                        : 'pointer',
                                }}
                              >
                                <Edit2 size={13} />
                                <span>
                                  {loadingVoucherAction?.id === v._id &&
                                  loadingVoucherAction?.mode === 'edit'
                                    ? 'Opening...'
                                    : 'Edit'}
                                </span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              )}
            </div>

            {/* Footer */}
            <div
              style={{
                padding: '0.75rem 1.25rem',
                borderTop: '1px solid #e2e8f0',
                display: 'flex',
                justifyContent: 'flex-end',
                backgroundColor: '#f8fafc',
              }}
            >
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setViewModalOpen(false)}
                style={{ fontSize: '0.83rem', padding: '0.45rem 0.85rem' }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 5. Printable Cash Receipt Voucher Modal */}
      {printModalOpen && voucherToPrint && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.6)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '1rem',
          }}
        >
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '12px',
              width: '100%',
              maxWidth: '750px',
              maxHeight: '90vh',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
              overflow: 'hidden',
            }}
          >
            {/* Modal Top Bar */}
            <div
              style={{
                padding: '0.75rem 1.25rem',
                borderBottom: '1px solid #e2e8f0',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                backgroundColor: '#f8fafc',
              }}
            >
              <span style={{ fontSize: '0.9rem', fontWeight: 600, color: '#334155' }}>
                Print Preview – Cash Receipt Voucher
              </span>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => window.print()}
                  style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.8rem', padding: '0.4rem 0.85rem' }}
                >
                  <Printer size={14} />
                  <span>Print Document</span>
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setPrintModalOpen(false)}
                  style={{ fontSize: '0.8rem', padding: '0.4rem 0.75rem' }}
                >
                  Close
                </button>
              </div>
            </div>

            {/* Official Printable Voucher Template */}
            <div
              className="printable-voucher"
              style={{
                padding: '2rem',
                overflowY: 'auto',
                flex: 1,
                backgroundColor: '#ffffff',
                color: '#0f172a',
                fontFamily: 'system-ui, -apple-system, sans-serif',
              }}
            >
              {/* Receipt Border Container */}
              <div
                style={{
                  border: '2px solid #0f172a',
                  padding: '1.5rem',
                  borderRadius: '4px',
                }}
              >
                {/* Header Title */}
                <div style={{ textAlign: 'center', borderBottom: '2px solid #0f172a', paddingBottom: '1rem', marginBottom: '1rem' }}>
                  <h2 style={{ margin: '0 0 0.25rem', fontSize: '1.4rem', fontWeight: 800, textTransform: 'uppercase' }}>
                    {voucherToPrint.company?.name || 'FIDS ENTERPRISE ERP'}
                  </h2>
                  <div style={{ fontSize: '0.85rem', color: '#475569' }}>
                    {voucherToPrint.branch?.address || voucherToPrint.company?.address || 'Corporate Headquarters'}
                  </div>
                  {voucherToPrint.company?.gstin && (
                    <div style={{ fontSize: '0.8rem', color: '#475569', fontWeight: 600 }}>
                      GSTIN: {voucherToPrint.company.gstin}
                    </div>
                  )}
                  <div
                    style={{
                      display: 'inline-block',
                      margin: '0.65rem auto 0',
                      padding: '0.25rem 1rem',
                      border: '1px solid #0f172a',
                      borderRadius: '4px',
                      fontSize: '0.9rem',
                      fontWeight: 800,
                      letterSpacing: '0.05em',
                      backgroundColor: '#f8fafc',
                    }}
                  >
                    CASH RECEIPT VOUCHER
                  </div>
                </div>

                {/* Voucher Meta Row */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gap: '1rem',
                    fontSize: '0.85rem',
                    borderBottom: '1px solid #cbd5e1',
                    paddingBottom: '0.85rem',
                    marginBottom: '1rem',
                  }}
                >
                  <div>
                    <div><strong>Voucher No:</strong> {voucherToPrint.voucherNumber}</div>
                    <div><strong>Date:</strong> {voucherToPrint.voucherDate ? new Date(voucherToPrint.voucherDate).toLocaleDateString('en-IN') : '-'}</div>
                    <div><strong>Purpose:</strong> {voucherToPrint.reference}</div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div><strong>Ref No:</strong> {voucherToPrint.refNo || 'N/A'}</div>
                    <div><strong>Ref Date:</strong> {voucherToPrint.refDate ? new Date(voucherToPrint.refDate).toLocaleDateString('en-IN') : 'N/A'}</div>
                    <div><strong>Branch:</strong> {voucherToPrint.branch?.name || 'Main Office'}</div>
                  </div>
                </div>

                {/* Account Allocation Table */}
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem', marginBottom: '1rem' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid #0f172a', borderTop: '1px solid #0f172a', backgroundColor: '#f8fafc' }}>
                      <th style={{ padding: '0.5rem', textAlign: 'left', width: '60px' }}>Type</th>
                      <th style={{ padding: '0.5rem', textAlign: 'left' }}>Particulars / Account Head</th>
                      <th style={{ padding: '0.5rem', textAlign: 'right', width: '130px' }}>Debit (₹)</th>
                      <th style={{ padding: '0.5rem', textAlign: 'right', width: '130px' }}>Credit (₹)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {voucherToPrint.rows.map((r, i) => (
                      <tr key={i} style={{ borderBottom: '1px solid #e2e8f0' }}>
                        <td style={{ padding: '0.5rem', fontWeight: 700 }}>{r.type}</td>
                        <td style={{ padding: '0.5rem' }}>
                          <span style={{ fontWeight: 600 }}>{r.accountHead || 'Ledger'}</span>
                          {r.accountCode && <span style={{ color: '#64748b', fontSize: '0.78rem' }}> ({r.accountCode})</span>}
                        </td>
                        <td style={{ padding: '0.5rem', textAlign: 'right' }}>
                          {r.type === 'Dr' ? (parseFloat(r.debit) || 0).toFixed(2) : '-'}
                        </td>
                        <td style={{ padding: '0.5rem', textAlign: 'right' }}>
                          {r.type === 'Cr' ? (parseFloat(r.credit) || 0).toFixed(2) : '-'}
                        </td>
                      </tr>
                    ))}
                    <tr style={{ borderTop: '2px solid #0f172a', borderBottom: '2px solid #0f172a', fontWeight: 800 }}>
                      <td colSpan={2} style={{ padding: '0.65rem' }}>Total Amount</td>
                      <td style={{ padding: '0.65rem', textAlign: 'right' }}>₹{voucherToPrint.totalDebit.toFixed(2)}</td>
                      <td style={{ padding: '0.65rem', textAlign: 'right' }}>₹{voucherToPrint.totalCredit.toFixed(2)}</td>
                    </tr>
                  </tbody>
                </table>

                {/* Amount in Words */}
                <div
                  style={{
                    padding: '0.65rem 0.75rem',
                    backgroundColor: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    borderRadius: '4px',
                    fontSize: '0.85rem',
                    marginBottom: '1rem',
                  }}
                >
                  <strong>Amount in Words:</strong> {numberToWords(voucherToPrint.totalDebit)}
                </div>

                {/* Narration */}
                <div style={{ fontSize: '0.85rem', marginBottom: '2.5rem' }}>
                  <strong>Narration:</strong> {voucherToPrint.narration || 'Being cash received.'}
                </div>

                {/* Signatures */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr 1fr',
                    gap: '1rem',
                    textAlign: 'center',
                    fontSize: '0.8rem',
                    marginTop: '3rem',
                  }}
                >
                  <div>
                    <div style={{ borderTop: '1px dashed #0f172a', paddingTop: '0.35rem', margin: '0 1rem' }}>
                      Prepared By
                    </div>
                  </div>
                  <div>
                    <div style={{ borderTop: '1px dashed #0f172a', paddingTop: '0.35rem', margin: '0 1rem' }}>
                      Receiver Signature
                    </div>
                  </div>
                  <div>
                    <div style={{ borderTop: '1px dashed #0f172a', paddingTop: '0.35rem', margin: '0 1rem' }}>
                      Authorized Signatory
                    </div>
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
