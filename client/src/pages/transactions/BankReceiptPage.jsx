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
  listVouchers,
  getVoucher,
} from '../../api/vouchers.js';
import { listVoucherTypes } from '../../api/voucherTypes.js';
import { listLedgers } from '../../api/ledgers.js';
import NarrationField from '../../components/common/NarrationField.jsx';
import BillAllocationSection from '../../components/common/BillAllocationSection.jsx';
import {
  Landmark,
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
  CreditCard,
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

// Common Indian number-to-words helper for official receipt printing
function numberToWords(amount) {
  if (amount === 0 || !amount) return 'Zero Rupees Only';
  const a = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
    'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen',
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

const BANK_REFERENCE_PURPOSES = [
  'Credit Note for Debtor',
  'Direct Bank Transfer / NEFT / RTGS',
  'Against Sales Invoice',
  'Cheque Realization',
  'Advance from Customer',
  'On Account Settlement',
  'Security Deposit / Refund',
  'Other Bank Receipt',
];

export default function BankReceiptPage() {
  const navigate = useNavigate();
  const { selectedCompany } = useCompany();
  const { selectedBranch, authorizedBranches = [] } = useBranch() || {};
  const { hasPermission, isSuperAdmin, user } = useAuth();

  // Reference metadata
  const [voucherTypes, setVoucherTypes] = useState([]);
  const [ledgers, setLedgers] = useState([]);
  const [loadingInit, setLoadingInit] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState(null); // { type: 'success' | 'error', text: '' }

  // Header / General Info Form State
  const [selectedBankLedgerId, setSelectedBankLedgerId] = useState('');
  const [voucherTypeId, setVoucherTypeId] = useState('');
  const [voucherNumber, setVoucherNumber] = useState('');
  const [isManualNumberOverride, setIsManualNumberOverride] = useState(false);
  const [instrumentNo, setInstrumentNo] = useState('');
  const [voucherDate, setVoucherDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [refDate, setRefDate] = useState('');
  const [reference, setReference] = useState('Credit Note for Debtor');
  const [docValue, setDocValue] = useState('');
  const [narration, setNarration] = useState('');
  const [branchId, setBranchId] = useState('');

  // Loaded existing voucher state (when viewing/editing)
  const [loadedVoucherId, setLoadedVoucherId] = useState(null);
  const [loadedVoucherStatus, setLoadedVoucherStatus] = useState(null);
  const [billAllocationData, setBillAllocationData] = useState(null);

  // Accounting Rows: Array of { id, type: 'Dr'|'Cr', ledgerId, accountCode, accountHead, debit, credit }
  const [rows, setRows] = useState([
    { id: 1, type: 'Dr', ledgerId: '', accountCode: '', accountHead: '', debit: '', credit: '' },
    { id: 2, type: 'Cr', ledgerId: '', accountCode: '', accountHead: '', debit: '', credit: '' },
  ]);

  // Primary customer / party identification (Credit row in Bank Receipt)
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

    // If specific bank accounts found, return them. Otherwise return all ledgers so user isn't stuck.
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

      // Prefer Bank Receipt voucher type, or generic Receipt, or fallback to first
      const defaultVt =
        vTypes.find((vt) => vt.name?.toLowerCase().includes('bank receipt')) ||
        vTypes.find((vt) => vt.category === 'Receipt') ||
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
        // Pre-populate Row 1 with Bank Account
        setRows((prev) => [
          {
            ...prev[0],
            ledgerId: firstBank._id,
            accountCode: firstBank.code || '',
            accountHead: firstBank.name || '',
          },
          prev[1] || { id: 2, type: 'Cr', ledgerId: '', accountCode: '', accountHead: '', debit: '', credit: '' },
        ]);
      }
    } catch (err) {
      console.error('Failed to load masters for Bank Receipt:', err);
      setMessage({ type: 'error', text: err.message || 'Failed to load initial masters' });
    } finally {
      setLoadingInit(false);
    }
  }, [selectedCompany, voucherTypeId, selectedBankLedgerId]);

  useEffect(() => {
    loadMasters();
  }, [loadMasters]);

  // Fetch next voucher number whenever voucherType, branch, or voucherDate changes
  const fetchNextNumber = useCallback(async () => {
    if (!selectedCompany?._id || !voucherTypeId || loadedVoucherId) return;
    try {
      const res = await getNextVoucherNumber(selectedCompany._id, voucherTypeId, voucherDate, effectiveBranchId);
      const num = res?.voucherNumber || res?.nextNumber || res?.data?.voucherNumber || '';
      if (num) {
        setVoucherNumber(num);
      }
    } catch (err) {
      console.warn('Could not auto-generate bank receipt voucher number:', err.message);
    }
  }, [selectedCompany, voucherTypeId, effectiveBranchId, voucherDate, loadedVoucherId]);

  useEffect(() => {
    fetchNextNumber();
  }, [fetchNextNumber]);

  // When user changes the Bank Account dropdown in General Info, keep Row 1 (Dr) synchronized
  const handleBankLedgerChange = (e) => {
    const newBankId = e.target.value;
    setSelectedBankLedgerId(newBankId);

    const bank = ledgers.find((l) => l._id === newBankId);
    if (bank) {
      setRows((prev) => {
        const copy = [...prev];
        // If row 0 is Dr or empty, populate with bank
        if (copy.length > 0) {
          copy[0] = {
            ...copy[0],
            type: 'Dr',
            ledgerId: bank._id,
            accountCode: bank.code || '',
            accountHead: bank.name || '',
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
          // If first row is Dr and second is Cr, set their debit/credit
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
      const bank = currentBankLedger;
      setRows([
        {
          id: 1,
          type: 'Dr',
          ledgerId: bank ? bank._id : '',
          accountCode: bank ? bank.code || '' : '',
          accountHead: bank ? bank.name || '' : '',
          debit: docValue ? docValue.toString() : '',
          credit: '',
        },
        { id: 2, type: 'Cr', ledgerId: '', accountCode: '', accountHead: '', debit: '', credit: docValue ? docValue.toString() : '' },
      ]);
    }
  };

  const handleRowTypeChange = (index, newType) => {
    const copy = [...rows];
    const r = copy[index];
    if (newType === 'Dr') {
      copy[index] = {
        ...r,
        type: 'Dr',
        debit: r.credit || r.debit || '',
        credit: '',
        isManual: true,
        isAutoBalanced: false,
      };
    } else {
      copy[index] = {
        ...r,
        type: 'Cr',
        credit: r.debit || r.credit || '',
        debit: '',
        isManual: true,
        isAutoBalanced: false,
      };
    }
    setRows(copy);
  };

  const handleRowAmountChange = (index, field, value) => {
    setRows((prev) => applySmartAutoBalance(prev, index, field, value));
  };

  // Ledger selection for a row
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

  // Direct Account Code input handler
  const handleAccountCodeInput = (index, codeVal) => {
    const copy = [...rows];
    copy[index].accountCode = codeVal;
    const matched = ledgers.find((l) => (l.code || '').toLowerCase() === codeVal.trim().toLowerCase());
    if (matched) {
      copy[index].ledgerId = matched._id;
      copy[index].accountHead = matched.name || '';
    }
    setRows(copy);
  };

  // Safely parse monetary strings/numbers removing commas/spaces
  const parseAmount = (val) => {
    if (typeof val === 'number') return isNaN(val) ? 0 : val;
    if (!val) return 0;
    const cleaned = String(val).replace(/,/g, '').trim();
    const parsed = parseFloat(cleaned);
    return isNaN(parsed) ? 0 : parsed;
  };

  // Totals & Double Entry Validation Calculation
  const { totalDebit, totalCredit, difference, isBalanced } = useMemo(
    () => calculateVoucherTotals(rows),
    [rows]
  );

  // Form Reset / Clear
  const handleFullClear = () => {
    if (window.confirm('Reset the entire Bank Receipt form? Any unsaved edits will be lost.')) {
      setLoadedVoucherId(null);
      setLoadedVoucherStatus(null);
      setInstrumentNo('');
      setRefDate('');
      setDocValue('');
      setNarration('');
      fetchNextNumber();
      const bank = currentBankLedger;
      setRows([
        {
          id: 1,
          type: 'Dr',
          ledgerId: bank ? bank._id : '',
          accountCode: bank ? bank.code || '' : '',
          accountHead: bank ? bank.name || '' : '',
          debit: '',
          credit: '',
        },
        { id: 2, type: 'Cr', ledgerId: '', accountCode: '', accountHead: '', debit: '', credit: '' },
      ]);
      setMessage(null);
    }
  };

  // Load Existing Saved Vouchers (View Modal)
  const handleOpenViewModal = async () => {
    if (!selectedCompany?._id) return;
    try {
      setViewModalOpen(true);
      setLoadingExisting(true);
      const res = await listVouchers(selectedCompany._id, {
        limit: 50,
        sortBy: 'date',
        sortOrder: 'desc',
        search: viewSearchQuery || undefined,
      });
      const data = res?.data !== undefined ? res.data : res;
      const vList = Array.isArray(data) ? data : data?.vouchers || [];
      // Filter vouchers for Bank Receipts or Receipts
      setExistingVouchers(vList);
    } catch (err) {
      console.error('Error fetching existing vouchers:', err);
    } finally {
      setLoadingExisting(false);
    }
  };

  const handleSelectExistingVoucher = (v) => {
    if (!v) return;
    setLoadedVoucherId(v._id);
    setLoadedVoucherStatus(v.status);
    setVoucherTypeId(v.voucherType?._id || v.voucherType || voucherTypeId);
    setVoucherNumber(v.voucherNumber || '');
    setVoucherDate(v.date ? new Date(v.date).toISOString().split('T')[0] : '');
    setInstrumentNo(v.instrumentNumber || v.referenceNumber || '');
    setRefDate(v.referenceDate || v.instrumentDate ? new Date(v.referenceDate || v.instrumentDate).toISOString().split('T')[0] : '');
    setReference(v.referenceType || 'Credit Note for Debtor');
    setDocValue(v.docValue ? v.docValue.toString() : (v.totalDebit || '').toString());
    setNarration(v.narration || '');
    if (v.branch) {
      setBranchId(v.branch._id || v.branch);
    }
    if (v.bankAccount) {
      setSelectedBankLedgerId(v.bankAccount._id || v.bankAccount);
    }

    // Map entries to table rows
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

  // Delete loaded voucher
  const handleDeleteLoadedVoucher = async () => {
    if (!loadedVoucherId) return;
    if (!window.confirm(`Are you sure you want to delete/cancel voucher ${voucherNumber}?`)) return;
    try {
      setSubmitting(true);
      if (loadedVoucherStatus === 'draft') {
        await deleteDraftVoucher(selectedCompany._id, loadedVoucherId);
      } else {
        await cancelVoucher(selectedCompany._id, loadedVoucherId, 'Cancelled from Bank Receipt entry');
      }
      alert('Voucher deleted / cancelled successfully.');
      handleFullClear();
    } catch (err) {
      alert(err.message || 'Error deleting voucher');
    } finally {
      setSubmitting(false);
    }
  };

  // Save / Post Voucher
  const handleSave = async (isDraft = false) => {
    if (!selectedCompany?._id) {
      alert('Please select an active company.');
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

    // Validate entries
    const validRows = rows.filter((r) => r.ledgerId && ((parseFloat(r.debit) || 0) > 0 || (parseFloat(r.credit) || 0) > 0));
    if (validRows.length < 2) {
      alert('A valid Bank Receipt requires at least two balanced ledger entry rows (e.g. Bank Account Dr and Debtor Cr).');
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
        };
      });

      // Find party ledger (first Cr entry) for reference
      const creditEntry = validRows.find((r) => r.type === 'Cr');

      const payload = {
        voucherType: voucherTypeId,
        voucherNumber: voucherNumber.trim(),
        isManualNumberOverride: Boolean(isManualNumberOverride),
        date: voucherDate,
        branch: effectiveBranchId,
        referenceNumber: instrumentNo.trim(),
        referenceDate: refDate || null,
        referenceType: reference,
        docValue: docValue ? parseFloat(docValue) || 0 : totalDebit,
        instrumentNumber: instrumentNo.trim(),
        instrumentDate: refDate || null,
        bankAccount: selectedBankLedgerId || null,
        party: creditEntry ? creditEntry.ledgerId : null,
        allocationMethod: billAllocationData?.allocationMethod || 'None',
        billAllocations: billAllocationData?.billAllocations || [],
        advanceAdjustments: billAllocationData?.advanceAdjustments || [],
        status: isDraft ? 'draft' : 'posted',
        entries: entriesPayload,
        narration: narration.trim(),
      };

      let result;
      if (loadedVoucherId) {
        result = await updateVoucher(selectedCompany._id, loadedVoucherId, payload);
      } else {
        result = await createVoucher(selectedCompany._id, payload);
      }

      const savedVoucher = result?.voucher || result?.data?.voucher || result?.data || result;
      setMessage({
        type: 'success',
        text: `Bank Receipt voucher ${savedVoucher.voucherNumber || voucherNumber} ${isDraft ? 'saved as DRAFT' : 'POSTED'} successfully!`,
      });

      // Ask to print or prepare print preview
      if (!isDraft) {
        setVoucherToPrint(savedVoucher);
        setPrintModalOpen(true);
      }

      // Reset for next entry
      setLoadedVoucherId(null);
      setLoadedVoucherStatus(null);
      setInstrumentNo('');
      setRefDate('');
      setDocValue('');
      setNarration('');
      fetchNextNumber();
    } catch (err) {
      console.error('Error saving Bank Receipt:', err);
      setMessage({ type: 'error', text: err.message || 'Failed to save Bank Receipt voucher' });
    } finally {
      setSubmitting(false);
    }
  };

  // Keyboard shortcut listener (F6 = Save & Post, Esc = Exit/Close)
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'F6') {
        e.preventDefault();
        handleSave(false);
      }
      if (e.key === 'Escape') {
        if (viewModalOpen) setViewModalOpen(false);
        if (printModalOpen) setPrintModalOpen(false);
        if (ledgerModalRowIndex !== null) setLedgerModalRowIndex(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [viewModalOpen, printModalOpen, ledgerModalRowIndex, totalDebit, totalCredit, isBalanced, rows]);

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
            <span style={{ fontWeight: 600, color: '#0f172a' }}>Bank Receipt</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', marginTop: '0.2rem' }}>
            <div
              style={{
                width: '34px',
                height: '34px',
                borderRadius: '8px',
                background: 'linear-gradient(135deg, #1d4ed8 0%, #1e40af 100%)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#fff',
                boxShadow: '0 3px 6px -1px rgba(29, 78, 216, 0.25)',
              }}
            >
              <Landmark size={20} />
            </div>
            <div>
              <h1 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 700, color: '#0f172a', letterSpacing: '-0.01em' }}>
                Bank Receipt Voucher Entry
              </h1>
              <p style={{ margin: 0, fontSize: '0.78rem', color: '#64748b' }}>
                Direct bank settlement, customer cheque, RTGS/NEFT realization & double-entry debtor clearance
              </p>
            </div>
          </div>
        </div>

        {/* Badges & Top Action Buttons */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '0.75rem', padding: '0.25rem 0.6rem', borderRadius: '4px', background: '#eff6ff', color: '#1e40af', fontWeight: 600, border: '1px solid #bfdbfe' }}>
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
            title="View existing saved vouchers"
          >
            <Eye size={14} />
            <span>View Vouchers</span>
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

      {/* 2. Section A: General Info (FeatzSoft Style Header Layout) */}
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
            <FileText size={15} style={{ color: '#2563eb' }} />
            <span>General Information</span>
          </div>
          {loadedVoucherId && (
            <span style={{ fontSize: '0.73rem', background: '#fef3c7', color: '#92400e', padding: '0.2rem 0.5rem', borderRadius: '4px', fontWeight: 600 }}>
              Editing: {voucherNumber} ({loadedVoucherStatus?.toUpperCase()})
            </span>
          )}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.75rem 1rem' }}>
          {/* Voucher (Bank Account Dropdown - FeatzSoft Style) */}
          <div>
            <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
              Voucher (Bank Account) <span style={{ color: '#ef4444' }}>*</span>
            </label>
            <div style={{ display: 'flex', gap: '0.35rem' }}>
              <select
                value={selectedBankLedgerId}
                onChange={handleBankLedgerChange}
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
                <option value="">-- Select Bank Account --</option>
                {bankLedgers.map((b) => (
                  <option key={b._id} value={b._id}>
                    {b.name} {b.bankAccountNumber ? `(${b.bankAccountNumber})` : (b.code ? `[${b.code}]` : '')}
                  </option>
                ))}
              </select>
            </div>
            {currentBankLedger?.bankAccountNumber && (
              <div style={{ fontSize: '0.7rem', color: '#059669', marginTop: '0.15rem' }}>
                A/C: {currentBankLedger.bankAccountNumber} {currentBankLedger.ifscCode ? `| IFSC: ${currentBankLedger.ifscCode}` : ''}
              </div>
            )}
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
                title="Search existing vouchers"
              >
                <Eye size={13} />
                <span>View</span>
              </button>
            </div>
          </div>

          {/* Instrument No. (Cheque / RTGS / UTR No.) */}
          <div>
            <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
              Instrument No. (Cheque / UTR)
            </label>
            <div style={{ position: 'relative' }}>
              <Hash size={13} style={{ position: 'absolute', left: '0.6rem', top: '0.65rem', color: '#94a3b8' }} />
              <input
                type="text"
                value={instrumentNo}
                onChange={(e) => setInstrumentNo(e.target.value)}
                placeholder="e.g. CHQ-928172 or UTR-202611"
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
            <div style={{ position: 'relative' }}>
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
          </div>

          {/* Ref Date (Cheque / Clearance Date) */}
          <div>
            <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
              Ref Date (Cheque Date)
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

          {/* Reference Dropdown (FeatzSoft Reference e.g. Credit Note for Debtor) */}
          <div>
            <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
              Reference Purpose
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
              {BANK_REFERENCE_PURPOSES.map((ref) => (
                <option key={ref} value={ref}>
                  {ref}
                </option>
              ))}
            </select>
          </div>

          {/* Doc. Value Input */}
          <div>
            <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
              Doc. Value (₹)
            </label>
            <div style={{ position: 'relative' }}>
              <span style={{ position: 'absolute', left: '0.6rem', top: '0.45rem', fontSize: '0.85rem', color: '#64748b' }}>₹</span>
              <input
                type="number"
                step="0.01"
                min="0"
                value={docValue}
                onChange={(e) => handleDocValueChange(e.target.value)}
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

      {/* 3. Section B: Account Info (Double-Entry Dynamic Accounting Table) */}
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
            <Layers size={15} style={{ color: '#2563eb' }} />
            <span>Account Information (Double-Entry Ledger Postings)</span>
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
                background: '#eff6ff',
                borderColor: '#bfdbfe',
                color: '#1d4ed8',
                fontWeight: 600,
              }}
            >
              <Plus size={14} />
              <span>Add Row</span>
            </button>
          </div>
        </div>

        {/* Accounting Rows Table */}
        <div style={{ overflowX: 'auto', border: '1px solid #e2e8f0', borderRadius: '6px' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem', textAlign: 'left' }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569', fontWeight: 600 }}>
                <th style={{ padding: '0.55rem 0.65rem', width: '45px', textAlign: 'center' }}>#</th>
                <th style={{ padding: '0.55rem 0.65rem', width: '90px' }}>Type</th>
                <th style={{ padding: '0.55rem 0.65rem', width: '150px' }}>Account Code</th>
                <th style={{ padding: '0.55rem 0.65rem' }}>Account Head (Searchable Ledger)</th>
                <th style={{ padding: '0.55rem 0.65rem', width: '150px', textAlign: 'right' }}>Debit (₹)</th>
                <th style={{ padding: '0.55rem 0.65rem', width: '150px', textAlign: 'right' }}>Credit (₹)</th>
                <th style={{ padding: '0.55rem 0.65rem', width: '55px', textAlign: 'center' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, idx) => {
                const isBankRow = idx === 0 && row.type === 'Dr';
                return (
                  <tr
                    key={row.id}
                    style={{
                      borderBottom: '1px solid #f1f5f9',
                      background: isBankRow ? '#f8fafc' : '#ffffff',
                    }}
                  >
                    {/* # */}
                    <td style={{ padding: '0.45rem 0.65rem', textAlign: 'center', color: '#94a3b8', fontSize: '0.78rem' }}>
                      {idx + 1}
                    </td>

                    {/* Dr/Cr Type Dropdown */}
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

                    {/* Account Head (Searchable Ledger Selector) */}
                    <td style={{ padding: '0.45rem 0.65rem' }}>
                      <div style={{ display: 'flex', gap: '0.35rem', alignItems: 'center' }}>
                        <div
                          onClick={() => {
                            setLedgerModalRowIndex(idx);
                            setLedgerSearchTerm('');
                          }}
                          style={{
                            flex: 1,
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
                      </div>
                    </td>

                    {/* Debit Column */}
                    <td style={{ padding: '0.45rem 0.65rem', textAlign: 'right' }}>
                      <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          disabled={row.type !== 'Dr'}
                          value={row.debit}
                          onChange={(e) => handleRowAmountChange(idx, 'debit', e.target.value)}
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

                    {/* Credit Column */}
                    <td style={{ padding: '0.45rem 0.65rem', textAlign: 'right' }}>
                      <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          disabled={row.type !== 'Cr'}
                          value={row.credit}
                          onChange={(e) => handleRowAmountChange(idx, 'credit', e.target.value)}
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
                );
              })}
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
                <td style={{ padding: '0.65rem 0.65rem', textAlign: 'right', fontSize: '0.88rem', color: '#1e40af', fontFamily: 'monospace' }}>
                  ₹{totalCredit.toFixed(2)}
                </td>
                <td></td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Bill Allocation & Advance Settlement Section */}
      <BillAllocationSection
        party={selectedParty}
        onPartySelect={handlePartySelectFromAllocation}
        ledgers={ledgers}
        partyType="Customer"
        voucherAmount={partyAllocationAmount}
        voucherDate={voucherDate}
        onChange={setBillAllocationData}
        readOnly={Boolean(loadedVoucherId && loadedVoucherStatus === 'posted')}
      />

      {/* 4. Section C: Narration & Quick Remarks */}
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
          placeholder="Enter narration remarks for bank receipt (e.g. Being payment received via HDFC Bank Cheque #928172 towards customer bill settlement)..."
          quickTemplates={[
            'Cheque received towards outstanding bill clearance.',
            'Received RTGS/NEFT payment from customer against sales invoice.',
            'Bank receipt against advance payment from party.',
            'Direct deposit into bank account for dues settlement.',
          ]}
        />
      </div>

      {/* 5. Section D: Footer Actions (FeatzSoft Reference Compliant) */}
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
        {/* Left: Balance and status feedback */}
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

        {/* Right: Action Buttons */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          {/* Delete Button (Active when an existing voucher is loaded) */}
          {loadedVoucherId && (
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
              <span>Delete</span>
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
              // Prepare current in-memory voucher to print preview
              setVoucherToPrint({
                voucherNumber,
                date: voucherDate,
                instrumentNumber: instrumentNo,
                referenceDate: refDate,
                referenceType: reference,
                totalDebit,
                totalCredit,
                narration,
                bankAccount: currentBankLedger,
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
            disabled={submitting}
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
            disabled={submitting || !isBalanced}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem',
              padding: '0.45rem 1.15rem',
              fontSize: '0.82rem',
              fontWeight: 600,
              background: isBalanced ? '#1d4ed8' : '#94a3b8',
              borderColor: isBalanced ? '#1d4ed8' : '#94a3b8',
              cursor: isBalanced ? 'pointer' : 'not-allowed',
              color: '#fff',
              borderRadius: '6px',
            }}
            title={isBalanced ? 'Post Bank Receipt voucher (F6)' : 'Debit and Credit must be balanced before posting'}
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
          MODAL 1: Search & View Saved Vouchers Modal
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
            {/* Modal Header */}
            <div style={{ padding: '0.9rem 1.25rem', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Landmark size={18} style={{ color: '#1d4ed8' }} />
                <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 600, color: '#0f172a' }}>
                  Search & View Bank Receipt Vouchers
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

            {/* Modal Search Bar */}
            <div style={{ padding: '0.75rem 1.25rem', borderBottom: '1px solid #f1f5f9', background: '#f8fafc' }}>
              <div style={{ position: 'relative' }}>
                <Search size={15} style={{ position: 'absolute', left: '0.75rem', top: '0.65rem', color: '#94a3b8' }} />
                <input
                  type="text"
                  placeholder="Search by voucher #, instrument #, party or narration..."
                  value={viewSearchQuery}
                  onChange={(e) => setViewSearchQuery(e.target.value)}
                  className="form-control"
                  style={{ width: '100%', padding: '0.45rem 0.65rem 0.45rem 2.2rem', fontSize: '0.85rem', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                />
              </div>
            </div>

            {/* Modal List */}
            <div style={{ overflowY: 'auto', flex: 1, padding: '0.5rem 1.25rem' }}>
              {loadingExisting ? (
                <div style={{ textAlign: 'center', padding: '2rem', color: '#64748b', fontSize: '0.85rem' }}>
                  Loading saved vouchers...
                </div>
              ) : existingVouchers.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '2.5rem', color: '#94a3b8', fontSize: '0.85rem' }}>
                  No saved vouchers found matching your query.
                </div>
              ) : (
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid #e2e8f0', color: '#475569', textAlign: 'left' }}>
                      <th style={{ padding: '0.5rem' }}>Voucher #</th>
                      <th style={{ padding: '0.5rem' }}>Date</th>
                      <th style={{ padding: '0.5rem' }}>Bank / Instrument</th>
                      <th style={{ padding: '0.5rem' }}>Status</th>
                      <th style={{ padding: '0.5rem', textAlign: 'right' }}>Amount (₹)</th>
                      <th style={{ padding: '0.5rem', textAlign: 'center' }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {existingVouchers
                      .filter((v) => {
                        if (!viewSearchQuery) return true;
                        const q = viewSearchQuery.toLowerCase();
                        return (
                          (v.voucherNumber || '').toLowerCase().includes(q) ||
                          (v.instrumentNumber || v.referenceNumber || '').toLowerCase().includes(q) ||
                          (v.narration || '').toLowerCase().includes(q) ||
                          (v.party?.name || '').toLowerCase().includes(q)
                        );
                      })
                      .map((v) => (
                        <tr key={v._id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                          <td style={{ padding: '0.55rem 0.5rem', fontWeight: 600, color: '#1e40af' }}>
                            {v.voucherNumber}
                          </td>
                          <td style={{ padding: '0.55rem 0.5rem', color: '#64748b' }}>
                            {v.date ? new Date(v.date).toLocaleDateString() : '-'}
                          </td>
                          <td style={{ padding: '0.55rem 0.5rem', color: '#334155' }}>
                            <div>{v.bankAccount?.name || 'Bank Account'}</div>
                            {v.instrumentNumber && (
                              <div style={{ fontSize: '0.72rem', color: '#64748b' }}>Inst: {v.instrumentNumber}</div>
                            )}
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
                                background: '#eff6ff',
                                color: '#1d4ed8',
                                border: '1px solid #bfdbfe',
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

            {/* Modal Footer */}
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
                <Search size={16} style={{ color: '#2563eb' }} />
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
                      onMouseEnter={(e) => (e.currentTarget.style.background = '#f0fdf4')}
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
          MODAL 3: Printable Official Bank Receipt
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
            {/* Modal Action Bar */}
            <div style={{ padding: '0.75rem 1.25rem', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#f8fafc' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: 600, fontSize: '0.9rem', color: '#0f172a' }}>
                <Printer size={16} style={{ color: '#1d4ed8' }} />
                <span>Bank Receipt Print Preview</span>
              </div>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => window.print()}
                  style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', padding: '0.4rem 0.85rem', fontSize: '0.82rem', background: '#1d4ed8' }}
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

            {/* Printable Receipt Paper Container */}
            <div style={{ overflowY: 'auto', flex: 1, padding: '2rem', background: '#fff' }} id="printable-receipt-area">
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
                      background: '#1d4ed8',
                      color: '#ffffff',
                      fontWeight: 700,
                      fontSize: '0.9rem',
                      letterSpacing: '0.05em',
                      borderRadius: '4px',
                    }}
                  >
                    BANK RECEIPT VOUCHER
                  </div>
                </div>

                {/* Voucher Meta Grid */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', fontSize: '0.83rem', borderBottom: '1px solid #cbd5e1', paddingBottom: '1rem', marginBottom: '1rem' }}>
                  <div>
                    <div><strong>Voucher No:</strong> {voucherToPrint.voucherNumber || '-'}</div>
                    <div style={{ marginTop: '0.25rem' }}><strong>Date:</strong> {voucherToPrint.date ? new Date(voucherToPrint.date).toLocaleDateString() : '-'}</div>
                    <div style={{ marginTop: '0.25rem' }}><strong>Reference:</strong> {voucherToPrint.referenceType || 'Credit Note for Debtor'}</div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div><strong>Deposited Bank:</strong> {voucherToPrint.bankAccount?.name || currentBankLedger?.name || 'Bank Account'}</div>
                    <div style={{ marginTop: '0.25rem' }}><strong>Instrument/Cheque No:</strong> {voucherToPrint.instrumentNumber || 'N/A'}</div>
                    {voucherToPrint.referenceDate && (
                      <div style={{ marginTop: '0.25rem' }}><strong>Cheque/Ref Date:</strong> {new Date(voucherToPrint.referenceDate).toLocaleDateString()}</div>
                    )}
                  </div>
                </div>

                {/* Accounting Line Items */}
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
                <div style={{ background: '#f8fafc', padding: '0.65rem 0.85rem', borderRadius: '4px', fontSize: '0.82rem', marginBottom: '1rem', borderLeft: '3px solid #1d4ed8' }}>
                  <strong>Amount (in words): </strong>
                  <span style={{ fontStyle: 'italic' }}>
                    {numberToWords(voucherToPrint.totalDebit || 0)}
                  </span>
                </div>

                {/* Narration */}
                {voucherToPrint.narration && (
                  <div style={{ fontSize: '0.8rem', color: '#475569', marginBottom: '2rem' }}>
                    <strong>Narration:</strong> {voucherToPrint.narration}
                  </div>
                )}

                {/* Signatures */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1.5rem', textAlign: 'center', marginTop: '3.5rem', fontSize: '0.78rem', color: '#334155' }}>
                  <div>
                    <div style={{ borderTop: '1px dashed #64748b', paddingTop: '0.35rem' }}>Prepared By</div>
                  </div>
                  <div>
                    <div style={{ borderTop: '1px dashed #64748b', paddingTop: '0.35rem' }}>Verified / Cashier</div>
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
