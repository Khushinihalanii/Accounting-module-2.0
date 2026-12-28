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
import BillAllocationSection from '../../components/common/BillAllocationSection.jsx';
import AdvanceTdsCalculatorModal from '../../components/accounting/AdvanceTdsCalculatorModal.jsx';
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
  ArrowUpRight,
  Lock,
  Unlock,
  Calculator,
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

const PAYMENT_REFERENCE_PURPOSES = [
  'DIRECT CASH PAYMENT',
  'CREDIT NOTE FOR DEBTOR',
  'VENDOR BILL SETTLEMENT',
  'ADVANCE TO SUPPLIER',
  'OFFICE EXPENSES',
  'PETTY CASH DISBURSEMENT',
  'FREIGHT & CARTAGE',
  'SECURITY DEPOSIT / REFUND',
  'OTHER PAYMENT',
];

export default function CashPaymentPage() {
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
  const [selectedCashLedgerId, setSelectedCashLedgerId] = useState('');
  const [voucherTypeId, setVoucherTypeId] = useState('');
  const [voucherNumber, setVoucherNumber] = useState('');
  const [isManualNumberOverride, setIsManualNumberOverride] = useState(false);
  const [refNo, setRefNo] = useState('');
  const [voucherDate, setVoucherDate] = useState(todayInput);
  const [refDate, setRefDate] = useState(todayInput);
  const [reference, setReference] = useState('DIRECT CASH PAYMENT');
  const [docValue, setDocValue] = useState('');
  const [narration, setNarration] = useState('');
  const [branchId, setBranchId] = useState('');

  // Loaded existing voucher state (when viewing/editing)
  const [loadedVoucherId, setLoadedVoucherId] = useState(null);
  const [loadedVoucherStatus, setLoadedVoucherStatus] = useState(null);
  const [loadedVoucherLabel, setLoadedVoucherLabel] = useState('');
  const [loadedAllocation, setLoadedAllocation] = useState(null);
  const [formKey, setFormKey] = useState(0);
  const rights = voucherRights(hasPermission, { voucherId: loadedVoucherId, status: loadedVoucherStatus });
  const [billAllocationData, setBillAllocationData] = useState(null);
  const [isAdvanceTdsOpen, setIsAdvanceTdsOpen] = useState(false);
  const [advanceTdsMeta, setAdvanceTdsMeta] = useState(null);

  // Accounting Rows: In Cash Payment, Row 1 is typically Dr (Vendor/Expense) and Row 2 is Cr (Cash in Hand)
  const [rows, setRows] = useState([
    { id: 1, type: 'Dr', ledgerId: '', accountCode: '', accountHead: '', debit: '', credit: '' },
    { id: 2, type: 'Cr', ledgerId: '', accountCode: '', accountHead: '', debit: '', credit: '' },
  ]);

  // Primary vendor / payee party identification (Debit row in Cash Payment)
  const partyRow = rows.find((r) => r.type === 'Dr');
  const selectedParty = useMemo(() => {
    if (!partyRow?.ledgerId) return null;
    const lId = typeof partyRow.ledgerId === 'object' ? partyRow.ledgerId._id : partyRow.ledgerId;
    const found = ledgers.find((l) => (l._id || l.id) === lId);
    return found || { _id: lId, name: partyRow.accountHead || 'Vendor' };
  }, [partyRow, ledgers]);

  const partyAllocationAmount = useMemo(() => {
    if (partyRow && parseFloat(partyRow.debit) > 0) {
      return parseFloat(partyRow.debit);
    }
    if (docValue && parseFloat(docValue) > 0) {
      return parseFloat(docValue);
    }
    let dTotal = 0;
    rows.forEach((r) => {
      dTotal += parseFloat(r.debit) || 0;
    });
    return dTotal;
  }, [partyRow, docValue, rows]);

  // Synchronize party selection from allocation section back to ledger grid
  const handlePartySelectFromAllocation = (selectedLedger) => {
    if (!selectedLedger) return;
    setRows((prev) => {
      const copy = [...prev];
      const drIdx = copy.findIndex((r) => r.type === 'Dr');
      const targetIdx = drIdx >= 0 ? drIdx : 0;
      copy[targetIdx] = {
        ...copy[targetIdx],
        type: 'Dr',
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
  const needsBranch = !effectiveBranchId && Boolean(hasBranchesInCompany);

  // Financial Year string
  const fyString = useMemo(() => {
    if (!selectedCompany?.financialYearFrom) return 'FY: 2026-27';
    const startYear = new Date(selectedCompany.financialYearFrom).getFullYear();
    return `FY: ${startYear}-${(startYear + 1).toString().slice(-2)}`;
  }, [selectedCompany]);

  // Filter cash accounts from Chart of Accounts
  const cashLedgers = useMemo(() => {
    const cashList = ledgers.filter((l) => {
      const gName = (l.group?.name || l.groupName || '').toLowerCase();
      const lName = (l.name || '').toLowerCase();
      const aType = (l.accountType || '').toLowerCase();
      return (
        aType === 'cash' ||
        gName.includes('cash') ||
        lName.includes('cash') ||
        lName.includes('petty')
      );
    });
    return cashList.length > 0 ? cashList : ledgers;
  }, [ledgers]);

  // Currently selected cash ledger object
  const currentCashLedger = useMemo(() => {
    return ledgers.find((l) => l._id === selectedCashLedgerId) || null;
  }, [ledgers, selectedCashLedgerId]);

  // Load initial masters (Voucher Types & Ledgers)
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

      // Default to Payment voucher type (e.g. "Cash Payment" or category "Payment")
      const defaultVt =
        vTypes.find((vt) => vt.name?.toLowerCase().includes('cash payment')) ||
        vTypes.find((vt) => vt.category === 'Payment') ||
        vTypes[0];

      if (defaultVt && !voucherTypeId) {
        setVoucherTypeId(defaultVt._id);
      }

      const rawLedg = ledgRes?.data !== undefined ? ledgRes.data : ledgRes;
      const ledgerList = Array.isArray(rawLedg) ? rawLedg : rawLedg?.ledgers || [];
      setLedgers(ledgerList);

      // Find "Cash in Hand" or first cash ledger
      const defCash =
        ledgerList.find((l) => l.name?.toLowerCase().includes('cash in hand')) ||
        ledgerList.find((l) => (l.group?.name || l.groupName || '').toLowerCase().includes('cash')) ||
        ledgerList.find((l) => l.accountType === 'cash') ||
        ledgerList[0];

      if (defCash && !selectedCashLedgerId) {
        setSelectedCashLedgerId(defCash._id);
        // Pre-populate Row 2 (Cr side) with Cash Account
        setRows((prev) => [
          prev[0] || { id: 1, type: 'Dr', ledgerId: '', accountCode: '', accountHead: '', debit: '', credit: '' },
          {
            ...prev[1],
            type: 'Cr',
            ledgerId: defCash._id,
            accountCode: defCash.code || '',
            accountHead: defCash.name || '',
          },
        ]);
      }
    } catch (err) {
      console.error('Failed to load masters for Cash Payment:', err);
      setMessage({ type: 'error', text: err.message || 'Failed to load initial masters' });
    } finally {
      setLoadingInit(false);
    }
  }, [selectedCompany, voucherTypeId, selectedCashLedgerId]);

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
      console.warn('Could not auto-generate cash payment voucher number:', err.message);
    }
  }, [selectedCompany, voucherTypeId, effectiveBranchId, voucherDate, loadedVoucherId]);

  useEffect(() => {
    fetchNextNumber();
  }, [fetchNextNumber]);

  // When user changes the Cash Account dropdown in General Info, sync with the Cr row
  const handleCashLedgerChange = (e) => {
    const newCashId = e.target.value;
    setSelectedCashLedgerId(newCashId);

    const cash = ledgers.find((l) => l._id === newCashId);
    if (cash) {
      setRows((prev) => {
        const copy = [...prev];
        // Find existing Cr row or row 1 to update
        const crIdx = copy.findIndex((r) => r.type === 'Cr');
        const targetIdx = crIdx !== -1 ? crIdx : 1;
        if (copy[targetIdx]) {
          copy[targetIdx] = {
            ...copy[targetIdx],
            type: 'Cr',
            ledgerId: cash._id,
            accountCode: cash.code || '',
            accountHead: cash.name || '',
          };
        }
        return copy;
      });
    }
  };

  // Sync Doc Value with Row amounts if rows have 0 or empty values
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
        debit: balancing.debit,
        credit: balancing.credit,
        isAutoBalanced: balancing.isAutoBalanced,
        isManual: false,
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
    if (window.confirm('Are you sure you want to clear all accounting rows?')) {
      const cash = currentCashLedger;
      setRows([
        { id: 1, type: 'Dr', ledgerId: '', accountCode: '', accountHead: '', debit: docValue || '', credit: '' },
        {
          id: 2,
          type: 'Cr',
          ledgerId: cash ? cash._id : '',
          accountCode: cash ? cash.code || '' : '',
          accountHead: cash ? cash.name || '' : '',
          debit: '',
          credit: docValue || '',
        },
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
    setRows((prev) => applySmartAutoBalance(prev, index, field, value));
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
    };
    setRows(copy);
    setLedgerModalRowIndex(null);
    setLedgerSearchTerm('');
  };

  // Totals & Double Entry Validation Calculation
  const { totalDebit, totalCredit, difference, isBalanced } = useMemo(
    () => calculateVoucherTotals(rows),
    [rows]
  );

  const blankRows = () => {
    const cash = currentCashLedger;
    return [
      { id: 1, type: 'Dr', ledgerId: '', accountCode: '', accountHead: '', debit: '', credit: '' },
      {
        id: 2,
        type: 'Cr',
        ledgerId: cash ? cash._id : '',
        accountCode: cash ? cash.code || '' : '',
        accountHead: cash ? cash.name || '' : '',
        debit: '',
        credit: '',
      },
    ];
  };

  const resetForm = () => {
    if (loadedVoucherId) {
      setVoucherTypeId('');
      setVoucherDate(todayInput());
    }
    setLoadedVoucherId(null);
    setLoadedVoucherStatus(null);
    setLoadedVoucherLabel('');
    setLoadedAllocation(null);
    setBillAllocationData(null);
    setIsManualNumberOverride(false);
    setBranchId('');
    setAdvanceTdsMeta(null);
    setRefNo('');
    setRefDate(todayInput());
    setDocValue('');
    setNarration('');
    setRows(blankRows());
    setFormKey((key) => key + 1);
    renewIdempotencyKey();
    fetchNextNumber();
  };

  const handleFullClear = () => {
    if (window.confirm('Reset Cash Payment form? Any unsaved edits will be lost.')) {
      resetForm();
      setMessage(null);
    }
  };

  // Load Existing Saved Payment Vouchers
  const loadPageVouchers = async (search) => {
    if (!selectedCompany?._id) return;
    try {
      setLoadingExisting(true);
      setExistingVouchers(
        await listPageVouchers(selectedCompany._id, voucherTypes, { category: 'Payment', account: 'cash', search })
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
    setLoadedAllocation({ allocationMethod: v.allocationMethod, billAllocations: v.billAllocations || [] });
    setIsManualNumberOverride(false);
    setFormKey((key) => key + 1);
    setVoucherTypeId(v.voucherType?._id || v.voucherType || voucherTypeId);
    setVoucherNumber(v.voucherNumber || '');
    setVoucherDate(v.date ? new Date(v.date).toISOString().split('T')[0] : '');
    setRefNo(v.referenceNumber || '');
    setRefDate(v.referenceDate ? new Date(v.referenceDate).toISOString().split('T')[0] : '');
    setReference(v.referenceType || 'DIRECT CASH PAYMENT');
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
        debit: entry.debit ? entry.debit.toString() : (entry.type === 'Dr' ? (entry.amount || '').toString() : ''),
        credit: entry.credit ? entry.credit.toString() : (entry.type === 'Cr' ? (entry.amount || '').toString() : ''),
      }));
      setRows(loadedRows);
    }
    setViewModalOpen(false);
    setMessage({ type: 'success', text: `Loaded Voucher ${v.voucherNumber} (${v.status.toUpperCase()})` });
  };

  // Delete Loaded Voucher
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

  // Save / Post Cash Payment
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

    const validRows = rows.filter((r) => r.ledgerId && (parseAmount(r.debit) > 0 || parseAmount(r.credit) > 0));
    if (validRows.length < 2) {
      alert('A valid Cash Payment requires at least two balanced ledger entry rows (e.g. Vendor/Expense Dr and Cash in Hand Cr).');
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
        const amt = r.type === 'Dr' ? parseAmount(r.debit) : parseAmount(r.credit);
        return {
          type: r.type,
          ledger: r.ledgerId,
          amount: amt,
          debit: r.type === 'Dr' ? amt : 0,
          credit: r.type === 'Cr' ? amt : 0,
        };
      });

      // Party: in payment, typically the party/vendor is the Dr entry
      const debitEntry = validRows.find((r) => r.type === 'Dr');

      const payload = {
        voucherType: voucherTypeId,
        voucherNumber: voucherNumber.trim(),
        isManualNumberOverride: Boolean(isManualNumberOverride),
        date: voucherDate,
        branch: effectiveBranchId,
        referenceNumber: refNo.trim(),
        referenceDate: refDate || null,
        referenceType: reference,
        docValue: docValue ? parseFloat(docValue) || 0 : totalDebit,
        party: debitEntry ? debitEntry.ledgerId : null,
        allocationMethod: advanceTdsMeta ? 'Advance' : billAllocationData?.allocationMethod || 'None',
        billAllocations: billAllocationData?.billAllocations || [],
        advanceAdjustments: billAllocationData?.advanceAdjustments || [],
        ...(advanceTdsMeta
          ? {
              isAdvance: true,
              tdsDeductedOnAdvance: advanceTdsMeta.tdsAmount || 0,
              tdsSection: advanceTdsMeta.tdsSection || '',
              tdsRate: advanceTdsMeta.tdsRate || 0,
              tdsCalculationMode: advanceTdsMeta.calculationMode || 'Normal',
              grossAdvanceAmount: advanceTdsMeta.grossAmount || totalDebit,
              netDisbursedAmount: advanceTdsMeta.netDisbursedAmount || 0,
              tdsLedger: advanceTdsMeta.tdsPayableLedgerId || null,
              tdsConfiguration: advanceTdsMeta.tdsConfigurationId || null,
              tdsAct: advanceTdsMeta.tdsAct || '',
              tdsFinancialYear: advanceTdsMeta.tdsFinancialYear || '',
              tdsPartyType: advanceTdsMeta.tdsPartyType || '',
              tdsVendorPan: advanceTdsMeta.tdsVendorPan || '',
              tdsPanAvailable: advanceTdsMeta.tdsPanAvailable !== false,
              tdsThresholdAmount: advanceTdsMeta.tdsThresholdAmount || 0,
              tdsPriorCumulativeAmount: advanceTdsMeta.tdsPriorCumulativeAmount || 0,
              tdsThresholdCrossed: Boolean(advanceTdsMeta.tdsThresholdCrossed),
              tdsCalculationDetails: advanceTdsMeta.tdsCalculationDetails || null,
            }
          : {}),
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
        text: `Cash Payment voucher ${savedVoucher.voucherNumber || voucherNumber} ${isDraft ? 'saved as DRAFT' : 'POSTED'} successfully!`,
      });

      if (!isDraft) {
        setVoucherToPrint(savedVoucher);
        setPrintModalOpen(true);
      }

      resetForm();
    } catch (err) {
      console.error('Error saving Cash Payment:', err);
      setMessage({ type: 'error', text: err.message || 'Failed to save Cash Payment voucher' });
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
      if (ledgerModalRowIndex !== null) setLedgerModalRowIndex(null);
    },
    modalOpen: viewModalOpen || printModalOpen || ledgerModalRowIndex !== null || isAdvanceTdsOpen,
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
            <span style={{ color: '#dc2626', cursor: 'pointer' }} onClick={() => navigate('/transaction/accounts-payable')}>
              Accounts Payable
            </span>
            <span>/</span>
            <span style={{ fontWeight: 600, color: '#0f172a' }}>Cash Payment</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', marginTop: '0.2rem' }}>
            <div
              style={{
                width: '34px',
                height: '34px',
                borderRadius: '8px',
                background: 'linear-gradient(135deg, #059669 0%, #047857 100%)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#fff',
                boxShadow: '0 3px 6px -1px rgba(5, 150, 105, 0.25)',
              }}
            >
              <Wallet size={20} />
            </div>
            <div>
              <h1 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 700, color: '#0f172a', letterSpacing: '-0.01em' }}>
                Cash Payment Voucher Entry
              </h1>
              <p style={{ margin: 0, fontSize: '0.78rem', color: '#64748b' }}>
                Direct cash disbursements, supplier settlements, petty cash expenses & double-entry vendor clearance
              </p>
            </div>
          </div>
        </div>

        {/* Badges & Top Action Buttons */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '0.75rem', padding: '0.25rem 0.6rem', borderRadius: '4px', background: '#ecfdf5', color: '#047857', fontWeight: 600, border: '1px solid #a7f3d0' }}>
            {fyString}
          </span>
          <span style={{ fontSize: '0.75rem', padding: '0.25rem 0.6rem', borderRadius: '4px', background: '#f8fafc', color: '#475569', fontWeight: 500, border: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
            <Building2 size={13} />
            <span>{selectedCompany?.name || 'No Company Selected'}</span>
          </span>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setIsAdvanceTdsOpen(true)}
            style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', padding: '0.45rem 0.75rem', fontSize: '0.8rem', backgroundColor: '#4f46e5', borderColor: '#4f46e5' }}
            title="Calculate & Create TDS Advance Payment"
          >
            <Calculator size={14} />
            <span>TDS Advance Payment</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleOpenViewModal}
            style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', padding: '0.45rem 0.75rem', fontSize: '0.8rem' }}
            title="Search and view existing payment vouchers"
          >
            <Eye size={14} />
            <span>View Vouchers</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => navigate('/transaction/accounts-payable')}
            style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', padding: '0.45rem 0.75rem', fontSize: '0.8rem' }}
          >
            <LogOut size={14} />
            <span>Exit to AP</span>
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
            <FileText size={15} style={{ color: '#059669' }} />
            <span>General Information</span>
          </div>
          {loadedVoucherId && (
            <span style={{ fontSize: '0.73rem', background: '#fef3c7', color: '#92400e', padding: '0.2rem 0.5rem', borderRadius: '4px', fontWeight: 600 }}>
              {rights.locked ? 'Viewing' : 'Editing'}: {voucherNumber} ({loadedVoucherStatus?.toUpperCase()})
            </span>
          )}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.75rem 1rem' }}>
          {/* Voucher (Cash in Hand Dropdown) */}
          <div>
            <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
              Voucher (Cash in Hand) <span style={{ color: '#ef4444' }}>*</span>
            </label>
            <select
              value={selectedCashLedgerId}
              onChange={handleCashLedgerChange}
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
              <option value="">-- Select Cash Account --</option>
              {cashLedgers.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.name} {c.code ? `[${c.code}]` : ''}
                </option>
              ))}
            </select>
          </div>

          {/* Voucher No. + View Button */}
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
                title="Search existing payment vouchers"
              >
                <Eye size={13} />
                <span>View</span>
              </button>
            </div>
          </div>

          {/* Ref No. */}
          <div>
            <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
              Ref No. (Bill / Memo Ref)
            </label>
            <div style={{ position: 'relative' }}>
              <Hash size={13} style={{ position: 'absolute', left: '0.6rem', top: '0.65rem', color: '#94a3b8' }} />
              <input
                type="text"
                value={refNo}
                onChange={(e) => setRefNo(e.target.value)}
                placeholder="e.g. BILL-9821 or VOUCH-01"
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
              Ref Date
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

          {/* Reference Dropdown (including CREDIT NOTE FOR DEBTOR) */}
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
              }}
            >
              {PAYMENT_REFERENCE_PURPOSES.map((ref) => (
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

      {/* 3. Section B: Account Info (Dynamic Grid Table) */}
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
            <Layers size={15} style={{ color: '#059669' }} />
            <span>Account Information (Vendor Debits & Cash Credits)</span>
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
                background: '#ecfdf5',
                borderColor: '#a7f3d0',
                color: '#047857',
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
                <th style={{ padding: '0.55rem 0.65rem', width: '150px' }}>Account Code</th>
                <th style={{ padding: '0.55rem 0.65rem' }}>Account Head (Searchable Ledger)</th>
                <th style={{ padding: '0.55rem 0.65rem', width: '160px', textAlign: 'right' }}>Debit (₹)</th>
                <th style={{ padding: '0.55rem 0.65rem', width: '160px', textAlign: 'right' }}>Credit (₹)</th>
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

                  {/* Type (Dr/Cr) */}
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

            {/* Summary Footer: Total Debit, Total Credit & Difference */}
            <tfoot>
              <tr style={{ background: '#f8fafc', borderTop: '2px solid #e2e8f0', fontWeight: 700 }}>
                <td colSpan={4} style={{ padding: '0.65rem 0.75rem', textAlign: 'right', fontSize: '0.83rem', color: '#334155' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '1rem' }}>
                    {isBalanced ? (
                      <span style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', color: '#166534', fontSize: '0.78rem', background: '#dcfce7', padding: '0.2rem 0.55rem', borderRadius: '4px' }}>
                        <Check size={13} />
                        <span>Double-Entry Balanced</span>
                      </span>
                    ) : totalDebit === 0 && totalCredit === 0 ? (
                      <span style={{ color: '#64748b', fontSize: '0.78rem', fontStyle: 'italic' }}>
                        Enter amounts
                      </span>
                    ) : (
                      <span style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', color: '#b91c1c', fontSize: '0.78rem', background: '#fee2e2', padding: '0.2rem 0.55rem', borderRadius: '4px' }}>
                        <AlertCircle size={13} />
                        <span>Difference: ₹{difference.toFixed(2)}</span>
                      </span>
                    )}
                    <span>Total Amount:</span>
                  </div>
                </td>
                <td style={{ padding: '0.65rem 0.65rem', textAlign: 'right', fontSize: '0.88rem', color: '#166534', fontFamily: 'monospace' }}>
                  ₹{totalDebit.toFixed(2)}
                </td>
                <td style={{ padding: '0.65rem 0.65rem', textAlign: 'right', fontSize: '0.88rem', color: '#047857', fontFamily: 'monospace' }}>
                  ₹{totalCredit.toFixed(2)}
                </td>
                <td></td>
              </tr>
              {(totalDebit > 0 || totalCredit > 0) && (
                <tr style={{ background: '#f8fafc', borderTop: '1px solid #e2e8f0' }}>
                  <td colSpan={7} style={{ padding: '0.45rem 0.75rem', textAlign: 'right', fontSize: '0.78rem', color: '#475569', fontStyle: 'italic' }}>
                    Amount in Words: {numberToWords(isBalanced ? totalDebit : totalDebit > 0 ? totalDebit : totalCredit)}
                  </td>
                </tr>
              )}
            </tfoot>
          </table>
        </div>
      </div>

      {/* Bill Allocation & Advance Settlement Section */}
      <BillAllocationSection
        key={formKey}
        initialData={loadedAllocation}
        party={selectedParty}
        onPartySelect={handlePartySelectFromAllocation}
        ledgers={ledgers}
        partyType="Vendor"
        voucherAmount={partyAllocationAmount}
        voucherDate={voucherDate}
        onChange={setBillAllocationData}
        readOnly={rights.locked}
        fixedMethod={advanceTdsMeta ? 'Advance' : ''}
      />

      {/* 4. Section C: Narration */}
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
          placeholder="Enter remarks for cash payment (e.g. Being cash paid to vendor towards full and final settlement of invoice #)..."
          quickTemplates={[
            'Cash payment made to vendor towards bill settlement.',
            'Petty cash disbursement for office stationery & tea.',
            'Advance paid in cash to supplier against purchase order.',
            'Cash paid towards freight, loading & cartage charges.',
          ]}
        />
      </div>

      </fieldset>

      {/* 5. Section D: Footer Actions (Save, Delete, Clear, Print, Exit) */}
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
          {isBalanced ? (
            <span style={{ fontSize: '0.78rem', color: '#166534', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
              <CheckCircle2 size={14} /> Ready to Post (Balanced)
            </span>
          ) : totalDebit === 0 && totalCredit === 0 ? (
            <span style={{ fontSize: '0.78rem', color: '#64748b' }}>
              Awaiting ledger entries
            </span>
          ) : (
            <span style={{ fontSize: '0.78rem', color: '#dc2626', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
              <AlertCircle size={14} /> Entries unbalanced by ₹{difference.toFixed(2)}
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          {/* Delete Button */}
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
              title="Delete or cancel loaded voucher"
            >
              <Trash2 size={14} />
              <span>{loadedVoucherStatus === 'draft' ? 'Delete Draft' : 'Cancel Voucher'}</span>
            </button>
          )}

          {/* Clear Form */}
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
                date: voucherDate,
                referenceNumber: refNo,
                referenceDate: refDate,
                referenceType: reference,
                totalDebit,
                totalCredit,
                narration,
                cashAccount: currentCashLedger,
                entries: rows.map((r) => ({
                  type: r.type,
                  ledger: { name: r.accountHead, code: r.accountCode },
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
              background: canPostNow ? '#059669' : '#94a3b8',
              borderColor: canPostNow ? '#059669' : '#94a3b8',
              cursor: canPostNow ? 'pointer' : 'not-allowed',
              color: '#fff',
              borderRadius: '6px',
            }}
            title={!rights.canPost ? 'You do not have permission to post this voucher' : isBalanced ? 'Post Cash Payment voucher (F6)' : 'Debit and Credit must be balanced before posting'}
          >
            <Save size={14} />
            <span>{submitting ? 'Saving...' : 'Save & Post (F6)'}</span>
          </button>

          {/* Exit */}
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => navigate('/transaction/accounts-payable')}
            style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', padding: '0.45rem 0.75rem', fontSize: '0.82rem' }}
          >
            <LogOut size={14} />
            <span>Exit</span>
          </button>
        </div>
      </div>

      {/* =========================================================================
          MODAL 1: Search & View Saved Payment Vouchers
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
                <Wallet size={18} style={{ color: '#059669' }} />
                <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 600, color: '#0f172a' }}>
                  Search & View Cash Payment Vouchers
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
                  placeholder="Search by voucher #, reference #, party or narration (Enter searches all vouchers)"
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
                  Loading saved payment vouchers...
                </div>
              ) : existingVouchers.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '2.5rem', color: '#94a3b8', fontSize: '0.85rem' }}>
                  No saved payment vouchers found.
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
                          <td style={{ padding: '0.55rem 0.5rem', fontWeight: 600, color: '#047857' }}>
                            {v.voucherNumber}
                          </td>
                          <td style={{ padding: '0.55rem 0.5rem', color: '#64748b' }}>
                            {v.date ? new Date(v.date).toLocaleDateString('en-IN') : '-'}
                          </td>
                          <td style={{ padding: '0.55rem 0.5rem', color: '#334155' }}>
                            <div>{voucherPartyName(v) || '-'}</div>
                            <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                              {[v.voucherType?.name, v.referenceNumber && `Ref: ${v.referenceNumber}`].filter(Boolean).join(' · ')}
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
                                background: '#ecfdf5',
                                color: '#047857',
                                border: '1px solid #a7f3d0',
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
          MODAL 2: Searchable Ledger Selection Modal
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
                <Search size={16} style={{ color: '#059669' }} />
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
                      onMouseEnter={(e) => (e.currentTarget.style.background = '#ecfdf5')}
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
          MODAL 3: Printable Official Cash Payment Voucher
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
              maxWidth: '800px',
              maxHeight: '90vh',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
              overflow: 'hidden',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ padding: '0.75rem 1.25rem', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#f8fafc' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: 600, fontSize: '0.9rem', color: '#0f172a' }}>
                <Printer size={16} style={{ color: '#059669' }} />
                <span>Cash Payment Voucher Print Preview</span>
              </div>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => window.print()}
                  style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', padding: '0.4rem 0.85rem', fontSize: '0.82rem', background: '#059669', borderColor: '#059669' }}
                >
                  <Printer size={14} />
                  <span>Print Voucher</span>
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

            <div style={{ overflowY: 'auto', flex: 1, padding: '2rem', background: '#fff' }} id="printable-payment-area">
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
                      background: '#059669',
                      color: '#ffffff',
                      fontWeight: 700,
                      fontSize: '0.9rem',
                      letterSpacing: '0.05em',
                      borderRadius: '4px',
                    }}
                  >
                    CASH PAYMENT VOUCHER
                  </div>
                </div>

                {/* Metadata */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', fontSize: '0.83rem', borderBottom: '1px solid #cbd5e1', paddingBottom: '1rem', marginBottom: '1rem' }}>
                  <div>
                    <div><strong>Voucher No:</strong> {voucherToPrint.voucherNumber || '-'}</div>
                    <div style={{ marginTop: '0.25rem' }}><strong>Date:</strong> {voucherToPrint.date ? new Date(voucherToPrint.date).toLocaleDateString() : '-'}</div>
                    <div style={{ marginTop: '0.25rem' }}><strong>Reference:</strong> {voucherToPrint.referenceType || 'DIRECT CASH PAYMENT'}</div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div><strong>Paid From:</strong> {voucherToPrint.cashAccount?.name || currentCashLedger?.name || 'Cash in Hand'}</div>
                    {voucherToPrint.referenceNumber && (
                      <div style={{ marginTop: '0.25rem' }}><strong>Ref / Bill No:</strong> {voucherToPrint.referenceNumber}</div>
                    )}
                    {voucherToPrint.referenceDate && (
                      <div style={{ marginTop: '0.25rem' }}><strong>Ref Date:</strong> {new Date(voucherToPrint.referenceDate).toLocaleDateString()}</div>
                    )}
                  </div>
                </div>

                {/* Table */}
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem', marginBottom: '1.25rem' }}>
                  <thead>
                    <tr style={{ background: '#f1f5f9', borderTop: '1px solid #0f172a', borderBottom: '1px solid #0f172a' }}>
                      <th style={{ padding: '0.5rem', textAlign: 'left', width: '60px' }}>Type</th>
                      <th style={{ padding: '0.5rem', textAlign: 'left' }}>Particulars / Account Head</th>
                      <th style={{ padding: '0.5rem', textAlign: 'right', width: '120px' }}>Debit (₹)</th>
                      <th style={{ padding: '0.5rem', textAlign: 'right', width: '120px' }}>Credit (₹)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(voucherToPrint.entries || []).map((e, idx) => (
                      <tr key={idx} style={{ borderBottom: '1px solid #e2e8f0' }}>
                        <td style={{ padding: '0.5rem', fontWeight: 600 }}>{e.type}</td>
                        <td style={{ padding: '0.5rem' }}>{e.ledger?.name || 'Account Head'}</td>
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
                      <td colSpan={2} style={{ padding: '0.5rem', textAlign: 'right' }}>Total:</td>
                      <td style={{ padding: '0.5rem', textAlign: 'right', fontFamily: 'monospace' }}>
                        ₹{(voucherToPrint.totalDebit || 0).toFixed(2)}
                      </td>
                      <td style={{ padding: '0.5rem', textAlign: 'right', fontFamily: 'monospace' }}>
                        ₹{(voucherToPrint.totalCredit || 0).toFixed(2)}
                      </td>
                    </tr>
                  </tfoot>
                </table>

                {/* Amount in words */}
                <div style={{ background: '#f8fafc', padding: '0.65rem 0.85rem', borderRadius: '4px', fontSize: '0.82rem', marginBottom: '1rem', borderLeft: '3px solid #059669' }}>
                  <strong>Amount (in words): </strong>
                  <span style={{ fontStyle: 'italic' }}>
                    {numberToWords(voucherToPrint.totalDebit || 0)}
                  </span>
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
                    <div style={{ borderTop: '1px dashed #64748b', paddingTop: '0.35rem' }}>Paid By / Cashier</div>
                  </div>
                  <div>
                    <div style={{ borderTop: '1px dashed #64748b', paddingTop: '0.35rem' }}>Receiver's Signature</div>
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
      <AdvanceTdsCalculatorModal
        isOpen={isAdvanceTdsOpen}
        onClose={() => setIsAdvanceTdsOpen(false)}
        companyId={selectedCompany?._id}
        partyId={selectedParty?._id || null}
        initialDate={voucherDate}
        initialBankLedgerId={selectedCashLedgerId}
        paymentMode="Cash"
        branchId={effectiveBranchId}
        onTransactionSuccess={() => {
          fetchNextNumber?.();
        }}
        onApply={(applied) => {
          setReference('ADVANCE TO SUPPLIER');
          if (applied.date) setVoucherDate(applied.date);
          setDocValue(String(applied.grossAmount || ''));
          setAdvanceTdsMeta(applied);

          const vendorObj = ledgers.find((l) => l._id === applied.vendorLedgerId);
          const cashObj = ledgers.find((l) => l._id === selectedCashLedgerId);
          const tdsObj = ledgers.find((l) => l._id === applied.tdsPayableLedgerId);

          const nextRows = [
            {
              id: 1,
              type: 'Dr',
              ledgerId: applied.vendorLedgerId || partyRow?.ledgerId || '',
              accountCode: vendorObj?.code || partyRow?.accountCode || '',
              accountHead: vendorObj?.name || partyRow?.accountHead || '',
              debit: String(applied.grossAmount || 0),
              credit: '',
            },
            {
              id: 2,
              type: 'Cr',
              ledgerId: selectedCashLedgerId || '',
              accountCode: cashObj?.code || '',
              accountHead: cashObj?.name || '',
              debit: '',
              credit: String(applied.netDisbursedAmount || 0),
            },
          ];

          if (applied.tdsAmount > 0 && applied.tdsPayableLedgerId) {
            nextRows.push({
              id: 3,
              type: 'Cr',
              ledgerId: applied.tdsPayableLedgerId,
              accountCode: tdsObj?.code || '',
              accountHead: tdsObj?.name || 'TDS Payable A/c',
              debit: '',
              credit: String(applied.tdsAmount),
            });
          }

          setRows(nextRows);
          if (!narration) {
            setNarration(
              `Cash advance payment u/s ${applied.tdsSection} (${applied.calculationMode}, Gross ₹${applied.grossAmount}, TDS ₹${applied.tdsAmount}, Net ₹${applied.netDisbursedAmount})`
            );
          }
        }}
      />
    </div>
  );
}
