import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { bankingApi } from '../../api/banking.js';
import { buildCsvText, downloadCsvBlob } from '../../utils/urlSanitizer.js';
import { todayInput } from '../../utils/localDate.js';
import { detectStatementColumns } from '../../utils/bankStatementColumns.js';
import UnauthorizedPage from '../UnauthorizedPage.jsx';
import { LoadingState, ErrorBanner, EmptyState } from '../../components/common/Feedback.jsx';
import {
  Landmark,
  CreditCard,
  FileText,
  Calendar,
  Search,
  Printer,
  Download,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
  Upload,
  Plus,
  Edit2,
  Clock,
  History,
  CheckSquare,
  Square,
  Undo2,
  ArrowDownLeft,
  ArrowUpRight,
  ShieldAlert,
  ChevronDown,
  ChevronRight,
  BookOpen,
  Filter,
  IndianRupee,
  TrendingUp,
  Percent,
  X,
  FileCheck,
  Link2,
  Unlink,
  RefreshCw,
  Trash2,
  Eye,
  Check,
  FileSpreadsheet,
} from 'lucide-react';
import StepperForm, { FormReview, FormStep, StepperActions } from '../../components/common/StepperForm.jsx';

const BANK_ACCOUNT_STEPS = [
  { id: 'account', title: 'Account Details', subtitle: 'Ledger, bank, number' },
  { id: 'branch', title: 'Branch & Balance', subtitle: 'IFSC and opening' },
  { id: 'review', title: 'Review & Save', subtitle: 'Check and save' },
];

