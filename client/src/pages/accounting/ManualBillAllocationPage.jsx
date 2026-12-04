import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Layers,
  Search,
  RotateCcw,
  AlertCircle,
  CheckCircle2,
  Lock,
  Unlock,
  ShieldAlert,
  Clock,
  History,
  Check,
  ChevronRight,
  ArrowRight,
  Filter,
  RefreshCw,
  FileText,
  User,
  IndianRupee,
  Building2,
  Calendar,
  AlertTriangle,
  Undo2,
  Calculator,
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

export default function ManualBillAllocationPage() {
  const { selectedCompany } = useCompany();
  const companyId = selectedCompany?._id;
  const { hasPermission } = useAuth();

  const canAllocate = hasPermission('vouchers.create', 'vouchers.update');

  // Party selection state
  const [ledgers, setLedgers] = useState([]);
  const [loadingLedgers, setLoadingLedgers] = useState(false);
  const [partyTypeFilter, setPartyTypeFilter] = useState('all'); // all, customer, vendor
  const [selectedPartyId, setSelectedPartyId] = useState('');

  // Bills & Advances state
  const [partyData, setPartyData] = useState(null);
  const [loadingBills, setLoadingBills] = useState(false);
  const [billsError, setBillsError] = useState(null);
  const [successToast] = useState(null);
  const setSuccessToast = useCallback((msg) => {
    if (msg) notify.success(msg);
  }, []);
  useSyncNotification(billsError, 'error', 'Bill Allocation Error');

  // In-memory allocation inputs
  // billAllocMap: { [billId]: number }
  const [billAllocMap, setBillAllocMap] = useState({});
  // advAdjMap: { [voucherId]: number }
  const [advAdjMap, setAdvAdjMap] = useState({});
  const [allocationRemarks, setAllocationRemarks] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Hold Modal state
  const [holdTargetBill, setHoldTargetBill] = useState(null); // bill object
  const [isHoldModalOpen, setIsHoldModalOpen] = useState(false);
  const [holdActionType, setHoldActionType] = useState('hold'); // 'hold' or 'unhold'
  const [selectedHoldReason, setSelectedHoldReason] = useState(HOLD_REASONS[0]);
  const [holdCustomNotes, setHoldCustomNotes] = useState('');
  const [updatingHold, setUpdatingHold] = useState(false);

  // History Drawer / Modal state
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);
  const [historyList, setHistoryList] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [revertingId, setRevertingId] = useState(null);
  const [isTdsModalOpen, setIsTdsModalOpen] = useState(false);

  // Auto-dismiss success toast
  useEffect(() => {
    if (!successToast) return;
    const timer = setTimeout(() => setSuccessToast(null), 4000);
    return () => clearTimeout(timer);
  }, [successToast]);

  // Load candidate party ledgers (customers & vendors)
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

  // Filtered party ledger options for dropdown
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
        };
      });
  }, [ledgers, partyTypeFilter]);

  // Fetch party open bills and advances
  const fetchPartyBills = useCallback(async (partyId) => {
    if (!companyId || !partyId) {
      setPartyData(null);
      return;
    }
    setLoadingBills(true);
    setBillsError(null);
    try {
      const res = await billAllocationsApi.getPartyBills(companyId, partyId);
      const data = res.data || res;
      setPartyData(data);
      // Reset input allocations
      setBillAllocMap({});
      setAdvAdjMap({});
    } catch (err) {
      setBillsError(err.message || 'Failed to fetch party bills and advances.');
    } finally {
      setLoadingBills(false);
    }
  }, [companyId]);

  useEffect(() => {
    if (selectedPartyId) {
      fetchPartyBills(selectedPartyId);
    } else {
      setPartyData(null);
    }
  }, [selectedPartyId, fetchPartyBills]);

  // Load allocation history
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

  // Revert previous allocation
  const handleRevertAllocation = async (allocationId) => {
    if (!window.confirm('Are you sure you want to revert this manual allocation? Advances will be restored.')) return;
    setRevertingId(allocationId);
    try {
      await billAllocationsApi.revert(companyId, allocationId, { reason: 'Reverted from UI' });
      setSuccessToast('Allocation batch reverted successfully. Advances restored.');
      await loadHistory();
      await fetchPartyBills(selectedPartyId);
    } catch (err) {
      alert(err.message || 'Failed to revert allocation.');
    } finally {
      setRevertingId(null);
    }
  };

  // Handle Hold / Unhold action
  const handleOpenHoldModal = (bill, actionType) => {
    setHoldTargetBill(bill);
    setHoldActionType(actionType);
    setSelectedHoldReason(bill.holdReason || HOLD_REASONS[0]);
    setHoldCustomNotes('');
    setIsHoldModalOpen(true);
  };

  const handleConfirmHoldToggle = async () => {
    if (!holdTargetBill?.voucherId) {
      alert('Only posted invoice vouchers can be placed on payment hold.');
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
      setSuccessToast(
        isHold
          ? `Bill "${holdTargetBill.billReference}" placed on Payment Hold.`
          : `Payment Hold removed for bill "${holdTargetBill.billReference}".`
      );
      setIsHoldModalOpen(false);
      setHoldTargetBill(null);
      await fetchPartyBills(selectedPartyId);
    } catch (err) {
      alert(err.message || 'Failed to update payment hold status.');
    } finally {
      setUpdatingHold(false);
    }
  };

  // Calculations for current allocation draft
  const openBills = partyData?.openBills || [];
  const advances = partyData?.unadjustedAdvances || [];

  const totalAllocated = useMemo(() => {
    return Math.round(
      Object.values(billAllocMap).reduce((acc, val) => acc + (parseFloat(val) || 0), 0) * 100
    ) / 100;
  }, [billAllocMap]);

  const totalAdjusted = useMemo(() => {
    return Math.round(
      Object.values(advAdjMap).reduce((acc, val) => acc + (parseFloat(val) || 0), 0) * 100
    ) / 100;
  }, [advAdjMap]);

  const allocationDifference = useMemo(() => {
    return Math.round((totalAllocated - totalAdjusted) * 100) / 100;
  }, [totalAllocated, totalAdjusted]);

  const isBalanced = totalAllocated > 0 && Math.abs(allocationDifference) < 0.01;

  // Quick action: Allocate full bill amount
  const handleAllocateFullBill = (bill) => {
    if (bill.isPaymentHold) return;
    const maxAlloc = bill.remainingAmount;
    setBillAllocMap((prev) => ({
      ...prev,
      [bill.id]: maxAlloc,
    }));
  };

  // Quick action: Adjust full advance amount
  const handleAdjustFullAdvance = (adv) => {
    const key = adv.voucherId ? String(adv.voucherId) : adv.voucherNumber;
    setAdvAdjMap((prev) => ({
      ...prev,
      [key]: adv.availableAdvance,
    }));
  };

  // Auto-match FIFO between selected or all advances and bills
  const handleAutoFillAllocation = () => {
    const newBillMap = {};
    const newAdvMap = {};

    let totalAvail = advances.reduce((acc, a) => acc + a.availableAdvance, 0);
    let remainingToDistribute = totalAvail;

    // Allocate across non-held open bills chronologically
    for (const b of openBills) {
      if (b.isPaymentHold || remainingToDistribute <= 0) continue;
      const slice = Math.min(remainingToDistribute, b.remainingAmount);
      if (slice > 0) {
        newBillMap[b.id] = Math.round(slice * 100) / 100;
        remainingToDistribute = Math.round((remainingToDistribute - slice) * 100) / 100;
      }
    }

    const totalToSettle = Object.values(newBillMap).reduce((acc, v) => acc + v, 0);
    let remainingAdvanceNeeded = totalToSettle;

    // Distribute among advances
    for (const adv of advances) {
      if (remainingAdvanceNeeded <= 0) break;
      const key = adv.voucherId ? String(adv.voucherId) : adv.voucherNumber;
      const slice = Math.min(remainingAdvanceNeeded, adv.availableAdvance);
      if (slice > 0) {
        newAdvMap[key] = Math.round(slice * 100) / 100;
        remainingAdvanceNeeded = Math.round((remainingAdvanceNeeded - slice) * 100) / 100;
      }
    }

    setBillAllocMap(newBillMap);
    setAdvAdjMap(newAdvMap);
  };

  // Submit manual allocation
  const handleSubmitAllocation = async (e) => {
    e.preventDefault();
    if (!isBalanced) return;

    const payloadAllocations = [];
    for (const [billId, allocAmt] of Object.entries(billAllocMap)) {
      const amt = parseFloat(allocAmt) || 0;
      if (amt <= 0) continue;
      const b = openBills.find((item) => item.id === billId);
      if (b) {
        payloadAllocations.push({
          billVoucher: b.voucherId,
          billReference: b.billReference,
          allocatedAmount: amt,
        });
      }
    }

    const payloadAdvances = [];
    for (const [advKey, adjAmt] of Object.entries(advAdjMap)) {
      const amt = parseFloat(adjAmt) || 0;
      if (amt <= 0) continue;
      const adv = advances.find((a) => (a.voucherId ? String(a.voucherId) === advKey : a.voucherNumber === advKey));
      if (adv && adv.voucherId) {
        payloadAdvances.push({
          advanceVoucher: adv.voucherId,
          adjustedAmount: amt,
        });
      }
    }

    if (payloadAllocations.length === 0 || payloadAdvances.length === 0) {
      alert('Please allocate at least one bill and adjust at least one registered advance voucher.');
      return;
    }

    setSubmitting(true);
    setBillsError(null);
    try {
      await billAllocationsApi.allocate(companyId, {
        partyId: selectedPartyId,
        allocations: payloadAllocations,
        advanceAdjustments: payloadAdvances,
        remarks: allocationRemarks.trim(),
      });

      setSuccessToast(`Successfully allocated ₹${totalAllocated.toLocaleString('en-IN')} across ${payloadAllocations.length} bill(s).`);
      setAllocationRemarks('');
      setBillAllocMap({});
      setAdvAdjMap({});
      await fetchPartyBills(selectedPartyId);
    } catch (err) {
      setBillsError(err.message || 'Failed to process manual bill allocation.');
    } finally {
      setSubmitting(false);
    }
  };

  // Statistics for currently loaded party
  const heldBills = openBills.filter((b) => b.isPaymentHold);
  const totalHeldAmount = heldBills.reduce((acc, b) => acc + b.remainingAmount, 0);

  return (
    <div className="page-container" style={{ padding: '1.5rem', maxWidth: '1440px', margin: '0 auto' }}>
      {/* Toast Alert */}
      {successToast && (
        <div
          style={{
            position: 'fixed',
            bottom: '24px',
            right: '24px',
            zIndex: 9999,
            padding: '0.85rem 1.25rem',
            backgroundColor: '#065f46',
            color: '#ffffff',
            borderRadius: 8,
            boxShadow: '0 10px 15px -3px rgba(0,0,0,0.1)',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            fontSize: '0.875rem',
            fontWeight: 600,
          }}
        >
          <CheckCircle2 size={18} />
          <span>{successToast}</span>
        </div>
      )}

      {/* Breadcrumbs */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.8rem', color: '#64748b', marginBottom: '0.75rem' }}>
        <Link to="/" style={{ color: '#64748b', textDecoration: 'none' }}>Dashboard</Link>
        <ChevronRight size={14} />
        <span>Financial Transactions</span>
        <ChevronRight size={14} />
        <span>Accounts Receivable & Payable</span>
        <ChevronRight size={14} />
        <span style={{ color: '#0f172a', fontWeight: 600 }}>Manual Bill Allocation & Payment Hold</span>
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
            <h1 style={{ fontSize: '1.35rem', fontWeight: 800, color: '#0f172a', margin: 0 }}>
              Manual Bill Allocation & Payment Hold Management
            </h1>
            <p style={{ margin: 0, fontSize: '0.82rem', color: '#64748b' }}>
              Map unadjusted on-account advances to unpaid invoices, manage disputed payment holds, and audit settlement trails
            </p>
          </div>
        </div>

        {selectedPartyId && (
          <div style={{ display: 'flex', gap: '0.5rem' }}>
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
              onClick={() => fetchPartyBills(selectedPartyId)}
              disabled={loadingBills}
              style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.82rem' }}
            >
              <RefreshCw size={15} className={loadingBills ? 'spin' : ''} />
              <span>Refresh Bills</span>
            </button>
          </div>
        )}
      </div>

      {/* Top Party Selection Card */}
      <div
        style={{
          backgroundColor: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: 8,
          padding: '1.25rem',
          boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
          marginBottom: '1.25rem',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem', alignItems: 'flex-end' }}>
          {/* Party Category Filter */}
          <div style={{ minWidth: 200 }}>
            <label className="form-label" style={{ fontWeight: 600, fontSize: '0.78rem' }}>
              Party Classification
            </label>
            <select
              value={partyTypeFilter}
              onChange={(e) => {
                setPartyTypeFilter(e.target.value);
                setSelectedPartyId('');
              }}
              className="form-select"
              style={{ fontSize: '0.82rem' }}
            >
              <option value="all">All Trade Parties (Customers & Vendors)</option>
              <option value="customer">Trade Debtors / Customers Only</option>
              <option value="vendor">Trade Creditors / Vendors Only</option>
            </select>
          </div>

          {/* Party Searchable Selector */}
          <div style={{ flex: 1, minWidth: 320 }}>
            <label className="form-label" style={{ fontWeight: 600, fontSize: '0.78rem' }}>
              Select Party Account Ledger
            </label>
            <SearchableSelect
              options={partyOptions}
              value={selectedPartyId}
              onChange={(val) => setSelectedPartyId(val)}
              placeholder="Search by customer or vendor name, code..."
              disabled={loadingLedgers}
            />
          </div>

          {selectedPartyId && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setSelectedPartyId('')}
              style={{ fontSize: '0.82rem', padding: '0.45rem 0.85rem' }}
            >
              <RotateCcw size={14} style={{ marginRight: 4 }} /> Clear Selection
            </button>
          )}
        </div>
      </div>

      {/* Error Alert */}
      {billsError && (
        <div
          style={{
            padding: '0.85rem 1rem',
            backgroundColor: '#fef2f2',
            border: '1px solid #fecaca',
            borderRadius: 8,
            color: '#b91c1c',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            marginBottom: '1.25rem',
            fontSize: '0.85rem',
          }}
        >
          <AlertCircle size={18} style={{ flexShrink: 0 }} />
          <div style={{ flex: 1 }}>{billsError}</div>
          <button
            type="button"
            onClick={() => setBillsError(null)}
            style={{ background: 'none', border: 'none', color: '#991b1b', cursor: 'pointer', textDecoration: 'underline' }}
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Selected Party Summary Dashboard */}
      {partyData && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem', marginBottom: '1.25rem' }}>
          {/* Total Outstanding */}
          <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem' }}>
            <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
              Total Open Bills Due
            </div>
            <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#dc2626', marginTop: 4 }}>
              ₹{Number(partyData.totalOutstanding || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
            <div style={{ fontSize: '0.72rem', color: '#94a3b8', marginTop: 2 }}>
              Across {openBills.length} unpaid bill(s)
            </div>
          </div>

          {/* Available Advances */}
          <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem' }}>
            <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
              Unadjusted Advances
            </div>
            <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#15803d', marginTop: 4 }}>
              ₹{Number(partyData.totalAdvances || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
            <div style={{ fontSize: '0.72rem', color: '#94a3b8', marginTop: 2 }}>
              Across {advances.length} on-account advance(s)
            </div>
          </div>

          {/* Held Bills */}
          <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem' }}>
            <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#b45309', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: 4 }}>
              <Lock size={13} /> On Payment Hold
            </div>
            <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#d97706', marginTop: 4 }}>
              ₹{Number(totalHeldAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
            <div style={{ fontSize: '0.72rem', color: '#b45309', marginTop: 2 }}>
              {heldBills.length} bill(s) excluded from auto-settlement
            </div>
          </div>

          {/* Net Outstanding */}
          <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem' }}>
            <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#1e40af', textTransform: 'uppercase' }}>
              Net Settleable Balance
            </div>
            <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#2563eb', marginTop: 4 }}>
              ₹{Number(partyData.netOutstanding || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
            <div style={{ fontSize: '0.72rem', color: '#60a5fa', marginTop: 2 }}>
              Party Nature: {partyData.party?.nature || 'Trade Party'}
            </div>
          </div>
        </div>
      )}

      {/* Main Allocation Workspace */}
      {loadingBills ? (
        <div style={{ padding: '4rem 1rem', textAlign: 'center', backgroundColor: '#ffffff', borderRadius: 8, border: '1px solid #e2e8f0' }}>
          <div className="spinner" style={{ width: 32, height: 32, margin: '0 auto 12px auto' }} />
          <div style={{ fontWeight: 600, color: '#334155' }}>Loading party bills and advance records...</div>
        </div>
      ) : !selectedPartyId ? (
        <div style={{ padding: '4rem 1rem', textAlign: 'center', backgroundColor: '#ffffff', borderRadius: 8, border: '1px solid #e2e8f0' }}>
          <User size={40} color="#cbd5e1" style={{ margin: '0 auto 12px auto' }} />
          <div style={{ fontWeight: 700, fontSize: '1rem', color: '#334155' }}>No Party Account Selected</div>
          <div style={{ fontSize: '0.82rem', color: '#64748b', marginTop: 4 }}>
            Please select a customer or vendor account from the dropdown above to begin manual bill allocation.
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {/* Quick Actions Header */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
            <div style={{ fontSize: '0.85rem', fontWeight: 700, color: '#1e293b' }}>
              Allocation Matrix: Match Open Invoices with Available Advances
            </div>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleAutoFillAllocation}
                style={{ fontSize: '0.78rem', display: 'flex', alignItems: 'center', gap: 4 }}
                title="Fill allocations chronologically using available advances"
              >
                <ArrowRight size={14} /> Auto-Fill (FIFO Match)
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setBillAllocMap({});
                  setAdvAdjMap({});
                }}
                style={{ fontSize: '0.78rem', display: 'flex', alignItems: 'center', gap: 4 }}
              >
                <RotateCcw size={14} /> Reset Inputs
              </button>
            </div>
          </div>

          {/* Section A: Open Bills Table */}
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
                      const pendingAfter = Math.max(0, Math.round((b.remainingAmount - currentAlloc) * 100) / 100);

                      return (
                        <tr
                          key={b.id}
                          style={{
                            borderBottom: '1px solid #f1f5f9',
                            backgroundColor: b.isPaymentHold ? '#fef2f2' : currentAlloc > 0 ? '#eff6ff' : 'transparent',
                          }}
                        >
                          {/* Reference */}
                          <td style={{ padding: '0.65rem 0.85rem' }}>
                            <div style={{ fontFamily: 'monospace', fontWeight: 700, color: '#0f172a' }}>
                              {b.billReference}
                            </div>
                            <div style={{ fontSize: '0.7rem', color: '#64748b' }}>
                              {b.voucherType} {b.isOpening ? '(Opening Balance)' : ''}
                            </div>
                          </td>

                          {/* Bill Date */}
                          <td style={{ padding: '0.65rem 0.85rem', color: '#475569' }}>
                            {b.billDate ? new Date(b.billDate).toLocaleDateString('en-IN') : '-'}
                          </td>

                          {/* Due Date */}
                          <td style={{ padding: '0.65rem 0.85rem' }}>
                            <div>{b.dueDate ? new Date(b.dueDate).toLocaleDateString('en-IN') : '-'}</div>
                            {b.dueDate && new Date(b.dueDate) < new Date() && (
                              <span style={{ fontSize: '0.68rem', fontWeight: 700, color: '#dc2626' }}>
                                Overdue
                              </span>
                            )}
                          </td>

                          {/* Original Amount */}
                          <td style={{ padding: '0.65rem 0.85rem', textAlign: 'right', fontWeight: 600 }}>
                            ₹{b.originalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </td>

                          {/* Remaining Balance */}
                          <td style={{ padding: '0.65rem 0.85rem', textAlign: 'right', fontWeight: 700, color: '#0f172a' }}>
                            ₹{b.remainingAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </td>

                          {/* Hold Status & Actions */}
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

                          {/* Allocation Input */}
                          <td style={{ padding: '0.65rem 0.85rem' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              <input
                                type="number"
                                min={0}
                                max={b.remainingAmount}
                                step="0.01"
                                disabled={b.isPaymentHold}
                                value={billAllocMap[b.id] !== undefined ? billAllocMap[b.id] : ''}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setBillAllocMap((prev) => ({
                                    ...prev,
                                    [b.id]: val === '' ? '' : Math.min(b.remainingAmount, parseFloat(val) || 0),
                                  }));
                                }}
                                placeholder="0.00"
                                className="form-input"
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

                          {/* Pending After */}
                          <td style={{ padding: '0.65rem 0.85rem', textAlign: 'right', fontWeight: 600, color: pendingAfter === 0 ? '#059669' : '#475569' }}>
                            ₹{pendingAfter.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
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
                        ₹{Number(partyData.totalOutstanding || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                      <td></td>
                      <td style={{ padding: '0.75rem 0.85rem', textAlign: 'right', color: '#2563eb' }}>
                        ₹{totalAllocated.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                      <td></td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>

          {/* Section B: Available Advances Table */}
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
                <IndianRupee size={16} color="#15803d" />
                <span>2. Available Unadjusted Advances & On-Account Credits ({advances.length})</span>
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
                      <td colSpan={8} style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>
                        No unadjusted advance vouchers found for this party.
                      </td>
                    </tr>
                  ) : (
                    advances.map((adv) => {
                      const key = adv.voucherId ? String(adv.voucherId) : adv.voucherNumber;
                      const currentAdj = parseFloat(advAdjMap[key]) || 0;
                      const leftAfter = Math.max(0, Math.round((adv.availableAdvance - currentAdj) * 100) / 100);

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
                          <td style={{ padding: '0.65rem 0.85rem', color: '#475569' }}>
                            {adv.date ? new Date(adv.date).toLocaleDateString('en-IN') : '-'}
                          </td>
                          <td style={{ padding: '0.65rem 0.85rem', color: '#64748b' }}>
                            {adv.reference}
                          </td>
                          <td style={{ padding: '0.65rem 0.85rem', textAlign: 'right', fontWeight: 600 }}>
                            ₹{adv.originalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </td>
                          <td style={{ padding: '0.65rem 0.85rem', textAlign: 'right', fontWeight: 600, color: '#7e22ce' }}>
                            {adv.tdsDeductedOnAdvance > 0
                              ? `₹${adv.tdsDeductedOnAdvance.toFixed(2)}${adv.tdsSection ? ` (${adv.tdsSection.split('_')[0]})` : ''}`
                              : '—'}
                          </td>
                          <td style={{ padding: '0.65rem 0.85rem', textAlign: 'right', fontWeight: 700, color: '#15803d' }}>
                            ₹{adv.availableAdvance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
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
                                    [key]: val === '' ? '' : Math.min(adv.availableAdvance, parseFloat(val) || 0),
                                  }));
                                }}
                                placeholder="0.00"
                                className="form-input"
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
                            ₹{leftAfter.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
                {advances.length > 0 && (
                  <tfoot>
                    <tr style={{ backgroundColor: '#f8fafc', fontWeight: 700, borderTop: '2px solid #e2e8f0' }}>
                      <td colSpan={4} style={{ padding: '0.75rem 0.85rem' }}>Total Advances Available:</td>
                      <td style={{ padding: '0.75rem 0.85rem', textAlign: 'right', color: '#15803d' }}>
                        ₹{Number(partyData.totalAdvances || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                      <td style={{ padding: '0.75rem 0.85rem', textAlign: 'right', color: '#16a34a' }}>
                        ₹{totalAdjusted.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                      <td></td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>

          {/* Section C: Live Reconciliation Bar & Action */}
          <div
            style={{
              backgroundColor: isBalanced ? '#f0fdf4' : '#fffbeb',
              border: `1px solid ${isBalanced ? '#bbf7d0' : '#fde68a'}`,
              borderRadius: 8,
              padding: '1.25rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '1rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
              <div>
                <div style={{ fontSize: '0.85rem', fontWeight: 700, color: isBalanced ? '#166534' : '#92400e' }}>
                  {isBalanced
                    ? 'Allocation Balanced & Ready to Save'
                    : totalAllocated === 0 && totalAdjusted === 0
                    ? 'Enter allocation amounts above or click Auto-Fill'
                    : `Difference: ₹${Math.abs(allocationDifference).toLocaleString('en-IN', { minimumFractionDigits: 2 })} (${allocationDifference > 0 ? 'Requires more advances' : 'Requires more bills'})`}
                </div>
                <div style={{ fontSize: '0.78rem', color: isBalanced ? '#15803d' : '#b45309', marginTop: 2 }}>
                  Total Bills to Settle: <strong>₹{totalAllocated.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong> | Total Advances to Apply: <strong>₹{totalAdjusted.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <input
                  type="text"
                  value={allocationRemarks}
                  onChange={(e) => setAllocationRemarks(e.target.value)}
                  placeholder="Optional internal allocation remarks / narration..."
                  className="form-input"
                  style={{ width: 320, fontSize: '0.82rem', padding: '0.45rem 0.65rem' }}
                />
                <button
                  type="button"
                  onClick={handleSubmitAllocation}
                  disabled={!isBalanced || submitting || !canAllocate}
                  className="btn btn-primary"
                  style={{
                    padding: '0.5rem 1.25rem',
                    fontSize: '0.85rem',
                    fontWeight: 700,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    backgroundColor: isBalanced ? '#16a34a' : '#94a3b8',
                    borderColor: isBalanced ? '#16a34a' : '#94a3b8',
                    cursor: isBalanced && !submitting ? 'pointer' : 'not-allowed',
                  }}
                >
                  <Check size={16} />
                  <span>{submitting ? 'Applying...' : 'Post Manual Allocation'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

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
              {holdActionType === 'hold' ? <ShieldAlert size={18} style={{ flexShrink: 0, marginTop: 2 }} /> : <Unlock size={18} style={{ flexShrink: 0, marginTop: 2 }} />}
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
                <label className="form-label required">Primary Hold Reason Category</label>
                <select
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
              <label className="form-label">
                {holdActionType === 'hold' ? 'Detailed Dispute / Hold Explanation' : 'Reason for Unholding'}
              </label>
              <textarea
                value={holdCustomNotes}
                onChange={(e) => setHoldCustomNotes(e.target.value)}
                placeholder={holdActionType === 'hold' ? 'Explain the dispute, quality issue, or management directive...' : 'State resolution or reason for removing hold...'}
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

      {/* Allocation History Drawer / Modal */}
      {isHistoryModalOpen && (
        <Modal
          isOpen={isHistoryModalOpen}
          onClose={() => setIsHistoryModalOpen(false)}
          title={`Allocation & Settlement History — ${partyData?.party?.name || ''}`}
          subtitle="Audit trail of manual bill allocation batches and reversals"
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
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span style={{ fontWeight: 700, fontSize: '0.9rem', color: '#0f172a' }}>
                          Batch Allocation — ₹{Number(item.totalAllocatedAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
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
                    {/* Bills Settled */}
                    <div style={{ backgroundColor: '#f8fafc', padding: '0.5rem 0.75rem', borderRadius: 6, border: '1px solid #f1f5f9' }}>
                      <div style={{ fontWeight: 600, color: '#334155', marginBottom: 4 }}>Bills Settled:</div>
                      {item.allocations.map((a, idx) => (
                        <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', color: '#475569' }}>
                          <span>{a.billReference}:</span>
                          <strong>₹{Number(a.allocatedAmount || 0).toLocaleString('en-IN')}</strong>
                        </div>
                      ))}
                    </div>

                    {/* Advances Drawn */}
                    <div style={{ backgroundColor: '#f8fafc', padding: '0.5rem 0.75rem', borderRadius: 6, border: '1px solid #f1f5f9' }}>
                      <div style={{ fontWeight: 600, color: '#334155', marginBottom: 4 }}>Advances Drawn:</div>
                      {item.advanceAdjustments.map((adv, idx) => (
                        <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', color: '#475569' }}>
                          <span>{adv.advanceVoucherNumber}:</span>
                          <strong>₹{Number(adv.adjustedAmount || 0).toLocaleString('en-IN')}</strong>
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
      />
    </div>
  );
}
