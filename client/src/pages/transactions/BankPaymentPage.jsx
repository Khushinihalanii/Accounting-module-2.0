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
  getVoucher,
} from '../../api/vouchers.js';
import { listVoucherTypes } from '../../api/voucherTypes.js';
import { listLedgers } from '../../api/ledgers.js';
import NarrationField from '../../components/common/NarrationField.jsx';
import BillAllocationSection from '../../components/common/BillAllocationSection.jsx';
import AdvanceTdsCalculatorModal from '../../components/accounting/AdvanceTdsCalculatorModal.jsx';
import { formatCurrency, formatINR, DEFAULT_CURRENCY_SYMBOL } from '../../utils/currency.js';
import { useSyncNotification } from '../../context/NotificationContext.jsx';
import { notify } from '../../utils/notificationStore.js';
import {
  Landmark,
  CreditCard,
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
  FileCheck,
  UserCheck,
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

const BANK_PAYMENT_REFERENCES = [
  'DIRECT BANK PAYMENT',
  'CREDIT NOTE FOR DEBTOR',
  'VENDOR BILL SETTLEMENT',
  'ADVANCE TO SUPPLIER',
  'STATUTORY & TAX PAYMENT',
  'SALARY & WAGES DISBURSEMENT',
  'UTILITY & OPERATING EXPENSES',
  'LOAN / EMI REPAYMENT',
  'SECURITY DEPOSIT / REFUND',
  'OTHER BANK PAYMENT',
];

export default function BankPaymentPage() {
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
  const [selectedBankLedgerId, setSelectedBankLedgerId] = useState('');
  const [voucherTypeId, setVoucherTypeId] = useState('');
  const [voucherNumber, setVoucherNumber] = useState('');
  const [isManualNumberOverride, setIsManualNumberOverride] = useState(false);
  const [instrumentNo, setInstrumentNo] = useState('');
  const [payFavour, setPayFavour] = useState('');
  const [voucherDate, setVoucherDate] = useState(todayInput);
  const [refDate, setRefDate] = useState(todayInput);
  const [reference, setReference] = useState('DIRECT BANK PAYMENT');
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

  // Accounting Rows: In Bank Payment, Row 1 is typically Dr (Vendor/Expense) and Row 2 is Cr (Bank Account)
  const [rows, setRows] = useState([
    { id: 1, type: 'Dr', ledgerId: '', accountCode: '', accountHead: '', debit: '', credit: '' },
    { id: 2, type: 'Cr', ledgerId: '', accountCode: '', accountHead: '', debit: '', credit: '' },
  ]);

  // Primary vendor / payee party identification (Debit row in Bank Payment)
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

  // Filter bank ledgers from Chart of Accounts
  const bankLedgers = useMemo(() => {
    const banks = ledgers.filter((l) => {
      const gName = (l.group?.name || l.groupName || '').toLowerCase();
      const lName = (l.name || '').toLowerCase();
      const aType = (l.accountType || '').toLowerCase();
      return (
        aType === 'bank' ||
        gName.includes('bank') ||
        lName.includes('bank') ||
        lName.includes('hdfc') ||
        lName.includes('sbi') ||
        lName.includes('icici') ||
        lName.includes('axis') ||
        lName.includes('pnb') ||
        lName.includes('bob') ||
        Boolean(l.bankAccountNumber)
      );
    });

    return banks.length > 0 ? banks : ledgers;
  }, [ledgers]);

  // Selected bank ledger object
  const currentBankLedger = useMemo(() => {
    return ledgers.find((l) => l._id === selectedBankLedgerId) || null;
  }, [ledgers, selectedBankLedgerId]);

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

      // Prefer Bank Payment voucher type, or generic Payment, or fallback to first
      const defaultVt =
        vTypes.find((vt) => vt.name?.toLowerCase().includes('bank payment')) ||
        vTypes.find((vt) => vt.category === 'Payment') ||
        vTypes[0];

      if (defaultVt && !voucherTypeId) {
        setVoucherTypeId(defaultVt._id);
      }

      const rawLedg = ledgRes?.data !== undefined ? ledgRes.data : ledgRes;
      const ledgerList = Array.isArray(rawLedg) ? rawLedg : rawLedg?.ledgers || [];
      setLedgers(ledgerList);

      // Auto-select first bank ledger if available and none selected
      const firstBank = ledgerList.find((l) => {
        const gName = (l.group?.name || l.groupName || '').toLowerCase();
        const lName = (l.name || '').toLowerCase();
        return (
          l.accountType === 'bank' ||
          gName.includes('bank') ||
          lName.includes('bank') ||
          Boolean(l.bankAccountNumber)
        );
      });

      if (firstBank && !selectedBankLedgerId) {
        setSelectedBankLedgerId(firstBank._id);
        // Pre-populate Row 2 (Credit) with Bank Account
        setRows((prev) => [
          prev[0] || { id: 1, type: 'Dr', ledgerId: '', accountCode: '', accountHead: '', debit: '', credit: '' },
          {
            ...(prev[1] || { id: 2, type: 'Cr', debit: '', credit: '' }),
            type: 'Cr',
            ledgerId: firstBank._id,
            accountCode: firstBank.code || '',
            accountHead: firstBank.name || '',
          },
        ]);
      }
    } catch (err) {
      console.error('Failed to load masters for Bank Payment:', err);
      setMessage({ type: 'error', text: err.message || 'Failed to load initial masters' });
    } finally {
      setLoadingInit(false);
    }
  }, [selectedCompany, voucherTypeId, selectedBankLedgerId]);

  useEffect(() => {
    loadMasters();
  }, [loadMasters]);

  // Synchronize Row 2 (Credit) whenever Bank Ledger is selected from the General Info Voucher dropdown
  const handleBankLedgerChange = (e) => {
    const bankId = e.target.value;
    setSelectedBankLedgerId(bankId);

    const bankObj = ledgers.find((l) => l._id === bankId);
    if (!bankObj) return;

    setRows((prev) => {
      const updated = [...prev];
      // If row 2 exists and is Cr, update it with selected bank
      if (updated.length >= 2 && updated[1].type === 'Cr') {
        updated[1] = {
          ...updated[1],
          ledgerId: bankObj._id,
          accountCode: bankObj.code || '',
          accountHead: bankObj.name || '',
        };
      } else {
        // Find first Cr row or add one
        const crIdx = updated.findIndex((r) => r.type === 'Cr');
        if (crIdx !== -1) {
          updated[crIdx] = {
            ...updated[crIdx],
            ledgerId: bankObj._id,
            accountCode: bankObj.code || '',
            accountHead: bankObj.name || '',
          };
        }
      }
      return updated;
    });
  };

  // Fetch Next Voucher Number when voucher type, branch, or date changes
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

  // Sync Doc Value with Row 1 Debit and Row 2 Credit if user types doc value first
  const handleDocValueChange = (val) => {
    setDocValue(val);
    if (val && !isNaN(val) && parseFloat(val) > 0) {
      setRows((prev) => {
        if (prev.length >= 2) {
          const updated = [...prev];
          // Auto-fill row 1 Dr and row 2 Cr if currently empty
          if (!updated[0].debit && !updated[0].credit) {
            updated[0] = { ...updated[0], debit: val, credit: '' };
          }
          if (!updated[1].debit && !updated[1].credit) {
            updated[1] = { ...updated[1], credit: val, debit: '' };
          }
          return updated;
        }
        return prev;
      });
    }
  };

  // Grid Row Management
  const addRow = () => {
    setRows((prev) => {
      const balancing = getBalancingRowDefaults(prev);
      return [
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
      ];
    });
  };

  const removeRow = (index) => {
    if (rows.length <= 2) {
      setMessage({ type: 'error', text: 'At least two ledger rows are required for double-entry accounting.' });
      return;
    }
    setRows((prev) => prev.filter((_, i) => i !== index));
  };

  const blankRows = () => [
    { id: 1, type: 'Dr', ledgerId: '', accountCode: '', accountHead: '', debit: '', credit: '' },
    {
      id: 2,
      type: 'Cr',
      ledgerId: currentBankLedger?._id || '',
      accountCode: currentBankLedger?.code || '',
      accountHead: currentBankLedger?.name || '',
      debit: '',
      credit: '',
    },
  ];

  const clearGrid = () => {
    setRows(blankRows());
    setDocValue('');
    setFormKey((key) => key + 1);
    setMessage(null);
  };

  const handleRowTypeChange = (index, newType) => {
    setRows((prev) => {
      const updated = [...prev];
      const r = updated[index];
      let newDebit = '';
      let newCredit = '';

      if (newType === 'Dr') {
        newDebit = r.credit || r.debit || '';
        newCredit = '';
      } else {
        newCredit = r.debit || r.credit || '';
        newDebit = '';
      }

      updated[index] = { ...r, type: newType, debit: newDebit, credit: newCredit, isManual: true, isAutoBalanced: false };
      return updated;
    });
  };

  const handleRowAmountChange = (index, field, val) => {
    setRows((prev) => applySmartAutoBalance(prev, index, field, val));
  };

  // Sync Ledger Code when Account Head is selected or vice-versa
  const handleSelectLedgerForRow = (index, ledger) => {
    setRows((prev) => {
      const updated = [...prev];
      updated[index] = {
        ...updated[index],
        ledgerId: ledger._id,
        accountCode: ledger.code || '',
        accountHead: ledger.name || '',
      };
      return updated;
    });
    setLedgerModalRowIndex(null);
    setLedgerSearchTerm('');
  };

  const handleAccountCodeInput = (index, codeVal) => {
    const trimmed = codeVal.trim();
    setRows((prev) => {
      const updated = [...prev];
      const matched = ledgers.find((l) => (l.code || '').toLowerCase() === trimmed.toLowerCase());
      updated[index] = {
        ...updated[index],
        accountCode: codeVal,
        accountHead: matched ? matched.name : updated[index].accountHead,
        ledgerId: matched ? matched._id : updated[index].ledgerId,
      };
      return updated;
    });
  };

  // Compute Totals & Differences
  const totals = useMemo(() => calculateVoucherTotals(rows), [rows]);

  // Load Existing Vouchers into View Modal
  const loadPageVouchers = async (search) => {
    if (!selectedCompany?._id) return;
    try {
      setLoadingExisting(true);
      setExistingVouchers(
        await listPageVouchers(selectedCompany._id, voucherTypes, { category: 'Payment', account: 'bank', search })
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

  // Load specific voucher into form
  const handleLoadVoucher = async (vId) => {
    if (!vId) return;
    try {
      setLoadingInit(true);
      const activeCompId = selectedCompany?._id || localStorage.getItem('fids_active_company_id');
      const res = await getVoucher(activeCompId, vId);
      const v = res?.voucher || res?.data?.voucher || res?.data || res;
      if (!v || !v._id) throw new Error('Voucher data not found');

      setLoadedVoucherId(v._id);
      setLoadedVoucherStatus(v.status);
      setLoadedVoucherLabel(describeVoucher(v));
      setLoadedAllocation({ allocationMethod: v.allocationMethod, billAllocations: v.billAllocations || [] });
      setIsManualNumberOverride(false);
      setFormKey((key) => key + 1);
      setVoucherNumber(v.voucherNumber || '');
      setVoucherTypeId(v.voucherType?._id || v.voucherType || voucherTypeId);
      setVoucherDate(v.date ? new Date(v.date).toISOString().split('T')[0] : '');
      setRefDate(v.referenceDate ? new Date(v.referenceDate).toISOString().split('T')[0] : '');
      setReference(v.referenceType || 'DIRECT BANK PAYMENT');
      setInstrumentNo(v.instrumentNumber || '');
      setPayFavour(v.payFavour || '');
      setDocValue(v.docValue ? String(v.docValue) : (v.totalDebit ? String(v.totalDebit) : ''));
      setNarration(v.narration || '');
      if (v.branch) {
        setBranchId(v.branch?._id || v.branch || '');
      }

      if (v.bankAccount) {
        setSelectedBankLedgerId(v.bankAccount?._id || v.bankAccount);
      }

      if (Array.isArray(v.entries) && v.entries.length > 0) {
        setRows(
          v.entries.map((entry, idx) => ({
            id: entry._id || idx + 1,
            type: entry.type || (entry.debit > 0 ? 'Dr' : 'Cr'),
            ledgerId: entry.ledger?._id || entry.ledger || '',
            accountCode: entry.ledger?.code || '',
            accountHead: entry.ledger?.name || '',
            debit: entry.type === 'Dr' ? String(entry.amount || entry.debit || '') : '',
            credit: entry.type === 'Cr' ? String(entry.amount || entry.credit || '') : '',
          }))
        );
      }

      setViewModalOpen(false);
      setMessage({ type: 'success', text: `Loaded Voucher #${v.voucherNumber} successfully.` });
    } catch (err) {
      console.error('Failed to load voucher:', err);
      setMessage({ type: 'error', text: err.message || 'Failed to load voucher details.' });
    } finally {
      setLoadingInit(false);
    }
  };

  // Reset form to blank / new voucher
  const resetForm = () => {
    if (loadedVoucherId) setVoucherTypeId('');
    setLoadedVoucherId(null);
    setLoadedVoucherStatus(null);
    setLoadedVoucherLabel('');
    setLoadedAllocation(null);
    setBillAllocationData(null);
    setIsManualNumberOverride(false);
    setBranchId('');
    setAdvanceTdsMeta(null);
    setInstrumentNo('');
    setPayFavour('');
    setReference('DIRECT BANK PAYMENT');
    setDocValue('');
    setNarration('');
    setVoucherDate(todayInput());
    setRefDate(todayInput());
    setRows(blankRows());
    setFormKey((key) => key + 1);
    renewIdempotencyKey();
    fetchVoucherNumber();
  };

  const handleResetForm = () => {
    resetForm();
    setMessage(null);
  };

  // Validate & Save Voucher (Draft or Posted)
  const handleSave = (isDraft = false) => runLocked(async () => {
    const activeCompId = selectedCompany?._id || localStorage.getItem('fids_active_company_id');
    if (!activeCompId) {
      setMessage({ type: 'error', text: 'No active company selected. Please select a company.' });
      return;
    }
    const blocked = saveBlockReason({ rights, post: !isDraft, needsBranch, rows, allocation: billAllocationData });
    if (blocked) {
      setMessage({ type: 'error', text: blocked });
      return;
    }
    if (!voucherTypeId) {
      setMessage({ type: 'error', text: 'Voucher Type is required. Please select or configure a voucher type.' });
      return;
    }
    if (!voucherDate) {
      setMessage({ type: 'error', text: 'Voucher Date is required.' });
      return;
    }
    if (!selectedBankLedgerId) {
      setMessage({ type: 'error', text: 'Bank Account is required in General Info Voucher dropdown.' });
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
      const amountVal = r.type === 'Dr' ? parseAmount(r.debit) : parseAmount(r.credit);
      if (isNaN(amountVal) || amountVal <= 0) {
        setMessage({ type: 'error', text: `Row ${i + 1}: Please enter a valid positive ${r.type === 'Dr' ? 'Debit' : 'Credit'} amount.` });
        return;
      }
      processedEntries.push({
        ledger: typeof r.ledgerId === 'object' && r.ledgerId?._id ? r.ledgerId._id : r.ledgerId,
        type: r.type,
        amount: Math.round(amountVal * 100) / 100,
      });
    }

    if (processedEntries.length < 2) {
      setMessage({ type: 'error', text: 'At least two valid ledger rows are required for double-entry bookkeeping.' });
      return;
    }

    // Validate Dr = Cr for posted vouchers
    if (!isDraft && !totals.isBalanced) {
      setMessage({
        type: 'error',
        text: `Debit and Credit are unbalanced by ₹${Math.abs(totals.difference).toFixed(2)}. Total Dr must equal Total Cr before posting.`,
      });
      return;
    }

    try {
      setSubmitting(true);
      setMessage(null);

      // Party: in payment, typically the party/vendor is the Dr entry
      const debitEntry = rows.find((r) => r.type === 'Dr');
      const partyLedgerId = debitEntry?.ledgerId
        ? (typeof debitEntry.ledgerId === 'object' ? debitEntry.ledgerId._id : debitEntry.ledgerId)
        : null;

      const bankAccId = typeof selectedBankLedgerId === 'object'
        ? selectedBankLedgerId._id
        : selectedBankLedgerId;

      const payload = {
        company: activeCompId,
        companyId: activeCompId,
        voucherType: voucherTypeId,
        voucherTypeId,
        voucherNumber: voucherNumber.trim(),
        isManualNumberOverride: Boolean(isManualNumberOverride),
        date: voucherDate,
        branch: effectiveBranchId || null,
        branchId: effectiveBranchId || null,
        referenceDate: refDate || undefined,
        referenceType: reference,
        docValue: docValue ? parseFloat(docValue) : totals.totalDebit,
        instrumentNumber: instrumentNo.trim(),
        payFavour: payFavour.trim(),
        bankAccount: bankAccId || null,
        party: partyLedgerId || null,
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
              grossAdvanceAmount: advanceTdsMeta.grossAmount || totals.totalDebit,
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
        entries: processedEntries,
        narration: narration.trim(),
      };

      let result;
      const isValidLoadedId = loadedVoucherId &&
        loadedVoucherId !== 'undefined' &&
        loadedVoucherId !== 'null' &&
        typeof loadedVoucherId === 'string' &&
        loadedVoucherId.length === 24;

      if (isValidLoadedId) {
        result = await updateVoucher(activeCompId, loadedVoucherId, payload);
      } else {
        result = await createVoucher(activeCompId, { ...payload, idempotencyKey: idempotencyKeyRef.current });
      }

      const savedVoucher = result?.voucher || result?.data?.voucher || result?.data || result;
      const savedNum = savedVoucher?.voucherNumber || voucherNumber;
      const warnings = saveWarnings(result);
      if (warnings) notify.warning(warnings, { duration: 12000 });

      setMessage({
        type: 'success',
        text: `Bank Payment Voucher #${savedNum} has been successfully ${isDraft ? 'saved as Draft' : 'posted'}.`,
      });

      // Prepare print object
      setVoucherToPrint({
        ...payload,
        _id: savedVoucher?._id || loadedVoucherId,
        voucherNumber: savedNum,
        totalDebit: totals.totalDebit,
        totalCredit: totals.totalCredit,
        bankName: currentBankLedger?.name || 'Bank Account',
        companyName: selectedCompany.name,
        branchName,
        date: voucherDate,
        narration: narration.trim(),
        payFavour: payFavour.trim(),
        instrumentNo: instrumentNo.trim(),
        entries: rows.map((r) => ({
          type: r.type,
          accountCode: r.accountCode,
          accountHead: r.accountHead,
          debit: r.debit,
          credit: r.credit,
        })),
      });

      resetForm();
    } catch (err) {
      console.error('Failed to save Bank Payment voucher:', err);
      setMessage({ type: 'error', text: err.message || 'Failed to save voucher. Please check inputs and retry.' });
    } finally {
      setSubmitting(false);
    }
  });

  // Delete / Cancel Voucher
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
      if (ledgerModalRowIndex !== null) setLedgerModalRowIndex(null);
    },
    modalOpen: viewModalOpen || printModalOpen || ledgerModalRowIndex !== null || isAdvanceTdsOpen,
  });
  const canPostNow = totals.isBalanced && rights.canPost;

  // Trigger Print preview
  const handleOpenPrintPreview = () => {
    if (!totals.totalDebit || totals.totalDebit <= 0) {
      setMessage({ type: 'error', text: 'Please enter valid voucher amounts before generating print preview.' });
      return;
    }

    setVoucherToPrint({
      voucherNumber: voucherNumber || 'DRAFT-BP',
      date: voucherDate,
      referenceDate: refDate,
      referenceType: reference,
      instrumentNo: instrumentNo || 'N/A',
      payFavour: payFavour || 'N/A',
      docValue: docValue || totals.totalDebit,
      totalDebit: totals.totalDebit,
      totalCredit: totals.totalCredit,
      bankName: currentBankLedger?.name || 'Bank Account',
      companyName: selectedCompany?.name || 'Enterprise Company',
      branchName,
      narration: narration || '',
      entries: rows.map((r) => ({
        type: r.type,
        accountCode: r.accountCode,
        accountHead: r.accountHead,
        debit: r.debit,
        credit: r.credit,
      })),
    });
    setPrintModalOpen(true);
  };

  // Filtered ledgers for Ledger Search Modal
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
              backgroundColor: '#0284c7',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#ffffff',
              boxShadow: '0 2px 4px rgba(2, 132, 199, 0.25)',
            }}
          >
            <Landmark size={22} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <h1 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 700, color: '#0f172a' }}>
                Bank Payment Voucher
              </h1>
              <span
                style={{
                  fontSize: '0.72rem',
                  fontWeight: 600,
                  backgroundColor: '#e0f2fe',
                  color: '#0369a1',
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
              Double-Entry Bank Disbursement Voucher with Instrument Tracking
            </p>
          </div>
        </div>

        {/* Company & Financial Year context pills */}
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
            <Building2 size={14} color="#0284c7" />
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
            <GitBranch size={14} color="#0284c7" />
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
            className="btn btn-primary"
            onClick={() => setIsAdvanceTdsOpen(true)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.35rem',
              padding: '0.35rem 0.75rem',
              fontSize: '0.8rem',
              backgroundColor: '#4f46e5',
              borderColor: '#4f46e5',
            }}
          >
            <Calculator size={14} />
            <span>TDS Advance Payment</span>
          </button>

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

      {/* Status / Feedback message banner */}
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
              color: '#0284c7',
              marginBottom: '1rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem',
            }}
          >
            <CreditCard size={15} />
            <span>General Information</span>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: '1rem 1.25rem',
            }}
          >
            {/* 1. Voucher Dropdown (Connected to Bank Ledgers) */}
            <div>
              <label className="form-label required" style={{ fontSize: '0.8rem', fontWeight: 600, color: '#475569' }}>
                Voucher (Bank Account)
              </label>
              <select
                className="form-input"
                style={{ fontSize: '0.83rem', fontWeight: 600, backgroundColor: '#f0fdf4', borderColor: '#86efac' }}
                value={selectedBankLedgerId}
                onChange={handleBankLedgerChange}
                disabled={Boolean(loadedVoucherId && loadedVoucherStatus === 'posted')}
              >
                <option value="">-- Select Bank Ledger --</option>
                {bankLedgers.map((l) => (
                  <option key={l._id} value={l._id}>
                    {l.name} {l.code ? `(${l.code})` : ''} {l.bankAccountNumber ? `[AC: ${l.bankAccountNumber}]` : ''}
                  </option>
                ))}
              </select>
            </div>

            {/* 2. Voucher No. with View Button */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <label className="form-label required" style={{ fontSize: '0.8rem', fontWeight: 600, color: '#475569', marginBottom: 0 }}>
                  Voucher No.
                </label>
                {!loadedVoucherId && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!isManualNumberOverride) {
                        setIsManualNumberOverride(true);
                      } else {
                        setIsManualNumberOverride(false);
                        fetchVoucherNumber();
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
              <div style={{ display: 'flex', gap: '0.35rem', marginTop: '0.2rem' }}>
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
                  title="Search & View Previously Saved Bank Payments"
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
                  <Eye size={14} color="#0284c7" />
                  <span>View</span>
                </button>
              </div>
            </div>

            {/* 3. Instrument No. (Cheque / Transaction / NEFT / RTGS) */}
            <div>
              <label className="form-label" style={{ fontSize: '0.8rem', fontWeight: 600, color: '#475569' }}>
                Instrument No. (Cheque/NEFT/RTGS)
              </label>
              <div style={{ position: 'relative' }}>
                <input
                  type="text"
                  className="form-input"
                  style={{ fontSize: '0.83rem', paddingLeft: '2rem' }}
                  value={instrumentNo}
                  onChange={(e) => setInstrumentNo(e.target.value)}
                  placeholder="e.g. CHQ-498210 / UTR998471"
                />
                <Hash
                  size={14}
                  color="#94a3b8"
                  style={{ position: 'absolute', left: '0.65rem', top: '50%', transform: 'translateY(-50%)' }}
                />
              </div>
            </div>

            {/* 4. Pay Favour (Payee / Beneficiary Name) */}
            <div>
              <label className="form-label" style={{ fontSize: '0.8rem', fontWeight: 600, color: '#475569' }}>
                Pay Favour (Beneficiary Name)
              </label>
              <div style={{ position: 'relative' }}>
                <input
                  type="text"
                  className="form-input"
                  style={{ fontSize: '0.83rem', paddingLeft: '2rem' }}
                  value={payFavour}
                  onChange={(e) => setPayFavour(e.target.value)}
                  placeholder="e.g. M/s Shanti Enterprises Pvt Ltd"
                />
                <UserCheck
                  size={14}
                  color="#94a3b8"
                  style={{ position: 'absolute', left: '0.65rem', top: '50%', transform: 'translateY(-50%)' }}
                />
              </div>
            </div>

            {/* 5. Voucher Date */}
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

            {/* 6. Ref Date */}
            <div>
              <label className="form-label" style={{ fontSize: '0.8rem', fontWeight: 600, color: '#475569' }}>
                Ref Date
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

            {/* 7. Reference Dropdown */}
            <div>
              <label className="form-label" style={{ fontSize: '0.8rem', fontWeight: 600, color: '#475569' }}>
                Reference
              </label>
              <select
                className="form-input"
                style={{ fontSize: '0.83rem' }}
                value={reference}
                onChange={(e) => setReference(e.target.value)}
              >
                {BANK_PAYMENT_REFERENCES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            {/* 8. Doc. Value */}
            <div>
              <label className="form-label" style={{ fontSize: '0.8rem', fontWeight: 600, color: '#475569' }}>
                Doc. Value (₹)
              </label>
              <div style={{ position: 'relative' }}>
                <AmountInput
                  className="form-input"
                  style={{ fontSize: '0.83rem', paddingLeft: '2rem', fontWeight: 600 }}
                  value={docValue}
                  onChange={handleDocValueChange}
                  placeholder="0.00"
                />
                <span
                  style={{
                    position: 'absolute',
                    left: '0.65rem',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    fontSize: '0.85rem',
                    fontWeight: 600,
                    color: '#64748b',
                  }}
                >
                  ₹
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* SECTION B: Account Info Grid (Double-Entry Table) */}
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
                color: '#0284c7',
                display: 'flex',
                alignItems: 'center',
                gap: '0.45rem',
              }}
            >
              <Layers size={15} />
              <span>Account Information (Double-Entry Ledger Grid)</span>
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
                  color: '#0369a1',
                  borderColor: '#bae6fd',
                  backgroundColor: '#f0f9ff',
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
                <span>Clear Entries</span>
              </button>
            </div>
          </div>

          {/* Table Container */}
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
                  <th style={{ padding: '0.65rem 0.75rem', width: '80px', textAlign: 'center' }}>#</th>
                  <th style={{ padding: '0.65rem 0.75rem', width: '115px' }}>Type</th>
                  <th style={{ padding: '0.65rem 0.75rem', width: '150px' }}>Account Code</th>
                  <th style={{ padding: '0.65rem 0.75rem', minWidth: '260px' }}>Account Head</th>
                  <th style={{ padding: '0.65rem 0.75rem', width: '160px', textAlign: 'right' }}>Debit (₹)</th>
                  <th style={{ padding: '0.65rem 0.75rem', width: '160px', textAlign: 'right' }}>Credit (₹)</th>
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

                      {/* Account Head with Search Modal Trigger */}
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
                            <Search size={13} color="#0284c7" />
                          </button>
                        </div>
                      </td>

                      {/* Debit Column */}
                      <td style={{ padding: '0.5rem 0.75rem', textAlign: 'right' }}>
                        <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                          <AmountInput
                            className="form-input"
                            style={{
                              padding: '0.35rem 0.5rem',
                              fontSize: '0.82rem',
                              textAlign: 'right',
                              fontWeight: 600,
                              backgroundColor: row.type === 'Dr' ? '#ffffff' : '#f8fafc',
                              color: row.type === 'Dr' ? '#0f172a' : '#94a3b8',
                              width: '100%',
                            }}
                            disabled={row.type === 'Cr'}
                            value={row.debit}
                            onChange={(amount) => handleRowAmountChange(index, 'debit', amount)}
                            placeholder="0.00"
                          />
                        </div>
                      </td>

                      {/* Credit Column */}
                      <td style={{ padding: '0.5rem 0.75rem', textAlign: 'right' }}>
                        <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                          <AmountInput
                            className="form-input"
                            style={{
                              padding: '0.35rem 0.5rem',
                              fontSize: '0.82rem',
                              textAlign: 'right',
                              fontWeight: 600,
                              backgroundColor: row.type === 'Cr' ? '#ffffff' : '#f8fafc',
                              color: row.type === 'Cr' ? '#0f172a' : '#94a3b8',
                              width: '100%',
                            }}
                            disabled={row.type === 'Dr'}
                            value={row.credit}
                            onChange={(amount) => handleRowAmountChange(index, 'credit', amount)}
                            placeholder="0.00"
                          />
                        </div>
                      </td>

                      {/* Action */}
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

              {/* Totals & Balance Summary Row */}
              <tfoot>
                <tr style={{ backgroundColor: '#f8fafc', borderTop: '2px solid #cbd5e1', fontWeight: 700 }}>
                  <td colSpan={4} style={{ padding: '0.75rem', textAlign: 'right', color: '#334155' }}>
                    Total:
                  </td>
                  <td style={{ padding: '0.75rem', textAlign: 'right', color: '#0f172a', fontSize: '0.9rem' }}>
                    ₹{totals.totalDebit.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </td>
                  <td style={{ padding: '0.75rem', textAlign: 'right', color: '#0f172a', fontSize: '0.9rem' }}>
                    ₹{totals.totalCredit.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </td>
                  <td></td>
                </tr>

                {/* Balance validation indicator */}
                <tr style={{ backgroundColor: totals.isBalanced ? '#f0fdf4' : totals.totalDebit === 0 && totals.totalCredit === 0 ? '#f8fafc' : '#fef2f2' }}>
                  <td colSpan={7} style={{ padding: '0.5rem 1rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.8rem' }}>
                        {totals.isBalanced ? (
                          <>
                            <CheckCircle2 size={16} color="#16a34a" />
                            <span style={{ color: '#15803d', fontWeight: 600 }}>
                              Balanced: Total Debit equals Total Credit (₹{totals.totalDebit.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})
                            </span>
                          </>
                        ) : totals.totalDebit === 0 && totals.totalCredit === 0 ? (
                          <span style={{ color: '#64748b', fontStyle: 'italic' }}>
                            Enter Debit and Credit amounts in the ledger rows above
                          </span>
                        ) : (
                          <>
                            <AlertCircle size={16} color="#dc2626" />
                            <span style={{ color: '#b91c1c', fontWeight: 600 }}>
                              Unbalanced: Difference of ₹{totals.difference.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} between Debit and Credit.
                            </span>
                          </>
                        )}
                      </div>

                      {(totals.totalDebit > 0 || totals.totalCredit > 0) && (
                        <div style={{ fontSize: '0.78rem', color: '#475569', fontStyle: 'italic' }}>
                          Amount in Words: {numberToWords(totals.isBalanced ? totals.totalDebit : totals.totalDebit > 0 ? totals.totalDebit : totals.totalCredit)}
                        </div>
                      )}
                    </div>
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        {/* Bill Allocation & Advance Settlement Section */}
        <div style={{ padding: '0 1.25rem 1.25rem', backgroundColor: '#ffffff' }}>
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
        </div>

        {/* SECTION C: Narration & Quick Remarks */}
        <div style={{ padding: '1.25rem', borderTop: '1px solid #f1f5f9', backgroundColor: '#fcfcfd' }}>
          <NarrationField
            value={narration}
            onChange={(val) => setNarration(val)}
            placeholder="Enter payment narration (e.g. Paid to vendor towards inv #INV-8831 via HDFC net banking)..."
            quickTemplates={[
              'Payment made via NEFT/RTGS towards vendor bill settlement.',
              'Cheque issued towards supplier advance payment.',
              'Direct bank transfer for operational expenses.',
              'Statutory GST / TDS payment transferred via corporate banking.',
            ]}
          />
        </div>

        </fieldset>

        {/* SECTION D: Footer Action Bar */}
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

            {/* Delete / Cancel Button (only active if an existing voucher is loaded) */}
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
                backgroundColor: canPostNow ? '#0284c7' : '#94a3b8',
                borderColor: canPostNow ? '#0284c7' : '#94a3b8',
                cursor: canPostNow ? 'pointer' : 'not-allowed',
                boxShadow: canPostNow ? '0 2px 4px rgba(2, 132, 199, 0.25)' : 'none',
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

      {/* MODAL 1: Search / View Existing Vouchers */}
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
            {/* Modal Header */}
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
                <Eye size={18} color="#0284c7" />
                <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: '#0f172a' }}>
                  Select Saved Bank Payment Voucher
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

            {/* Search Input */}
            <div style={{ padding: '0.85rem 1.25rem', borderBottom: '1px solid #f1f5f9', backgroundColor: '#f8fafc' }}>
              <div style={{ position: 'relative' }}>
                <input
                  type="text"
                  className="form-input"
                  style={{ paddingLeft: '2.2rem', fontSize: '0.85rem' }}
                  placeholder="Voucher number, party, instrument no, narration or payee (Enter searches all vouchers)"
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

            {/* Voucher List Table */}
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
                          className="hover:bg-slate-50"
                        >
                          <td style={{ padding: '0.5rem 0.75rem', fontWeight: 600, color: '#0284c7' }}>
                            {v.voucherNumber}
                          </td>
                          <td style={{ padding: '0.5rem 0.75rem' }}>
                            {v.date ? new Date(v.date).toLocaleDateString('en-IN') : '-'}
                          </td>
                          <td style={{ padding: '0.5rem 0.75rem' }}>
                            <div>{voucherPartyName(v) || '-'}</div>
                            <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                              {[v.voucherType?.name, v.instrumentNumber && `Inst: ${v.instrumentNumber}`].filter(Boolean).join(' · ')}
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

            {/* Modal Footer */}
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
                <Search size={18} color="#0284c7" />
                <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: '#0f172a' }}>
                  Select Ledger for Row #{ledgerModalRowIndex + 1}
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
                      onClick={() => handleSelectLedgerForRow(ledgerModalRowIndex, l)}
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
                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#f0f9ff')}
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

      {/* MODAL 3: Printable Bank Payment Voucher Preview */}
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
            {/* Modal Header Controls */}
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
                <Printer size={16} color="#0284c7" />
                <span>Bank Payment Voucher Printable Slip</span>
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
                    backgroundColor: '#0284c7',
                    borderColor: '#0284c7',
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

            {/* Printable Document Sheet */}
            <div
              style={{
                padding: '2rem',
                overflowY: 'auto',
                backgroundColor: '#ffffff',
                fontFamily: 'serif',
                color: '#000000',
              }}
            >
              {/* Header */}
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
                  BANK PAYMENT VOUCHER
                </div>
              </div>

              {/* Meta Grid */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', fontSize: '0.85rem', marginBottom: '1rem' }}>
                <div><strong>Voucher No:</strong> {voucherToPrint.voucherNumber}</div>
                <div><strong>Date:</strong> {voucherToPrint.date}</div>
                <div><strong>Bank Account:</strong> {voucherToPrint.bankName}</div>
                <div><strong>Instrument No:</strong> {voucherToPrint.instrumentNo}</div>
                <div><strong>Pay Favour:</strong> {voucherToPrint.payFavour}</div>
                <div><strong>Reference:</strong> {voucherToPrint.referenceType}</div>
              </div>

              {/* Entries Table */}
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem', marginBottom: '1rem' }}>
                <thead>
                  <tr style={{ borderTop: '1px solid #000', borderBottom: '1px solid #000' }}>
                    <th style={{ padding: '0.4rem', textAlign: 'left', width: '50px' }}>Type</th>
                    <th style={{ padding: '0.4rem', textAlign: 'left', width: '100px' }}>Code</th>
                    <th style={{ padding: '0.4rem', textAlign: 'left' }}>Particulars / Ledger Head</th>
                    <th style={{ padding: '0.4rem', textAlign: 'right', width: '120px' }}>Debit (₹)</th>
                    <th style={{ padding: '0.4rem', textAlign: 'right', width: '120px' }}>Credit (₹)</th>
                  </tr>
                </thead>
                <tbody>
                  {voucherToPrint.entries.map((e, idx) => (
                    <tr key={idx} style={{ borderBottom: '1px dotted #ccc' }}>
                      <td style={{ padding: '0.4rem', fontWeight: 600 }}>{e.type}</td>
                      <td style={{ padding: '0.4rem' }}>{e.accountCode || '-'}</td>
                      <td style={{ padding: '0.4rem' }}>{e.accountHead}</td>
                      <td style={{ padding: '0.4rem', textAlign: 'right' }}>{e.debit ? parseFloat(e.debit).toFixed(2) : ''}</td>
                      <td style={{ padding: '0.4rem', textAlign: 'right' }}>{e.credit ? parseFloat(e.credit).toFixed(2) : ''}</td>
                    </tr>
                  ))}
                  <tr style={{ borderTop: '1px solid #000', borderBottom: '2px solid #000', fontWeight: 700 }}>
                    <td colSpan={3} style={{ padding: '0.5rem', textAlign: 'right' }}>Total:</td>
                    <td style={{ padding: '0.5rem', textAlign: 'right' }}>₹{voucherToPrint.totalDebit.toFixed(2)}</td>
                    <td style={{ padding: '0.5rem', textAlign: 'right' }}>₹{voucherToPrint.totalCredit.toFixed(2)}</td>
                  </tr>
                </tbody>
              </table>

              {/* Amount in words */}
              <div style={{ fontSize: '0.85rem', marginBottom: '0.75rem', padding: '0.5rem', backgroundColor: '#f9f9f9', border: '1px solid #eee' }}>
                <strong>Amount in Words:</strong> {numberToWords(voucherToPrint.totalDebit)}
              </div>

              {/* Narration */}
              <div style={{ fontSize: '0.85rem', marginBottom: '2.5rem' }}>
                <strong>Narration:</strong> {voucherToPrint.narration || 'N/A'}
              </div>

              {/* Signature Blocks */}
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
      <AdvanceTdsCalculatorModal
        isOpen={isAdvanceTdsOpen}
        onClose={() => setIsAdvanceTdsOpen(false)}
        companyId={selectedCompany?._id}
        partyId={selectedParty?._id || null}
        initialDate={voucherDate}
        initialBankLedgerId={selectedBankLedgerId}
        paymentMode="Bank"
        branchId={effectiveBranchId}
        onTransactionSuccess={() => {
          fetchVoucherNumber();
        }}
        onApply={(applied) => {
          setReference('ADVANCE TO SUPPLIER');
          if (applied.date) setVoucherDate(applied.date);
          setDocValue(String(applied.grossAmount || ''));
          setAdvanceTdsMeta(applied);

          const vendorObj = ledgers.find((l) => l._id === applied.vendorLedgerId);
          const bankObj = ledgers.find((l) => l._id === selectedBankLedgerId);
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
              ledgerId: selectedBankLedgerId || '',
              accountCode: bankObj?.code || '',
              accountHead: bankObj?.name || '',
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
              `Advance payment u/s ${applied.tdsSection} (${applied.calculationMode}, Gross ₹${applied.grossAmount}, TDS ₹${applied.tdsAmount}, Net ₹${applied.netDisbursedAmount})`
            );
          }
        }}
      />
    </div>
  );
}