function formatCurrency(val) {
  return Number(val || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatDate(dateStr) {
  if (!dateStr) return '-';
  try {
    return new Date(dateStr).toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return dateStr;
  }
}

const VIEW_PERMISSIONS = ['banking.read', 'vouchers.read', 'reports.read'];

const isOpenTransaction = (tx) => tx.status !== 'reconciled' && !tx.clearedOn;

function getCompanyFinancialYearInfo(company) {
  if (!company?.financialYearFrom) {
    const now = new Date();
    const startYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
    const endYear = startYear + 1;
    return {
      code: `${startYear}-${endYear}`,
      display: `FY ${startYear}–${String(endYear).slice(-2)}`,
    };
  }
  const d = new Date(company.financialYearFrom);
  const startYear = d.getFullYear();
  const endYear = startYear + 1;
  return {
    code: `${startYear}-${endYear}`,
    display: `FY ${startYear}–${String(endYear).slice(-2)}`,
  };
}

export default function BankingPage() {
  const { selectedCompany } = useCompany();
  const { hasPermission, isSuperAdmin } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const currentFYInfo = useMemo(() => getCompanyFinancialYearInfo(selectedCompany), [selectedCompany]);

  // Active Tab: 'reconciliation' | 'accounts' | 'import-statement' | 'brs-report' | 'bank-cash-book' | 'audit-trail'
  const [activeTab, setActiveTab] = useState(() => searchParams.get('tab') || 'reconciliation');

  useEffect(() => {
    const t = searchParams.get('tab');
    if (t) setActiveTab(t);
    const bt = searchParams.get('bookType');
    if (bt && (bt === 'bank' || bt === 'cash')) setBookType(bt);
  }, [searchParams]);

  // Master bank accounts list
  const [bankAccounts, setBankAccounts] = useState([]);
  const [cashAccounts, setCashAccounts] = useState([]);
  const [selectedBankLedgerId, setSelectedBankLedgerId] = useState('');

  // Reconciliation Filters
  const [fromDate, setFromDate] = useState(() => `${todayInput().slice(0, 8)}01`);
  const [toDate, setToDate] = useState(() => todayInput());
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'unreconciled' | 'reconciled'
  const [search, setSearch] = useState('');

  // Data states
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [successMessage, setSuccessMessage] = useState(null);

  // Reconciliation data
  const [reconData, setReconData] = useState({
    bankLedger: null,
    summary: {
      openingBalance: 0,
      totalDebit: 0,
      totalCredit: 0,
      bookBalance: 0,
      chequesIssuedNotPresented: 0,
      chequesIssuedCount: 0,
      depositsNotCredited: 0,
      depositsCount: 0,
      bankStatementBalanceCalculated: 0,
      actualStatementBalance: null,
      difference: 0,
      totalTransactions: 0,
      reconciledCount: 0,
      unreconciledCount: 0,
      reconciliationPercentage: 100,
    },
    transactions: [],
  });

  // Inline bank date edit map: { [transactionKey]: 'YYYY-MM-DD' }
  const [editingBankDates, setEditingBankDates] = useState({});
  const [editingRemarks, setEditingRemarks] = useState({});
  const [selectedTxKeys, setSelectedTxKeys] = useState(new Set());
  const [bulkBankDate, setBulkBankDate] = useState(() => todayInput());

  // Modals
  const [isAccountModalOpen, setIsAccountModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState(null);
  const [accountFormData, setAccountFormData] = useState({
    name: '',
    code: '',
    accountNumber: '',
    ifscCode: '',
    bankName: '',
    branchName: '',
    accountType: 'Current',
    accountHolderName: '',
    openingBalance: 0,
    openingBalanceType: 'Dr',
    isOverdraft: false,
  });

  // Unmatch confirmation modal
  const [unmatchModal, setUnmatchModal] = useState({
    isOpen: false,
    item: null,
    reason: '',
  });

  // Statement Import state
  const [importFile, setImportFile] = useState(null);
  const [importPreview, setImportPreview] = useState(null);
  const [columnMapping, setColumnMapping] = useState({
    date: 'Date',
    narration: 'Description',
    referenceNumber: 'Reference',
    withdrawal: 'Debit',
    deposit: 'Credit',
    balance: 'Balance',
  });
  const [duplicateCheck, setDuplicateCheck] = useState(true);
  const [isImporting, setIsImporting] = useState(false);
  const [parsedRawRows, setParsedRawRows] = useState([]);
  const [validationSummary, setValidationSummary] = useState(null);
  const [isValidating, setIsValidating] = useState(false);

  // Statement Matching & Batch History state
  const [statementSubTab, setStatementSubTab] = useState('transactions'); // 'transactions' | 'upload' | 'history'
  const [statementsList, setStatementsList] = useState([]);
  const [selectedStatementId, setSelectedStatementId] = useState('');
  const [statementEntries, setStatementEntries] = useState([]);
  const [statementSummary, setStatementSummary] = useState({
    totalCount: 0,
    matchedCount: 0,
    unmatchedCount: 0,
    partiallyMatchedCount: 0,
  });
  const [statementStatusFilter, setStatementStatusFilter] = useState('all'); // 'all' | 'unmatched' | 'matched' | 'partially_matched'
  const [statementSearch, setStatementSearch] = useState('');
  const [statementPage, setStatementPage] = useState(1);
  const [statementTotalPages, setStatementTotalPages] = useState(1);
  const [isStatementLoading, setIsStatementLoading] = useState(false);
  const [isAutoMatchingStatement, setIsAutoMatchingStatement] = useState(false);

  // Candidate Vouchers modal for manual matching
  const [matchingModalEntry, setMatchingModalEntry] = useState(null);
  const [candidateVouchers, setCandidateVouchers] = useState([]);
  const [isCandidatesLoading, setIsCandidatesLoading] = useState(false);
  const [selectedCandidate, setSelectedCandidate] = useState(null);
  const [manualMatchRemarks, setManualMatchRemarks] = useState('');
  const [manualMarkReconciled, setManualMarkReconciled] = useState(false);
  const [candidateSearch, setCandidateSearch] = useState('');

  // Unmatch statement entry modal
  const [unmatchStatementModal, setUnmatchStatementModal] = useState({
    isOpen: false,
    entry: null,
    reason: '',
  });

  // Delete statement batch modal
  const [deleteStatementModal, setDeleteStatementModal] = useState({
    isOpen: false,
    stmt: null,
  });

  // Bank & Cash Book report state
  const [bookType, setBookType] = useState(() => searchParams.get('bookType') || 'bank'); // 'bank' | 'cash'
  const [bookData, setBookData] = useState({
    bookType: 'Bank Book',
    openingBalance: 0,
    totalDebit: 0,
    totalCredit: 0,
    closingBalance: 0,
    entries: [],
  });
  const [bookLoading, setBookLoading] = useState(false);

  // Audit trail state
  const [auditEvents, setAuditEvents] = useState([]);

  // Fetch Accounts Master
  const fetchAccounts = useCallback(async () => {
    if (!selectedCompany?._id) return;
    try {
      const res = await bankingApi.getBankAccounts(selectedCompany._id, { includeInactive: true });
      const data = res?.data || res || {};
      const bList = data.bankAccounts || [];
      const cList = data.cashAccounts || [];
      setBankAccounts(bList);
      setCashAccounts(cList);

      if (!selectedBankLedgerId && bList.length > 0) {
        setSelectedBankLedgerId(bList[0]._id);
      }
    } catch (err) {
      setError(err.message || 'Failed to load bank accounts.');
    }
  }, [selectedCompany?._id, selectedBankLedgerId]);

  useEffect(() => {
    fetchAccounts();
  }, [fetchAccounts]);

  // Primary Fetch for BRS
  const fetchReconciliation = useCallback(async () => {
    if (!selectedCompany?._id) {
      setLoading(false);
      return;
    }
    if (!selectedBankLedgerId) {
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      setError(null);

      const params = {
        bankLedgerId: selectedBankLedgerId,
        fromDate,
        toDate,
        status: statusFilter,
      };
      if (search.trim()) params.search = search.trim();

      const res = await bankingApi.getBankReconciliation(selectedCompany._id, params);
      const data = res?.data || res || {};

      setReconData(data);

      // Pre-fill inline bank dates with existing or default
      const dateMap = {};
      const remarksMap = {};
      const defaultBankDate = toDate > todayInput() ? todayInput() : toDate;
      (data.transactions || []).forEach((t) => {
        if (t.bankDate) {
          dateMap[t.key] = t.bankDate.slice(0, 10);
        } else {
          dateMap[t.key] = defaultBankDate;
        }
        remarksMap[t.key] = t.remarks || '';
      });
      setEditingBankDates(dateMap);
      setEditingRemarks(remarksMap);
      setSelectedTxKeys(new Set());
    } catch (err) {
      setError(err.message || 'Failed to load bank reconciliation statement.');
    } finally {
      setLoading(false);
    }
  }, [selectedCompany?._id, selectedBankLedgerId, fromDate, toDate, statusFilter, search]);

  // Fetch Book Data (Bank Book / Cash Book)
  const fetchBookData = useCallback(async () => {
    if (!selectedCompany?._id) return;
    try {
      setBookLoading(true);
      const params = {
        fromDate,
        toDate,
        search: search.trim() || undefined,
      };
      if (bookType === 'bank' && selectedBankLedgerId && selectedBankLedgerId !== 'all') {
        params.ledgerId = selectedBankLedgerId;
      }

      let res;
      if (bookType === 'bank') {
        res = await bankingApi.getBankBook(selectedCompany._id, params);
      } else {
        res = await bankingApi.getCashBook(selectedCompany._id, params);
      }
      setBookData(res?.data || res || {});
    } catch (err) {
      setError(err.message || 'Failed to load register.');
    } finally {
      setBookLoading(false);
    }
  }, [selectedCompany?._id, bookType, selectedBankLedgerId, fromDate, toDate, search]);

  // Fetch Audit Trail
  const fetchAuditTrail = useCallback(async () => {
    if (!selectedCompany?._id) return;
    try {
      const params = {};
      if (selectedBankLedgerId && selectedBankLedgerId !== 'all') {
        params.bankLedgerId = selectedBankLedgerId;
      }
      const res = await bankingApi.getAuditTrail(selectedCompany._id, params);
      setAuditEvents(res?.data?.events || res?.events || []);
    } catch (err) {
      // Non-blocking
    }
  }, [selectedCompany?._id, selectedBankLedgerId]);

  // Statement Batches List
  const fetchStatementsList = useCallback(async () => {
    if (!selectedCompany?._id) return;
    try {
      const params = {};
      if (selectedBankLedgerId && selectedBankLedgerId !== 'all') {
        params.bankLedgerId = selectedBankLedgerId;
      }
      const res = await bankingApi.getBankStatements(selectedCompany._id, params);
      const data = res?.data || res || {};
      setStatementsList(data.statements || []);
    } catch (err) {
      console.error('Failed to load statements list:', err);
    }
  }, [selectedCompany?._id, selectedBankLedgerId]);

  // Statement Entries & Live Stats
  const fetchStatementEntries = useCallback(async () => {
    if (!selectedCompany?._id) return;
    try {
      setIsStatementLoading(true);
      const params = {
        page: statementPage,
        limit: 50,
      };
      if (selectedBankLedgerId && selectedBankLedgerId !== 'all') {
        params.bankLedgerId = selectedBankLedgerId;
      }
      if (selectedStatementId && selectedStatementId !== 'all') {
        params.statementId = selectedStatementId;
      }
      if (statementStatusFilter && statementStatusFilter !== 'all') {
        params.status = statementStatusFilter;
      }
      if (statementSearch.trim()) {
        params.search = statementSearch.trim();
      }

      const res = await bankingApi.getBankStatementEntries(selectedCompany._id, params);
      const data = res?.data || res || {};
      setStatementEntries(data.entries || []);
      setStatementSummary(
        data.summary || { totalCount: 0, matchedCount: 0, unmatchedCount: 0, partiallyMatchedCount: 0 }
      );
      setStatementTotalPages(data.totalPages || 1);
    } catch (err) {
      console.error('Failed to load statement entries:', err);
    } finally {
      setIsStatementLoading(false);
    }
  }, [
    selectedCompany?._id,
    selectedBankLedgerId,
    selectedStatementId,
    statementStatusFilter,
    statementSearch,
    statementPage,
  ]);

  useEffect(() => {
    if (activeTab === 'reconciliation' || activeTab === 'brs-report') {
      fetchReconciliation();
    } else if (activeTab === 'bank-cash-book') {
      fetchBookData();
    } else if (activeTab === 'audit-trail') {
      fetchAuditTrail();
    } else if (activeTab === 'import-statement') {
      fetchStatementsList();
      fetchStatementEntries();
    }
  }, [
    activeTab,
    fetchReconciliation,
    fetchBookData,
    fetchAuditTrail,
    fetchStatementsList,
    fetchStatementEntries,
  ]);

  // Tab switch
  const handleTabChange = (newTab) => {
    setActiveTab(newTab);
    setSuccessMessage(null);
    setError(null);
    setSearchParams({ tab: newTab });
  };

  // Reconcile Single Item
  const handleReconcileSingle = async (tx) => {
    if (!selectedCompany?._id) return;
    const bDate = editingBankDates[tx.key] || toDate;
    const rmk = editingRemarks[tx.key] || '';

    try {
      setError(null);
      await bankingApi.reconcileTransactions(selectedCompany._id, {
        items: [
          {
            voucherId: tx.voucherId,
            voucherEntryId: tx.voucherEntryId,
            bankDate: bDate,
            remarks: rmk,
          },
        ],
      });
      setSuccessMessage(`Transaction ${tx.voucherNumber} marked reconciled.`);
      fetchReconciliation();
    } catch (err) {
      setError(err.message || 'Failed to reconcile transaction.');
    }
  };

  // Bulk Reconcile Selected
  const handleBulkReconcile = async () => {
    if (!selectedCompany?._id || selectedTxKeys.size === 0) return;

    const itemsToReconcile = [];
    (reconData.transactions || []).forEach((t) => {
      if (selectedTxKeys.has(t.key)) {
        itemsToReconcile.push({
          voucherId: t.voucherId,
          voucherEntryId: t.voucherEntryId,
          bankDate: bulkBankDate,
          remarks: editingRemarks[t.key] || 'Batch reconciled',
        });
      }
    });

    try {
      setError(null);
      await bankingApi.reconcileTransactions(selectedCompany._id, { items: itemsToReconcile });
      setSuccessMessage(`Successfully reconciled ${itemsToReconcile.length} transactions.`);
      setSelectedTxKeys(new Set());
      fetchReconciliation();
    } catch (err) {
      setError(err.message || 'Failed to bulk reconcile.');
    }
  };

  // Confirm Unmatch
  const handleConfirmUnmatch = async () => {
    if (!selectedCompany?._id || !unmatchModal.item) return;

    try {
      setError(null);
      await bankingApi.unmatchTransaction(selectedCompany._id, {
        voucherId: unmatchModal.item.voucherId,
        voucherEntryId: unmatchModal.item.voucherEntryId,
        reason: unmatchModal.reason || 'Reconciliation reversed',
      });
      setSuccessMessage(`Transaction ${unmatchModal.item.voucherNumber} unreconciled.`);
      setUnmatchModal({ isOpen: false, item: null, reason: '' });
      fetchReconciliation();
    } catch (err) {
      setError(err.message || 'Failed to unmatch transaction.');
    }
  };

  // Auto-Match Trigger
  const handleAutoMatch = async () => {
    if (!selectedCompany?._id || !selectedBankLedgerId) return;

    try {
      setError(null);
      const res = await bankingApi.autoMatch(selectedCompany._id, {
        bankLedgerId: selectedBankLedgerId,
        maxDaysDiff: 15,
      });
      const data = res?.data || res || {};
      setSuccessMessage(`Auto-matching complete: Matched ${data.matchedCount || 0} transaction(s).`);
      fetchReconciliation();
    } catch (err) {
      setError(err.message || 'Auto-matching failed.');
    }
  };

  // Statement Pre-Import Validation Helper
  const runStatementValidation = useCallback(
    async (rows, mapping) => {
      if (!selectedCompany?._id || !selectedBankLedgerId || !rows || rows.length === 0) return;
      try {
        setIsValidating(true);
        const res = await bankingApi.validateStatementRows(selectedCompany._id, {
          bankLedgerId: selectedBankLedgerId,
          rows,
          columnMapping: mapping,
        });
        const data = res?.data || res || {};
        setValidationSummary(data);
      } catch (err) {
        setValidationSummary(null);
        setError(err.message || 'Failed to check the statement rows.');
      } finally {
        setIsValidating(false);
      }
    },
    [selectedCompany?._id, selectedBankLedgerId]
  );

  // Handle CSV file upload for statement import
  const handleFileUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    setImportFile(file);
    setValidationSummary(null);

    const reader = new FileReader();
    reader.onload = async (evt) => {
      const csvText = evt.target.result;
      try {
        const res = await bankingApi.parseStatementPreview(selectedCompany._id, { csvContent: csvText });
        const data = res?.data || res || {};
        setImportPreview(data);

        const allRows = data.rows || [];
        setParsedRawRows(allRows);

        const detectedMapping = detectStatementColumns(data.headers || []);
        setColumnMapping(detectedMapping);

        // Run validation immediately
        runStatementValidation(allRows, detectedMapping);
      } catch (err) {
        setError(err.message || 'Failed to parse CSV preview.');
      }
    };
    reader.readAsText(file);
  };

  // Re-run validation when column mapping changes
  const handleColumnMappingChange = (newMapping) => {
    setColumnMapping(newMapping);
    if (parsedRawRows.length > 0) {
      runStatementValidation(parsedRawRows, newMapping);
    }
  };

  // Confirm Statement Import
  const handleConfirmImport = async () => {
    if (!selectedCompany?._id || !selectedBankLedgerId || !importPreview) return;

    try {
      setIsImporting(true);
      setError(null);

      const rowsToImport = parsedRawRows.length > 0 ? parsedRawRows : importPreview.sampleRows;

      const res = await bankingApi.importBankStatement(selectedCompany._id, {
        bankLedgerId: selectedBankLedgerId,
        fileName: importFile?.name || 'bank_statement.csv',
        rows: rowsToImport,
        columnMapping,
        duplicateCheck,
      });

      const data = res?.data || res || {};
      setSuccessMessage(
        `Import successful! Imported ${data.importedCount} entries. Skipped ${data.skippedDuplicatesCount} duplicates.` +
          (data.invalidCount > 0 ? ` ${data.invalidCount} row(s) could not be read and were left out.` : '')
      );
      setImportFile(null);
      setImportPreview(null);
      setParsedRawRows([]);
      setValidationSummary(null);

      // Switch to Transactions & Matching sub-tab and refresh
      setStatementSubTab('transactions');
      fetchStatementsList();
      fetchStatementEntries();
    } catch (err) {
      setError(err.message || 'Failed to import statement.');
    } finally {
      setIsImporting(false);
    }
  };

  // Open Candidate Vouchers Modal for Manual Matching
  const handleOpenManualMatch = async (entry) => {
    if (!selectedCompany?._id) return;
    setMatchingModalEntry(entry);
    setSelectedCandidate(null);
    setManualMatchRemarks('');
    setManualMarkReconciled(false);
    setCandidateSearch('');
    setIsCandidatesLoading(true);

    try {
      const res = await bankingApi.getCandidateVouchers(selectedCompany._id, entry._id);
      const data = res?.data || res || {};
      const candidates = data.candidates || [];
      setCandidateVouchers(candidates);

      // Only a voucher of the same amount can be matched
      setSelectedCandidate(candidates.find((c) => c.isExactAmount) || null);
    } catch (err) {
      setError(err.message || 'Failed to fetch candidate vouchers.');
    } finally {
      setIsCandidatesLoading(false);
    }
  };

  // Confirm Manual Match
  const handleConfirmManualMatch = async () => {
    if (!selectedCompany?._id || !matchingModalEntry || !selectedCandidate) return;

    try {
      setError(null);
      const res = await bankingApi.manualMatchStatementEntry(selectedCompany._id, {
        statementEntryId: matchingModalEntry._id,
        voucherId: selectedCandidate.voucherId,
        voucherEntryId: selectedCandidate.voucherEntryId,
        matchRemarks: manualMatchRemarks || 'Manually matched statement transaction',
        markReconciled: manualMarkReconciled,
      });

      const msg = res?.message || 'Transaction matched successfully.';
      setSuccessMessage(msg);
      setMatchingModalEntry(null);
      setSelectedCandidate(null);

      // Refresh statement entries and BRS data
      fetchStatementEntries();
      fetchStatementsList();
      fetchReconciliation();
    } catch (err) {
      setError(err.message || 'Failed to match statement entry.');
    }
  };

  // Confirm Unmatch Statement Entry
  const handleConfirmUnmatchStatementEntry = async () => {
    if (!selectedCompany?._id || !unmatchStatementModal.entry) return;

    try {
      setError(null);
      const res = await bankingApi.unmatchStatementEntry(
        selectedCompany._id,
        unmatchStatementModal.entry._id,
        { reason: unmatchStatementModal.reason || 'Unmatched by user' }
      );

      const msg = res?.message || 'Statement entry unmatched successfully.';
      setSuccessMessage(msg);
      setUnmatchStatementModal({ isOpen: false, entry: null, reason: '' });

      // Refresh statement entries and BRS data
      fetchStatementEntries();
      fetchStatementsList();
      fetchReconciliation();
    } catch (err) {
      setError(err.message || 'Failed to unmatch statement entry.');
    }
  };

  // Confirm Delete Statement Batch
  const handleConfirmDeleteStatement = async () => {
    if (!selectedCompany?._id || !deleteStatementModal.stmt) return;

    try {
      setError(null);
      const res = await bankingApi.deleteBankStatement(selectedCompany._id, deleteStatementModal.stmt._id);
      const msg = res?.message || 'Statement batch deleted successfully.';
      setSuccessMessage(msg);
      setDeleteStatementModal({ isOpen: false, stmt: null });

      // Refresh statements list and entries
      fetchStatementsList();
      fetchStatementEntries();
      fetchReconciliation();
    } catch (err) {
      setError(err.message || 'Failed to delete statement batch.');
    }
  };

  // Statement Auto-Match Action inside Statement Tab
  const handleRunStatementAutoMatch = async () => {
    if (!selectedCompany?._id || !selectedBankLedgerId) return;

    try {
      setIsAutoMatchingStatement(true);
      setError(null);
      const res = await bankingApi.autoMatch(selectedCompany._id, {
        bankLedgerId: selectedBankLedgerId,
        statementId: selectedStatementId && selectedStatementId !== 'all' ? selectedStatementId : undefined,
        maxDaysDiff: 15,
      });

      const data = res?.data || res || {};
      const count = data.matchedCount || 0;
      setSuccessMessage(`Auto-matching finished: ${count} statement transaction(s) matched.`);
      fetchStatementEntries();
      fetchStatementsList();
      fetchReconciliation();
    } catch (err) {
      setError(err.message || 'Auto-matching failed.');
    } finally {
      setIsAutoMatchingStatement(false);
    }
  };

  // Save Bank Account (Create / Edit)
  const handleSaveAccount = async (e) => {
    e.preventDefault();
    if (!selectedCompany?._id) return;

    try {
      setError(null);
      if (editingAccount) {
        await bankingApi.updateBankAccount(selectedCompany._id, editingAccount._id, accountFormData);
        setSuccessMessage(`Bank account "${accountFormData.name}" updated successfully.`);
      } else {
        await bankingApi.createBankAccount(selectedCompany._id, accountFormData);
        setSuccessMessage(`Bank account "${accountFormData.name}" created successfully.`);
      }
      setIsAccountModalOpen(false);
      setEditingAccount(null);
      fetchAccounts();
    } catch (err) {
      setError(err.message || 'Failed to save bank account.');
    }
  };

  // Open Edit Account Modal
  const openEditAccount = (acc) => {
    setEditingAccount(acc);
    setAccountFormData({
      name: acc.name,
      code: acc.code || '',
      accountNumber: acc.bankingDetails?.accountNumber || '',
      ifscCode: acc.bankingDetails?.ifscCode || '',
      bankName: acc.bankingDetails?.bankName || '',
      branchName: acc.bankingDetails?.branchName || '',
      accountType: acc.bankingDetails?.bankAccountType || 'Current',
      accountHolderName: acc.bankingDetails?.accountHolderName || acc.name,
      openingBalance: acc.openingBalance || 0,
      openingBalanceType: acc.openingBalanceType || 'Dr',
      isOverdraft: (acc.bankingDetails?.bankAccountType || '').toLowerCase().includes('overdraft'),
    });
    setIsAccountModalOpen(true);
  };

  // CSV Export for BRS
  const handleExportBRSCSV = () => {
    const headers = [
      'Voucher Date',
      'Voucher Number',
      'Voucher Type',
      'Cheque/Ref Number',
      'Particulars',
      'Debit (Deposit)',
      'Credit (Payment)',
      'Reconciliation Status',
      'Bank Date (Clearing Date)',
      'Remarks',
    ];

    const rows = (reconData.transactions || []).map((t) => [
      t.voucherDate ? t.voucherDate.slice(0, 10) : '',
      t.voucherNumber || '',
      t.voucherType || '',
      t.instrumentNumber || '',
      t.particulars || '',
      t.debit,
      t.credit,
      t.status,
      t.bankDate ? t.bankDate.slice(0, 10) : '',
      t.remarks || '',
    ]);

    downloadCsvBlob(`BRS_${selectedBankLedgerId}_${toDate}.csv`, buildCsvText(headers, rows));
  };

  // Print
  const handlePrint = () => {
    window.print();
  };

  // Toggle select transaction for batch reconciliation
  const toggleSelectTx = (key) => {
    setSelectedTxKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const openTransactions = (reconData.transactions || []).filter(isOpenTransaction);

  const toggleSelectAll = () => {
    if (selectedTxKeys.size === openTransactions.length) {
      setSelectedTxKeys(new Set());
    } else {
      setSelectedTxKeys(new Set(openTransactions.map((t) => t.key)));
    }
  };

  if (!VIEW_PERMISSIONS.some((p) => hasPermission(p))) {
    return (
      <UnauthorizedPage
        reason="You do not have permission to view Banking & Reconciliation."
        requiredPermission={VIEW_PERMISSIONS}
      />
    );
  }

  return (
    <div className="report-page-container" style={{ padding: '1.5rem', maxWidth: '1440px', margin: '0 auto' }}>
      {/* Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '1rem',
          marginBottom: '1.5rem',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: 8,
                backgroundColor: '#eff6ff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#2563eb',
              }}
            >
              <Landmark size={18} />
            </div>
            <h1 style={{ fontSize: '1.5rem', fontWeight: 700, color: '#0f172a', margin: 0 }}>
              Banking & Bank Reconciliation
            </h1>
            <span
              style={{
                fontSize: '0.75rem',
                padding: '2px 8px',
                borderRadius: 12,
                backgroundColor: '#eff6ff',
                color: '#1d4ed8',
                fontWeight: 600,
                border: '1px solid #bfdbfe',
              }}
            >
              {currentFYInfo.display}
            </span>
          </div>
          <p style={{ margin: 0, fontSize: '0.875rem', color: '#64748b' }}>
            Bank reconciliation (BRS), cheque tracking, deposits in transit, CSV statement import &amp; bank books.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => handleTabChange('import-statement')}
            className="btn btn-secondary"
            style={{
              padding: '0.45rem 0.85rem',
              fontSize: '0.825rem',
              backgroundColor: '#ecfdf5',
              border: '1px solid #a7f3d0',
              color: '#047857',
              fontWeight: 600,
              borderRadius: 6,
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              cursor: 'pointer',
            }}
          >
            <Upload size={14} style={{ color: '#059669' }} />
            Import Statement
          </button>

          <button
            type="button"
            onClick={handleExportBRSCSV}
            className="btn btn-secondary"
            style={{
              padding: '0.45rem 0.75rem',
              fontSize: '0.825rem',
              backgroundColor: '#ffffff',
              border: '1px solid #cbd5e1',
              color: '#334155',
              borderRadius: 6,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 5,
            }}
            title="Export CSV"
          >
            <Download size={14} />
            CSV
          </button>

          <button
            type="button"
            onClick={handlePrint}
            className="btn btn-secondary"
            style={{
              padding: '0.45rem 0.75rem',
              fontSize: '0.825rem',
              backgroundColor: '#ffffff',
              border: '1px solid #cbd5e1',
              color: '#334155',
              borderRadius: 6,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 5,
            }}
            title="Print Report"
          >
            <Printer size={14} />
          </button>

          <button
            type="button"
            onClick={fetchReconciliation}
            className="btn btn-secondary"
            style={{
              padding: '0.45rem 0.75rem',
              backgroundColor: '#ffffff',
              border: '1px solid #cbd5e1',
              color: '#334155',
              borderRadius: 6,
              cursor: 'pointer',
            }}
            title="Refresh"
          >
            <RotateCcw size={15} />
          </button>
        </div>
      </div>

      {error && <ErrorBanner error={error} onDismiss={() => setError(null)} />}

      {successMessage && (
        <div
          style={{
            backgroundColor: '#ecfdf5',
            border: '1px solid #a7f3d0',
            borderRadius: 8,
            padding: '0.75rem 1rem',
            marginBottom: '1rem',
            color: '#047857',
            fontSize: '0.875rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <CheckCircle2 size={16} />
            <span>{successMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMessage(null)}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#047857' }}
          >
            <X size={15} />
          </button>
        </div>
      )}

      {/* KPI Cards (BRS Summary) */}
      {(activeTab === 'reconciliation' || activeTab === 'brs-report') && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: '1rem',
            marginBottom: '1.5rem',
          }}
        >
          <div style={{ backgroundColor: '#ffffff', borderRadius: 8, padding: '1rem 1.25rem', border: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', gap: '1rem' }}>
            <div style={{ width: 44, height: 44, borderRadius: 8, backgroundColor: '#eff6ff', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#2563eb' }}>
              <BookOpen size={22} />
            </div>
            <div>
              <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>Book Balance</div>
              <div style={{ fontSize: '1.35rem', fontWeight: 700, color: '#0f172a' }}>
                ₹{formatCurrency(reconData.summary.bookBalance)}
              </div>
              <div style={{ fontSize: '0.75rem', color: '#64748b' }}>as of {formatDate(toDate)}</div>
            </div>
          </div>

          <div style={{ backgroundColor: '#ffffff', borderRadius: 8, padding: '1rem 1.25rem', border: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', gap: '1rem' }}>
            <div style={{ width: 44, height: 44, borderRadius: 8, backgroundColor: '#fef2f2', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#dc2626' }}>
              <ArrowUpRight size={22} />
            </div>
            <div>
              <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>Cheques Issued (Unpresented)</div>
              <div style={{ fontSize: '1.35rem', fontWeight: 700, color: '#b91c1c' }}>
                ₹{formatCurrency(reconData.summary.chequesIssuedNotPresented)}
              </div>
              <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{reconData.summary.chequesIssuedCount} pending cheques</div>
            </div>
          </div>

          <div style={{ backgroundColor: '#ffffff', borderRadius: 8, padding: '1rem 1.25rem', border: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', gap: '1rem' }}>
            <div style={{ width: 44, height: 44, borderRadius: 8, backgroundColor: '#f0fdf4', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#16a34a' }}>
              <ArrowDownLeft size={22} />
            </div>
            <div>
              <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>Deposits in Transit</div>
              <div style={{ fontSize: '1.35rem', fontWeight: 700, color: '#15803d' }}>
                ₹{formatCurrency(reconData.summary.depositsNotCredited)}
              </div>
              <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{reconData.summary.depositsCount} uncleared deposits</div>
            </div>
          </div>

          <div style={{ backgroundColor: '#ffffff', borderRadius: 8, padding: '1rem 1.25rem', border: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', gap: '1rem' }}>
            <div style={{ width: 44, height: 44, borderRadius: 8, backgroundColor: '#f1f5f9', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#2563eb' }}>
              <Landmark size={22} />
            </div>
            <div>
              <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>Bank Statement Balance</div>
              <div style={{ fontSize: '1.35rem', fontWeight: 700, color: '#1e3a8a' }}>
                ₹{formatCurrency(reconData.summary.bankStatementBalanceCalculated)}
              </div>
              <div style={{ fontSize: '0.75rem', color: reconData.summary.unreconciledCount === 0 ? '#16a34a' : '#d97706', fontWeight: 600 }}>
                {reconData.summary.unreconciledCount === 0 ? '✓ Fully Reconciled' : `${reconData.summary.unreconciledCount} pending`}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Navigation Tabs */}
      <div
        style={{
          backgroundColor: '#ffffff',
          borderRadius: 8,
          padding: '0.875rem 1.25rem',
          border: '1px solid #e2e8f0',
          marginBottom: '1rem',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem',
            borderBottom: '1px solid #f1f5f9',
            paddingBottom: '0.75rem',
            marginBottom: '0.75rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => handleTabChange('reconciliation')}
              style={{
                padding: '0.45rem 0.85rem',
                fontSize: '0.825rem',
                fontWeight: 600,
                borderRadius: 6,
                border: activeTab === 'reconciliation' ? '1px solid #2563eb' : '1px solid #e2e8f0',
                backgroundColor: activeTab === 'reconciliation' ? '#eff6ff' : '#ffffff',
                color: activeTab === 'reconciliation' ? '#1d4ed8' : '#475569',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              <CheckSquare size={14} />
              Bank Reconciliation (BRS)
            </button>

            <button
              type="button"
              onClick={() => handleTabChange('accounts')}
              style={{
                padding: '0.45rem 0.85rem',
                fontSize: '0.825rem',
                fontWeight: 600,
                borderRadius: 6,
                border: activeTab === 'accounts' ? '1px solid #2563eb' : '1px solid #e2e8f0',
                backgroundColor: activeTab === 'accounts' ? '#eff6ff' : '#ffffff',
                color: activeTab === 'accounts' ? '#1d4ed8' : '#475569',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              <CreditCard size={14} />
              Bank Accounts Master
            </button>

            <button
              type="button"
              onClick={() => handleTabChange('import-statement')}
              style={{
                padding: '0.45rem 0.85rem',
                fontSize: '0.825rem',
                fontWeight: 600,
                borderRadius: 6,
                border: activeTab === 'import-statement' ? '1px solid #2563eb' : '1px solid #e2e8f0',
                backgroundColor: activeTab === 'import-statement' ? '#eff6ff' : '#ffffff',
                color: activeTab === 'import-statement' ? '#1d4ed8' : '#475569',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              <Upload size={14} />
              Statement Import & Matching
            </button>

            <button
              type="button"
              onClick={() => handleTabChange('brs-report')}
              style={{
                padding: '0.45rem 0.85rem',
                fontSize: '0.825rem',
                fontWeight: 600,
                borderRadius: 6,
                border: activeTab === 'brs-report' ? '1px solid #2563eb' : '1px solid #e2e8f0',
                backgroundColor: activeTab === 'brs-report' ? '#eff6ff' : '#ffffff',
                color: activeTab === 'brs-report' ? '#1d4ed8' : '#475569',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              <FileCheck size={14} />
              BRS Statement Report
            </button>

            <button
              type="button"
              onClick={() => handleTabChange('bank-cash-book')}
              style={{
                padding: '0.45rem 0.85rem',
                fontSize: '0.825rem',
                fontWeight: 600,
                borderRadius: 6,
                border: activeTab === 'bank-cash-book' ? '1px solid #2563eb' : '1px solid #e2e8f0',
                backgroundColor: activeTab === 'bank-cash-book' ? '#eff6ff' : '#ffffff',
                color: activeTab === 'bank-cash-book' ? '#1d4ed8' : '#475569',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              <BookOpen size={14} />
              Bank & Cash Books
            </button>

            <button
              type="button"
              onClick={() => handleTabChange('audit-trail')}
              style={{
                padding: '0.45rem 0.85rem',
                fontSize: '0.825rem',
                fontWeight: 600,
                borderRadius: 6,
                border: activeTab === 'audit-trail' ? '1px solid #2563eb' : '1px solid #e2e8f0',
                backgroundColor: activeTab === 'audit-trail' ? '#eff6ff' : '#ffffff',
                color: activeTab === 'audit-trail' ? '#1d4ed8' : '#475569',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              <History size={14} />
              Audit Log
            </button>
          </div>
        </div>

        {/* Filter Bar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem',
          }}
        >
          {/* Bank Ledger Selector */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: 600 }}>Bank Account:</span>
            <select
              value={selectedBankLedgerId}
              onChange={(e) => setSelectedBankLedgerId(e.target.value)}
              style={{
                padding: '0.4rem 0.75rem',
                fontSize: '0.825rem',
                borderRadius: 6,
                border: '1px solid #cbd5e1',
                backgroundColor: '#ffffff',
                fontWeight: 600,
                color: '#0f172a',
                minWidth: 220,
              }}
            >
              {bankAccounts.length === 0 && <option value="">No bank accounts configured</option>}
              {bankAccounts.map((b) => (
                <option key={b._id} value={b._id}>
                  {b.name} ({b.bankingDetails?.accountNumber ? `A/c: ${b.bankingDetails.accountNumber}` : 'Bank'})
                </option>
              ))}
            </select>
          </div>

          {/* Date Range & Status Filters */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: 500 }}>From:</span>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                style={{
                  padding: '0.35rem 0.65rem',
                  fontSize: '0.825rem',
                  borderRadius: 6,
                  border: '1px solid #cbd5e1',
                  backgroundColor: '#ffffff',
                }}
              />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: 500 }}>To:</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                style={{
                  padding: '0.35rem 0.65rem',
                  fontSize: '0.825rem',
                  borderRadius: 6,
                  border: '1px solid #cbd5e1',
                  backgroundColor: '#ffffff',
                }}
              />
            </div>

            {activeTab === 'reconciliation' && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: 500 }}>Status:</span>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  style={{
                    padding: '0.35rem 0.65rem',
                    fontSize: '0.825rem',
                    borderRadius: 6,
                    border: '1px solid #cbd5e1',
                    backgroundColor: '#ffffff',
                  }}
                >
                  <option value="all">All Transactions</option>
                  <option value="unreconciled">Unreconciled Only</option>
                  <option value="reconciled">Reconciled Only</option>
                </select>
              </div>
            )}

            <div style={{ position: 'relative', minWidth: 200 }}>
              <Search
                size={14}
                style={{
                  position: 'absolute',
                  left: 9,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: '#94a3b8',
                }}
              />
              <input
                type="text"
                placeholder="Search narration, ref #..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                style={{
                  width: '100%',
                  paddingLeft: 28,
                  paddingRight: 8,
                  paddingTop: 5,
                  paddingBottom: 5,
                  fontSize: '0.825rem',
                  borderRadius: 6,
                  border: '1px solid #cbd5e1',
                }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* TAB CONTENTS */}
      {!selectedCompany?._id ? (
        <div style={{ padding: '3.5rem 1rem', textAlign: 'center', backgroundColor: '#ffffff', borderRadius: 8, border: '1px solid #e2e8f0' }}>
          <Landmark size={38} style={{ color: '#cbd5e1', marginBottom: '0.75rem' }} />
          <div style={{ fontWeight: 600, color: '#334155', fontSize: '1rem' }}>No Company Selected</div>
          <p style={{ fontSize: '0.875rem', color: '#94a3b8', margin: '0.35rem 0 0 0' }}>
            Please select an active company from the header dropdown to access Banking & Bank Reconciliation.
          </p>
        </div>
      ) : loading && (activeTab === 'reconciliation' || activeTab === 'brs-report') ? (
        <div style={{ padding: '3rem', textAlign: 'center', backgroundColor: '#ffffff', borderRadius: 8, border: '1px solid #e2e8f0' }}>
          <LoadingState message="Loading bank reconciliation balances & vouchers..." />
        </div>
      ) : (
        <>
          {/* TAB 1: BANK RECONCILIATION STATEMENT (BRS) */}
          {activeTab === 'reconciliation' && (
            <div
              style={{
                backgroundColor: '#ffffff',
                borderRadius: 8,
                border: '1px solid #e2e8f0',
                boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
                overflow: 'hidden',
              }}
            >
              {/* Batch Action Bar */}
              <div
                style={{
                  padding: '0.75rem 1rem',
                  backgroundColor: '#f8fafc',
                  borderBottom: '1px solid #e2e8f0',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '0.75rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <button
                    type="button"
                    onClick={handleAutoMatch}
                    className="btn btn-secondary"
                    style={{
                      padding: '0.35rem 0.75rem',
                      fontSize: '0.8rem',
                      backgroundColor: '#eff6ff',
                      color: '#1d4ed8',
                      border: '1px solid #bfdbfe',
                      borderRadius: 6,
                      fontWeight: 600,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 5,
                    }}
                    title="Auto-match with imported statement transactions"
                  >
                    <CheckSquare size={14} />
                    Auto-Match with Statement
                  </button>

                  {selectedTxKeys.size > 0 && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ fontSize: '0.8rem', color: '#475569', fontWeight: 600 }}>
                        {selectedTxKeys.size} selected:
                      </span>
                      <input
                        type="date"
                        value={bulkBankDate}
                        onChange={(e) => setBulkBankDate(e.target.value)}
                        style={{
                          padding: '0.3rem 0.5rem',
                          fontSize: '0.8rem',
                          borderRadius: 4,
                          border: '1px solid #cbd5e1',
                        }}
                      />
                      <button
                        type="button"
                        onClick={handleBulkReconcile}
                        style={{
                          padding: '0.35rem 0.75rem',
                          fontSize: '0.8rem',
                          backgroundColor: '#16a34a',
                          color: '#ffffff',
                          border: 'none',
                          borderRadius: 6,
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        Reconcile Selected
                      </button>
                    </div>
                  )}
                </div>

                <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
                  Showing {reconData.transactions.length} transaction(s)
                </div>
              </div>

              {/* Transactions Table */}
              {reconData.transactions.length === 0 ? (
                <div style={{ padding: '3.5rem', textAlign: 'center', color: '#64748b' }}>
                  <FileText size={36} style={{ color: '#cbd5e1', marginBottom: '0.5rem' }} />
                  <div style={{ fontWeight: 600, color: '#334155' }}>No transactions found</div>
                  <p style={{ fontSize: '0.85rem', color: '#94a3b8', margin: '0.25rem 0 0 0' }}>
                    There are no posted Payment, Receipt or Contra vouchers impacting this bank ledger in the selected period.
                  </p>
                </div>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.825rem' }}>
                    <thead>
                      <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569' }}>
                        <th style={{ padding: '0.65rem 0.75rem', width: 34, textAlign: 'center' }}>
                          <input
                            type="checkbox"
                            checked={selectedTxKeys.size > 0 && selectedTxKeys.size === openTransactions.length}
                            onChange={toggleSelectAll}
                          />
                        </th>
                        <th style={{ padding: '0.65rem 0.75rem', fontWeight: 600 }}>Voucher Date</th>
                        <th style={{ padding: '0.65rem 0.75rem', fontWeight: 600 }}>Voucher No / Type</th>
                        <th style={{ padding: '0.65rem 0.75rem', fontWeight: 600 }}>Cheque / Ref No</th>
                        <th style={{ padding: '0.65rem 1rem', fontWeight: 600 }}>Particulars (Opposing Ledger)</th>
                        <th style={{ padding: '0.65rem 0.75rem', fontWeight: 600, textAlign: 'right' }}>Debit (Deposit)</th>
                        <th style={{ padding: '0.65rem 0.75rem', fontWeight: 600, textAlign: 'right' }}>Credit (Payment)</th>
                        <th style={{ padding: '0.65rem 0.75rem', fontWeight: 600, textAlign: 'center' }}>Status</th>
                        <th style={{ padding: '0.65rem 0.75rem', fontWeight: 600, minWidth: 140 }}>Bank Date (Clearing)</th>
                        <th style={{ padding: '0.65rem 0.75rem', fontWeight: 600 }}>Remarks</th>
                        <th style={{ padding: '0.65rem 0.75rem', fontWeight: 600, textAlign: 'center' }}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {reconData.transactions.map((tx) => {
                        const isSelected = selectedTxKeys.has(tx.key);
                        const isReconciled = tx.status === 'reconciled';
                        const isCleared = !isOpenTransaction(tx);
                        return (
                          <tr
                            key={tx.key}
                            style={{
                              borderBottom: '1px solid #f1f5f9',
                              backgroundColor: isSelected ? '#f0fdf4' : isReconciled ? '#ffffff' : '#fffbeb',
                            }}
                          >
                            <td style={{ padding: '0.65rem 0.75rem', textAlign: 'center' }}>
                              <input
                                type="checkbox"
                                checked={isSelected}
                                disabled={isCleared}
                                onChange={() => toggleSelectTx(tx.key)}
                              />
                            </td>

                            <td style={{ padding: '0.65rem 0.75rem', color: '#334155', fontWeight: 500 }}>
                              {formatDate(tx.voucherDate)}
                              {tx.isBroughtForward && (
                                <div style={{ fontSize: '0.7rem', color: '#b45309' }}>Earlier period</div>
                              )}
                            </td>

                            <td style={{ padding: '0.65rem 0.75rem' }}>
                              <div style={{ fontWeight: 600, color: '#2563eb' }}>{tx.voucherNumber}</div>
                              <div style={{ fontSize: '0.725rem', color: '#64748b' }}>{tx.voucherType}</div>
                            </td>

                            <td style={{ padding: '0.65rem 0.75rem', color: '#475569' }}>
                              <div style={{ fontWeight: 600 }}>{tx.instrumentNumber || '-'}</div>
                              {tx.instrumentDate && (
                                <div style={{ fontSize: '0.725rem', color: '#64748b' }}>
                                  Dt: {formatDate(tx.instrumentDate)}
                                </div>
                              )}
                            </td>

                            <td style={{ padding: '0.65rem 1rem' }}>
                              <div style={{ fontWeight: 600, color: '#0f172a' }}>{tx.particulars}</div>
                              {tx.narration && (
                                <div style={{ fontSize: '0.725rem', color: '#64748b', maxWidth: 240, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  {tx.narration}
                                </div>
                              )}
                            </td>

                            <td style={{ padding: '0.65rem 0.75rem', textAlign: 'right', fontWeight: 600, color: tx.debit > 0 ? '#15803d' : '#94a3b8' }}>
                              {tx.debit > 0 ? `₹${formatCurrency(tx.debit)}` : '-'}
                            </td>

                            <td style={{ padding: '0.65rem 0.75rem', textAlign: 'right', fontWeight: 600, color: tx.credit > 0 ? '#b91c1c' : '#94a3b8' }}>
                              {tx.credit > 0 ? `₹${formatCurrency(tx.credit)}` : '-'}
                            </td>

                            <td style={{ padding: '0.65rem 0.75rem', textAlign: 'center' }}>
                              <span
                                style={{
                                  fontSize: '0.725rem',
                                  padding: '2px 8px',
                                  borderRadius: 12,
                                  fontWeight: 600,
                                  backgroundColor: isReconciled ? '#ecfdf5' : '#fef3c7',
                                  color: isReconciled ? '#047857' : '#b45309',
                                }}
                              >
                                {isReconciled ? 'Reconciled' : 'Unreconciled'}
                              </span>
                            </td>

                            <td style={{ padding: '0.65rem 0.75rem' }}>
                              {isCleared ? (
                                <div>
                                  <div style={{ fontWeight: 600, color: '#047857' }}>
                                    {formatDate(tx.bankDate || tx.clearedOn)}
                                  </div>
                                  <div style={{ fontSize: '0.7rem', color: '#64748b' }}>
                                    {!isReconciled
                                      ? 'Cleared after this period'
                                      : tx.matchType === 'statement_exact'
                                        ? 'Statement Match'
                                        : 'Manual'}
                                  </div>
                                </div>
                              ) : (
                                <input
                                  type="date"
                                  value={editingBankDates[tx.key] || toDate}
                                  onChange={(e) =>
                                    setEditingBankDates((prev) => ({ ...prev, [tx.key]: e.target.value }))
                                  }
                                  style={{
                                    padding: '0.25rem 0.45rem',
                                    fontSize: '0.75rem',
                                    borderRadius: 4,
                                    border: '1px solid #cbd5e1',
                                    backgroundColor: '#ffffff',
                                  }}
                                />
                              )}
                            </td>

                            <td style={{ padding: '0.65rem 0.75rem' }}>
                              {isCleared ? (
                                <span style={{ color: '#475569', fontSize: '0.75rem' }}>{tx.remarks || '-'}</span>
                              ) : (
                                <input
                                  type="text"
                                  placeholder="Notes..."
                                  value={editingRemarks[tx.key] || ''}
                                  onChange={(e) =>
                                    setEditingRemarks((prev) => ({ ...prev, [tx.key]: e.target.value }))
                                  }
                                  style={{
                                    padding: '0.25rem 0.45rem',
                                    fontSize: '0.75rem',
                                    borderRadius: 4,
                                    border: '1px solid #cbd5e1',
                                    width: 110,
                                  }}
                                />
                              )}
                            </td>

                            <td style={{ padding: '0.65rem 0.75rem', textAlign: 'center' }}>
                              {isCleared ? (
                                <button
                                  type="button"
                                  onClick={() => setUnmatchModal({ isOpen: true, item: tx, reason: '' })}
                                  style={{
                                    padding: '0.25rem 0.5rem',
                                    fontSize: '0.725rem',
                                    backgroundColor: '#fff1f2',
                                    color: '#e11d48',
                                    border: '1px solid #fecdd3',
                                    borderRadius: 4,
                                    cursor: 'pointer',
                                    fontWeight: 600,
                                  }}
                                  title="Unmatch / reverse reconciliation"
                                >
                                  Unmatch
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleReconcileSingle(tx)}
                                  style={{
                                    padding: '0.25rem 0.5rem',
                                    fontSize: '0.725rem',
                                    backgroundColor: '#16a34a',
                                    color: '#ffffff',
                                    border: 'none',
                                    borderRadius: 4,
                                    cursor: 'pointer',
                                    fontWeight: 600,
                                  }}
                                  title="Mark as reconciled"
                                >
                                  Reconcile
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: BANK ACCOUNTS MASTER */}
          {activeTab === 'accounts' && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '1rem' }}>
                <button
                  type="button"
                  onClick={() => {
                    setEditingAccount(null);
                    setAccountFormData({
                      name: '',
                      code: '',
                      accountNumber: '',
                      ifscCode: '',
                      bankName: '',
                      branchName: '',
                      accountType: 'Current',
                      accountHolderName: '',
                      openingBalance: 0,
                      openingBalanceType: 'Dr',
                      isOverdraft: false,
                    });
                    setIsAccountModalOpen(true);
                  }}
                  className="btn btn-primary"
                  style={{
                    padding: '0.45rem 0.85rem',
                    fontSize: '0.825rem',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    backgroundColor: '#2563eb',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: 6,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  <Plus size={15} />
                  Add Bank Account
                </button>
              </div>

              <div
                style={{
                  backgroundColor: '#ffffff',
                  borderRadius: 8,
                  border: '1px solid #e2e8f0',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
                  overflow: 'hidden',
                }}
              >
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
                    <thead>
                      <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569' }}>
                        <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Ledger / Bank Name</th>
                        <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Account Number</th>
                        <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>IFSC Code</th>
                        <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Branch</th>
                        <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Account Type</th>
                        <th style={{ padding: '0.75rem 1rem', fontWeight: 600, textAlign: 'right' }}>Opening Balance</th>
                        <th style={{ padding: '0.75rem 1rem', fontWeight: 600, textAlign: 'right' }}>Current Balance</th>
                        <th style={{ padding: '0.75rem 1rem', fontWeight: 600, textAlign: 'center' }}>Unreconciled</th>
                        <th style={{ padding: '0.75rem 1rem', fontWeight: 600, textAlign: 'center' }}>Status</th>
                        <th style={{ padding: '0.75rem 1rem', fontWeight: 600, textAlign: 'center' }}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {bankAccounts.map((b) => (
                        <tr key={b._id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                          <td style={{ padding: '0.75rem 1rem' }}>
                            <div style={{ fontWeight: 600, color: '#0f172a' }}>{b.name}</div>
                            <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                              {b.bankingDetails?.bankName || 'Commercial Bank'} {b.code ? `• Code: ${b.code}` : ''}
                            </div>
                          </td>
                          <td style={{ padding: '0.75rem 1rem', fontWeight: 600, color: '#2563eb' }}>
                            {b.bankingDetails?.accountNumber || '-'}
                          </td>
                          <td style={{ padding: '0.75rem 1rem', color: '#475569' }}>
                            {b.bankingDetails?.ifscCode || '-'}
                          </td>
                          <td style={{ padding: '0.75rem 1rem', color: '#475569' }}>
                            {b.bankingDetails?.branchName || '-'}
                          </td>
                          <td style={{ padding: '0.75rem 1rem' }}>
                            <span
                              style={{
                                fontSize: '0.725rem',
                                padding: '2px 8px',
                                borderRadius: 12,
                                fontWeight: 600,
                                backgroundColor: '#eff6ff',
                                color: '#1d4ed8',
                              }}
                            >
                              {b.bankingDetails?.bankAccountType || 'Bank'}
                            </span>
                          </td>
                          <td style={{ padding: '0.75rem 1rem', textAlign: 'right', color: '#475569' }}>
                            ₹{formatCurrency(b.openingBalance)} ({b.openingBalanceType})
                          </td>
                          <td style={{ padding: '0.75rem 1rem', textAlign: 'right', fontWeight: 700, color: b.currentBalance >= 0 ? '#15803d' : '#b91c1c' }}>
                            ₹{formatCurrency(b.currentBalance)} ({b.balanceType})
                          </td>
                          <td style={{ padding: '0.75rem 1rem', textAlign: 'center' }}>
                            <span style={{ fontWeight: 600, color: b.unreconciledCount > 0 ? '#b91c1c' : '#16a34a' }}>
                              {b.unreconciledCount}
                            </span>
                          </td>
                          <td style={{ padding: '0.75rem 1rem', textAlign: 'center' }}>
                            <span
                              style={{
                                fontSize: '0.725rem',
                                padding: '2px 8px',
                                borderRadius: 12,
                                fontWeight: 600,
                                backgroundColor: b.isActive ? '#ecfdf5' : '#f1f5f9',
                                color: b.isActive ? '#047857' : '#64748b',
                              }}
                            >
                              {b.isActive ? 'Active' : 'Inactive'}
                            </span>
                          </td>
                          <td style={{ padding: '0.75rem 1rem', textAlign: 'center' }}>
                            <button
                              type="button"
                              onClick={() => openEditAccount(b)}
                              style={{
                                padding: '0.3rem 0.6rem',
                                fontSize: '0.75rem',
                                backgroundColor: '#ffffff',
                                border: '1px solid #cbd5e1',
                                borderRadius: 4,
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                              }}
                            >
                              <Edit2 size={13} />
                              Edit
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: STATEMENT IMPORT & MATCHING */}
          {activeTab === 'import-statement' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              {/* Sub-navigation Header */}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  backgroundColor: '#ffffff',
                  padding: '1rem 1.25rem',
                  borderRadius: 8,
                  border: '1px solid #e2e8f0',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
                  flexWrap: 'wrap',
                  gap: '0.75rem',
                }}
              >
                <div>
                  <h3 style={{ fontSize: '1.15rem', fontWeight: 700, color: '#0f172a', margin: '0 0 0.25rem 0' }}>
                    Bank Statement Import & Transaction Matching
                  </h3>
                  <p style={{ fontSize: '0.825rem', color: '#64748b', margin: 0 }}>
                    Upload bank statement CSVs, auto-match against eligible vouchers, and manually match with candidate recommendations.
                  </p>
                </div>

                {/* Sub-tabs pills */}
                <div style={{ display: 'flex', gap: '0.5rem', backgroundColor: '#f1f5f9', padding: 4, borderRadius: 8 }}>
                  <button
                    type="button"
                    onClick={() => setStatementSubTab('transactions')}
                    style={{
                      padding: '0.4rem 0.9rem',
                      fontSize: '0.825rem',
                      fontWeight: 600,
                      borderRadius: 6,
                      border: 'none',
                      cursor: 'pointer',
                      backgroundColor: statementSubTab === 'transactions' ? '#ffffff' : 'transparent',
                      color: statementSubTab === 'transactions' ? '#1d4ed8' : '#475569',
                      boxShadow: statementSubTab === 'transactions' ? '0 1px 2px rgba(0,0,0,0.05)' : 'none',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <FileSpreadsheet size={15} />
                    Transactions & Matching
                    {statementSummary.unmatchedCount > 0 && (
                      <span
                        style={{
                          backgroundColor: '#fef3c7',
                          color: '#b45309',
                          padding: '1px 6px',
                          borderRadius: 10,
                          fontSize: '0.725rem',
                          fontWeight: 700,
                        }}
                      >
                        {statementSummary.unmatchedCount}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setStatementSubTab('upload')}
                    style={{
                      padding: '0.4rem 0.9rem',
                      fontSize: '0.825rem',
                      fontWeight: 600,
                      borderRadius: 6,
                      border: 'none',
                      cursor: 'pointer',
                      backgroundColor: statementSubTab === 'upload' ? '#ffffff' : 'transparent',
                      color: statementSubTab === 'upload' ? '#1d4ed8' : '#475569',
                      boxShadow: statementSubTab === 'upload' ? '0 1px 2px rgba(0,0,0,0.05)' : 'none',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <Upload size={15} />
                    Upload Statement (CSV)
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setStatementSubTab('history');
                      fetchStatementsList();
                    }}
                    style={{
                      padding: '0.4rem 0.9rem',
                      fontSize: '0.825rem',
                      fontWeight: 600,
                      borderRadius: 6,
                      border: 'none',
                      cursor: 'pointer',
                      backgroundColor: statementSubTab === 'history' ? '#ffffff' : 'transparent',
                      color: statementSubTab === 'history' ? '#1d4ed8' : '#475569',
                      boxShadow: statementSubTab === 'history' ? '0 1px 2px rgba(0,0,0,0.05)' : 'none',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <History size={15} />
                    Batch History ({statementsList.length})
                  </button>
                </div>
              </div>

              {/* SUB-VIEW 1: TRANSACTIONS & MATCHING */}
              {statementSubTab === 'transactions' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                  {/* KPI Cards */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.75rem' }}>
                    <div style={{ backgroundColor: '#ffffff', padding: '1rem', borderRadius: 8, border: '1px solid #e2e8f0', boxShadow: '0 1px 2px rgba(0,0,0,0.04)' }}>
                      <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>
                        Total Statement Rows
                      </div>
                      <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#0f172a', marginTop: 4 }}>
                        {statementSummary.totalCount}
                      </div>
                    </div>

                    <div style={{ backgroundColor: '#ffffff', padding: '1rem', borderRadius: 8, border: '1px solid #bbf7d0', boxShadow: '0 1px 2px rgba(0,0,0,0.04)' }}>
                      <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#15803d', textTransform: 'uppercase' }}>
                        Matched Transactions
                      </div>
                      <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#15803d', marginTop: 4 }}>
                        {statementSummary.matchedCount}
                      </div>
                    </div>

                    <div style={{ backgroundColor: '#ffffff', padding: '1rem', borderRadius: 8, border: '1px solid #fed7aa', boxShadow: '0 1px 2px rgba(0,0,0,0.04)' }}>
                      <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#c2410c', textTransform: 'uppercase' }}>
                        Unmatched Transactions
                      </div>
                      <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#ea580c', marginTop: 4 }}>
                        {statementSummary.unmatchedCount}
                      </div>
                    </div>

                    <div style={{ backgroundColor: '#ffffff', padding: '1rem', borderRadius: 8, border: '1px solid #e2e8f0', boxShadow: '0 1px 2px rgba(0,0,0,0.04)' }}>
                      <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>
                        Partially Matched
                      </div>
                      <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#0284c7', marginTop: 4 }}>
                        {statementSummary.partiallyMatchedCount}
                      </div>
                    </div>
                  </div>

                  {/* Filter & Action Bar */}
                  <div
                    style={{
                      backgroundColor: '#ffffff',
                      borderRadius: 8,
                      padding: '1rem 1.25rem',
                      border: '1px solid #e2e8f0',
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: '0.75rem',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                    }}
                  >
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center' }}>
                      {/* Bank Ledger Selector */}
                      <div>
                        <select
                          value={selectedBankLedgerId}
                          onChange={(e) => {
                            setSelectedBankLedgerId(e.target.value);
                            setSelectedStatementId('');
                          }}
                          style={{
                            padding: '0.45rem 0.75rem',
                            fontSize: '0.825rem',
                            borderRadius: 6,
                            border: '1px solid #cbd5e1',
                            fontWeight: 600,
                            color: '#1e293b',
                            backgroundColor: '#f8fafc',
                          }}
                        >
                          <option value="all">All Bank Accounts</option>
                          {bankAccounts.map((b) => (
                            <option key={b._id} value={b._id}>
                              {b.name} ({b.bankingDetails?.accountNumber ? `A/c ${b.bankingDetails.accountNumber.slice(-4)}` : 'Bank'})
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Statement Batch Selector */}
                      <div>
                        <select
                          value={selectedStatementId}
                          onChange={(e) => setSelectedStatementId(e.target.value)}
                          style={{
                            padding: '0.45rem 0.75rem',
                            fontSize: '0.825rem',
                            borderRadius: 6,
                            border: '1px solid #cbd5e1',
                            color: '#334155',
                          }}
                        >
                          <option value="">All Imported Batches</option>
                          {statementsList.map((s) => (
                            <option key={s._id} value={s._id}>
                              {s.fileName} ({formatDate(s.createdAt)} • {s.totalRows} rows)
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Status Pills */}
                      <div style={{ display: 'flex', gap: '0.25rem', backgroundColor: '#f1f5f9', padding: 3, borderRadius: 6 }}>
                        {[
                          { key: 'all', label: `All (${statementSummary.totalCount})` },
                          { key: 'unmatched', label: `Unmatched (${statementSummary.unmatchedCount})` },
                          { key: 'matched', label: `Matched (${statementSummary.matchedCount})` },
                          { key: 'partially_matched', label: `Partial (${statementSummary.partiallyMatchedCount})` },
                        ].map((st) => (
                          <button
                            key={st.key}
                            type="button"
                            onClick={() => setStatementStatusFilter(st.key)}
                            style={{
                              padding: '0.35rem 0.65rem',
                              fontSize: '0.775rem',
                              borderRadius: 4,
                              border: 'none',
                              cursor: 'pointer',
                              fontWeight: statementStatusFilter === st.key ? 700 : 500,
                              backgroundColor: statementStatusFilter === st.key ? '#ffffff' : 'transparent',
                              color: statementStatusFilter === st.key ? '#1d4ed8' : '#475569',
                              boxShadow: statementStatusFilter === st.key ? '0 1px 2px rgba(0,0,0,0.05)' : 'none',
                            }}
                          >
                            {st.label}
                          </button>
                        ))}
                      </div>

                      {/* Search */}
                      <div style={{ position: 'relative' }}>
                        <Search size={14} style={{ position: 'absolute', left: 8, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
                        <input
                          type="text"
                          placeholder="Search ref, desc, amount..."
                          value={statementSearch}
                          onChange={(e) => setStatementSearch(e.target.value)}
                          style={{
                            padding: '0.4rem 0.75rem 0.4rem 1.85rem',
                            fontSize: '0.8rem',
                            borderRadius: 6,
                            border: '1px solid #cbd5e1',
                            width: '200px',
                          }}
                        />
                      </div>
                    </div>

                    {/* Right side actions */}
                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                      <button
                        type="button"
                        onClick={handleRunStatementAutoMatch}
                        disabled={isAutoMatchingStatement}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 5,
                          padding: '0.45rem 0.9rem',
                          fontSize: '0.825rem',
                          backgroundColor: '#eff6ff',
                          color: '#1d4ed8',
                          border: '1px solid #bfdbfe',
                          borderRadius: 6,
                          fontWeight: 600,
                          cursor: isAutoMatchingStatement ? 'not-allowed' : 'pointer',
                        }}
                        title="Automatically matches eligible posted Payment, Receipt, and Contra vouchers"
                      >
                        <RefreshCw size={14} className={isAutoMatchingStatement ? 'spin' : ''} />
                        {isAutoMatchingStatement ? 'Matching...' : 'Auto-Match'}
                      </button>

                      <button
                        type="button"
                        onClick={() => setStatementSubTab('upload')}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 5,
                          padding: '0.45rem 0.9rem',
                          fontSize: '0.825rem',
                          backgroundColor: '#2563eb',
                          color: '#ffffff',
                          border: 'none',
                          borderRadius: 6,
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        <Upload size={14} />
                        Upload Statement
                      </button>
                    </div>
                  </div>

                  {/* Transactions Table */}
                  <div
                    style={{
                      backgroundColor: '#ffffff',
                      borderRadius: 8,
                      border: '1px solid #e2e8f0',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
                      overflow: 'hidden',
                    }}
                  >
                    {isStatementLoading ? (
                      <div style={{ padding: '3rem', textAlign: 'center', color: '#64748b' }}>
                        Loading statement transactions...
                      </div>
                    ) : statementEntries.length === 0 ? (
                      <div style={{ padding: '3.5rem 1rem', textAlign: 'center' }}>
                        <FileSpreadsheet size={42} style={{ color: '#cbd5e1', marginBottom: '0.75rem' }} />
                        <h4 style={{ margin: '0 0 0.5rem 0', color: '#1e293b', fontWeight: 600 }}>
                          No Statement Transactions Found
                        </h4>
                        <p style={{ margin: '0 0 1.25rem 0', color: '#64748b', fontSize: '0.85rem' }}>
                          Upload a bank statement CSV to start matching transactions against your accounting books.
                        </p>
                        <button
                          type="button"
                          onClick={() => setStatementSubTab('upload')}
                          style={{
                            padding: '0.5rem 1.25rem',
                            backgroundColor: '#2563eb',
                            color: '#ffffff',
                            borderRadius: 6,
                            border: 'none',
                            fontWeight: 600,
                            cursor: 'pointer',
                            fontSize: '0.825rem',
                          }}
                        >
                          Upload Bank Statement
                        </button>
                      </div>
                    ) : (
                      <div style={{ overflowX: 'auto' }}>
                        <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.825rem' }}>
                          <thead>
                            <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569' }}>
                              <th style={{ padding: '0.7rem 0.85rem', fontWeight: 600, width: '40px' }}>#</th>
                              <th style={{ padding: '0.7rem 0.85rem', fontWeight: 600 }}>Date</th>
                              <th style={{ padding: '0.7rem 0.85rem', fontWeight: 600 }}>Particulars / Description</th>
                              <th style={{ padding: '0.7rem 0.85rem', fontWeight: 600 }}>Ref / Chq No</th>
                              <th style={{ padding: '0.7rem 0.85rem', fontWeight: 600, textAlign: 'right' }}>Withdrawal (Dr)</th>
                              <th style={{ padding: '0.7rem 0.85rem', fontWeight: 600, textAlign: 'right' }}>Deposit (Cr)</th>
                              <th style={{ padding: '0.7rem 0.85rem', fontWeight: 600, textAlign: 'right' }}>Balance</th>
                              <th style={{ padding: '0.7rem 0.85rem', fontWeight: 600, textAlign: 'center' }}>Match Status</th>
                              <th style={{ padding: '0.7rem 0.85rem', fontWeight: 600 }}>Matched Book Voucher</th>
                              <th style={{ padding: '0.7rem 0.85rem', fontWeight: 600, textAlign: 'center' }}>Actions</th>
                            </tr>
                          </thead>
                          <tbody>
                            {statementEntries.map((e, idx) => {
                              const isMatched = e.status === 'matched' || e.status === 'partially_matched';
                              return (
                                <tr
                                  key={e._id}
                                  style={{
                                    borderBottom: '1px solid #f1f5f9',
                                    backgroundColor: isMatched ? '#fcfdfa' : '#ffffff',
                                  }}
                                >
                                  <td style={{ padding: '0.7rem 0.85rem', color: '#94a3b8', fontSize: '0.75rem' }}>
                                    {e.rowNumber || idx + 1}
                                  </td>
                                  <td style={{ padding: '0.7rem 0.85rem', fontWeight: 600, color: '#334155', whiteSpace: 'nowrap' }}>
                                    {formatDate(e.date)}
                                  </td>
                                  <td style={{ padding: '0.7rem 0.85rem', color: '#1e293b', maxWidth: 280 }}>
                                    <div style={{ fontWeight: 500 }}>{e.narration || '-'}</div>
                                    {e.bankLedger?.name && (
                                      <div style={{ fontSize: '0.725rem', color: '#64748b' }}>
                                        A/c: {e.bankLedger.name}
                                      </div>
                                    )}
                                  </td>
                                  <td style={{ padding: '0.7rem 0.85rem', color: '#475569', fontWeight: 600, fontFamily: 'monospace' }}>
                                    {e.referenceNumber || '-'}
                                  </td>
                                  <td style={{ padding: '0.7rem 0.85rem', textAlign: 'right', fontWeight: 600, color: e.withdrawal > 0 ? '#dc2626' : '#94a3b8' }}>
                                    {e.withdrawal > 0 ? `₹${formatCurrency(e.withdrawal)}` : '-'}
                                  </td>
                                  <td style={{ padding: '0.7rem 0.85rem', textAlign: 'right', fontWeight: 600, color: e.deposit > 0 ? '#16a34a' : '#94a3b8' }}>
                                    {e.deposit > 0 ? `₹${formatCurrency(e.deposit)}` : '-'}
                                  </td>
                                  <td style={{ padding: '0.7rem 0.85rem', textAlign: 'right', color: '#64748b' }}>
                                    {e.balance !== null && e.balance !== undefined ? `₹${formatCurrency(e.balance)}` : '-'}
                                  </td>
                                  <td style={{ padding: '0.7rem 0.85rem', textAlign: 'center' }}>
                                    {e.status === 'matched' ? (
                                      <span
                                        style={{
                                          padding: '2px 8px',
                                          borderRadius: 12,
                                          fontSize: '0.725rem',
                                          fontWeight: 700,
                                          backgroundColor: '#ecfdf5',
                                          color: '#059669',
                                          display: 'inline-flex',
                                          alignItems: 'center',
                                          gap: 3,
                                        }}
                                      >
                                        <CheckCircle2 size={12} />
                                        Matched {e.matchType ? `(${e.matchType})` : ''}
                                      </span>
                                    ) : e.status === 'partially_matched' ? (
                                      <span
                                        style={{
                                          padding: '2px 8px',
                                          borderRadius: 12,
                                          fontSize: '0.725rem',
                                          fontWeight: 700,
                                          backgroundColor: '#fffbeb',
                                          color: '#d97706',
                                        }}
                                      >
                                        Partial Match
                                      </span>
                                    ) : (
                                      <span
                                        style={{
                                          padding: '2px 8px',
                                          borderRadius: 12,
                                          fontSize: '0.725rem',
                                          fontWeight: 600,
                                          backgroundColor: '#f1f5f9',
                                          color: '#64748b',
                                        }}
                                      >
                                        Unmatched
                                      </span>
                                    )}
                                  </td>
                                  <td style={{ padding: '0.7rem 0.85rem' }}>
                                    {e.matchedVoucherInfo ? (
                                      <div>
                                        <div style={{ fontWeight: 700, color: '#1d4ed8', fontFamily: 'monospace' }}>
                                          {e.matchedVoucherInfo.voucherNumber}
                                        </div>
                                        <div style={{ fontSize: '0.725rem', color: '#64748b' }}>
                                          {formatDate(e.matchedVoucherInfo.voucherDate)} • {e.matchedVoucherInfo.voucherType}
                                        </div>
                                        <div style={{ fontSize: '0.725rem', color: '#047857', fontWeight: 600 }}>
                                          ₹{formatCurrency(e.matchedVoucherInfo.amount)} ({e.matchedVoucherInfo.entryType})
                                        </div>
                                      </div>
                                    ) : (
                                      <span style={{ fontSize: '0.75rem', color: '#94a3b8', fontStyle: 'italic' }}>
                                        No voucher linked
                                      </span>
                                    )}
                                  </td>
                                  <td style={{ padding: '0.7rem 0.85rem', textAlign: 'center' }}>
                                    {!isMatched ? (
                                      <button
                                        type="button"
                                        onClick={() => handleOpenManualMatch(e)}
                                        style={{
                                          padding: '0.35rem 0.75rem',
                                          fontSize: '0.75rem',
                                          fontWeight: 600,
                                          backgroundColor: '#2563eb',
                                          color: '#ffffff',
                                          border: 'none',
                                          borderRadius: 5,
                                          cursor: 'pointer',
                                          display: 'inline-flex',
                                          alignItems: 'center',
                                          gap: 4,
                                        }}
                                      >
                                        <Link2 size={13} />
                                        Match Voucher
                                      </button>
                                    ) : (
                                      <div style={{ display: 'inline-flex', gap: 6 }}>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setUnmatchStatementModal({
                                              isOpen: true,
                                              entry: e,
                                              reason: '',
                                            })
                                          }
                                          style={{
                                            padding: '0.3rem 0.6rem',
                                            fontSize: '0.725rem',
                                            fontWeight: 600,
                                            backgroundColor: '#ffffff',
                                            color: '#e11d48',
                                            border: '1px solid #fecdd3',
                                            borderRadius: 5,
                                            cursor: 'pointer',
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            gap: 4,
                                          }}
                                          title="Unmatch this statement entry from voucher"
                                        >
                                          <Unlink size={12} />
                                          Unmatch
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => handleOpenManualMatch(e)}
                                          style={{
                                            padding: '0.3rem 0.6rem',
                                            fontSize: '0.725rem',
                                            fontWeight: 600,
                                            backgroundColor: '#f8fafc',
                                            color: '#334155',
                                            border: '1px solid #cbd5e1',
                                            borderRadius: 5,
                                            cursor: 'pointer',
                                          }}
                                          title="Change matched voucher"
                                        >
                                          Rematch
                                        </button>
                                      </div>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* SUB-VIEW 2: UPLOAD & IMPORT STATEMENT */}
              {statementSubTab === 'upload' && (
                <div style={{ backgroundColor: '#ffffff', borderRadius: 8, padding: '1.75rem', border: '1px solid #e2e8f0' }}>
                  <div style={{ marginBottom: '1.5rem', borderBottom: '1px solid #e2e8f0', paddingBottom: '1rem' }}>
                    <h4 style={{ fontSize: '1.05rem', fontWeight: 700, color: '#0f172a', margin: '0 0 0.35rem 0' }}>
                      Import Bank Statement (CSV)
                    </h4>
                    <p style={{ fontSize: '0.85rem', color: '#64748b', margin: 0 }}>
                      Upload your official bank statement CSV file. Map the detected columns, review the pre-import validation summary, and save.
                      <strong> Note:</strong> Statement imports never create accounting vouchers or alter ledger balances automatically.
                    </p>
                  </div>

                  {/* Bank Account Selection for Import */}
                  <div style={{ marginBottom: '1.25rem', maxWidth: 400 }}>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: 4 }}>
                      Select Target Bank Account *
                    </label>
                    <select
                      value={selectedBankLedgerId}
                      onChange={(e) => setSelectedBankLedgerId(e.target.value)}
                      style={{
                        width: '100%',
                        padding: '0.5rem',
                        fontSize: '0.85rem',
                        borderRadius: 6,
                        border: '1px solid #cbd5e1',
                        fontWeight: 600,
                      }}
                    >
                      {bankAccounts.map((b) => (
                        <option key={b._id} value={b._id}>
                          {b.name} ({b.bankingDetails?.accountNumber ? `A/c ${b.bankingDetails.accountNumber}` : 'Bank'})
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Upload Dropzone */}
                  <div
                    style={{
                      border: '2px dashed #cbd5e1',
                      borderRadius: 8,
                      padding: '2.5rem',
                      textAlign: 'center',
                      backgroundColor: '#f8fafc',
                      marginBottom: '1.5rem',
                    }}
                  >
                    <Upload size={40} style={{ color: '#94a3b8', marginBottom: '0.75rem' }} />
                    <div style={{ fontWeight: 700, color: '#1e293b', fontSize: '0.95rem' }}>
                      {importFile ? importFile.name : 'Choose a CSV bank statement or drag and drop here'}
                    </div>
                    <p style={{ fontSize: '0.8rem', color: '#64748b', margin: '0.35rem 0 1.25rem 0' }}>
                      Supports HDFC, ICICI, SBI, Axis, Kotak, Bank of Baroda, and standard Indian/international CSV statements
                    </p>
                    <label
                      style={{
                        padding: '0.5rem 1.25rem',
                        fontSize: '0.85rem',
                        backgroundColor: '#2563eb',
                        color: '#ffffff',
                        borderRadius: 6,
                        fontWeight: 600,
                        cursor: 'pointer',
                        display: 'inline-block',
                      }}
                    >
                      Browse CSV File
                      <input type="file" accept=".csv" onChange={handleFileUpload} style={{ display: 'none' }} />
                    </label>
                  </div>

                  {/* Column Mapping & Validation Section */}
                  {importPreview && (
                    <div style={{ marginTop: '1.5rem' }}>
                      <h4 style={{ fontSize: '0.95rem', fontWeight: 700, color: '#0f172a', marginBottom: '0.75rem' }}>
                        Step 1: Map Statement Columns
                      </h4>
                      <p style={{ fontSize: '0.8rem', color: '#64748b', margin: '0 0 1rem 0' }}>
                        Columns have been auto-detected. Ensure each field points to the corresponding column header in your CSV.
                      </p>

                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                          gap: '0.85rem',
                          marginBottom: '1.5rem',
                          backgroundColor: '#f8fafc',
                          padding: '1.25rem',
                          borderRadius: 8,
                          border: '1px solid #e2e8f0',
                        }}
                      >
                        <div>
                          <label style={{ fontSize: '0.75rem', fontWeight: 600, color: '#475569', display: 'block', marginBottom: 4 }}>
                            Date Column:
                          </label>
                          <select
                            value={columnMapping.date}
                            onChange={(e) => handleColumnMappingChange({ ...columnMapping, date: e.target.value })}
                            style={{ width: '100%', padding: '0.4rem', fontSize: '0.825rem', borderRadius: 4, border: '1px solid #cbd5e1' }}
                          >
                            {importPreview.headers.map((h) => (
                              <option key={h} value={h}>
                                {h}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label style={{ fontSize: '0.75rem', fontWeight: 600, color: '#475569', display: 'block', marginBottom: 4 }}>
                            Description / Narration:
                          </label>
                          <select
                            value={columnMapping.narration}
                            onChange={(e) => handleColumnMappingChange({ ...columnMapping, narration: e.target.value })}
                            style={{ width: '100%', padding: '0.4rem', fontSize: '0.825rem', borderRadius: 4, border: '1px solid #cbd5e1' }}
                          >
                            <option value="">Not in this file</option>
                            {importPreview.headers.map((h) => (
                              <option key={h} value={h}>
                                {h}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label style={{ fontSize: '0.75rem', fontWeight: 600, color: '#475569', display: 'block', marginBottom: 4 }}>
                            Reference / Cheque No:
                          </label>
                          <select
                            value={columnMapping.referenceNumber}
                            onChange={(e) => handleColumnMappingChange({ ...columnMapping, referenceNumber: e.target.value })}
                            style={{ width: '100%', padding: '0.4rem', fontSize: '0.825rem', borderRadius: 4, border: '1px solid #cbd5e1' }}
                          >
                            <option value="">Not in this file</option>
                            {importPreview.headers.map((h) => (
                              <option key={h} value={h}>
                                {h}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label style={{ fontSize: '0.75rem', fontWeight: 600, color: '#475569', display: 'block', marginBottom: 4 }}>
                            Withdrawal (Debit):
                          </label>
                          <select
                            value={columnMapping.withdrawal}
                            onChange={(e) => handleColumnMappingChange({ ...columnMapping, withdrawal: e.target.value })}
                            style={{ width: '100%', padding: '0.4rem', fontSize: '0.825rem', borderRadius: 4, border: '1px solid #cbd5e1' }}
                          >
                            <option value="">
                              {columnMapping.amount ? `Taken from "${columnMapping.amount}"` : 'Not in this file'}
                            </option>
                            {importPreview.headers.map((h) => (
                              <option key={h} value={h}>
                                {h}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label style={{ fontSize: '0.75rem', fontWeight: 600, color: '#475569', display: 'block', marginBottom: 4 }}>
                            Deposit (Credit):
                          </label>
                          <select
                            value={columnMapping.deposit}
                            onChange={(e) => handleColumnMappingChange({ ...columnMapping, deposit: e.target.value })}
                            style={{ width: '100%', padding: '0.4rem', fontSize: '0.825rem', borderRadius: 4, border: '1px solid #cbd5e1' }}
                          >
                            <option value="">
                              {columnMapping.amount ? `Taken from "${columnMapping.amount}"` : 'Not in this file'}
                            </option>
                            {importPreview.headers.map((h) => (
                              <option key={h} value={h}>
                                {h}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label style={{ fontSize: '0.75rem', fontWeight: 600, color: '#475569', display: 'block', marginBottom: 4 }}>
                            Running Balance:
                          </label>
                          <select
                            value={columnMapping.balance}
                            onChange={(e) => handleColumnMappingChange({ ...columnMapping, balance: e.target.value })}
                            style={{ width: '100%', padding: '0.4rem', fontSize: '0.825rem', borderRadius: 4, border: '1px solid #cbd5e1' }}
                          >
                            <option value="">Not in this file</option>
                            {importPreview.headers.map((h) => (
                              <option key={h} value={h}>
                                {h}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {/* Step 2: Interactive Validation Summary Box */}
                      <h4 style={{ fontSize: '0.95rem', fontWeight: 700, color: '#0f172a', marginBottom: '0.75rem' }}>
                        Step 2: Pre-Import Validation Summary
                      </h4>

                      {isValidating ? (
                        <div style={{ padding: '1rem', backgroundColor: '#f8fafc', borderRadius: 6, color: '#64748b', fontSize: '0.85rem' }}>
                          Validating statement rows against existing transactions...
                        </div>
                      ) : validationSummary ? (
                        <div
                          style={{
                            backgroundColor: validationSummary.duplicateCount > 0 ? '#fffbeb' : '#f0fdf4',
                            border: `1px solid ${validationSummary.duplicateCount > 0 ? '#fde68a' : '#bbf7d0'}`,
                            borderRadius: 8,
                            padding: '1.25rem',
                            marginBottom: '1.5rem',
                          }}
                        >
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '1rem', marginBottom: '1rem' }}>
                            <div>
                              <div style={{ fontSize: '0.75rem', color: '#475569', fontWeight: 600 }}>TOTAL ROWS</div>
                              <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#0f172a' }}>
                                {validationSummary.totalRows}
                              </div>
                            </div>
                            <div>
                              <div style={{ fontSize: '0.75rem', color: '#15803d', fontWeight: 600 }}>VALID TO IMPORT</div>
                              <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#15803d' }}>
                                {validationSummary.validCount}
                              </div>
                            </div>
                            <div>
                              <div style={{ fontSize: '0.75rem', color: '#b45309', fontWeight: 600 }}>DUPLICATES DETECTED</div>
                              <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#b45309' }}>
                                {validationSummary.duplicateCount}
                              </div>
                            </div>
                            <div>
                              <div style={{ fontSize: '0.75rem', color: '#b91c1c', fontWeight: 600 }}>INVALID ROWS</div>
                              <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#b91c1c' }}>
                                {validationSummary.invalidCount}
                              </div>
                            </div>
                          </div>

                          {validationSummary.duplicateCount > 0 && (
                            <div style={{ fontSize: '0.8rem', color: '#92400e', borderTop: '1px solid #fde68a', paddingTop: '0.75rem' }}>
                              ⚠️ <strong>{validationSummary.duplicateCount} duplicate row(s)</strong> already exist in the database with matching date, amount, type, and reference. When duplicate check is enabled, these rows will be safely skipped.
                            </div>
                          )}

                          {validationSummary.warnings && validationSummary.warnings.length > 0 && (
                            <div style={{ fontSize: '0.775rem', color: '#b91c1c', marginTop: '0.5rem' }}>
                              {validationSummary.warnings.map((w, wIdx) => (
                                <div key={wIdx}>• Row {w.rowNumber}: {w.message}</div>
                              ))}
                            </div>
                          )}
                        </div>
                      ) : null}

                      {/* Step 3: Confirmation & Options */}
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.5rem', backgroundColor: '#f8fafc', padding: '1rem', borderRadius: 8 }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.85rem', color: '#334155', cursor: 'pointer', fontWeight: 500 }}>
                          <input
                            type="checkbox"
                            checked={duplicateCheck}
                            onChange={(e) => setDuplicateCheck(e.target.checked)}
                            style={{ width: 16, height: 16 }}
                          />
                          Skip duplicate transactions already in database
                        </label>

                        <button
                          type="button"
                          onClick={handleConfirmImport}
                          disabled={isImporting || (validationSummary && validationSummary.validCount === 0)}
                          style={{
                            padding: '0.55rem 1.5rem',
                            fontSize: '0.875rem',
                            backgroundColor: validationSummary && validationSummary.validCount === 0 ? '#94a3b8' : '#16a34a',
                            color: '#ffffff',
                            borderRadius: 6,
                            border: 'none',
                            fontWeight: 700,
                            cursor: isImporting || (validationSummary && validationSummary.validCount === 0) ? 'not-allowed' : 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6,
                          }}
                        >
                          <CheckCircle2 size={16} />
                          {isImporting ? 'Importing Statements...' : 'Confirm & Save Statement'}
                        </button>
                      </div>

                      {/* Sample Rows Preview Table */}
                      <h5 style={{ fontSize: '0.85rem', fontWeight: 700, color: '#334155', marginBottom: '0.5rem' }}>
                        File Preview (First {importPreview.sampleRows.length} rows of {importPreview.totalDetectedRows} total):
                      </h5>
                      <div style={{ overflowX: 'auto', border: '1px solid #e2e8f0', borderRadius: 6 }}>
                        <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.775rem' }}>
                          <thead>
                            <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                              {importPreview.headers.map((h) => (
                                <th key={h} style={{ padding: '0.55rem 0.75rem', fontWeight: 600, color: '#475569' }}>
                                  {h}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {importPreview.sampleRows.map((r, rIdx) => (
                              <tr key={rIdx} style={{ borderBottom: '1px solid #f1f5f9' }}>
                                {importPreview.headers.map((h) => (
                                  <td key={h} style={{ padding: '0.55rem 0.75rem', color: '#334155' }}>
                                    {r[h]}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* SUB-VIEW 3: BATCH IMPORT HISTORY */}
              {statementSubTab === 'history' && (
                <div style={{ backgroundColor: '#ffffff', borderRadius: 8, padding: '1.5rem', border: '1px solid #e2e8f0' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
                    <div>
                      <h4 style={{ fontSize: '1.05rem', fontWeight: 700, color: '#0f172a', margin: '0 0 0.25rem 0' }}>
                        Statement Batch Import History
                      </h4>
                      <p style={{ fontSize: '0.825rem', color: '#64748b', margin: 0 }}>
                        Review past statement uploads, view matched statistics, or trigger auto-matching per batch.
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => setStatementSubTab('upload')}
                      style={{
                        padding: '0.45rem 1rem',
                        fontSize: '0.825rem',
                        backgroundColor: '#2563eb',
                        color: '#ffffff',
                        border: 'none',
                        borderRadius: 6,
                        fontWeight: 600,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 5,
                      }}
                    >
                      <Upload size={14} />
                      Upload New File
                    </button>
                  </div>

                  {statementsList.length === 0 ? (
                    <div style={{ padding: '3rem', textAlign: 'center', color: '#64748b' }}>
                      No statement batches have been imported yet.
                    </div>
                  ) : (
                    <div style={{ overflowX: 'auto', border: '1px solid #e2e8f0', borderRadius: 6 }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.825rem' }}>
                        <thead>
                          <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569' }}>
                            <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>File Name</th>
                            <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Bank Ledger</th>
                            <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Statement Period</th>
                            <th style={{ padding: '0.75rem 1rem', fontWeight: 600, textAlign: 'center' }}>Total Rows</th>
                            <th style={{ padding: '0.75rem 1rem', fontWeight: 600, textAlign: 'center' }}>Matched Progress</th>
                            <th style={{ padding: '0.75rem 1rem', fontWeight: 600, textAlign: 'center' }}>Unmatched</th>
                            <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Imported At / By</th>
                            <th style={{ padding: '0.75rem 1rem', fontWeight: 600, textAlign: 'center' }}>Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {statementsList.map((st) => {
                            const pct = st.totalRows > 0 ? Math.round((st.matchedRows / st.totalRows) * 100) : 0;
                            return (
                              <tr key={st._id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                                <td style={{ padding: '0.75rem 1rem', fontWeight: 700, color: '#0f172a' }}>
                                  {st.fileName}
                                </td>
                                <td style={{ padding: '0.75rem 1rem', color: '#334155' }}>
                                  {st.bankLedger?.name || '-'}
                                </td>
                                <td style={{ padding: '0.75rem 1rem', color: '#64748b', whiteSpace: 'nowrap' }}>
                                  {formatDate(st.statementFromDate)} to {formatDate(st.statementToDate)}
                                </td>
                                <td style={{ padding: '0.75rem 1rem', textAlign: 'center', fontWeight: 600 }}>
                                  {st.totalRows}
                                </td>
                                <td style={{ padding: '0.75rem 1rem', textAlign: 'center' }}>
                                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                                    <span style={{ fontWeight: 700, color: pct === 100 ? '#15803d' : '#1e293b' }}>
                                      {st.matchedRows} / {st.totalRows}
                                    </span>
                                    <span style={{ fontSize: '0.725rem', color: '#64748b' }}>({pct}%)</span>
                                  </div>
                                </td>
                                <td style={{ padding: '0.75rem 1rem', textAlign: 'center', fontWeight: 600, color: st.unreconciledRows > 0 ? '#ea580c' : '#15803d' }}>
                                  {st.unreconciledRows}
                                </td>
                                <td style={{ padding: '0.75rem 1rem', color: '#64748b', fontSize: '0.775rem' }}>
                                  <div>{formatDate(st.createdAt)}</div>
                                  <div>{st.importedBy?.name || st.importedBy?.username || 'System'}</div>
                                </td>
                                <td style={{ padding: '0.75rem 1rem', textAlign: 'center' }}>
                                  <div style={{ display: 'inline-flex', gap: 6 }}>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectedStatementId(st._id);
                                        setStatementSubTab('transactions');
                                      }}
                                      style={{
                                        padding: '0.3rem 0.6rem',
                                        fontSize: '0.75rem',
                                        fontWeight: 600,
                                        backgroundColor: '#eff6ff',
                                        color: '#1d4ed8',
                                        border: '1px solid #bfdbfe',
                                        borderRadius: 4,
                                        cursor: 'pointer',
                                      }}
                                    >
                                      View Entries
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => {
                                        setDeleteStatementModal({ isOpen: true, stmt: st });
                                      }}
                                      style={{
                                        padding: '0.3rem 0.6rem',
                                        fontSize: '0.75rem',
                                        fontWeight: 600,
                                        backgroundColor: '#ffffff',
                                        color: '#e11d48',
                                        border: '1px solid #fecdd3',
                                        borderRadius: 4,
                                        cursor: 'pointer',
                                      }}
                                      title="Delete statement batch"
                                    >
                                      <Trash2 size={13} />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: BRS STATEMENT REPORT */}
          {activeTab === 'brs-report' && (
            <div style={{ backgroundColor: '#ffffff', borderRadius: 8, padding: '2rem', border: '1px solid #e2e8f0', maxWidth: '900px', margin: '0 auto' }}>
              <div style={{ textAlign: 'center', marginBottom: '1.5rem', borderBottom: '2px solid #e2e8f0', paddingBottom: '1rem' }}>
                <h2 style={{ fontSize: '1.4rem', fontWeight: 700, margin: '0 0 0.25rem 0', color: '#0f172a' }}>
                  Bank Reconciliation Statement
                </h2>
                <div style={{ fontSize: '0.9rem', color: '#475569', fontWeight: 600 }}>
                  {reconData.bankLedger?.name || 'Bank Account'}
                </div>
                <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
                  As at {formatDate(toDate)}
                </div>
              </div>

              <div style={{ fontSize: '0.875rem' }}>
                {/* 1. Book Balance */}
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0.75rem 0', borderBottom: '1px solid #f1f5f9', fontWeight: 600 }}>
                  <span>Balance as per Company's Books:</span>
                  <span style={{ color: reconData.summary.bookBalance >= 0 ? '#15803d' : '#b91c1c' }}>
                    ₹{formatCurrency(reconData.summary.bookBalance)}
                  </span>
                </div>

                {/* 2. Add: Cheques issued but not presented */}
                <div style={{ padding: '0.75rem 0', borderBottom: '1px solid #f1f5f9' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600, color: '#15803d' }}>
                    <span>Add: Cheques Issued but Not Yet Presented for Payment:</span>
                    <span>₹{formatCurrency(reconData.summary.chequesIssuedNotPresented)}</span>
                  </div>
                  {reconData.transactions.filter((t) => t.status === 'unreconciled' && t.type === 'Cr').map((t) => (
                    <div key={t.key} style={{ display: 'flex', justifyContent: 'space-between', padding: '0.35rem 1rem', fontSize: '0.8rem', color: '#64748b' }}>
                      <span>{formatDate(t.voucherDate)} • {t.particulars} (Chq: {t.instrumentNumber || t.voucherNumber})</span>
                      <span>₹{formatCurrency(t.credit)}</span>
                    </div>
                  ))}
                </div>

                {/* 3. Less: Cheques deposited but not cleared */}
                <div style={{ padding: '0.75rem 0', borderBottom: '1px solid #f1f5f9' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600, color: '#b91c1c' }}>
                    <span>Less: Deposits / Cheques Deposited but Not Yet Cleared by Bank:</span>
                    <span>₹{formatCurrency(reconData.summary.depositsNotCredited)}</span>
                  </div>
                  {reconData.transactions.filter((t) => t.status === 'unreconciled' && t.type === 'Dr').map((t) => (
                    <div key={t.key} style={{ display: 'flex', justifyContent: 'space-between', padding: '0.35rem 1rem', fontSize: '0.8rem', color: '#64748b' }}>
                      <span>{formatDate(t.voucherDate)} • {t.particulars} (Ref: {t.instrumentNumber || t.voucherNumber})</span>
                      <span>₹{formatCurrency(t.debit)}</span>
                    </div>
                  ))}
                </div>

                {/* 4. Calculated Bank Statement Balance */}
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '1rem 0', borderTop: '2px solid #0f172a', fontWeight: 700, fontSize: '1rem', color: '#0f172a' }}>
                  <span>Balance as per Bank Statement:</span>
                  <span style={{ color: '#2563eb' }}>
                    ₹{formatCurrency(reconData.summary.bankStatementBalanceCalculated)}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: BANK & CASH BOOKS */}
          {activeTab === 'bank-cash-book' && (
            <div style={{ backgroundColor: '#ffffff', borderRadius: 8, border: '1px solid #e2e8f0', overflow: 'hidden' }}>
              <div
                style={{
                  padding: '0.75rem 1rem',
                  backgroundColor: '#f8fafc',
                  borderBottom: '1px solid #e2e8f0',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '0.75rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <button
                    type="button"
                    onClick={() => setBookType('bank')}
                    style={{
                      padding: '0.35rem 0.75rem',
                      fontSize: '0.8rem',
                      fontWeight: 600,
                      borderRadius: 4,
                      border: bookType === 'bank' ? '1px solid #2563eb' : '1px solid #cbd5e1',
                      backgroundColor: bookType === 'bank' ? '#eff6ff' : '#ffffff',
                      color: bookType === 'bank' ? '#1d4ed8' : '#475569',
                      cursor: 'pointer',
                    }}
                  >
                    Bank Book
                  </button>
                  <button
                    type="button"
                    onClick={() => setBookType('cash')}
                    style={{
                      padding: '0.35rem 0.75rem',
                      fontSize: '0.8rem',
                      fontWeight: 600,
                      borderRadius: 4,
                      border: bookType === 'cash' ? '1px solid #2563eb' : '1px solid #cbd5e1',
                      backgroundColor: bookType === 'cash' ? '#eff6ff' : '#ffffff',
                      color: bookType === 'cash' ? '#1d4ed8' : '#475569',
                      cursor: 'pointer',
                    }}
                  >
                    Cash Book
                  </button>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '1.5rem', fontSize: '0.85rem' }}>
                  <div>
                    <span style={{ color: '#64748b' }}>Opening: </span>
                    <strong style={{ color: '#0f172a' }}>₹{formatCurrency(bookData.openingBalance)}</strong>
                  </div>
                  <div>
                    <span style={{ color: '#64748b' }}>Debits (+): </span>
                    <strong style={{ color: '#15803d' }}>₹{formatCurrency(bookData.totalDebit)}</strong>
                  </div>
                  <div>
                    <span style={{ color: '#64748b' }}>Credits (-): </span>
                    <strong style={{ color: '#b91c1c' }}>₹{formatCurrency(bookData.totalCredit)}</strong>
                  </div>
                  <div>
                    <span style={{ color: '#64748b' }}>Closing: </span>
                    <strong style={{ color: '#2563eb' }}>₹{formatCurrency(bookData.closingBalance)}</strong>
                  </div>
                </div>
              </div>

              {bookLoading ? (
                <div style={{ padding: '3rem', textAlign: 'center' }}>
                  <LoadingState message="Loading book register..." />
                </div>
              ) : (bookData.entries || []).length === 0 ? (
                <div style={{ padding: '3.5rem', textAlign: 'center', color: '#64748b' }}>
                  No transactions found in this period.
                </div>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.825rem' }}>
                    <thead>
                      <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569' }}>
                        <th style={{ padding: '0.65rem 1rem', fontWeight: 600 }}>Date</th>
                        <th style={{ padding: '0.65rem 0.75rem', fontWeight: 600 }}>Particulars (Opposing A/c)</th>
                        <th style={{ padding: '0.65rem 0.75rem', fontWeight: 600 }}>Vch Type / No</th>
                        <th style={{ padding: '0.65rem 0.75rem', fontWeight: 600 }}>Instrument No</th>
                        <th style={{ padding: '0.65rem 1rem', fontWeight: 600, textAlign: 'right' }}>Debit (Inflow)</th>
                        <th style={{ padding: '0.65rem 1rem', fontWeight: 600, textAlign: 'right' }}>Credit (Outflow)</th>
                        <th style={{ padding: '0.65rem 1rem', fontWeight: 600, textAlign: 'right' }}>Running Balance</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(bookData.entries || []).map((e) => (
                        <tr key={e.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                          <td style={{ padding: '0.65rem 1rem', color: '#475569' }}>{formatDate(e.voucherDate)}</td>
                          <td style={{ padding: '0.65rem 0.75rem' }}>
                            <div style={{ fontWeight: 600, color: '#0f172a' }}>{e.particulars}</div>
                            {e.narration && <div style={{ fontSize: '0.725rem', color: '#64748b' }}>{e.narration}</div>}
                          </td>
                          <td style={{ padding: '0.65rem 0.75rem' }}>
                            <div style={{ fontWeight: 600, color: '#2563eb' }}>{e.voucherNumber}</div>
                            <div style={{ fontSize: '0.725rem', color: '#64748b' }}>{e.voucherType}</div>
                          </td>
                          <td style={{ padding: '0.65rem 0.75rem', color: '#475569' }}>{e.instrumentNumber || '-'}</td>
                          <td style={{ padding: '0.65rem 1rem', textAlign: 'right', fontWeight: 600, color: e.debit > 0 ? '#15803d' : '#94a3b8' }}>
                            {e.debit > 0 ? `₹${formatCurrency(e.debit)}` : '-'}
                          </td>
                          <td style={{ padding: '0.65rem 1rem', textAlign: 'right', fontWeight: 600, color: e.credit > 0 ? '#b91c1c' : '#94a3b8' }}>
                            {e.credit > 0 ? `₹${formatCurrency(e.credit)}` : '-'}
                          </td>
                          <td style={{ padding: '0.65rem 1rem', textAlign: 'right', fontWeight: 700, color: e.runningBalance >= 0 ? '#0f172a' : '#b91c1c' }}>
                            ₹{formatCurrency(e.runningBalance)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB 6: AUDIT TRAIL */}
          {activeTab === 'audit-trail' && (
            <div style={{ backgroundColor: '#ffffff', borderRadius: 8, border: '1px solid #e2e8f0', overflow: 'hidden' }}>
              <div style={{ padding: '1rem', borderBottom: '1px solid #e2e8f0', fontWeight: 600, color: '#0f172a' }}>
                Bank Reconciliation Audit History
              </div>
              {auditEvents.length === 0 ? (
                <div style={{ padding: '3.5rem', textAlign: 'center', color: '#64748b' }}>
                  No reconciliation audit records logged yet.
                </div>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.825rem' }}>
                    <thead>
                      <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569' }}>
                        <th style={{ padding: '0.65rem 1rem', fontWeight: 600 }}>Timestamp</th>
                        <th style={{ padding: '0.65rem 0.75rem', fontWeight: 600 }}>Action</th>
                        <th style={{ padding: '0.65rem 0.75rem', fontWeight: 600 }}>Voucher No</th>
                        <th style={{ padding: '0.65rem 0.75rem', fontWeight: 600 }}>Particulars</th>
                        <th style={{ padding: '0.65rem 0.75rem', fontWeight: 600, textAlign: 'right' }}>Amount</th>
                        <th style={{ padding: '0.65rem 0.75rem', fontWeight: 600 }}>Bank Date</th>
                        <th style={{ padding: '0.65rem 1rem', fontWeight: 600 }}>Performed By</th>
                        <th style={{ padding: '0.65rem 1rem', fontWeight: 600 }}>Remarks</th>
                      </tr>
                    </thead>
                    <tbody>
                      {auditEvents.map((ev, idx) => (
                        <tr key={idx} style={{ borderBottom: '1px solid #f1f5f9' }}>
                          <td style={{ padding: '0.65rem 1rem', color: '#64748b' }}>{formatDate(ev.performedAt)}</td>
                          <td style={{ padding: '0.65rem 0.75rem' }}>
                            <span
                              style={{
                                fontSize: '0.725rem',
                                padding: '2px 8px',
                                borderRadius: 12,
                                fontWeight: 600,
                                backgroundColor: ev.action === 'reconciled' || ev.action === 'statement_matched' ? '#ecfdf5' : '#fff1f2',
                                color: ev.action === 'reconciled' || ev.action === 'statement_matched' ? '#047857' : '#e11d48',
                              }}
                            >
                              {ev.action}
                            </span>
                          </td>
                          <td style={{ padding: '0.65rem 0.75rem', fontWeight: 600, color: '#2563eb' }}>{ev.voucherNumber}</td>
                          <td style={{ padding: '0.65rem 0.75rem' }}>{ev.particulars}</td>
                          <td style={{ padding: '0.65rem 0.75rem', textAlign: 'right', fontWeight: 600 }}>₹{formatCurrency(ev.amount)}</td>
                          <td style={{ padding: '0.65rem 0.75rem', color: '#047857', fontWeight: 600 }}>{formatDate(ev.newBankDate)}</td>
                          <td style={{ padding: '0.65rem 1rem', color: '#475569' }}>{ev.performedBy?.name || 'User'}</td>
                          <td style={{ padding: '0.65rem 1rem', color: '#64748b' }}>{ev.remarks}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* MODAL: ADD / EDIT BANK ACCOUNT */}
      {isAccountModalOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15,23,42,0.6)',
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
              borderRadius: 8,
              maxWidth: 540,
              width: '100%',
              padding: '1.5rem',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
              <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 700, color: '#0f172a' }}>
                {editingAccount ? 'Edit Bank Account' : 'Add Bank Account'}
              </h3>
              <button
                type="button"
                onClick={() => setIsAccountModalOpen(false)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}
              >
                <X size={18} />
              </button>
            </div>

            <StepperForm steps={BANK_ACCOUNT_STEPS} onSubmit={handleSaveAccount}>
              <FormStep id="account" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', margin: '1rem 0' }}>
                <div style={{ gridColumn: '1 / -1' }}>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: 4 }}>
                    Account Ledger Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. HDFC Bank Current A/c"
                    value={accountFormData.name}
                    onChange={(e) => setAccountFormData({ ...accountFormData, name: e.target.value })}
                    style={{ width: '100%', padding: '0.45rem', fontSize: '0.825rem', borderRadius: 4, border: '1px solid #cbd5e1' }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: 4 }}>
                    Bank Name
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. HDFC Bank"
                    value={accountFormData.bankName}
                    onChange={(e) => setAccountFormData({ ...accountFormData, bankName: e.target.value })}
                    style={{ width: '100%', padding: '0.45rem', fontSize: '0.825rem', borderRadius: 4, border: '1px solid #cbd5e1' }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: 4 }}>
                    Account Number *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. 50200012345678"
                    value={accountFormData.accountNumber}
                    onChange={(e) => setAccountFormData({ ...accountFormData, accountNumber: e.target.value })}
                    style={{ width: '100%', padding: '0.45rem', fontSize: '0.825rem', borderRadius: 4, border: '1px solid #cbd5e1' }}
                  />
                </div>

              </FormStep>

              <FormStep id="branch" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', margin: '1rem 0' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: 4 }}>
                    IFSC Code
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. HDFC0001234"
                    value={accountFormData.ifscCode}
                    onChange={(e) => setAccountFormData({ ...accountFormData, ifscCode: e.target.value.toUpperCase() })}
                    style={{ width: '100%', padding: '0.45rem', fontSize: '0.825rem', borderRadius: 4, border: '1px solid #cbd5e1' }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: 4 }}>
                    Branch Name
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Nariman Point"
                    value={accountFormData.branchName}
                    onChange={(e) => setAccountFormData({ ...accountFormData, branchName: e.target.value })}
                    style={{ width: '100%', padding: '0.45rem', fontSize: '0.825rem', borderRadius: 4, border: '1px solid #cbd5e1' }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: 4 }}>
                    Account Type
                  </label>
                  <select
                    value={accountFormData.accountType}
                    onChange={(e) =>
                      setAccountFormData({
                        ...accountFormData,
                        accountType: e.target.value,
                        isOverdraft: e.target.value === 'Overdraft' || e.target.value === 'Cash Credit',
                      })
                    }
                    style={{ width: '100%', padding: '0.45rem', fontSize: '0.825rem', borderRadius: 4, border: '1px solid #cbd5e1' }}
                  >
                    <option value="Current">Current Account</option>
                    <option value="Savings">Savings Account</option>
                    <option value="Overdraft">Bank OD (Overdraft)</option>
                    <option value="Cash Credit">Cash Credit (OCC)</option>
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: 4 }}>
                    Opening Balance (₹)
                  </label>
                  <div style={{ display: 'flex', gap: 4 }}>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={accountFormData.openingBalance}
                      onChange={(e) => setAccountFormData({ ...accountFormData, openingBalance: Number(e.target.value) })}
                      style={{ flex: 1, padding: '0.45rem', fontSize: '0.825rem', borderRadius: 4, border: '1px solid #cbd5e1' }}
                    />
                    <select
                      value={accountFormData.openingBalanceType}
                      onChange={(e) => setAccountFormData({ ...accountFormData, openingBalanceType: e.target.value })}
                      style={{ padding: '0.45rem', fontSize: '0.825rem', borderRadius: 4, border: '1px solid #cbd5e1' }}
                    >
                      <option value="Dr">Dr</option>
                      <option value="Cr">Cr</option>
                    </select>
                  </div>
                </div>
              </FormStep>

              <FormStep id="review" style={{ margin: '1rem 0', maxHeight: '50vh', overflowY: 'auto' }}>
                <FormReview />
              </FormStep>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1.25rem' }}>
                <button
                  type="button"
                  onClick={() => setIsAccountModalOpen(false)}
                  style={{
                    padding: '0.45rem 1rem',
                    fontSize: '0.825rem',
                    backgroundColor: '#ffffff',
                    border: '1px solid #cbd5e1',
                    borderRadius: 6,
                    cursor: 'pointer',
                  }}
                >
                  Cancel
                </button>
                <StepperActions>
                  <button
                    type="submit"
                    style={{
                      padding: '0.45rem 1.25rem',
                      fontSize: '0.825rem',
                      backgroundColor: '#2563eb',
                      color: '#ffffff',
                      border: 'none',
                      borderRadius: 6,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {editingAccount ? 'Update Account' : 'Save Account'}
                  </button>
                </StepperActions>
              </div>
            </StepperForm>
          </div>
        </div>
      )}

      {/* MODAL: UNMATCH CONFIRMATION */}
      {unmatchModal.isOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15,23,42,0.6)',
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
              borderRadius: 8,
              maxWidth: 420,
              width: '100%',
              padding: '1.5rem',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem', color: '#e11d48' }}>
              <Undo2 size={20} />
              <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700, color: '#0f172a' }}>
                Reverse Reconciliation?
              </h3>
            </div>
            <p style={{ fontSize: '0.85rem', color: '#475569', margin: '0 0 1rem 0' }}>
              Are you sure you want to unmatch voucher <strong>{unmatchModal.item?.voucherNumber}</strong> of ₹
              {formatCurrency(unmatchModal.item?.amount)}? This action will be logged in the audit trail.
            </p>

            <div style={{ marginBottom: '1.25rem' }}>
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: 4 }}>
                Reason for Reversal *
              </label>
              <input
                type="text"
                placeholder="e.g. Cheque returned, entered wrong clearing date..."
                value={unmatchModal.reason}
                onChange={(e) => setUnmatchModal({ ...unmatchModal, reason: e.target.value })}
                style={{ width: '100%', padding: '0.45rem', fontSize: '0.825rem', borderRadius: 4, border: '1px solid #cbd5e1' }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
              <button
                type="button"
                onClick={() => setUnmatchModal({ isOpen: false, item: null, reason: '' })}
                style={{
                  padding: '0.45rem 1rem',
                  fontSize: '0.825rem',
                  backgroundColor: '#ffffff',
                  border: '1px solid #cbd5e1',
                  borderRadius: 6,
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmUnmatch}
                style={{
                  padding: '0.45rem 1.25rem',
                  fontSize: '0.825rem',
                  backgroundColor: '#e11d48',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: 6,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Confirm Unmatch
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: MANUAL MATCH CANDIDATE VOUCHERS */}
      {matchingModalEntry && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15,23,42,0.65)',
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
              borderRadius: 8,
              maxWidth: 720,
              width: '100%',
              maxHeight: '90vh',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
              overflow: 'hidden',
            }}
          >
            {/* Modal Header */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '1.25rem 1.5rem',
                borderBottom: '1px solid #e2e8f0',
              }}
            >
              <div>
                <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 700, color: '#0f172a', display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Link2 size={18} style={{ color: '#2563eb' }} />
                  Match Statement Transaction
                </h3>
                <p style={{ margin: '3px 0 0 0', fontSize: '0.8rem', color: '#64748b' }}>
                  Select an eligible posted book voucher to match with this bank statement entry.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMatchingModalEntry(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}
              >
                <X size={20} />
              </button>
            </div>

            {/* Modal Body */}
            <div style={{ padding: '1.25rem 1.5rem', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {/* Statement Entry Highlight Card */}
              <div
                style={{
                  backgroundColor: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: 6,
                  padding: '1rem',
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
                  gap: '0.75rem',
                }}
              >
                <div>
                  <div style={{ fontSize: '0.725rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
                    Statement Date
                  </div>
                  <div style={{ fontSize: '0.875rem', fontWeight: 700, color: '#0f172a', marginTop: 2 }}>
                    {formatDate(matchingModalEntry.date)}
                  </div>
                </div>

                <div>
                  <div style={{ fontSize: '0.725rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
                    Transaction Type
                  </div>
                  <div
                    style={{
                      fontSize: '0.875rem',
                      fontWeight: 700,
                      marginTop: 2,
                      color: matchingModalEntry.type === 'Cr' ? '#16a34a' : '#dc2626',
                    }}
                  >
                    {matchingModalEntry.type === 'Cr' ? 'Deposit (Credit)' : 'Withdrawal (Debit)'}
                  </div>
                </div>

                <div>
                  <div style={{ fontSize: '0.725rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
                    Amount
                  </div>
                  <div
                    style={{
                      fontSize: '1rem',
                      fontWeight: 700,
                      marginTop: 2,
                      color: matchingModalEntry.type === 'Cr' ? '#16a34a' : '#dc2626',
                    }}
                  >
                    ₹{formatCurrency(matchingModalEntry.amount)}
                  </div>
                </div>

                <div>
                  <div style={{ fontSize: '0.725rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
                    Reference / Chq #
                  </div>
                  <div style={{ fontSize: '0.875rem', fontWeight: 700, color: '#0f172a', marginTop: 2, fontFamily: 'monospace' }}>
                    {matchingModalEntry.referenceNumber || '-'}
                  </div>
                </div>

                <div style={{ gridColumn: '1 / -1' }}>
                  <div style={{ fontSize: '0.725rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
                    Statement Description
                  </div>
                  <div style={{ fontSize: '0.85rem', color: '#334155', marginTop: 2 }}>
                    {matchingModalEntry.narration || '-'}
                  </div>
                </div>
              </div>

              {/* Polarity Guidance Banner */}
              <div
                style={{
                  backgroundColor: '#eff6ff',
                  border: '1px solid #bfdbfe',
                  borderRadius: 6,
                  padding: '0.65rem 0.85rem',
                  fontSize: '0.8rem',
                  color: '#1e40af',
                }}
              >
                💡 <strong>Direction Rule:</strong> Statement{' '}
                {matchingModalEntry.type === 'Cr' ? 'Deposit (Credit)' : 'Withdrawal (Debit)'} matches against Book{' '}
                {matchingModalEntry.type === 'Cr' ? 'Receipts / Contra Inflows (Debit)' : 'Payments / Contra Outflows (Credit)'}.
              </div>

              {/* Candidate Search */}
              <div style={{ position: 'relative' }}>
                <Search size={14} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
                <input
                  type="text"
                  placeholder="Filter candidate vouchers by voucher number, particulars, ref..."
                  value={candidateSearch}
                  onChange={(e) => setCandidateSearch(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '0.45rem 0.75rem 0.45rem 2rem',
                    fontSize: '0.825rem',
                    borderRadius: 6,
                    border: '1px solid #cbd5e1',
                  }}
                />
              </div>

              {/* Candidates List */}
              <div>
                <div style={{ fontSize: '0.825rem', fontWeight: 700, color: '#334155', marginBottom: '0.5rem' }}>
                  Eligible Candidate Vouchers ({candidateVouchers.length} found):
                </div>

                {isCandidatesLoading ? (
                  <div style={{ padding: '2rem', textAlign: 'center', color: '#64748b' }}>
                    Searching eligible vouchers...
                  </div>
                ) : candidateVouchers.length === 0 ? (
                  <div
                    style={{
                      padding: '2rem',
                      textAlign: 'center',
                      backgroundColor: '#f8fafc',
                      borderRadius: 6,
                      border: '1px dashed #cbd5e1',
                      color: '#64748b',
                      fontSize: '0.85rem',
                    }}
                  >
                    No eligible posted vouchers found for this bank account matching the required transaction direction.
                  </div>
                ) : (
                  <div style={{ maxHeight: 250, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                    {candidateVouchers
                      .filter((c) => {
                        if (!candidateSearch.trim()) return true;
                        const q = candidateSearch.trim().toLowerCase();
                        return (
                          (c.voucherNumber && c.voucherNumber.toLowerCase().includes(q)) ||
                          (c.particulars && c.particulars.toLowerCase().includes(q)) ||
                          (c.referenceNumber && c.referenceNumber.toLowerCase().includes(q)) ||
                          (c.amount && String(c.amount).includes(q))
                        );
                      })
                      .map((c) => {
                        const isSelected =
                          selectedCandidate &&
                          selectedCandidate.voucherId === c.voucherId &&
                          selectedCandidate.voucherEntryId === c.voucherEntryId;

                        return (
                          <div
                            key={`${c.voucherId}_${c.voucherEntryId}`}
                            onClick={() => setSelectedCandidate(c)}
                            style={{
                              padding: '0.75rem 1rem',
                              borderRadius: 6,
                              border: isSelected ? '2px solid #2563eb' : '1px solid #e2e8f0',
                              backgroundColor: isSelected ? '#eff6ff' : '#ffffff',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: '1rem',
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                              <input
                                type="radio"
                                name="candidateVoucher"
                                checked={Boolean(isSelected)}
                                onChange={() => setSelectedCandidate(c)}
                                style={{ width: 16, height: 16, cursor: 'pointer' }}
                              />
                              <div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                  <span style={{ fontWeight: 700, color: '#0f172a', fontFamily: 'monospace' }}>
                                    {c.voucherNumber}
                                  </span>
                                  <span
                                    style={{
                                      fontSize: '0.725rem',
                                      padding: '1px 6px',
                                      borderRadius: 10,
                                      backgroundColor: '#e2e8f0',
                                      color: '#475569',
                                      fontWeight: 600,
                                    }}
                                  >
                                    {c.voucherType || 'Voucher'}
                                  </span>
                                  {c.isExactRef && c.isExactAmount ? (
                                    <span
                                      style={{
                                        fontSize: '0.725rem',
                                        padding: '1px 6px',
                                        borderRadius: 10,
                                        backgroundColor: '#ecfdf5',
                                        color: '#059669',
                                        fontWeight: 700,
                                      }}
                                    >
                                      Exact Match
                                    </span>
                                  ) : c.isExactAmount ? (
                                    <span
                                      style={{
                                        fontSize: '0.725rem',
                                        padding: '1px 6px',
                                        borderRadius: 10,
                                        backgroundColor: '#eff6ff',
                                        color: '#1d4ed8',
                                        fontWeight: 600,
                                      }}
                                    >
                                      Exact Amount
                                    </span>
                                  ) : (
                                    <span
                                      style={{
                                        fontSize: '0.725rem',
                                        padding: '1px 6px',
                                        borderRadius: 10,
                                        backgroundColor: '#fffbeb',
                                        color: '#b45309',
                                      }}
                                    >
                                      Diff: ₹{formatCurrency(c.amountDiff)}
                                    </span>
                                  )}
                                </div>

                                <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: 3 }}>
                                  Date: {formatDate(c.voucherDate)} ({c.daysDiff === 0 ? 'Same day' : `${c.daysDiff} days apart`})
                                  {c.referenceNumber ? ` • Ref: ${c.referenceNumber}` : ''}
                                </div>
                                <div style={{ fontSize: '0.75rem', color: '#334155', marginTop: 2 }}>
                                  Party / Particulars: <strong>{c.particulars || '-'}</strong>
                                </div>
                              </div>
                            </div>

                            <div style={{ textAlign: 'right' }}>
                              <div style={{ fontSize: '0.95rem', fontWeight: 700, color: '#0f172a' }}>
                                ₹{formatCurrency(c.amount)}
                              </div>
                              <div style={{ fontSize: '0.725rem', color: '#64748b' }}>
                                {c.entryType}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                  </div>
                )}
              </div>

              {/* Match Options */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', borderTop: '1px solid #e2e8f0', paddingTop: '1rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.775rem', fontWeight: 600, color: '#334155', marginBottom: 4 }}>
                    Match Remarks (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Verified with bank statement row"
                    value={manualMatchRemarks}
                    onChange={(e) => setManualMatchRemarks(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '0.45rem',
                      fontSize: '0.825rem',
                      borderRadius: 4,
                      border: '1px solid #cbd5e1',
                    }}
                  />
                </div>

                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.825rem', color: '#334155', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={manualMarkReconciled}
                    onChange={(e) => setManualMarkReconciled(e.target.checked)}
                    style={{ width: 16, height: 16 }}
                  />
                  Also mark transaction as Reconciled in BRS with statement date ({formatDate(matchingModalEntry.date)})
                </label>
              </div>
            </div>

            {/* Modal Footer */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'flex-end',
                gap: '0.75rem',
                padding: '1rem 1.5rem',
                borderTop: '1px solid #e2e8f0',
                backgroundColor: '#f8fafc',
              }}
            >
              <button
                type="button"
                onClick={() => setMatchingModalEntry(null)}
                style={{
                  padding: '0.45rem 1rem',
                  fontSize: '0.825rem',
                  backgroundColor: '#ffffff',
                  border: '1px solid #cbd5e1',
                  borderRadius: 6,
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmManualMatch}
                disabled={!selectedCandidate}
                style={{
                  padding: '0.45rem 1.25rem',
                  fontSize: '0.825rem',
                  backgroundColor: selectedCandidate ? '#2563eb' : '#94a3b8',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: 6,
                  fontWeight: 600,
                  cursor: selectedCandidate ? 'pointer' : 'not-allowed',
                }}
              >
                Confirm Match
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: UNMATCH STATEMENT ENTRY */}
      {unmatchStatementModal.isOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15,23,42,0.6)',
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
              borderRadius: 8,
              maxWidth: 420,
              width: '100%',
              padding: '1.5rem',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem', color: '#e11d48' }}>
              <Unlink size={20} />
              <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700, color: '#0f172a' }}>
                Unmatch Statement Entry?
              </h3>
            </div>
            <p style={{ fontSize: '0.85rem', color: '#475569', margin: '0 0 1rem 0' }}>
              Are you sure you want to unmatch this statement transaction of ₹
              {formatCurrency(unmatchStatementModal.entry?.amount)}? The transaction will return to unmatched status.
            </p>

            <div style={{ marginBottom: '1.25rem' }}>
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: 4 }}>
                Reason for Unmatching *
              </label>
              <input
                type="text"
                placeholder="e.g. Matched with wrong voucher, reconciliation revision..."
                value={unmatchStatementModal.reason}
                onChange={(e) => setUnmatchStatementModal({ ...unmatchStatementModal, reason: e.target.value })}
                style={{ width: '100%', padding: '0.45rem', fontSize: '0.825rem', borderRadius: 4, border: '1px solid #cbd5e1' }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
              <button
                type="button"
                onClick={() => setUnmatchStatementModal({ isOpen: false, entry: null, reason: '' })}
                style={{
                  padding: '0.45rem 1rem',
                  fontSize: '0.825rem',
                  backgroundColor: '#ffffff',
                  border: '1px solid #cbd5e1',
                  borderRadius: 6,
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmUnmatchStatementEntry}
                style={{
                  padding: '0.45rem 1.25rem',
                  fontSize: '0.825rem',
                  backgroundColor: '#e11d48',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: 6,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Confirm Unmatch
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: DELETE STATEMENT BATCH */}
      {deleteStatementModal.isOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15,23,42,0.6)',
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
              borderRadius: 8,
              maxWidth: 420,
              width: '100%',
              padding: '1.5rem',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem', color: '#e11d48' }}>
              <Trash2 size={20} />
              <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700, color: '#0f172a' }}>
                Delete Statement Batch?
              </h3>
            </div>
            <p style={{ fontSize: '0.85rem', color: '#475569', margin: '0 0 1rem 0' }}>
              Are you sure you want to delete statement batch <strong>{deleteStatementModal.stmt?.fileName}</strong> (
              {deleteStatementModal.stmt?.totalRows} rows)? All imported rows for this batch will be removed.
            </p>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
              <button
                type="button"
                onClick={() => setDeleteStatementModal({ isOpen: false, stmt: null })}
                style={{
                  padding: '0.45rem 1rem',
                  fontSize: '0.825rem',
                  backgroundColor: '#ffffff',
                  border: '1px solid #cbd5e1',
                  borderRadius: 6,
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteStatement}
                style={{
                  padding: '0.45rem 1.25rem',
                  fontSize: '0.825rem',
                  backgroundColor: '#e11d48',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: 6,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Delete Batch
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

