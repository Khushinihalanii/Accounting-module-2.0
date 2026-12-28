import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  Layers,
  RotateCcw,
  AlertCircle,
  CheckCircle2,
  Lock,
  Unlock,
  ShieldAlert,
  History,
  Check,
  ChevronRight,
  ArrowRight,
  RefreshCw,
  FileText,
  User,
  IndianRupee,
  Calendar,
  Undo2,
  Calculator,
  Plus,
  Trash2,
  Edit3,
  Eraser,
} from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { listLedgers } from '../../api/ledgers.js';
import { billAllocationsApi } from '../../api/billAllocations.js';
import SearchableSelect from '../../components/common/SearchableSelect.jsx';
import Modal from '../../components/common/Modal.jsx';
import AdvanceTdsCalculatorModal from '../../components/accounting/AdvanceTdsCalculatorModal.jsx';
import { useSyncNotification } from '../../context/NotificationContext.jsx';
import { notify } from '../../utils/notificationStore.js';
import { todayInput } from '../../utils/localDate.js';

const HOLD_REASONS = [
  'Quality / Specification Dispute',
  'Rate Difference / Price Discrepancy',
  'Goods Damaged in Transit',
  'Short Supply / Quantity Difference',
  'Pending Debit / Credit Note',
  'Delayed Delivery / Penalty Hold',
  'Commercial / Management Hold',
  'Documentation / POD Missing',
  'Other Operational Hold',
];

const round2 = (v) => Math.round((Number(v) || 0) * 100) / 100;

function toDateInputValue(val) {
  if (!val) return '';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().split('T')[0];
}

function formatDateDisplay(val) {
  if (!val) return '-';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('en-IN');
}

function formatINR(val) {
  return `₹${Number(val || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export default function ManualBillAllocationPage() {
  const { selectedCompany } = useCompany();
  const companyId = selectedCompany?._id;
  const { hasPermission } = useAuth();

  const canAllocate = hasPermission('bill_allocations.allocate', 'vouchers.create', 'vouchers.update');
  const formHeadingId = 'manual-bill-allocation-heading';
  const validationBannerRef = useRef(null);

  // Party & General Information state
  const [ledgers, setLedgers] = useState([]);
  const [loadingLedgers, setLoadingLedgers] = useState(false);
  const [docNumber, setDocNumber] = useState('AUTO');
  const [documentDate, setDocumentDate] = useState(() => todayInput());
  const [billType, setBillType] = useState('CREDIT'); // CREDIT | DEBIT
  const [partyTypeFilter, setPartyTypeFilter] = useState('all'); // all, customer, vendor
  const [selectedPartyId, setSelectedPartyId] = useState('');
  const [headerBillKey, setHeaderBillKey] = useState(''); // selected document in General Info
  const [headerAllocationInput, setHeaderAllocationInput] = useState('');
  const [allocationRemarks, setAllocationRemarks] = useState('');

  // Bills & Advances data from backend
  const [partyData, setPartyData] = useState(null);
  const [loadingBills, setLoadingBills] = useState(false);
  const [billsError, setBillsError] = useState(null);
  const [validationError, setValidationError] = useState(null);
  const [infoBanner, setInfoBanner] = useState(null);

  const showSuccess = useCallback((msg) => {
    if (msg) notify.success(msg);
  }, []);
  useSyncNotification(billsError, 'error', 'Bill Allocation Error');

  // Section 2: Allocate Bill Information line inputs & Grid rows
  const [lineTargetKey, setLineTargetKey] = useState('');
  const [linePartyRefNo, setLinePartyRefNo] = useState('');
  const [linePartyRefDate, setLinePartyRefDate] = useState('');
  const [lineAllocAmount, setLineAllocAmount] = useState('');
  const [lineNarration, setLineNarration] = useState('');
  const [editingRowId, setEditingRowId] = useState(null);
  const [allocationGrid, setAllocationGrid] = useState([]);

  // Direct reconciliation maps synced with Allocation Grid & tables
  const [billAllocMap, setBillAllocMap] = useState({});
  const [advAdjMap, setAdvAdjMap] = useState({});
  const [submitting, setSubmitting] = useState(false);

  // Hold Modal state
  const [holdTargetBill, setHoldTargetBill] = useState(null);
  const [isHoldModalOpen, setIsHoldModalOpen] = useState(false);
  const [holdActionType, setHoldActionType] = useState('hold');
  const [selectedHoldReason, setSelectedHoldReason] = useState(HOLD_REASONS[0]);
  const [holdCustomNotes, setHoldCustomNotes] = useState('');
  const [updatingHold, setUpdatingHold] = useState(false);

  // History & TDS Modals
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);
  const [historyList, setHistoryList] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [revertingId, setRevertingId] = useState(null);
  const [isTdsModalOpen, setIsTdsModalOpen] = useState(false);

  // Preview next unique document number
  const fetchNextDocNumber = useCallback(async () => {
    if (!companyId) return;
    try {
      const res = await billAllocationsApi.getNextDocumentNumber(companyId);
      const code = res.data?.code || res.code || 'MBA-0001';
      setDocNumber(code);
    } catch {
      setDocNumber('MBA-0001');
    }
  }, [companyId]);

  useEffect(() => {
    fetchNextDocNumber();
  }, [fetchNextDocNumber]);

  // Load trade party ledgers
  useEffect(() => {
    if (!companyId) return;
    setLoadingLedgers(true);
    listLedgers(companyId, { limit: 1000 })
      .then((res) => {
        const allLedgers = res.data?.ledgers || res.ledgers || [];
        setLedgers(allLedgers);
      })
      .catch((err) => console.warn('Failed to load trade ledgers:', err.message))
      .finally(() => setLoadingLedgers(false));
  }, [companyId]);

  const partyOptions = useMemo(() => {
    return ledgers
      .filter((l) => {
        const accType = (l.accountType || '').toLowerCase();
        const grpName = (l.group?.name || l.group?.nature || '').toLowerCase();
        const isCust = accType === 'customer' || grpName.includes('debtor') || grpName.includes('customer');
        const isVend = accType === 'vendor' || grpName.includes('creditor') || grpName.includes('vendor');
        if (partyTypeFilter === 'customer') return isCust;
        if (partyTypeFilter === 'vendor') return isVend;
        return isCust || isVend;
      })
      .map((l) => {
        const type = l.accountType || (l.group?.name?.includes('Debtor') ? 'Customer' : 'Vendor');
        return {
          value: l._id,
          label: `${l.name} (${l.code || 'No Code'})`,
          sublabel: `Type: ${type} | City: ${l.city || 'N/A'}`,
          searchText: `${l.name} ${l.code || ''} ${type}`,
        };
      });
  }, [ledgers, partyTypeFilter]);

  const clearLineEntry = useCallback(() => {
    setLineTargetKey('');
    setLinePartyRefNo('');
    setLinePartyRefDate('');
    setLineAllocAmount('');
    setLineNarration('');
    setEditingRowId(null);
  }, []);

  const resetWorkingAllocations = useCallback(() => {
    setBillAllocMap({});
    setAdvAdjMap({});
    setAllocationGrid([]);
    setHeaderAllocationInput('');
    setValidationError(null);
    setInfoBanner(null);
    clearLineEntry();
  }, [clearLineEntry]);

  // Fetch party bills and advances
  const fetchPartyBills = useCallback(
    async (partyId, { preserveDocInputs = false } = {}) => {
      if (!companyId || !partyId) {
        setPartyData(null);
        return null;
      }
      setLoadingBills(true);
      setBillsError(null);
      try {
        const res = await billAllocationsApi.getPartyBills(companyId, partyId);
        const data = res.data || res;
        setPartyData(data);

        // Auto-align default Bill Type with party nature on initial party load unless preserved
        if (!preserveDocInputs) {
          const defaultType = data.party?.nature === 'payable' ? 'DEBIT' : 'CREDIT';
          setBillType(defaultType);
          setHeaderBillKey('');
          setAllocationRemarks('');
          resetWorkingAllocations();
        }
        return data;
      } catch (err) {
        setBillsError(err.message || 'Failed to fetch party bills and advances.');
        return null;
      } finally {
        setLoadingBills(false);
      }
    },
    [companyId, resetWorkingAllocations]
  );

  useEffect(() => {
    if (selectedPartyId) {
      fetchPartyBills(selectedPartyId, { preserveDocInputs: false });
    } else {
      setPartyData(null);
      setHeaderBillKey('');
      resetWorkingAllocations();
    }
  }, [selectedPartyId, fetchPartyBills, resetWorkingAllocations]);

  const openBills = useMemo(() => partyData?.openBills || [], [partyData]);
  const advances = useMemo(() => partyData?.unadjustedAdvances || [], [partyData]);
  const partyNature = partyData?.party?.nature || 'receivable';
  const resolvedPartyTypeLabel = useMemo(() => {
    if (!partyData?.party) return partyTypeFilter === 'customer' ? 'Customer' : partyTypeFilter === 'vendor' ? 'Vendor' : 'All Parties';
    return partyData.party.accountType || (partyNature === 'receivable' ? 'Customer (Sundry Debtor)' : 'Vendor (Sundry Creditor)');
  }, [partyData, partyNature, partyTypeFilter]);

  // Unified normalized documents list for General Information & Allocate Bill Information
  // Credit documents: Customer -> Advances/Receipts/Credit Notes; Vendor -> Open Purchase Bills/Credits
  // Debit documents: Vendor -> Advances/Payments/Debit Notes; Customer -> Open Sales Bills/Debits
  const allHeaderDocuments = useMemo(() => {
    const advDocs = advances
      .filter((a) => Boolean(a.voucherId))
      .map((adv) => {
        const orig = round2(adv.originalAmount || adv.availableAdvance);
        const bal = round2(adv.availableAdvance);
        return {
          key: `adv:${adv.voucherId}`,
          kind: 'advance',
          voucherId: adv.voucherId,
          billNumber: adv.voucherNumber,
          billDate: adv.date,
          partyReferenceNumber: adv.partyReferenceNumber || adv.reference || '',
          partyReferenceDate: adv.partyReferenceDate || adv.date,
          billAmount: orig,
          previouslyAllocatedAmount: round2(adv.previouslyAllocatedAmount ?? Math.max(0, orig - bal)),
          balanceAmount: bal,
          entryType: adv.entryType || (partyNature === 'receivable' ? 'CREDIT' : 'DEBIT'),
          isPaymentHold: false,
          raw: adv,
        };
      });

    const billDocs = openBills.map((b) => {
      const orig = round2(b.originalAmount);
      const bal = round2(b.remainingAmount);
      return {
        key: `bill:${b.id}`,
        kind: 'bill',
        billId: b.id,
        voucherId: b.voucherId || null,
        billNumber: b.billReference || b.voucherNumber,
        billDate: b.billDate,
        partyReferenceNumber: b.partyReferenceNumber || b.billReference || '',
        partyReferenceDate: b.partyReferenceDate || b.billDate,
        billAmount: orig,
        previouslyAllocatedAmount: round2(b.settledAmount ?? Math.max(0, orig - bal)),
        balanceAmount: bal,
        entryType: b.entryType || (partyNature === 'receivable' ? 'DEBIT' : 'CREDIT'),
        isPaymentHold: Boolean(b.isPaymentHold),
        holdReason: b.holdReason || '',
        raw: b,
      };
    });

    return [...advDocs, ...billDocs];
  }, [advances, openBills, partyNature]);

  // Filter General Info "Bill Number" options by selected Bill Type (CREDIT / DEBIT)
  const headerBillOptions = useMemo(() => {
    return allHeaderDocuments
      .filter((d) => d.entryType === billType && d.balanceAmount > 0)
      .map((d) => ({
        value: d.key,
        label: `${d.billNumber} — ${formatINR(d.balanceAmount)}${d.isPaymentHold ? ' [ON HOLD]' : ''}`,
        sublabel: `${d.kind === 'advance' ? 'Advance/Credit/Note' : 'Open Bill'} | Date: ${formatDateDisplay(d.billDate)} | Orig: ${formatINR(d.billAmount)}`,
        searchText: `${d.billNumber} ${d.partyReferenceNumber} ${d.entryType}`,
      }));
  }, [allHeaderDocuments, billType]);

  const selectedHeaderDoc = useMemo(
    () => allHeaderDocuments.find((d) => d.key === headerBillKey) || null,
    [allHeaderDocuments, headerBillKey]
  );

  // Filter Section 2 "Allocate Bill Information -> Bill Number" to counter-side eligible items
  // - If General Info header is an Advance/Credit (or none selected): target Open Non-Held Bills
  // - If General Info header is an Invoice/Bill (Customer DEBIT or Vendor CREDIT): target Advances/Credits/Notes
  const targetSideMode = useMemo(() => {
    if (selectedHeaderDoc?.kind === 'bill') return 'advance';
    return 'bill';
  }, [selectedHeaderDoc]);

  const lineBillCandidates = useMemo(() => {
    if (targetSideMode === 'advance') {
      return allHeaderDocuments.filter((d) => d.kind === 'advance' && d.balanceAmount > 0);
    }
    return allHeaderDocuments.filter((d) => d.kind === 'bill' && !d.isPaymentHold && d.balanceAmount > 0);
  }, [allHeaderDocuments, targetSideMode]);

  const lineBillOptions = useMemo(() => {
    const addedKeys = new Set(allocationGrid.filter((r) => r.id !== editingRowId).map((r) => r.targetKey));
    return lineBillCandidates
      .filter((d) => !addedKeys.has(d.key))
      .map((d) => ({
        value: d.key,
        label: `${d.billNumber} (Bal: ${formatINR(d.balanceAmount)})`,
        sublabel: `${d.entryType} | Date: ${formatDateDisplay(d.billDate)}${d.partyReferenceNumber ? ` | Ref: ${d.partyReferenceNumber}` : ''}`,
        searchText: `${d.billNumber} ${d.partyReferenceNumber} ${d.entryType}`,
      }));
  }, [lineBillCandidates, allocationGrid, editingRowId]);

  const selectedLineDoc = useMemo(
    () => lineBillCandidates.find((d) => d.key === lineTargetKey) || null,
    [lineBillCandidates, lineTargetKey]
  );

  // Handle General Information Bill Type switch
  const handleBillTypeChange = (nextType) => {
    if (nextType === billType) return;
    setBillType(nextType);
    setHeaderBillKey('');
    setHeaderAllocationInput('');
    clearLineEntry();
    setAllocationGrid([]);
    setBillAllocMap({});
    setAdvAdjMap({});
    setValidationError(null);
  };

  // Totals across billAllocMap and advAdjMap
  const totalAllocated = useMemo(
    () => round2(Object.values(billAllocMap).reduce((acc, val) => acc + (parseFloat(val) || 0), 0)),
    [billAllocMap]
  );

  const totalAdjusted = useMemo(
    () => round2(Object.values(advAdjMap).reduce((acc, val) => acc + (parseFloat(val) || 0), 0)),
    [advAdjMap]
  );

  const allocationDifference = useMemo(() => round2(totalAllocated - totalAdjusted), [totalAllocated, totalAdjusted]);
  const isBalanced = totalAllocated > 0 && Math.abs(allocationDifference) < 0.01;

  // General Info computed figures
  const effectiveHeaderAllocation = useMemo(() => {
    if (headerAllocationInput !== '' && !Number.isNaN(parseFloat(headerAllocationInput))) {
      return round2(parseFloat(headerAllocationInput));
    }
    return round2(
      allocationGrid.reduce((acc, r) => acc + (parseFloat(r.allocationAmount) || 0), 0) ||
        (selectedHeaderDoc?.kind === 'bill' ? totalAllocated : totalAdjusted)
    );
  }, [headerAllocationInput, allocationGrid, selectedHeaderDoc, totalAllocated, totalAdjusted]);

  const headerBalanceAllocationAmount = useMemo(() => {
    if (!selectedHeaderDoc) return 0;
    return Math.max(0, round2(selectedHeaderDoc.balanceAmount - effectiveHeaderAllocation));
  }, [selectedHeaderDoc, effectiveHeaderAllocation]);

  // Handle General Info Header Bill selection
  const handleSelectHeaderBill = (key) => {
    setHeaderBillKey(key);
    setValidationError(null);
    clearLineEntry();
    setAllocationGrid([]);
    setBillAllocMap({});
    setAdvAdjMap({});

    const doc = allHeaderDocuments.find((d) => d.key === key);
    if (!doc) {
      setHeaderAllocationInput('');
      return;
    }
    if (doc.isPaymentHold) {
      setValidationError(`Bill "${doc.billNumber}" is currently on Payment Hold (${doc.holdReason || 'Disputed'}). Release the hold before allocating.`);
      setHeaderAllocationInput('');
      return;
    }
    setHeaderAllocationInput(String(doc.balanceAmount));
  };

  // Helper to sync billAllocMap & advAdjMap from Allocation Grid rows
  const syncMapsFromGrid = useCallback(
    (rows, headerDocOverride = selectedHeaderDoc) => {
      const nextBillMap = {};
      const nextAdvMap = {};
      const gridTotal = round2(rows.reduce((sum, r) => sum + (parseFloat(r.allocationAmount) || 0), 0));

      if (headerDocOverride?.kind === 'bill') {
        // Grid contains Advances/Credits applied to Header Bill
        if (gridTotal > 0) {
          nextBillMap[headerDocOverride.billId] = gridTotal;
        }
        for (const row of rows) {
          if (row.voucherId) {
            nextAdvMap[String(row.voucherId)] = round2((nextAdvMap[String(row.voucherId)] || 0) + row.allocationAmount);
          }
        }
      } else {
        // Grid contains Open Bills settled by Header Advance (or FIFO advances)
        for (const row of rows) {
          if (row.billId) {
            nextBillMap[row.billId] = round2((nextBillMap[row.billId] || 0) + row.allocationAmount);
          }
        }

        if (headerDocOverride?.kind === 'advance' && headerDocOverride.voucherId) {
          if (gridTotal > 0) {
            nextAdvMap[String(headerDocOverride.voucherId)] = Math.min(headerDocOverride.balanceAmount, gridTotal);
          }
        } else {
          // Distribute across available advances chronologically if no single header advance was fixed
          let needed = gridTotal;
          for (const adv of advances) {
            if (needed <= 0) break;
            if (!adv.voucherId) continue;
            const key = String(adv.voucherId);
            const slice = Math.min(needed, adv.availableAdvance);
            if (slice > 0) {
              nextAdvMap[key] = round2(slice);
              needed = round2(needed - slice);
            }
          }
        }
      }

      setBillAllocMap(nextBillMap);
      setAdvAdjMap(nextAdvMap);
      if (headerDocOverride) {
        setHeaderAllocationInput(gridTotal > 0 ? String(gridTotal) : '');
      }
    },
    [selectedHeaderDoc, advances]
  );

  // Handle selecting Target Bill in Section 2 (Allocate Bill Information)
  const handleSelectLineTarget = (key) => {
    setLineTargetKey(key);
    setValidationError(null);
    const doc = lineBillCandidates.find((d) => d.key === key);
    if (!doc) {
      setLinePartyRefNo('');
      setLinePartyRefDate('');
      setLineAllocAmount('');
      return;
    }

    setLinePartyRefNo(doc.partyReferenceNumber || doc.billNumber || '');
    setLinePartyRefDate(toDateInputValue(doc.partyReferenceDate || doc.billDate));

    // Suggest sensible default allocation amount
    const alreadyInGrid = round2(
      allocationGrid
        .filter((r) => r.id !== editingRowId)
        .reduce((acc, r) => acc + (parseFloat(r.allocationAmount) || 0), 0)
    );
    const headerBudget = selectedHeaderDoc
      ? Math.max(0, round2((parseFloat(headerAllocationInput) || selectedHeaderDoc.balanceAmount) - alreadyInGrid))
      : doc.balanceAmount;

    const suggested = selectedHeaderDoc
      ? Math.min(doc.balanceAmount, headerBudget > 0 ? headerBudget : doc.balanceAmount)
      : doc.balanceAmount;
    setLineAllocAmount(suggested > 0 ? String(round2(suggested)) : '');
  };

  // Add or Update entry in Allocation Grid
  const handleAddGridRow = () => {
    setValidationError(null);

    if (!selectedPartyId) {
      setValidationError('Please select a Party Account Ledger first.');
      return;
    }
    if (!selectedLineDoc) {
      setValidationError('Please select an eligible Bill Number in Allocate Bill Information.');
      return;
    }
    if (selectedLineDoc.isPaymentHold) {
      setValidationError(`Bill "${selectedLineDoc.billNumber}" is on Payment Hold and cannot be allocated.`);
      return;
    }

    const amt = round2(parseFloat(lineAllocAmount) || 0);
    if (amt <= 0) {
      setValidationError('Allocation Amount must be greater than zero.');
      return;
    }
    if (amt > selectedLineDoc.balanceAmount + 0.01) {
      setValidationError(
        `Allocation Amount (${formatINR(amt)}) exceeds Balance Amount (${formatINR(selectedLineDoc.balanceAmount)}) for "${selectedLineDoc.billNumber}".`
      );
      return;
    }

    // Prevent duplicate entries in grid
    const dupRow = allocationGrid.find((r) => r.id !== editingRowId && r.targetKey === selectedLineDoc.key);
    if (dupRow) {
      setValidationError(`"${selectedLineDoc.billNumber}" is already present in the Allocation Grid. Edit or delete the existing row.`);
      return;
    }

    // Validate against header document balance if a header document is selected
    const otherGridTotal = round2(
      allocationGrid
        .filter((r) => r.id !== editingRowId)
        .reduce((sum, r) => sum + (parseFloat(r.allocationAmount) || 0), 0)
    );
    const nextGridTotal = round2(otherGridTotal + amt);

    if (selectedHeaderDoc) {
      if (selectedHeaderDoc.isPaymentHold) {
        setValidationError(`Selected header bill "${selectedHeaderDoc.billNumber}" is on Payment Hold.`);
        return;
      }
      if (nextGridTotal > selectedHeaderDoc.balanceAmount + 0.01) {
        setValidationError(
          `Total Allocation Amount (${formatINR(nextGridTotal)}) cannot exceed header Balance Amount (${formatINR(selectedHeaderDoc.balanceAmount)}).`
        );
        return;
      }
    } else {
      const totalAvailAdvances = round2(advances.filter((a) => a.voucherId).reduce((s, a) => s + a.availableAdvance, 0));
      if (targetSideMode === 'bill' && totalAvailAdvances > 0 && nextGridTotal > totalAvailAdvances + 0.01) {
        setValidationError(
          `Total Allocation Amount (${formatINR(nextGridTotal)}) exceeds total available unadjusted advances (${formatINR(totalAvailAdvances)}).`
        );
        return;
      }
    }

    const newRow = {
      id: editingRowId || `${selectedLineDoc.key}_${Date.now()}`,
      targetKey: selectedLineDoc.key,
      targetKind: selectedLineDoc.kind,
      billId: selectedLineDoc.billId || null,
      voucherId: selectedLineDoc.voucherId || null,
      billNumber: selectedLineDoc.billNumber,
      billDate: selectedLineDoc.billDate,
      entryType: selectedLineDoc.entryType,
      partyReferenceNumber: linePartyRefNo.trim() || selectedLineDoc.partyReferenceNumber || selectedLineDoc.billNumber,
      partyReferenceDate: linePartyRefDate || toDateInputValue(selectedLineDoc.billDate),
      originalBalance: selectedLineDoc.balanceAmount,
      allocationAmount: amt,
      remainingBalance: Math.max(0, round2(selectedLineDoc.balanceAmount - amt)),
      narration: lineNarration.trim(),
    };

    const nextRows = editingRowId
      ? allocationGrid.map((r) => (r.id === editingRowId ? newRow : r))
      : [...allocationGrid, newRow];

    setAllocationGrid(nextRows);
    syncMapsFromGrid(nextRows);
    clearLineEntry();
  };

  const handleEditGridRow = (row) => {
    setValidationError(null);
    setEditingRowId(row.id);
    setLineTargetKey(row.targetKey);
    setLinePartyRefNo(row.partyReferenceNumber || '');
    setLinePartyRefDate(toDateInputValue(row.partyReferenceDate || row.billDate));
    setLineAllocAmount(String(row.allocationAmount));
    setLineNarration(row.narration || '');
  };

  const handleDeleteGridRow = (rowId) => {
    const nextRows = allocationGrid.filter((r) => r.id !== rowId);
    setAllocationGrid(nextRows);
    syncMapsFromGrid(nextRows);
    if (editingRowId === rowId) {
      clearLineEntry();
    }
  };

  const handleDeleteFromLineForm = () => {
    if (editingRowId) {
      handleDeleteGridRow(editingRowId);
      return;
    }
    if (lineTargetKey) {
      const match = allocationGrid.find((r) => r.targetKey === lineTargetKey);
      if (match) {
        handleDeleteGridRow(match.id);
        return;
      }
    }
    clearLineEntry();
  };

  // Fixed Auto-Fill (FIFO Match):
  // - Fetches fresh eligible open bills & advances from backend
  // - Sorts eligible open bills chronologically ascending by billDate
  // - Excludes Payment Hold bills
  // - Shows meaningful messages if no eligible bills or advances exist
  // - Updates Allocation Grid + General Information + Open Bills & Advances inputs
  const handleAutoFillAllocation = async () => {
    setValidationError(null);
    setInfoBanner(null);

    if (!selectedPartyId) {
      setValidationError('Please select a Party Account Ledger before running Auto-Fill FIFO.');
      return;
    }

    const freshData = (await fetchPartyBills(selectedPartyId, { preserveDocInputs: true })) || partyData;
    const latestBills = freshData?.openBills || openBills;
    const latestAdvances = (freshData?.unadjustedAdvances || advances).filter(
      (a) => a.voucherId && round2(a.availableAdvance) > 0
    );

    const eligibleBillsSorted = [...latestBills]
      .filter((b) => !b.isPaymentHold && round2(b.remainingAmount) > 0)
      .sort((a, b) => new Date(a.billDate) - new Date(b.billDate));

    if (eligibleBillsSorted.length === 0) {
      const heldCount = latestBills.filter((b) => b.isPaymentHold).length;
      const msg =
        heldCount > 0
          ? `No eligible bills for FIFO match: all ${heldCount} open bill(s) are currently on Payment Hold.`
          : 'No eligible open unpaid bills exist for this party.';
      setInfoBanner(msg);
      notify.info(msg);
      return;
    }

    if (latestAdvances.length === 0) {
      const msg = 'No available unadjusted advances or on-account credits exist for FIFO allocation.';
      setInfoBanner(msg);
      notify.info(msg);
      return;
    }

    const headerDoc =
      selectedHeaderDoc && selectedHeaderDoc.kind === 'advance' && selectedHeaderDoc.balanceAmount > 0
        ? selectedHeaderDoc
        : null;

    const availPool = headerDoc
      ? Math.min(
          headerDoc.balanceAmount,
          parseFloat(headerAllocationInput) > 0 ? round2(parseFloat(headerAllocationInput)) : headerDoc.balanceAmount
        )
      : round2(latestAdvances.reduce((acc, a) => acc + round2(a.availableAdvance), 0));

    let remainingToDistribute = availPool;
    const newBillMap = {};
    const newGridRows = [];

    for (const b of eligibleBillsSorted) {
      if (remainingToDistribute <= 0.005) break;
      const slice = round2(Math.min(remainingToDistribute, b.remainingAmount));
      if (slice > 0) {
        newBillMap[b.id] = slice;
        remainingToDistribute = round2(remainingToDistribute - slice);
        newGridRows.push({
          id: `fifo_bill:${b.id}`,
          targetKey: `bill:${b.id}`,
          targetKind: 'bill',
          billId: b.id,
          voucherId: b.voucherId || null,
          billNumber: b.billReference || b.voucherNumber,
          billDate: b.billDate,
          entryType: b.entryType || (partyNature === 'receivable' ? 'DEBIT' : 'CREDIT'),
          partyReferenceNumber: b.partyReferenceNumber || b.billReference || '',
          partyReferenceDate: toDateInputValue(b.partyReferenceDate || b.billDate),
          originalBalance: round2(b.remainingAmount),
          allocationAmount: slice,
          remainingBalance: Math.max(0, round2(b.remainingAmount - slice)),
          narration: 'Auto-filled via FIFO oldest-bill match',
        });
      }
    }

    const totalToSettle = round2(Object.values(newBillMap).reduce((acc, v) => acc + v, 0));
    if (totalToSettle <= 0) {
      const msg = 'Calculated FIFO allocation amount is zero.';
      setInfoBanner(msg);
      return;
    }

    const newAdvMap = {};
    if (headerDoc && headerDoc.voucherId) {
      newAdvMap[String(headerDoc.voucherId)] = totalToSettle;
    } else {
      let needed = totalToSettle;
      const sortedAdvances = [...latestAdvances].sort((a, b) => new Date(a.date) - new Date(b.date));
      for (const adv of sortedAdvances) {
        if (needed <= 0.005) break;
        const key = String(adv.voucherId);
        const slice = round2(Math.min(needed, adv.availableAdvance));
        if (slice > 0) {
          newAdvMap[key] = slice;
          needed = round2(needed - slice);
        }
      }
    }

    setBillAllocMap(newBillMap);
    setAdvAdjMap(newAdvMap);
    setAllocationGrid(newGridRows);
    if (headerDoc) {
      setHeaderAllocationInput(String(totalToSettle));
    }
    const successMsg = `Auto-filled ${formatINR(totalToSettle)} across ${newGridRows.length} oldest eligible bill(s) via FIFO.`;
    setInfoBanner(successMsg);
    showSuccess(successMsg);
  };

  // Sync Open Bills direct table input back to Allocation Grid
  const handleDirectBillInputChange = (bill, rawValue) => {
    const numVal = rawValue === '' ? '' : Math.min(bill.remainingAmount, Math.max(0, parseFloat(rawValue) || 0));
    setBillAllocMap((prev) => ({
      ...prev,
      [bill.id]: numVal,
    }));

    const numeric = numVal === '' ? 0 : round2(numVal);
    if (selectedHeaderDoc?.kind !== 'bill') {
      setAllocationGrid((prev) => {
        const idx = prev.findIndex((r) => r.billId === bill.id);
        if (numeric <= 0) {
          return idx >= 0 ? prev.filter((r) => r.billId !== bill.id) : prev;
        }
        const rowObj = {
          id: idx >= 0 ? prev[idx].id : `bill:${bill.id}_${Date.now()}`,
          targetKey: `bill:${bill.id}`,
          targetKind: 'bill',
          billId: bill.id,
          voucherId: bill.voucherId || null,
          billNumber: bill.billReference || bill.voucherNumber,
          billDate: bill.billDate,
          entryType: bill.entryType || (partyNature === 'receivable' ? 'DEBIT' : 'CREDIT'),
          partyReferenceNumber: idx >= 0 ? prev[idx].partyReferenceNumber : (bill.partyReferenceNumber || bill.billReference || ''),
          partyReferenceDate: idx >= 0 ? prev[idx].partyReferenceDate : toDateInputValue(bill.partyReferenceDate || bill.billDate),
          originalBalance: round2(bill.remainingAmount),
          allocationAmount: numeric,
          remainingBalance: Math.max(0, round2(bill.remainingAmount - numeric)),
          narration: idx >= 0 ? prev[idx].narration : '',
        };
        if (idx >= 0) {
          return prev.map((r, i) => (i === idx ? rowObj : r));
        }
        return [...prev, rowObj];
      });
    }
  };

  const handleAllocateFullBill = (bill) => {
    if (bill.isPaymentHold) return;
    handleDirectBillInputChange(bill, bill.remainingAmount);
  };

  const handleAdjustFullAdvance = (adv) => {
    const key = adv.voucherId ? String(adv.voucherId) : adv.voucherNumber;
    setAdvAdjMap((prev) => ({
      ...prev,
      [key]: adv.availableAdvance,
    }));
  };

  // History & Revert handlers
  const loadHistory = async () => {
    if (!companyId || !selectedPartyId) return;
    setLoadingHistory(true);
    try {
      const res = await billAllocationsApi.getHistory(companyId, selectedPartyId);
      setHistoryList(res.data || res || []);
      setIsHistoryModalOpen(true);
    } catch (err) {
      setBillsError(err.message || 'Failed to load allocation history.');
    } finally {
      setLoadingHistory(false);
    }
  };

  const handleRevertAllocation = async (allocationId) => {
    if (!window.confirm('Are you sure you want to revert this manual allocation? Balances will be restored.')) return;
    setRevertingId(allocationId);
    try {
      await billAllocationsApi.revert(companyId, allocationId, { reason: 'Reverted from Manual Bill Allocation UI' });
      showSuccess('Allocation batch reverted successfully. Balances restored.');
      await loadHistory();
      await fetchPartyBills(selectedPartyId, { preserveDocInputs: false });
    } catch (err) {
      setBillsError(err.message || 'Failed to revert allocation.');
    } finally {
      setRevertingId(null);
    }
  };

  // Hold / Unhold modal handlers
  const handleOpenHoldModal = (bill, actionType) => {
    setHoldTargetBill(bill);
    setHoldActionType(actionType);
    setSelectedHoldReason(bill.holdReason || HOLD_REASONS[0]);
    setHoldCustomNotes('');
    setIsHoldModalOpen(true);
  };

  const handleConfirmHoldToggle = async () => {
    if (!holdTargetBill?.voucherId) {
      setValidationError('Only posted invoice vouchers can be placed on payment hold.');
      return;
    }
    const isHold = holdActionType === 'hold';
    const finalReason = isHold
      ? (holdCustomNotes.trim() ? `${selectedHoldReason}: ${holdCustomNotes.trim()}` : selectedHoldReason)
      : (holdCustomNotes.trim() || 'Unhold by user');

    setUpdatingHold(true);
    try {
      await billAllocationsApi.togglePaymentHold(companyId, holdTargetBill.voucherId, {
        isHold,
        reason: finalReason,
      });
      showSuccess(
        isHold
          ? `Bill "${holdTargetBill.billReference}" placed on Payment Hold.`
          : `Payment Hold removed for bill "${holdTargetBill.billReference}".`
      );
      setIsHoldModalOpen(false);
      setHoldTargetBill(null);
      await fetchPartyBills(selectedPartyId, { preserveDocInputs: true });
    } catch (err) {
      setBillsError(err.message || 'Failed to update payment hold status.');
    } finally {
      setUpdatingHold(false);
    }
  };

  // Submit & Post Manual Bill Allocation
  const handleSubmitAllocation = async (e) => {
    e.preventDefault();
    setValidationError(null);

    if (!selectedPartyId) {
      setValidationError('Please select a Party Account Ledger.');
      return;
    }

    if (totalAllocated <= 0 || totalAdjusted <= 0 || Math.abs(allocationDifference) >= 0.01) {
      setValidationError(
        `Total Bills Allocated (${formatINR(totalAllocated)}) must equal Total Advances/Credits Adjusted (${formatINR(totalAdjusted)}) before posting.`
      );
      validationBannerRef.current?.focus();
      return;
    }

    const payloadAllocations = [];
    for (const [billId, allocAmt] of Object.entries(billAllocMap)) {
      const amt = round2(parseFloat(allocAmt) || 0);
      if (amt <= 0) continue;
      const b = openBills.find((item) => item.id === billId);
      if (!b) continue;
      if (b.isPaymentHold) {
        setValidationError(`Bill "${b.billReference}" is on Payment Hold and cannot be settled.`);
        return;
      }
      if (amt > b.remainingAmount + 0.01) {
        setValidationError(`Allocation (${formatINR(amt)}) exceeds remaining balance on "${b.billReference}".`);
        return;
      }
      const gridMatch = allocationGrid.find((r) => r.billId === billId);
      payloadAllocations.push({
        billVoucher: b.voucherId,
        billReference: b.billReference,
        billDate: b.billDate,
        partyReferenceNumber: gridMatch?.partyReferenceNumber || b.partyReferenceNumber || b.billReference,
        partyReferenceDate: gridMatch?.partyReferenceDate || b.partyReferenceDate || b.billDate,
        narration: gridMatch?.narration || '',
        allocatedAmount: amt,
      });
    }

    const payloadAdvances = [];
    for (const [advKey, adjAmt] of Object.entries(advAdjMap)) {
      const amt = round2(parseFloat(adjAmt) || 0);
      if (amt <= 0) continue;
      const adv = advances.find((a) => (a.voucherId ? String(a.voucherId) === advKey : a.voucherNumber === advKey));
      if (adv && adv.voucherId) {
        if (amt > adv.availableAdvance + 0.01) {
          setValidationError(`Adjusted amount (${formatINR(amt)}) exceeds available balance on "${adv.voucherNumber}".`);
          return;
        }
        payloadAdvances.push({
          advanceVoucher: adv.voucherId,
          adjustedAmount: amt,
        });
      }
    }

    if (payloadAllocations.length === 0 || payloadAdvances.length === 0) {
      setValidationError('Please allocate at least one eligible open bill and adjust at least one posted advance/credit voucher.');
      return;
    }

    setSubmitting(true);
    setBillsError(null);
    try {
      const sourceBillPayload = selectedHeaderDoc
        ? {
            voucherId: selectedHeaderDoc.voucherId,
            billNumber: selectedHeaderDoc.billNumber,
            billDate: selectedHeaderDoc.billDate,
            billAmount: selectedHeaderDoc.billAmount,
            previouslyAllocatedAmount: selectedHeaderDoc.previouslyAllocatedAmount,
            balanceBefore: selectedHeaderDoc.balanceAmount,
            allocationAmount: effectiveHeaderAllocation || totalAllocated,
          }
        : null;

      await billAllocationsApi.allocate(companyId, {
        partyId: selectedPartyId,
        documentNumber: docNumber && docNumber !== 'AUTO' ? docNumber : '',
        allocationDate: documentDate || todayInput(),
        billType,
        partyType: resolvedPartyTypeLabel,
        sourceBill: sourceBillPayload,
        allocations: payloadAllocations,
        advanceAdjustments: payloadAdvances,
        remarks: allocationRemarks.trim(),
      });

      showSuccess(`Allocated ${formatINR(totalAllocated)} across ${payloadAllocations.length} bill(s) [${docNumber}].`);
      setAllocationRemarks('');
      setHeaderBillKey('');
      resetWorkingAllocations();
      await Promise.all([fetchPartyBills(selectedPartyId, { preserveDocInputs: false }), fetchNextDocNumber()]);
    } catch (err) {
      setBillsError(err.message || 'Failed to process manual bill allocation.');
    } finally {
      setSubmitting(false);
    }
  };

  // Summary statistics
  const heldBills = openBills.filter((b) => b.isPaymentHold);
  const totalHeldAmount = heldBills.reduce((acc, b) => acc + b.remainingAmount, 0);

  return (
    <div className="page-container" style={{ padding: '1.5rem', maxWidth: '1440px', margin: '0 auto' }}>
      {/* Breadcrumbs */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.8rem', color: '#64748b', marginBottom: '0.75rem' }}>
        <Link to="/" style={{ color: '#64748b', textDecoration: 'none' }}>Dashboard</Link>
        <ChevronRight size={14} />
        <span>Financial Transactions</span>
        <ChevronRight size={14} />
        <span>Accounts Receivable &amp; Payable</span>
        <ChevronRight size={14} />
        <span style={{ color: '#0f172a', fontWeight: 600 }}>Manual Bill Allocation &amp; Payment Hold</span>
      </div>

      {/* Page Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.25rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: 8,
              backgroundColor: '#eff6ff',
              color: '#2563eb',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Layers size={24} />
          </div>
          <div>
            <h1 id={formHeadingId} style={{ fontSize: '1.35rem', fontWeight: 800, color: '#0f172a', margin: 0 }}>
              Manual Bill Allocation &amp; Payment Hold Management
            </h1>
            <p style={{ margin: 0, fontSize: '0.82rem', color: '#64748b' }}>
              Allocate Credit &amp; Debit bills, manage invoice references &amp; payment holds, and adjust advances and on-account amounts against bills
            </p>
          </div>
        </div>

        {selectedPartyId && (
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={loadHistory}
              disabled={loadingHistory}
              style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.82rem' }}
            >
              <History size={15} />
              <span>Allocation History</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => fetchPartyBills(selectedPartyId, { preserveDocInputs: true })}
              disabled={loadingBills}
              style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.82rem' }}
            >
              <RefreshCw size={15} className={loadingBills ? 'spin' : ''} />
              <span>Refresh Bills</span>
            </button>
          </div>
        )}
      </div>

      <form onSubmit={handleSubmitAllocation} aria-labelledby={formHeadingId} noValidate>
        {/* SECTION 1: General Information */}
        <section
          aria-label="General Information"
          style={{
            backgroundColor: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: 8,
            padding: '1.25rem',
            boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
            marginBottom: '1.25rem',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', paddingBottom: '0.65rem', borderBottom: '1px solid #f1f5f9' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: '0.92rem', color: '#0f172a' }}>
              <FileText size={16} color="#2563eb" />
              <span>General Information</span>
            </div>
            {selectedPartyId && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setSelectedPartyId('')}
                style={{ fontSize: '0.78rem', padding: '0.35rem 0.75rem', display: 'flex', alignItems: 'center', gap: 4 }}
              >
                <RotateCcw size={13} /> Clear Party
              </button>
            )}
          </div>

          {/* Row 1: Doc No, Document Date, Bill Type, Party Type, Party */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.9rem', marginBottom: '0.9rem' }}>
            <div>
              <label htmlFor="mba-doc-number" className="form-label" style={{ fontWeight: 600, fontSize: '0.76rem' }}>
                Allocation Document Number
              </label>
              <div style={{ position: 'relative' }}>
                <input
                  id="mba-doc-number"
                  name="documentNumber"
                  type="text"
                  value={docNumber}
                  readOnly
                  className="form-input"
                  style={{ fontFamily: 'monospace', fontWeight: 700, backgroundColor: '#f8fafc', fontSize: '0.82rem', paddingRight: '3.2rem' }}
                />
                <span
                  style={{
                    position: 'absolute',
                    right: 8,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    fontSize: '0.65rem',
                    fontWeight: 700,
                    backgroundColor: '#dbeafe',
                    color: '#1e40af',
                    padding: '1px 6px',
                    borderRadius: 4,
                  }}
                >
                  AUTO
                </span>
              </div>
            </div>

            <div>
              <label htmlFor="mba-doc-date" className="form-label required" style={{ fontWeight: 600, fontSize: '0.76rem' }}>
                Document Date
              </label>
              <input
                id="mba-doc-date"
                name="allocationDate"
                type="date"
                required
                value={documentDate}
                onChange={(e) => setDocumentDate(e.target.value)}
                className="form-input"
                style={{ fontSize: '0.82rem' }}
              />
            </div>

            <div>
              <fieldset style={{ border: 'none', margin: 0, padding: 0 }}>
                <legend className="form-label" style={{ fontWeight: 600, fontSize: '0.76rem', marginBottom: 4 }}>
                  Bill Type (CREDIT / DEBIT)
                </legend>
                <div style={{ display: 'flex', gap: 8, height: 36, alignItems: 'center' }}>
                  {['CREDIT', 'DEBIT'].map((typeOption) => {
                    const checked = billType === typeOption;
                    return (
                      <label
                        key={typeOption}
                        htmlFor={`mba-bill-type-${typeOption}`}
                        style={{
                          flex: 1,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 6,
                          padding: '0.4rem 0.6rem',
                          borderRadius: 6,
                          border: `1px solid ${checked ? '#2563eb' : '#cbd5e1'}`,
                          backgroundColor: checked ? '#eff6ff' : '#ffffff',
                          color: checked ? '#1d4ed8' : '#475569',
                          fontWeight: 700,
                          fontSize: '0.78rem',
                          cursor: 'pointer',
                        }}
                      >
                        <input
                          id={`mba-bill-type-${typeOption}`}
                          type="radio"
                          name="billType"
                          value={typeOption}
                          checked={checked}
                          onChange={() => handleBillTypeChange(typeOption)}
                          style={{ accentColor: '#2563eb' }}
                        />
                        <span>{typeOption}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            </div>

            <div>
              <label htmlFor="mba-party-type" className="form-label" style={{ fontWeight: 600, fontSize: '0.76rem' }}>
                Party Type
              </label>
              <select
                id="mba-party-type"
                name="partyType"
                value={partyTypeFilter}
                onChange={(e) => {
                  setPartyTypeFilter(e.target.value);
                  setSelectedPartyId('');
                }}
                className="form-select"
                style={{ fontSize: '0.82rem' }}
              >
                <option value="all">All Trade Parties ({resolvedPartyTypeLabel})</option>
                <option value="customer">Customer (Sundry Debtor)</option>
                <option value="vendor">Vendor (Sundry Creditor)</option>
              </select>
            </div>

            <div style={{ gridColumn: 'span 2', minWidth: 260 }}>
              <label htmlFor="mba-party-select" className="form-label required" style={{ fontWeight: 600, fontSize: '0.76rem' }}>
                Party Ledger
              </label>
              <SearchableSelect
                id="mba-party-select"
                name="partyId"
                options={partyOptions}
                value={selectedPartyId}
                onChange={(val) => setSelectedPartyId(val)}
                placeholder="Search customer or vendor by name / code..."
                disabled={loadingLedgers}
              />
            </div>
          </div>

          {/* Row 2: Header Bill Number, Bill Date, Bill Amount, Allocated Amount, Balance Amount, Allocation Amount, Balance Allocation Amount, Remarks */}
          {selectedPartyId && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.9rem', paddingTop: '0.75rem', borderTop: '1px dashed #e2e8f0' }}>
              <div style={{ gridColumn: 'span 2', minWidth: 240 }}>
                <label htmlFor="mba-header-bill" className="form-label" style={{ fontWeight: 600, fontSize: '0.76rem' }}>
                  Bill Number ({billType} Document — Optional Header Filter)
                </label>
                <SearchableSelect
                  id="mba-header-bill"
                  name="headerBillNumber"
                  options={headerBillOptions}
                  value={headerBillKey}
                  onChange={handleSelectHeaderBill}
                  placeholder={`Select ${billType} voucher / bill to allocate...`}
                  noResultsText={`No open ${billType} documents for this party`}
                />
              </div>

              <div>
                <label htmlFor="mba-header-bill-date" className="form-label" style={{ fontWeight: 600, fontSize: '0.76rem' }}>
                  Bill Date
                </label>
                <input
                  id="mba-header-bill-date"
                  type="text"
                  readOnly
                  value={selectedHeaderDoc ? formatDateDisplay(selectedHeaderDoc.billDate) : '-'}
                  className="form-input"
                  style={{ backgroundColor: '#f8fafc', fontSize: '0.82rem' }}
                />
              </div>

              <div>
                <label htmlFor="mba-header-bill-amount" className="form-label" style={{ fontWeight: 600, fontSize: '0.76rem' }}>
                  Bill Amount
                </label>
                <input
                  id="mba-header-bill-amount"
                  type="text"
                  readOnly
                  value={selectedHeaderDoc ? formatINR(selectedHeaderDoc.billAmount) : '₹0.00'}
                  className="form-input"
                  style={{ backgroundColor: '#f8fafc', fontFamily: 'monospace', textAlign: 'right', fontWeight: 600, fontSize: '0.82rem' }}
                />
              </div>

              <div>
                <label htmlFor="mba-header-allocated-amount" className="form-label" style={{ fontWeight: 600, fontSize: '0.76rem' }}>
                  Allocated Amount (Prior)
                </label>
                <input
                  id="mba-header-allocated-amount"
                  type="text"
                  readOnly
                  value={selectedHeaderDoc ? formatINR(selectedHeaderDoc.previouslyAllocatedAmount) : '₹0.00'}
                  className="form-input"
                  style={{ backgroundColor: '#f8fafc', fontFamily: 'monospace', textAlign: 'right', color: '#475569', fontSize: '0.82rem' }}
                />
              </div>

              <div>
                <label htmlFor="mba-header-balance-amount" className="form-label" style={{ fontWeight: 600, fontSize: '0.76rem' }}>
                  Balance Amount
                </label>
                <input
                  id="mba-header-balance-amount"
                  type="text"
                  readOnly
                  value={selectedHeaderDoc ? formatINR(selectedHeaderDoc.balanceAmount) : '₹0.00'}
                  className="form-input"
                  style={{ backgroundColor: '#f0fdf4', fontFamily: 'monospace', textAlign: 'right', fontWeight: 700, color: '#15803d', fontSize: '0.82rem' }}
                />
              </div>

              <div>
                <label htmlFor="mba-header-alloc-input" className="form-label" style={{ fontWeight: 600, fontSize: '0.76rem' }}>
                  Allocation Amount (₹)
                </label>
                <input
                  id="mba-header-alloc-input"
                  name="headerAllocationAmount"
                  type="number"
                  min={0}
                  max={selectedHeaderDoc?.balanceAmount || undefined}
                  step="0.01"
                  disabled={!selectedHeaderDoc || selectedHeaderDoc.isPaymentHold}
                  value={headerAllocationInput}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === '') {
                      setHeaderAllocationInput('');
                      return;
                    }
                    const cap = selectedHeaderDoc ? Math.min(selectedHeaderDoc.balanceAmount, Math.max(0, parseFloat(val) || 0)) : 0;
                    setHeaderAllocationInput(String(cap));
                  }}
                  placeholder="0.00"
                  className="form-input"
                  style={{ fontFamily: 'monospace', textAlign: 'right', fontSize: '0.82rem', backgroundColor: !selectedHeaderDoc ? '#f1f5f9' : '#ffffff' }}
                />
              </div>

              <div>
                <label htmlFor="mba-header-balance-alloc" className="form-label" style={{ fontWeight: 600, fontSize: '0.76rem' }}>
                  Balance Allocation Amount
                </label>
                <input
                  id="mba-header-balance-alloc"
                  type="text"
                  readOnly
                  value={selectedHeaderDoc ? formatINR(headerBalanceAllocationAmount) : '₹0.00'}
                  className="form-input"
                  style={{ backgroundColor: '#eff6ff', fontFamily: 'monospace', textAlign: 'right', fontWeight: 700, color: '#1d4ed8', fontSize: '0.82rem' }}
                />
              </div>

              <div style={{ gridColumn: 'span 2', minWidth: 240 }}>
                <label htmlFor="mba-remarks" className="form-label" style={{ fontWeight: 600, fontSize: '0.76rem' }}>
                  Remarks
                </label>
                <input
                  id="mba-remarks"
                  name="remarks"
                  type="text"
                  maxLength={1000}
                  value={allocationRemarks}
                  onChange={(e) => setAllocationRemarks(e.target.value)}
                  placeholder="Optional overall batch remarks / settlement notes..."
                  className="form-input"
                  style={{ fontSize: '0.82rem' }}
                />
              </div>
            </div>
          )}
        </section>

        {/* Live Error / Info Alerts */}
        {(billsError || validationError) && (
          <div
            ref={validationBannerRef}
            tabIndex={-1}
            role="alert"
            aria-live="assertive"
            style={{
              padding: '0.85rem 1rem',
              backgroundColor: '#fef2f2',
              border: '1px solid #fecaca',
              borderRadius: 8,
              color: '#b91c1c',
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              marginBottom: '1rem',
              fontSize: '0.85rem',
            }}
          >
            <AlertCircle size={18} style={{ flexShrink: 0 }} />
            <div style={{ flex: 1 }}>{validationError || billsError}</div>
            <button
              type="button"
              onClick={() => {
                setValidationError(null);
                setBillsError(null);
              }}
              style={{ background: 'none', border: 'none', color: '#991b1b', cursor: 'pointer', textDecoration: 'underline' }}
            >
              Dismiss
            </button>
          </div>
        )}

        {infoBanner && (
          <div
            role="status"
            aria-live="polite"
            style={{
              padding: '0.75rem 1rem',
              backgroundColor: '#eff6ff',
              border: '1px solid #bfdbfe',
              borderRadius: 8,
              color: '#1e40af',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              marginBottom: '1rem',
              fontSize: '0.83rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <CheckCircle2 size={16} />
              <span>{infoBanner}</span>
            </div>
            <button
              type="button"
              onClick={() => setInfoBanner(null)}
              style={{ background: 'none', border: 'none', color: '#1e40af', cursor: 'pointer', textDecoration: 'underline', fontSize: '0.78rem' }}
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Selected Party KPI Cards (Preserved) */}
        {partyData && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem', marginBottom: '1.25rem' }}>
            <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem' }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
                Total Open Bills Due
              </div>
              <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#dc2626', marginTop: 4 }}>
                {formatINR(partyData.totalOutstanding)}
              </div>
              <div style={{ fontSize: '0.72rem', color: '#94a3b8', marginTop: 2 }}>
                Across {openBills.length} unpaid bill(s)
              </div>
            </div>

            <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem' }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
                Unadjusted Advances
              </div>
              <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#15803d', marginTop: 4 }}>
                {formatINR(partyData.totalAdvances)}
              </div>
              <div style={{ fontSize: '0.72rem', color: '#94a3b8', marginTop: 2 }}>
                Across {advances.length} on-account advance(s)
              </div>
            </div>

            <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem' }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#b45309', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: 4 }}>
                <Lock size={13} /> On Payment Hold
              </div>
              <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#d97706', marginTop: 4 }}>
                {formatINR(totalHeldAmount)}
              </div>
              <div style={{ fontSize: '0.72rem', color: '#b45309', marginTop: 2 }}>
                {heldBills.length} bill(s) excluded from auto-settlement
              </div>
            </div>

            <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem' }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#1e40af', textTransform: 'uppercase' }}>
                Net Settleable Balance
              </div>
              <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#2563eb', marginTop: 4 }}>
                {formatINR(partyData.netOutstanding)}
              </div>
              <div style={{ fontSize: '0.72rem', color: '#60a5fa', marginTop: 2 }}>
                Party Nature: {partyData.party?.nature || 'Trade Party'}
              </div>
            </div>
          </div>
        )}

        {/* Main Allocation Workspace */}
        {loadingBills && !partyData ? (
          <div style={{ padding: '4rem 1rem', textAlign: 'center', backgroundColor: '#ffffff', borderRadius: 8, border: '1px solid #e2e8f0' }}>
            <div className="spinner" style={{ width: 32, height: 32, margin: '0 auto 12px auto' }} />
            <div style={{ fontWeight: 600, color: '#334155' }}>Loading party bills and advance records...</div>
          </div>
        ) : !selectedPartyId ? (
          <div style={{ padding: '4rem 1rem', textAlign: 'center', backgroundColor: '#ffffff', borderRadius: 8, border: '1px solid #e2e8f0' }}>
            <User size={40} color="#cbd5e1" style={{ margin: '0 auto 12px auto' }} />
            <div style={{ fontWeight: 700, fontSize: '1rem', color: '#334155' }}>No Party Account Selected</div>
            <div style={{ fontSize: '0.82rem', color: '#64748b', marginTop: 4 }}>
              Please select a customer or vendor account in General Information above to begin manual bill allocation.
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            {/* Quick Actions Bar */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
              <div style={{ fontSize: '0.85rem', fontWeight: 700, color: '#1e293b' }}>
                Allocation Workspace: Add Bills Individually or Match Oldest Bills Automatically via FIFO
              </div>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={handleAutoFillAllocation}
                  disabled={loadingBills}
                  style={{ fontSize: '0.78rem', display: 'flex', alignItems: 'center', gap: 4 }}
                  title="Fetch latest eligible bills, sort oldest first, exclude held bills, and fill FIFO allocations"
                >
                  <ArrowRight size={14} /> Auto-Fill (FIFO Match)
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={resetWorkingAllocations}
                  style={{ fontSize: '0.78rem', display: 'flex', alignItems: 'center', gap: 4 }}
                >
                  <RotateCcw size={14} /> Reset Inputs
                </button>
              </div>
            </div>

            {/* SECTION 2: Allocate Bill Information Entry Card */}
            <section
              aria-label="Allocate Bill Information"
              style={{
                backgroundColor: '#ffffff',
                border: '1px solid #cbd5e1',
                borderRadius: 8,
                padding: '1.15rem',
                boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.9rem', paddingBottom: '0.5rem', borderBottom: '1px solid #f1f5f9' }}>
                <div style={{ fontWeight: 700, fontSize: '0.88rem', color: '#0f172a', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Calendar size={16} color="#2563eb" />
                  <span>
                    Allocate Bill Information ({targetSideMode === 'advance' ? 'Select Advances / Credits to Adjust Against Header Bill' : 'Select Eligible Open Bills to Settle'})
                  </span>
                </div>
                {editingRowId && (
                  <span style={{ fontSize: '0.74rem', fontWeight: 700, color: '#b45309', backgroundColor: '#fef3c7', padding: '2px 8px', borderRadius: 4 }}>
                    Editing Grid Row
                  </span>
                )}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '0.85rem', alignItems: 'end' }}>
                <div style={{ gridColumn: 'span 2', minWidth: 240 }}>
                  <label htmlFor="mba-line-bill" className="form-label required" style={{ fontWeight: 600, fontSize: '0.75rem' }}>
                    Bill Number
                  </label>
                  <SearchableSelect
                    id="mba-line-bill"
                    name="lineBillNumber"
                    options={lineBillOptions}
                    value={lineTargetKey}
                    onChange={handleSelectLineTarget}
                    placeholder={targetSideMode === 'advance' ? 'Select advance / credit note...' : 'Select eligible open bill...'}
                    noResultsText="No eligible unallocated documents available"
                  />
                </div>

                <div>
                  <label htmlFor="mba-line-bill-date" className="form-label" style={{ fontWeight: 600, fontSize: '0.75rem' }}>
                    Bill Date
                  </label>
                  <input
                    id="mba-line-bill-date"
                    type="text"
                    readOnly
                    value={selectedLineDoc ? formatDateDisplay(selectedLineDoc.billDate) : '-'}
                    className="form-input"
                    style={{ backgroundColor: '#f8fafc', fontSize: '0.8rem' }}
                  />
                </div>

                <div>
                  <label htmlFor="mba-line-party-ref-no" className="form-label" style={{ fontWeight: 600, fontSize: '0.75rem' }}>
                    Party Reference Number
                  </label>
                  <input
                    id="mba-line-party-ref-no"
                    name="partyReferenceNumber"
                    type="text"
                    maxLength={100}
                    value={linePartyRefNo}
                    onChange={(e) => setLinePartyRefNo(e.target.value)}
                    placeholder="Supplier / Party Ref No."
                    className="form-input"
                    style={{ fontSize: '0.8rem' }}
                  />
                </div>

                <div>
                  <label htmlFor="mba-line-party-ref-date" className="form-label" style={{ fontWeight: 600, fontSize: '0.75rem' }}>
                    Party Reference Date
                  </label>
                  <input
                    id="mba-line-party-ref-date"
                    name="partyReferenceDate"
                    type="date"
                    value={linePartyRefDate}
                    onChange={(e) => setLinePartyRefDate(e.target.value)}
                    className="form-input"
                    style={{ fontSize: '0.8rem' }}
                  />
                </div>

                <div>
                  <label htmlFor="mba-line-balance" className="form-label" style={{ fontWeight: 600, fontSize: '0.75rem' }}>
                    Balance Amount
                  </label>
                  <input
                    id="mba-line-balance"
                    type="text"
                    readOnly
                    value={selectedLineDoc ? formatINR(selectedLineDoc.balanceAmount) : '₹0.00'}
                    className="form-input"
                    style={{ backgroundColor: '#f8fafc', fontFamily: 'monospace', textAlign: 'right', fontWeight: 700, fontSize: '0.8rem' }}
                  />
                </div>

                <div>
                  <label htmlFor="mba-line-alloc-amount" className="form-label required" style={{ fontWeight: 600, fontSize: '0.75rem' }}>
                    Allocation Amount (₹)
                  </label>
                  <input
                    id="mba-line-alloc-amount"
                    name="lineAllocationAmount"
                    type="number"
                    min={0.01}
                    max={selectedLineDoc?.balanceAmount || undefined}
                    step="0.01"
                    value={lineAllocAmount}
                    onChange={(e) => setLineAllocAmount(e.target.value)}
                    placeholder="0.00"
                    className="form-input"
                    style={{ fontFamily: 'monospace', textAlign: 'right', fontSize: '0.82rem', fontWeight: 700 }}
                  />
                </div>

                <div style={{ gridColumn: 'span 2', minWidth: 220 }}>
                  <label htmlFor="mba-line-narration" className="form-label" style={{ fontWeight: 600, fontSize: '0.75rem' }}>
                    Narration
                  </label>
                  <input
                    id="mba-line-narration"
                    name="lineNarration"
                    type="text"
                    maxLength={500}
                    value={lineNarration}
                    onChange={(e) => setLineNarration(e.target.value)}
                    placeholder="Line-level allocation narration..."
                    className="form-input"
                    style={{ fontSize: '0.8rem' }}
                  />
                </div>

                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={handleAddGridRow}
                    disabled={!canAllocate}
                    className="btn btn-primary"
                    style={{ fontSize: '0.78rem', display: 'flex', alignItems: 'center', gap: 4, padding: '0.45rem 0.85rem' }}
                  >
                    <Plus size={14} /> {editingRowId ? 'Update' : 'Add'}
                  </button>
                  <button
                    type="button"
                    onClick={clearLineEntry}
                    className="btn btn-secondary"
                    style={{ fontSize: '0.78rem', display: 'flex', alignItems: 'center', gap: 4, padding: '0.45rem 0.75rem' }}
                  >
                    <Eraser size={14} /> Clear
                  </button>
                  <button
                    type="button"
                    onClick={handleDeleteFromLineForm}
                    disabled={!editingRowId && !allocationGrid.some((r) => r.targetKey === lineTargetKey)}
                    className="btn btn-secondary"
                    style={{ fontSize: '0.78rem', display: 'flex', alignItems: 'center', gap: 4, padding: '0.45rem 0.75rem', color: '#dc2626', borderColor: '#fecaca' }}
                  >
                    <Trash2 size={14} /> Delete
                  </button>
                </div>
              </div>
            </section>

            {/* SECTION 3: Allocation Grid */}
            <section
              aria-label="Allocation Grid"
              style={{
                backgroundColor: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: 8,
                overflow: 'hidden',
                boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
              }}
            >
              <div
                style={{
                  padding: '0.75rem 1rem',
                  backgroundColor: '#f8fafc',
                  borderBottom: '1px solid #e2e8f0',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <div style={{ fontWeight: 700, fontSize: '0.85rem', color: '#1e293b', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Layers size={16} color="#2563eb" />
                  <span>Allocation Grid ({allocationGrid.length} entry row{allocationGrid.length === 1 ? '' : 's'})</span>
                </div>
                <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
                  Review staged bill allocations before posting
                </span>
              </div>

              <div style={{ overflowX: 'auto' }}>
                <table className="erp-table" style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.8rem' }}>
                  <thead>
                    <tr style={{ backgroundColor: '#f1f5f9', borderBottom: '1px solid #e2e8f0', color: '#475569' }}>
                      <th style={{ padding: '0.6rem 0.85rem', fontWeight: 700 }}>Bill Number</th>
                      <th style={{ padding: '0.6rem 0.85rem', fontWeight: 700 }}>Bill Date</th>
                      <th style={{ padding: '0.6rem 0.85rem', fontWeight: 700 }}>Party Ref. Number</th>
                      <th style={{ padding: '0.6rem 0.85rem', fontWeight: 700 }}>Party Ref. Date</th>
                      <th style={{ padding: '0.6rem 0.85rem', fontWeight: 700, textAlign: 'right' }}>Original Balance</th>
                      <th style={{ padding: '0.6rem 0.85rem', fontWeight: 700, textAlign: 'right' }}>Allocation Amount</th>
                      <th style={{ padding: '0.6rem 0.85rem', fontWeight: 700, textAlign: 'right' }}>Remaining Balance</th>
                      <th style={{ padding: '0.6rem 0.85rem', fontWeight: 700 }}>Narration</th>
                      <th style={{ padding: '0.6rem 0.85rem', fontWeight: 700, textAlign: 'center' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {allocationGrid.length === 0 ? (
                      <tr>
                        <td colSpan={9} style={{ textAlign: 'center', padding: '1.5rem', color: '#64748b' }}>
                          No allocation rows added yet. Use Allocate Bill Information above or click Auto-Fill (FIFO Match).
                        </td>
                      </tr>
                    ) : (
                      allocationGrid.map((row) => (
                        <tr
                          key={row.id}
                          style={{
                            borderBottom: '1px solid #f1f5f9',
                            backgroundColor: editingRowId === row.id ? '#fffbeb' : 'transparent',
                          }}
                        >
                          <td style={{ padding: '0.6rem 0.85rem' }}>
                            <div style={{ fontFamily: 'monospace', fontWeight: 700, color: '#0f172a' }}>{row.billNumber}</div>
                            <span
                              style={{
                                fontSize: '0.65rem',
                                fontWeight: 700,
                                padding: '1px 5px',
                                borderRadius: 4,
                                backgroundColor: row.entryType === 'CREDIT' ? '#dcfce7' : '#dbeafe',
                                color: row.entryType === 'CREDIT' ? '#166534' : '#1e40af',
                              }}
                            >
                              {row.entryType}
                            </span>
                          </td>
                          <td style={{ padding: '0.6rem 0.85rem', color: '#475569' }}>{formatDateDisplay(row.billDate)}</td>
                          <td style={{ padding: '0.6rem 0.85rem', fontFamily: 'monospace', color: '#334155' }}>
                            {row.partyReferenceNumber || '-'}
                          </td>
                          <td style={{ padding: '0.6rem 0.85rem', color: '#475569' }}>
                            {formatDateDisplay(row.partyReferenceDate || row.billDate)}
                          </td>
                          <td style={{ padding: '0.6rem 0.85rem', textAlign: 'right', fontWeight: 600 }}>
                            {formatINR(row.originalBalance)}
                          </td>
                          <td style={{ padding: '0.6rem 0.85rem', textAlign: 'right', fontWeight: 700, color: '#2563eb' }}>
                            {formatINR(row.allocationAmount)}
                          </td>
                          <td style={{ padding: '0.6rem 0.85rem', textAlign: 'right', fontWeight: 600, color: row.remainingBalance === 0 ? '#059669' : '#475569' }}>
                            {formatINR(row.remainingBalance)}
                          </td>
                          <td style={{ padding: '0.6rem 0.85rem', color: '#475569', maxWidth: 220 }}>
                            {row.narration || '-'}
                          </td>
                          <td style={{ padding: '0.6rem 0.85rem', textAlign: 'center' }}>
                            <div style={{ display: 'inline-flex', gap: 6 }}>
                              <button
                                type="button"
                                onClick={() => handleEditGridRow(row)}
                                className="btn btn-secondary"
                                style={{ padding: '2px 7px', fontSize: '0.72rem', display: 'inline-flex', alignItems: 'center', gap: 3 }}
                                title="Edit allocation row"
                              >
                                <Edit3 size={12} /> Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteGridRow(row.id)}
                                className="btn btn-secondary"
                                style={{ padding: '2px 7px', fontSize: '0.72rem', color: '#dc2626', borderColor: '#fecaca', display: 'inline-flex', alignItems: 'center', gap: 3 }}
                                title="Remove allocation row"
                              >
                                <Trash2 size={12} /> Delete
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  {allocationGrid.length > 0 && (
                    <tfoot>
                      <tr style={{ backgroundColor: '#f8fafc', fontWeight: 700, borderTop: '2px solid #e2e8f0' }}>
                        <td colSpan={5} style={{ padding: '0.65rem 0.85rem' }}>Total Grid Allocation:</td>
                        <td style={{ padding: '0.65rem 0.85rem', textAlign: 'right', color: '#2563eb' }}>
                          {formatINR(allocationGrid.reduce((acc, r) => acc + (parseFloat(r.allocationAmount) || 0), 0))}
                        </td>
                        <td colSpan={3} style={{ padding: '0.65rem 0.85rem' }} />
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </section>

            {/* Preserved Section A: Open Unpaid Bills Table */}
            <div
              style={{
                backgroundColor: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: 8,
                overflow: 'hidden',
                boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
              }}
            >
              <div
                style={{
                  padding: '0.75rem 1rem',
                  backgroundColor: '#f8fafc',
                  borderBottom: '1px solid #e2e8f0',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <div style={{ fontWeight: 700, fontSize: '0.85rem', color: '#1e293b', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <FileText size={16} color="#2563eb" />
                  <span>1. Open Unpaid Bills ({openBills.length})</span>
                </div>
                <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
                  Bills on Payment Hold cannot be settled until unheld
                </span>
              </div>

              <div style={{ overflowX: 'auto' }}>
                <table className="erp-table" style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.8rem' }}>
                  <thead>
                    <tr style={{ backgroundColor: '#f1f5f9', borderBottom: '1px solid #e2e8f0', color: '#475569' }}>
                      <th style={{ padding: '0.65rem 0.85rem', fontWeight: 700 }}>Bill Reference</th>
                      <th style={{ padding: '0.65rem 0.85rem', fontWeight: 700 }}>Bill Date</th>
                      <th style={{ padding: '0.65rem 0.85rem', fontWeight: 700 }}>Due Date</th>
                      <th style={{ padding: '0.65rem 0.85rem', fontWeight: 700, textAlign: 'right' }}>Original Amount</th>
                      <th style={{ padding: '0.65rem 0.85rem', fontWeight: 700, textAlign: 'right' }}>Remaining Balance</th>
                      <th style={{ padding: '0.65rem 0.85rem', fontWeight: 700, textAlign: 'center' }}>Hold Status</th>
                      <th style={{ padding: '0.65rem 0.85rem', fontWeight: 700, width: '180px' }}>Allocate Amount (₹)</th>
                      <th style={{ padding: '0.65rem 0.85rem', fontWeight: 700, textAlign: 'right' }}>Pending After</th>
                    </tr>
                  </thead>
                  <tbody>
                    {openBills.length === 0 ? (
                      <tr>
                        <td colSpan={8} style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>
                          No open unpaid bills found for this party.
                        </td>
                      </tr>
                    ) : (
                      openBills.map((b) => {
                        const currentAlloc = parseFloat(billAllocMap[b.id]) || 0;
                        const pendingAfter = Math.max(0, round2(b.remainingAmount - currentAlloc));

                        return (
                          <tr
                            key={b.id}
                            style={{
                              borderBottom: '1px solid #f1f5f9',
                              backgroundColor: b.isPaymentHold ? '#fef2f2' : currentAlloc > 0 ? '#eff6ff' : 'transparent',
                            }}
                          >
                            <td style={{ padding: '0.65rem 0.85rem' }}>
                              <div style={{ fontFamily: 'monospace', fontWeight: 700, color: '#0f172a' }}>
                                {b.billReference}
                              </div>
                              <div style={{ fontSize: '0.7rem', color: '#64748b' }}>
                                {b.voucherType} ({b.entryType}) {b.isOpening ? '(Opening Balance)' : ''}
                              </div>
                            </td>

                            <td style={{ padding: '0.65rem 0.85rem', color: '#475569' }}>
                              {formatDateDisplay(b.billDate)}
                            </td>

                            <td style={{ padding: '0.65rem 0.85rem' }}>
                              <div>{formatDateDisplay(b.dueDate)}</div>
                              {b.dueDate && new Date(b.dueDate) < new Date() && (
                                <span style={{ fontSize: '0.68rem', fontWeight: 700, color: '#dc2626' }}>
                                  Overdue
                                </span>
                              )}
                            </td>

                            <td style={{ padding: '0.65rem 0.85rem', textAlign: 'right', fontWeight: 600 }}>
                              {formatINR(b.originalAmount)}
                            </td>

                            <td style={{ padding: '0.65rem 0.85rem', textAlign: 'right', fontWeight: 700, color: '#0f172a' }}>
                              {formatINR(b.remainingAmount)}
                            </td>

                            <td style={{ padding: '0.65rem 0.85rem', textAlign: 'center' }}>
                              {b.isPaymentHold ? (
                                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                                  <span
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: 4,
                                      fontSize: '0.7rem',
                                      fontWeight: 700,
                                      backgroundColor: '#fee2e2',
                                      color: '#991b1b',
                                      padding: '2px 8px',
                                      borderRadius: 9999,
                                    }}
                                    title={b.holdReason}
                                  >
                                    <Lock size={11} /> ON HOLD
                                  </span>
                                  {b.holdReason && (
                                    <div style={{ fontSize: '0.68rem', color: '#b91c1c', maxWidth: 140, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                      {b.holdReason}
                                    </div>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => handleOpenHoldModal(b, 'unhold')}
                                    style={{
                                      background: 'none',
                                      border: 'none',
                                      color: '#2563eb',
                                      fontSize: '0.72rem',
                                      fontWeight: 600,
                                      cursor: 'pointer',
                                      textDecoration: 'underline',
                                    }}
                                  >
                                    Unhold
                                  </button>
                                </div>
                              ) : (
                                <div>
                                  {b.voucherId ? (
                                    <button
                                      type="button"
                                      onClick={() => handleOpenHoldModal(b, 'hold')}
                                      className="btn btn-secondary"
                                      style={{
                                        padding: '2px 8px',
                                        fontSize: '0.72rem',
                                        color: '#b45309',
                                        borderColor: '#fde68a',
                                        backgroundColor: '#fffbeb',
                                      }}
                                    >
                                      <Lock size={11} style={{ marginRight: 3 }} /> Hold Bill
                                    </button>
                                  ) : (
                                    <span style={{ fontSize: '0.7rem', color: '#94a3b8' }}>-</span>
                                  )}
                                </div>
                              )}
                            </td>

                            <td style={{ padding: '0.65rem 0.85rem' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                <input
                                  type="number"
                                  min={0}
                                  max={b.remainingAmount}
                                  step="0.01"
                                  disabled={b.isPaymentHold}
                                  value={billAllocMap[b.id] !== undefined ? billAllocMap[b.id] : ''}
                                  onChange={(e) => handleDirectBillInputChange(b, e.target.value)}
                                  placeholder="0.00"
                                  className="form-input"
                                  aria-label={`Allocate amount for ${b.billReference}`}
                                  style={{
                                    padding: '0.35rem 0.5rem',
                                    fontSize: '0.8rem',
                                    fontFamily: 'monospace',
                                    textAlign: 'right',
                                    backgroundColor: b.isPaymentHold ? '#f1f5f9' : '#ffffff',
                                    cursor: b.isPaymentHold ? 'not-allowed' : 'text',
                                  }}
                                />
                                {!b.isPaymentHold && (
                                  <button
                                    type="button"
                                    onClick={() => handleAllocateFullBill(b)}
                                    className="btn btn-secondary"
                                    style={{ padding: '0.35rem 0.5rem', fontSize: '0.72rem', fontWeight: 600 }}
                                    title="Allocate entire pending amount"
                                  >
                                    Full
                                  </button>
                                )}
                              </div>
                            </td>

                            <td style={{ padding: '0.65rem 0.85rem', textAlign: 'right', fontWeight: 600, color: pendingAfter === 0 ? '#059669' : '#475569' }}>
                              {formatINR(pendingAfter)}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                  {openBills.length > 0 && (
                    <tfoot>
                      <tr style={{ backgroundColor: '#f8fafc', fontWeight: 700, borderTop: '2px solid #e2e8f0' }}>
                        <td colSpan={4} style={{ padding: '0.75rem 0.85rem' }}>Total Open Bills Outstanding:</td>
                        <td style={{ padding: '0.75rem 0.85rem', textAlign: 'right' }}>
                          {formatINR(partyData.totalOutstanding)}
                        </td>
                        <td></td>
                        <td style={{ padding: '0.75rem 0.85rem', textAlign: 'right', color: '#2563eb' }}>
                          {formatINR(totalAllocated)}
                        </td>
                        <td></td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </div>

            {/* Preserved Section B: Available Unadjusted Advances & On-Account Credits Table */}
            <div
              style={{
                backgroundColor: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: 8,
                overflow: 'hidden',
                boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
              }}
            >
              <div
                style={{
                  padding: '0.75rem 1rem',
                  backgroundColor: '#f8fafc',
                  borderBottom: '1px solid #e2e8f0',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 8,
                }}
              >
                <div style={{ fontWeight: 700, fontSize: '0.85rem', color: '#1e293b', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <IndianRupee size={16} color="#15803d" />
                  <span>2. Available Unadjusted Advances &amp; On-Account Credits ({advances.length})</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <button
                    type="button"
                    onClick={() => setIsTdsModalOpen(true)}
                    className="btn-secondary"
                    style={{
                      padding: '0.35rem 0.65rem',
                      fontSize: '0.75rem',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 5,
                      color: '#7e22ce',
                      borderColor: '#d8b4fe',
                      backgroundColor: '#faf5ff',
                    }}
                    title="Calculate TDS with Gross-Up or inspect prior advance TDS"
                  >
                    <Calculator size={13} />
                    <span>TDS Advance Calculator</span>
                  </button>
                  <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
                    Select how much advance to draw from each voucher
                  </span>
                </div>
              </div>

              <div style={{ overflowX: 'auto' }}>
                <table className="erp-table" style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.8rem' }}>
                  <thead>
                    <tr style={{ backgroundColor: '#f1f5f9', borderBottom: '1px solid #e2e8f0', color: '#475569' }}>
                      <th style={{ padding: '0.65rem 0.85rem', fontWeight: 700 }}>Advance Voucher</th>
                      <th style={{ padding: '0.65rem 0.85rem', fontWeight: 700 }}>Type</th>
                      <th style={{ padding: '0.65rem 0.85rem', fontWeight: 700 }}>Date</th>
                      <th style={{ padding: '0.65rem 0.85rem', fontWeight: 700 }}>Reference</th>
                      <th style={{ padding: '0.65rem 0.85rem', fontWeight: 700, textAlign: 'right' }}>Original Amount</th>
                      <th style={{ padding: '0.65rem 0.85rem', fontWeight: 700, textAlign: 'right' }}>Prior TDS Deducted</th>
                      <th style={{ padding: '0.65rem 0.85rem', fontWeight: 700, textAlign: 'right' }}>Available Advance</th>
                      <th style={{ padding: '0.65rem 0.85rem', fontWeight: 700, width: '180px' }}>Amount to Apply (₹)</th>
                      <th style={{ padding: '0.65rem 0.85rem', fontWeight: 700, textAlign: 'right' }}>Advance Left After</th>
                    </tr>
                  </thead>
                  <tbody>
                    {advances.length === 0 ? (
                      <tr>
                        <td colSpan={9} style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>
                          No unadjusted advance vouchers found for this party.
                        </td>
                      </tr>
                    ) : (
                      advances.map((adv) => {
                        const key = adv.voucherId ? String(adv.voucherId) : adv.voucherNumber;
                        const currentAdj = parseFloat(advAdjMap[key]) || 0;
                        const leftAfter = Math.max(0, round2(adv.availableAdvance - currentAdj));

                        return (
                          <tr
                            key={key}
                            style={{
                              borderBottom: '1px solid #f1f5f9',
                              backgroundColor: currentAdj > 0 ? '#f0fdf4' : 'transparent',
                            }}
                          >
                            <td style={{ padding: '0.65rem 0.85rem', fontFamily: 'monospace', fontWeight: 700 }}>
                              {adv.voucherNumber}
                            </td>
                            <td style={{ padding: '0.65rem 0.85rem', color: '#475569' }}>{adv.allocationType || 'On Account'}</td>
                            <td style={{ padding: '0.65rem 0.85rem', color: '#475569' }}>
                              {formatDateDisplay(adv.date)}
                            </td>
                            <td style={{ padding: '0.65rem 0.85rem', color: '#64748b' }}>
                              {adv.reference}
                            </td>
                            <td style={{ padding: '0.65rem 0.85rem', textAlign: 'right', fontWeight: 600 }}>
                              {formatINR(adv.originalAmount)}
                            </td>
                            <td style={{ padding: '0.65rem 0.85rem', textAlign: 'right', fontWeight: 600, color: '#7e22ce' }}>
                              {adv.tdsDeductedOnAdvance > 0
                                ? `₹${adv.tdsDeductedOnAdvance.toFixed(2)}${adv.tdsSection ? ` (${adv.tdsSection.split('_')[0]})` : ''}`
                                : '—'}
                            </td>
                            <td style={{ padding: '0.65rem 0.85rem', textAlign: 'right', fontWeight: 700, color: '#15803d' }}>
                              {formatINR(adv.availableAdvance)}
                            </td>
                            <td style={{ padding: '0.65rem 0.85rem' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                <input
                                  type="number"
                                  min={0}
                                  max={adv.availableAdvance}
                                  step="0.01"
                                  value={advAdjMap[key] !== undefined ? advAdjMap[key] : ''}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setAdvAdjMap((prev) => ({
                                      ...prev,
                                      [key]: val === '' ? '' : Math.min(adv.availableAdvance, Math.max(0, parseFloat(val) || 0)),
                                    }));
                                  }}
                                  placeholder="0.00"
                                  className="form-input"
                                  aria-label={`Advance amount to apply from ${adv.voucherNumber}`}
                                  style={{
                                    padding: '0.35rem 0.5rem',
                                    fontSize: '0.8rem',
                                    fontFamily: 'monospace',
                                    textAlign: 'right',
                                  }}
                                />
                                <button
                                  type="button"
                                  onClick={() => handleAdjustFullAdvance(adv)}
                                  className="btn btn-secondary"
                                  style={{ padding: '0.35rem 0.5rem', fontSize: '0.72rem', fontWeight: 600 }}
                                  title="Apply full available advance"
                                >
                                  Full
                                </button>
                              </div>
                            </td>
                            <td style={{ padding: '0.65rem 0.85rem', textAlign: 'right', fontWeight: 600, color: leftAfter === 0 ? '#059669' : '#475569' }}>
                              {formatINR(leftAfter)}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                  {advances.length > 0 && (
                    <tfoot>
                      <tr style={{ backgroundColor: '#f8fafc', fontWeight: 700, borderTop: '2px solid #e2e8f0' }}>
                        <td colSpan={5} style={{ padding: '0.75rem 0.85rem' }}>Total Advances Available:</td>
                        <td style={{ padding: '0.75rem 0.85rem', textAlign: 'right', color: '#15803d' }}>
                          {formatINR(partyData.totalAdvances)}
                        </td>
                        <td style={{ padding: '0.75rem 0.85rem', textAlign: 'right', color: '#16a34a' }}>
                          {formatINR(totalAdjusted)}
                        </td>
                        <td></td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </div>

            {/* Section C: Live Reconciliation Bar & Post Submit */}
            <div
              style={{
                backgroundColor: isBalanced ? '#f0fdf4' : '#fffbeb',
                border: `1px solid ${isBalanced ? '#bbf7d0' : '#fde68a'}`,
                borderRadius: 8,
                padding: '1.25rem',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '1rem',
              }}
            >
              <div>
                <div style={{ fontSize: '0.85rem', fontWeight: 700, color: isBalanced ? '#166534' : '#92400e' }}>
                  {isBalanced
                    ? `Allocation Balanced & Ready to Post (${docNumber})`
                    : totalAllocated === 0 && totalAdjusted === 0
                    ? 'Add bills via Allocate Bill Information, enter amounts below, or click Auto-Fill (FIFO Match)'
                    : `Difference: ${formatINR(Math.abs(allocationDifference))} (${allocationDifference > 0 ? 'Requires more advances' : 'Requires more bills'})`}
                </div>
                <div style={{ fontSize: '0.78rem', color: isBalanced ? '#15803d' : '#b45309', marginTop: 2 }}>
                  Total Bills to Settle: <strong>{formatINR(totalAllocated)}</strong> | Total Advances to Apply:{' '}
                  <strong>{formatINR(totalAdjusted)}</strong>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting || !canAllocate}
                className="btn btn-primary"
                style={{
                  padding: '0.55rem 1.35rem',
                  fontSize: '0.86rem',
                  fontWeight: 700,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  backgroundColor: isBalanced ? '#16a34a' : '#2563eb',
                  borderColor: isBalanced ? '#16a34a' : '#2563eb',
                  cursor: submitting || !canAllocate ? 'not-allowed' : 'pointer',
                }}
              >
                <Check size={16} />
                <span>{submitting ? 'Posting...' : 'Post Manual Allocation'}</span>
              </button>
            </div>
          </div>
        )}
      </form>

      {/* Payment Hold / Unhold Modal */}
      {isHoldModalOpen && holdTargetBill && (
        <Modal
          isOpen={isHoldModalOpen}
          onClose={() => {
            if (!updatingHold) {
              setIsHoldModalOpen(false);
              setHoldTargetBill(null);
            }
          }}
          title={holdActionType === 'hold' ? 'Mark Bill on Payment Hold' : 'Remove Payment Hold'}
          subtitle={`Bill Reference: ${holdTargetBill.billReference} | Outstanding: ₹${holdTargetBill.remainingAmount.toLocaleString('en-IN')}`}
          size="md"
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', padding: '0.5rem 0' }}>
            <div
              style={{
                padding: '0.75rem 1rem',
                backgroundColor: holdActionType === 'hold' ? '#fef2f2' : '#eff6ff',
                border: `1px solid ${holdActionType === 'hold' ? '#fecaca' : '#bfdbfe'}`,
                borderRadius: 8,
                fontSize: '0.82rem',
                color: holdActionType === 'hold' ? '#991b1b' : '#1e40af',
                display: 'flex',
                alignItems: 'flex-start',
                gap: 8,
              }}
            >
              {holdActionType === 'hold' ? (
                <ShieldAlert size={18} style={{ flexShrink: 0, marginTop: 2 }} />
              ) : (
                <Unlock size={18} style={{ flexShrink: 0, marginTop: 2 }} />
              )}
              <div>
                {holdActionType === 'hold' ? (
                  <>
                    <strong>Payment Hold Rule:</strong> Placing this bill on hold will prevent all automated FIFO settlement, batch allocations, and on-account advance settlements from settling this invoice until the dispute is resolved and the bill is manually unheld.
                  </>
                ) : (
                  <>
                    <strong>Unhold Confirmation:</strong> Removing payment hold will restore this bill to normal outstanding receivables/payables, enabling automated and manual settlements.
                  </>
                )}
              </div>
            </div>

            {holdActionType === 'hold' && (
              <div>
                <label htmlFor="mba-hold-reason" className="form-label required">Primary Hold Reason Category</label>
                <select
                  id="mba-hold-reason"
                  value={selectedHoldReason}
                  onChange={(e) => setSelectedHoldReason(e.target.value)}
                  className="form-select"
                >
                  {HOLD_REASONS.map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label htmlFor="mba-hold-notes" className="form-label">
                {holdActionType === 'hold' ? 'Detailed Dispute / Hold Explanation' : 'Reason for Unholding'}
              </label>
              <textarea
                id="mba-hold-notes"
                value={holdCustomNotes}
                onChange={(e) => setHoldCustomNotes(e.target.value)}
                placeholder={
                  holdActionType === 'hold'
                    ? 'Explain the dispute, quality issue, or management directive...'
                    : 'State resolution or reason for removing hold...'
                }
                className="form-input"
                rows={3}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setIsHoldModalOpen(false)}
                disabled={updatingHold}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleConfirmHoldToggle}
                disabled={updatingHold}
                style={{
                  backgroundColor: holdActionType === 'hold' ? '#dc2626' : '#2563eb',
                  borderColor: holdActionType === 'hold' ? '#dc2626' : '#2563eb',
                }}
              >
                {updatingHold
                  ? 'Processing...'
                  : holdActionType === 'hold'
                  ? 'Confirm Payment Hold'
                  : 'Remove Hold'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Allocation History Modal */}
      {isHistoryModalOpen && (
        <Modal
          isOpen={isHistoryModalOpen}
          onClose={() => setIsHistoryModalOpen(false)}
          title={`Allocation & Settlement History — ${partyData?.party?.name || ''}`}
          subtitle="Audit trail of manual bill allocation batches, document numbers, and reversals"
          size="lg"
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', padding: '0.5rem 0' }}>
            {historyList.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '2.5rem', color: '#64748b' }}>
                <History size={36} color="#cbd5e1" style={{ margin: '0 auto 8px auto' }} />
                <div style={{ fontWeight: 600 }}>No manual allocations recorded yet for this party.</div>
              </div>
            ) : (
              historyList.map((item) => (
                <div
                  key={item._id}
                  style={{
                    backgroundColor: '#ffffff',
                    border: '1px solid #e2e8f0',
                    borderRadius: 8,
                    padding: '1rem',
                    boxShadow: '0 1px 2px rgba(0,0,0,0.02)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8, gap: 8 }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        {item.documentNumber && (
                          <span style={{ fontFamily: 'monospace', fontSize: '0.78rem', fontWeight: 700, backgroundColor: '#eff6ff', color: '#1d4ed8', padding: '2px 7px', borderRadius: 4 }}>
                            {item.documentNumber}
                          </span>
                        )}
                        {item.billType && (
                          <span style={{ fontSize: '0.7rem', fontWeight: 700, backgroundColor: '#f1f5f9', color: '#334155', padding: '2px 7px', borderRadius: 4 }}>
                            {item.billType}
                          </span>
                        )}
                        <span style={{ fontWeight: 700, fontSize: '0.9rem', color: '#0f172a' }}>
                          {formatINR(item.totalAllocatedAmount)}
                        </span>
                        <span
                          style={{
                            fontSize: '0.72rem',
                            fontWeight: 700,
                            padding: '1px 8px',
                            borderRadius: 9999,
                            backgroundColor: item.status === 'active' ? '#dcfce7' : '#fee2e2',
                            color: item.status === 'active' ? '#166534' : '#991b1b',
                          }}
                        >
                          {item.status.toUpperCase()}
                        </span>
                      </div>
                      <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: 3 }}>
                        Date: {new Date(item.allocationDate || item.createdAt).toLocaleString('en-IN')} | By: {item.createdBy?.name || item.createdBy?.username || 'System User'}
                      </div>
                    </div>

                    {item.status === 'active' && canAllocate && (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => handleRevertAllocation(item._id)}
                        disabled={revertingId === item._id}
                        style={{ fontSize: '0.75rem', color: '#dc2626', borderColor: '#fecaca', display: 'flex', alignItems: 'center', gap: 4 }}
                      >
                        <Undo2 size={13} /> {revertingId === item._id ? 'Reverting...' : 'Revert Allocation'}
                      </button>
                    )}
                  </div>

                  {item.remarks && (
                    <div style={{ fontSize: '0.78rem', color: '#475569', fontStyle: 'italic', marginBottom: 8 }}>
                      Remarks: &quot;{item.remarks}&quot;
                    </div>
                  )}

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '0.75rem', fontSize: '0.78rem' }}>
                    <div style={{ backgroundColor: '#f8fafc', padding: '0.5rem 0.75rem', borderRadius: 6, border: '1px solid #f1f5f9' }}>
                      <div style={{ fontWeight: 600, color: '#334155', marginBottom: 4 }}>Bills Settled:</div>
                      {item.allocations.map((a, idx) => (
                        <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', color: '#475569', marginBottom: 2 }}>
                          <span>
                            {a.billReference}
                            {a.partyReferenceNumber ? ` (Ref: ${a.partyReferenceNumber})` : ''}
                            {a.narration ? ` — ${a.narration}` : ''}
                          </span>
                          <strong>{formatINR(a.allocatedAmount)}</strong>
                        </div>
                      ))}
                    </div>

                    <div style={{ backgroundColor: '#f8fafc', padding: '0.5rem 0.75rem', borderRadius: 6, border: '1px solid #f1f5f9' }}>
                      <div style={{ fontWeight: 600, color: '#334155', marginBottom: 4 }}>Advances / Credits Drawn:</div>
                      {item.advanceAdjustments.map((adv, idx) => (
                        <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', color: '#475569', marginBottom: 2 }}>
                          <span>{adv.advanceVoucherNumber}:</span>
                          <strong>{formatINR(adv.adjustedAmount)}</strong>
                        </div>
                      ))}
                    </div>
                  </div>

                  {item.status === 'reverted' && (
                    <div style={{ marginTop: 8, fontSize: '0.75rem', color: '#dc2626', backgroundColor: '#fef2f2', padding: '4px 8px', borderRadius: 4 }}>
                      Reverted on {new Date(item.revertedAt).toLocaleString('en-IN')} by {item.revertedBy?.name || 'User'}: {item.revertReason}
                    </div>
                  )}
                </div>
              ))
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '0.5rem' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setIsHistoryModalOpen(false)}>
                Close History
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* TDS on Advance Payment Calculator & History Modal */}
      <AdvanceTdsCalculatorModal
        isOpen={isTdsModalOpen}
        onClose={() => setIsTdsModalOpen(false)}
        companyId={companyId}
        partyId={selectedPartyId}
        onTransactionSuccess={() => {
          if (selectedPartyId) fetchPartyBills(selectedPartyId, { preserveDocInputs: true });
        }}
        onAdvanceLinked={() => {
          if (selectedPartyId) fetchPartyBills(selectedPartyId, { preserveDocInputs: true });
        }}
      />
    </div>
  );
}
