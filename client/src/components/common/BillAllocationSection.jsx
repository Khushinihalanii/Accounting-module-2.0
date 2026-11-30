import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  FileText,
  CheckSquare,
  Square,
  Zap,
  Clock,
  Layers,
  ArrowRight,
  ShieldCheck,
  AlertCircle,
  RefreshCw,
  Coins,
  ChevronDown,
  ChevronUp,
  Plus,
  Trash2,
  User,
  Info,
} from 'lucide-react';
import { getPartyBills } from '../../api/vouchers.js';
import { formatINR } from '../../utils/currency.js';
import { useCompany } from '../../context/CompanyContext.jsx';

/**
 * BillAllocationSection Component
 * Integrates exactly three bill allocation methods:
 * 1. Bill-to-Bill
 * 2. On Account (FIFO)
 * 3. Auto (FIFO)
 * Directly embedded into existing voucher entry forms.
 */
export default function BillAllocationSection({
  party,
  onPartySelect,
  ledgers = [],
  partyType = 'Vendor', // 'Vendor' (Payable) or 'Customer' (Receivable)
  voucherAmount = 0,
  voucherDate = '',
  onChange,
  readOnly = false,
  initialData = null,
}) {
  const { selectedCompany } = useCompany();
  const activeCompId = selectedCompany?._id || localStorage.getItem('fids_active_company_id');

  // Filter candidate ledgers for the party dropdown
  const partyCandidates = useMemo(() => {
    if (!Array.isArray(ledgers) || ledgers.length === 0) return [];
    const isVendor = partyType === 'Vendor';

    return ledgers.filter((l) => {
      const accType = (l.accountType || '').toLowerCase();
      const gName = (l.group?.name || l.groupName || '').toLowerCase();
      const lName = (l.name || '').toLowerCase();

      if (isVendor) {
        return (
          accType === 'vendor' ||
          gName.includes('creditor') ||
          gName.includes('vendor') ||
          gName.includes('payable') ||
          gName.includes('supplier') ||
          lName.includes('supplier') ||
          lName.includes('vendor')
        );
      } else {
        return (
          accType === 'customer' ||
          gName.includes('debtor') ||
          gName.includes('customer') ||
          gName.includes('receivable') ||
          lName.includes('customer') ||
          lName.includes('debtor')
        );
      }
    });
  }, [ledgers, partyType]);

  // Resolve current active party ID and object
  const activePartyId = useMemo(() => {
    if (!party) return '';
    if (typeof party === 'object') return party._id || party.id || '';
    return party;
  }, [party]);

  const activePartyObj = useMemo(() => {
    if (!activePartyId) return null;
    return (
      ledgers.find((l) => (l._id || l.id) === activePartyId) ||
      (typeof party === 'object' ? party : null)
    );
  }, [activePartyId, ledgers, party]);

  const activePartyName = activePartyObj?.name || (activePartyId ? 'Selected Party' : '');

  // EXACT THREE METHODS REQUIRED BY CLIENT:
  // 1. 'Auto (FIFO)'
  // 2. 'Bill-to-Bill'
  // 3. 'On Account (FIFO)'
  const [allocationMethod, setAllocationMethod] = useState(() => {
    const init = initialData?.allocationMethod;
    if (init === 'Bill-to-Bill' || init === 'On Account (FIFO)' || init === 'Auto (FIFO)') {
      return init;
    }
    return 'Auto (FIFO)';
  });

  const [loadingBills, setLoadingBills] = useState(false);
  const [openBills, setOpenBills] = useState([]);
  const [unadjustedAdvances, setUnadjustedAdvances] = useState([]);
  const [partySummary, setPartySummary] = useState(null);
  const [loadError, setLoadError] = useState(null);

  // Manual Bill-to-Bill allocations: map of { [billKey]: allocatedAmount }
  const [manualAllocations, setManualAllocations] = useState(() => {
    if (initialData?.billAllocations && Array.isArray(initialData.billAllocations)) {
      const map = {};
      initialData.billAllocations.forEach((b) => {
        const key = b.billVoucher || b.billReference;
        if (key) map[key] = b.allocatedAmount || 0;
      });
      return map;
    }
    return {};
  });

  // Selected bill keys in Bill-to-Bill
  const [selectedBillKeys, setSelectedBillKeys] = useState(() => new Set());

  // Custom ad-hoc bills for Bill-to-Bill if party has no open bills
  const [customBills, setCustomBills] = useState([]);

  // Prior Advance Accordion state
  const [showAdvanceAccordion, setShowAdvanceAccordion] = useState(false);

  const numericVoucherAmount = useMemo(() => {
    const val = parseFloat(voucherAmount);
    return isNaN(val) || val < 0 ? 0 : Math.round(val * 100) / 100;
  }, [voucherAmount]);

  // Fetch open bills from backend whenever active company or party changes
  const fetchPartyBills = useCallback(async () => {
    if (!activeCompId || !activePartyId) {
      setOpenBills([]);
      setUnadjustedAdvances([]);
      setPartySummary(null);
      setLoadError(null);
      return;
    }

    try {
      setLoadingBills(true);
      setLoadError(null);
      const res = await getPartyBills(activeCompId, activePartyId, voucherDate || undefined);
      const data = res?.data || res || {};

      const bills = Array.isArray(data.openBills) ? data.openBills : [];
      const advances = Array.isArray(data.unadjustedAdvances) ? data.unadjustedAdvances : [];

      setOpenBills(bills);
      setUnadjustedAdvances(advances);
      setPartySummary({
        totalOutstanding: data.totalOutstanding || 0,
        totalAdvances: data.totalAdvances || 0,
        netOutstanding: data.netOutstanding || 0,
      });

      // Pre-select any initial allocation keys
      if (initialData?.billAllocations && initialData.billAllocations.length > 0) {
        const preSelected = new Set();
        initialData.billAllocations.forEach((alloc) => {
          const match = bills.find(
            (b) => (alloc.billVoucher && b.voucherId === alloc.billVoucher) || b.billReference === alloc.billReference
          );
          if (match) preSelected.add(match.id);
        });
        setSelectedBillKeys(preSelected);
      }
    } catch (err) {
      console.warn('Could not load party open bills:', err.message);
      setLoadError(err.message || 'Failed to fetch open bills for this party.');
    } finally {
      setLoadingBills(false);
    }
  }, [activeCompId, activePartyId, voucherDate, initialData]);

  useEffect(() => {
    fetchPartyBills();
  }, [fetchPartyBills]);

  // Combined list of bills for Bill-to-Bill (openBills + any user-added customBills)
  const allEligibleBills = useMemo(() => {
    return [...openBills, ...customBills];
  }, [openBills, customBills]);

  // 1. AUTO (FIFO) Calculation
  const fifoAllocations = useMemo(() => {
    if (allocationMethod !== 'Auto (FIFO)' || openBills.length === 0 || numericVoucherAmount <= 0) {
      return [];
    }

    let remainingToDistribute = numericVoucherAmount;
    const sorted = [...openBills].sort((a, b) => new Date(a.billDate) - new Date(b.billDate));
    const result = [];

    for (const bill of sorted) {
      if (remainingToDistribute <= 0) break;
      const rem = Math.round(bill.remainingAmount * 100) / 100;
      if (rem <= 0) continue;

      const alloc = Math.round(Math.min(remainingToDistribute, rem) * 100) / 100;
      if (alloc > 0) {
        result.push({
          billId: bill.id,
          billVoucher: bill.voucherId || null,
          billReference: bill.billReference || bill.voucherNumber,
          billDate: bill.billDate,
          dueDate: bill.dueDate,
          originalAmount: bill.originalAmount,
          previousOutstanding: rem,
          allocatedAmount: alloc,
          remainingOutstanding: Math.round((rem - alloc) * 100) / 100,
          isOpening: Boolean(bill.isOpening),
        });
        remainingToDistribute = Math.round((remainingToDistribute - alloc) * 100) / 100;
      }
    }

    return result;
  }, [allocationMethod, openBills, numericVoucherAmount]);

  // 2. Compute Master Allocation State across all 3 methods
  const currentAllocationState = useMemo(() => {
    // If On Account (FIFO)
    if (allocationMethod === 'On Account (FIFO)') {
      return {
        allocationMethod: 'On Account (FIFO)',
        billAllocations: [],
        totalAllocated: 0,
        unallocatedAmount: numericVoucherAmount,
        isAdvance: numericVoucherAmount > 0,
        advanceRemaining: numericVoucherAmount,
        advanceAdjustments: [],
        isValid: true,
      };
    }

    // If Auto (FIFO)
    if (allocationMethod === 'Auto (FIFO)') {
      const totalAlloc = fifoAllocations.reduce((sum, item) => sum + item.allocatedAmount, 0);
      const roundedTotalAlloc = Math.round(totalAlloc * 100) / 100;
      const unalloc = Math.max(0, Math.round((numericVoucherAmount - roundedTotalAlloc) * 100) / 100);

      return {
        allocationMethod: 'Auto (FIFO)',
        billAllocations: fifoAllocations,
        totalAllocated: roundedTotalAlloc,
        unallocatedAmount: unalloc,
        isAdvance: unalloc > 0,
        advanceRemaining: unalloc,
        advanceAdjustments: [],
        isValid: true,
      };
    }

    // If Bill-to-Bill
    if (allocationMethod === 'Bill-to-Bill') {
      const allocations = [];
      let totalAlloc = 0;

      for (const bill of allEligibleBills) {
        const allocAmt = manualAllocations[bill.id];
        if (allocAmt !== undefined && allocAmt > 0) {
          const rem = Math.round(bill.remainingAmount * 100) / 100;
          const cleanAlloc = Math.round(Math.min(allocAmt, rem) * 100) / 100;

          allocations.push({
            billId: bill.id,
            billVoucher: bill.voucherId || null,
            billReference: bill.billReference || bill.voucherNumber || 'Direct Bill',
            billDate: bill.billDate,
            dueDate: bill.dueDate,
            originalAmount: bill.originalAmount,
            previousOutstanding: rem,
            allocatedAmount: cleanAlloc,
            remainingOutstanding: Math.max(0, Math.round((rem - cleanAlloc) * 100) / 100),
            isOpening: Boolean(bill.isOpening),
          });

          totalAlloc = Math.round((totalAlloc + cleanAlloc) * 100) / 100;
        }
      }

      const unalloc = Math.max(0, Math.round((numericVoucherAmount - totalAlloc) * 100) / 100);
      const isExceeded = totalAlloc > numericVoucherAmount + 0.01;

      return {
        allocationMethod: 'Bill-to-Bill',
        billAllocations: allocations,
        totalAllocated: totalAlloc,
        unallocatedAmount: unalloc,
        isAdvance: unalloc > 0,
        advanceRemaining: unalloc,
        advanceAdjustments: [],
        isValid: !isExceeded,
        isExceeded,
      };
    }

    return {
      allocationMethod: 'Auto (FIFO)',
      billAllocations: [],
      totalAllocated: 0,
      unallocatedAmount: numericVoucherAmount,
      isAdvance: false,
      advanceRemaining: 0,
      advanceAdjustments: [],
      isValid: true,
    };
  }, [allocationMethod, numericVoucherAmount, fifoAllocations, allEligibleBills, manualAllocations]);

  const lastEmittedRef = React.useRef(null);
  // Propagate allocation state changes to parent form only when values actually change
  useEffect(() => {
    if (onChange && typeof onChange === 'function') {
      const serialized = JSON.stringify(currentAllocationState);
      if (lastEmittedRef.current !== serialized) {
        lastEmittedRef.current = serialized;
        onChange(currentAllocationState);
      }
    }
  }, [currentAllocationState, onChange]);

  // Handler for Bill-to-Bill checkbox toggle
  const handleToggleBillSelect = (bill) => {
    if (readOnly) return;
    const newSelected = new Set(selectedBillKeys);
    const newManual = { ...manualAllocations };

    if (newSelected.has(bill.id)) {
      newSelected.delete(bill.id);
      delete newManual[bill.id];
    } else {
      newSelected.add(bill.id);
      const currentAllocated = Object.values(newManual).reduce((s, v) => s + (parseFloat(v) || 0), 0);
      const availableFromVoucher = Math.max(0, numericVoucherAmount - currentAllocated);
      const autoAmt = Math.min(bill.remainingAmount, availableFromVoucher > 0 ? availableFromVoucher : bill.remainingAmount);
      newManual[bill.id] = Math.round(autoAmt * 100) / 100;
    }

    setSelectedBillKeys(newSelected);
    setManualAllocations(newManual);
  };

  // Handler for Bill-to-Bill manual amount input
  const handleManualAmountChange = (bill, value) => {
    if (readOnly) return;
    const parsed = parseFloat(value);
    const newManual = { ...manualAllocations };
    const newSelected = new Set(selectedBillKeys);

    if (isNaN(parsed) || parsed <= 0) {
      delete newManual[bill.id];
      newSelected.delete(bill.id);
    } else {
      const cleanVal = Math.min(parsed, bill.remainingAmount);
      newManual[bill.id] = Math.round(cleanVal * 100) / 100;
      newSelected.add(bill.id);
    }

    setManualAllocations(newManual);
    setSelectedBillKeys(newSelected);
  };

  // Settle full bill amount
  const handleSettleFull = (bill) => {
    if (readOnly) return;
    const newManual = { ...manualAllocations, [bill.id]: bill.remainingAmount };
    const newSelected = new Set(selectedBillKeys);
    newSelected.add(bill.id);
    setManualAllocations(newManual);
    setSelectedBillKeys(newSelected);
  };

  // Quick Action: Auto Fill FIFO in Bill-to-Bill
  const handleAutoFillFifo = () => {
    if (readOnly) return;
    let remaining = numericVoucherAmount;
    const newManual = {};
    const newSelected = new Set();

    const sorted = [...allEligibleBills].sort((a, b) => new Date(a.billDate) - new Date(b.billDate));
    for (const b of sorted) {
      if (remaining <= 0) break;
      const alloc = Math.min(remaining, b.remainingAmount);
      if (alloc > 0) {
        newManual[b.id] = Math.round(alloc * 100) / 100;
        newSelected.add(b.id);
        remaining -= alloc;
      }
    }

    setManualAllocations(newManual);
    setSelectedBillKeys(newSelected);
  };

  // Quick Action: Clear all manual allocations
  const handleClearAllManual = () => {
    if (readOnly) return;
    setManualAllocations({});
    setSelectedBillKeys(new Set());
  };

  // Allow adding an ad-hoc bill reference in Bill-to-Bill mode
  const handleAddCustomBill = () => {
    if (readOnly) return;
    const refNum = window.prompt('Enter Bill / Invoice Reference Number (e.g. INV-2026-001):');
    if (!refNum || !refNum.trim()) return;

    const amtStr = window.prompt(`Enter Bill Amount (₹) for "${refNum.trim()}":`, String(numericVoucherAmount || '1000'));
    const billAmt = Math.round((parseFloat(amtStr) || numericVoucherAmount || 1000) * 100) / 100;

    const newBill = {
      id: `custom_${Date.now()}`,
      billReference: refNum.trim(),
      voucherId: null,
      voucherNumber: refNum.trim(),
      voucherType: 'Custom Bill',
      billDate: voucherDate || new Date().toISOString().split('T')[0],
      dueDate: voucherDate || new Date().toISOString().split('T')[0],
      originalAmount: billAmt,
      settledAmount: 0,
      remainingAmount: billAmt,
      isOpening: false,
    };

    setCustomBills((prev) => [...prev, newBill]);
    handleToggleBillSelect(newBill);
  };

  // Handle party selection directly from the section dropdown
  const handleDropdownPartyChange = (e) => {
    const selectedId = e.target.value;
    if (!selectedId) return;
    const matchedLedger = ledgers.find((l) => (l._id || l.id) === selectedId);
    if (matchedLedger && onPartySelect) {
      onPartySelect(matchedLedger);
    }
  };

  return (
    <div
      style={{
        marginTop: '1.25rem',
        backgroundColor: '#ffffff',
        border: '1px solid #cbd5e1',
        borderRadius: '10px',
        boxShadow: '0 2px 6px -1px rgba(0, 0, 0, 0.08)',
        overflow: 'hidden',
      }}
    >
      {/* 1. Header Bar with Party Context & Title */}
      <div
        style={{
          padding: '0.9rem 1.25rem',
          backgroundColor: '#f8fafc',
          borderBottom: '1px solid #e2e8f0',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '1rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
          <div
            style={{
              padding: '0.45rem',
              backgroundColor: '#0284c7',
              color: '#ffffff',
              borderRadius: '8px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Layers size={18} />
          </div>
          <div>
            <div style={{ fontSize: '0.92rem', fontWeight: 700, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span>Bill Allocation & Advance Settlement</span>
              <span
                style={{
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  backgroundColor: partyType === 'Vendor' ? '#eff6ff' : '#ecfdf5',
                  color: partyType === 'Vendor' ? '#1e40af' : '#065f46',
                  padding: '0.15rem 0.55rem',
                  borderRadius: '9999px',
                  border: partyType === 'Vendor' ? '1px solid #bfdbfe' : '1px solid #a7f3d0',
                }}
              >
                {partyType === 'Vendor' ? 'Vendor (Accounts Payable)' : 'Customer (Accounts Receivable)'}
              </span>
            </div>
            <div style={{ fontSize: '0.76rem', color: '#64748b', marginTop: '0.1rem' }}>
              Select an allocation method to settle existing pending bills or hold funds as an On-Account Advance
            </div>
          </div>
        </div>

        {/* Party Selector / Display */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <label style={{ fontSize: '0.78rem', fontWeight: 600, color: '#475569', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
            <User size={13} color="#0284c7" />
            <span>{partyType}:</span>
          </label>
          <select
            value={activePartyId}
            onChange={handleDropdownPartyChange}
            disabled={readOnly}
            style={{
              fontSize: '0.82rem',
              fontWeight: 600,
              padding: '0.35rem 0.65rem',
              borderRadius: '6px',
              border: activePartyId ? '1px solid #0284c7' : '1px solid #f59e0b',
              backgroundColor: activePartyId ? '#f0f9ff' : '#fffbeb',
              color: activePartyId ? '#0369a1' : '#92400e',
              maxWidth: '240px',
              outline: 'none',
              cursor: readOnly ? 'default' : 'pointer',
            }}
          >
            <option value="">-- Select {partyType} Ledger --</option>
            {partyCandidates.map((cand) => (
              <option key={cand._id || cand.id} value={cand._id || cand.id}>
                {cand.name} {cand.code ? `(${cand.code})` : ''}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* 2. Bill Allocation Method Dropdown & Configuration Bar */}
      <div
        style={{
          padding: '0.85rem 1.25rem',
          backgroundColor: '#ffffff',
          borderBottom: '1px solid #e2e8f0',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '1rem',
        }}
      >
        {/* Method Dropdown */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flex: 1, minWidth: '300px' }}>
          <label style={{ fontSize: '0.82rem', fontWeight: 700, color: '#1e293b', whiteSpace: 'nowrap' }}>
            Bill Allocation Method:
          </label>
          <select
            value={allocationMethod}
            onChange={(e) => setAllocationMethod(e.target.value)}
            disabled={readOnly}
            style={{
              padding: '0.45rem 0.85rem',
              fontSize: '0.84rem',
              fontWeight: 700,
              color: '#0f172a',
              borderRadius: '6px',
              border: '2px solid #0284c7',
              backgroundColor: '#f0f9ff',
              cursor: readOnly ? 'default' : 'pointer',
              outline: 'none',
              minWidth: '220px',
            }}
          >
            <option value="Auto (FIFO)">Auto (FIFO)</option>
            <option value="Bill-to-Bill">Bill-to-Bill</option>
            <option value="On Account (FIFO)">On Account (FIFO)</option>
          </select>
        </div>

        {/* Quick Help Tip */}
        <div style={{ fontSize: '0.78rem', color: '#64748b', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
          <Info size={14} color="#0284c7" />
          {allocationMethod === 'Auto (FIFO)' && (
            <span>Automatically settles oldest open bills chronologically first; excess held as Advance.</span>
          )}
          {allocationMethod === 'Bill-to-Bill' && (
            <span>Manually select pending invoices/bills and allocate partial or full settlement amounts.</span>
          )}
          {allocationMethod === 'On Account (FIFO)' && (
            <span>Records full voucher value as unallocated advance credit/debit on party ledger.</span>
          )}
        </div>
      </div>

      {/* 3. Method-Specific View */}

      {/* VIEW A: ON ACCOUNT (FIFO) */}
      {allocationMethod === 'On Account (FIFO)' && (
        <div style={{ padding: '1.25rem', backgroundColor: '#fcfcfd' }}>
          <div
            style={{
              padding: '1.1rem 1.25rem',
              backgroundColor: '#ecfdf5',
              border: '1px solid #a7f3d0',
              borderRadius: '8px',
              display: 'flex',
              alignItems: 'flex-start',
              gap: '0.85rem',
            }}
          >
            <div
              style={{
                padding: '0.45rem',
                backgroundColor: '#10b981',
                color: '#ffffff',
                borderRadius: '6px',
                marginTop: '0.1rem',
              }}
            >
              <Clock size={20} />
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: '0.9rem', fontWeight: 700, color: '#065f46' }}>
                On Account / Advance Payment Mode Active
              </div>
              <div style={{ fontSize: '0.82rem', color: '#047857', marginTop: '0.35rem', lineHeight: '1.45' }}>
                The full voucher amount of <strong>{formatINR(numericVoucherAmount)}</strong> will be credited/debited
                directly to <strong>{activePartyName || 'the party'}</strong> as an unallocated{' '}
                <strong>{partyType === 'Vendor' ? 'Advance Payment' : 'Advance Receipt'}</strong>.
              </div>
              <div
                style={{
                  marginTop: '0.75rem',
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                  gap: '0.65rem',
                }}
              >
                <div style={{ backgroundColor: '#ffffff', padding: '0.65rem', borderRadius: '6px', border: '1px solid #d1fae5' }}>
                  <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600 }}>ADVANCE RECORDING</div>
                  <div style={{ fontSize: '1rem', fontWeight: 700, color: '#047857' }}>{formatINR(numericVoucherAmount)}</div>
                </div>
                <div style={{ backgroundColor: '#ffffff', padding: '0.65rem', borderRadius: '6px', border: '1px solid #d1fae5' }}>
                  <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600 }}>SETTLEMENT RULE</div>
                  <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#065f46' }}>FIFO Against Future Invoices</div>
                </div>
                <div style={{ backgroundColor: '#ffffff', padding: '0.65rem', borderRadius: '6px', border: '1px solid #d1fae5' }}>
                  <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600 }}>CURRENT OUTSTANDING</div>
                  <div style={{ fontSize: '1rem', fontWeight: 700, color: '#1e293b' }}>
                    {formatINR(partySummary?.totalOutstanding || 0)}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* VIEW B: AUTO (FIFO) PREVIEW */}
      {allocationMethod === 'Auto (FIFO)' && (
        <div style={{ padding: '1rem 1.25rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.65rem' }}>
            <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#334155' }}>
              FIFO Chronological Allocation Breakdown ({fifoAllocations.length} bill(s) allocated):
            </div>
            <div style={{ fontSize: '0.76rem', color: '#64748b' }}>
              Oldest bill settled first → Excess becomes Advance
            </div>
          </div>

          {loadingBills ? (
            <div style={{ textAlign: 'center', padding: '1.5rem', color: '#64748b', fontSize: '0.85rem' }}>
              <RefreshCw size={16} className="animate-spin" style={{ display: 'inline', marginRight: '0.5rem' }} />
              Calculating FIFO distribution for {activePartyName}...
            </div>
          ) : openBills.length === 0 ? (
            <div
              style={{
                textAlign: 'center',
                padding: '1.25rem',
                backgroundColor: '#f8fafc',
                borderRadius: '8px',
                border: '1px dashed #cbd5e1',
                color: '#64748b',
                fontSize: '0.82rem',
              }}
            >
              <Coins size={20} color="#94a3b8" style={{ margin: '0 auto 0.35rem', display: 'block' }} />
              <div>No open or overdue pending bills currently on file for <strong>{activePartyName}</strong>.</div>
              <div style={{ fontSize: '0.75rem', color: '#0284c7', fontWeight: 600, marginTop: '0.25rem' }}>
                The full amount of {formatINR(numericVoucherAmount)} will be cleanly recorded as an Advance on Account.
              </div>
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem', color: '#334155' }}>
                <thead>
                  <tr style={{ backgroundColor: '#f8fafc', borderBottom: '2px solid #e2e8f0', textAlign: 'left' }}>
                    <th style={{ padding: '0.5rem 0.65rem' }}>Bill Reference / Voucher #</th>
                    <th style={{ padding: '0.5rem 0.65rem' }}>Bill Date</th>
                    <th style={{ padding: '0.5rem 0.65rem' }}>Due Date</th>
                    <th style={{ padding: '0.5rem 0.65rem', textAlign: 'right' }}>Original (₹)</th>
                    <th style={{ padding: '0.5rem 0.65rem', textAlign: 'right' }}>Outstanding (₹)</th>
                    <th style={{ padding: '0.5rem 0.65rem', textAlign: 'right', color: '#0284c7' }}>Allocated (₹)</th>
                    <th style={{ padding: '0.5rem 0.65rem', textAlign: 'right' }}>Remaining Balance (₹)</th>
                  </tr>
                </thead>
                <tbody>
                  {openBills.map((bill) => {
                    const match = fifoAllocations.find((f) => f.billId === bill.id);
                    const alloc = match ? match.allocatedAmount : 0;
                    const remAfter = Math.max(0, Math.round((bill.remainingAmount - alloc) * 100) / 100);

                    return (
                      <tr
                        key={bill.id}
                        style={{
                          borderBottom: '1px solid #f1f5f9',
                          backgroundColor: alloc > 0 ? (remAfter === 0 ? '#f0fdf4' : '#f0f9ff') : '#ffffff',
                        }}
                      >
                        <td style={{ padding: '0.5rem 0.65rem', fontWeight: 600, color: '#0f172a' }}>
                          {bill.billReference || bill.voucherNumber}
                          {bill.isOpening && (
                            <span style={{ fontSize: '0.65rem', marginLeft: '0.35rem', backgroundColor: '#fef3c7', color: '#92400e', padding: '0.1rem 0.35rem', borderRadius: '3px', fontWeight: 700 }}>
                              Opening
                            </span>
                          )}
                        </td>
                        <td style={{ padding: '0.5rem 0.65rem', color: '#64748b' }}>
                          {bill.billDate ? new Date(bill.billDate).toLocaleDateString('en-IN') : '-'}
                        </td>
                        <td style={{ padding: '0.5rem 0.65rem', color: '#64748b' }}>
                          {bill.dueDate ? new Date(bill.dueDate).toLocaleDateString('en-IN') : '-'}
                        </td>
                        <td style={{ padding: '0.5rem 0.65rem', textAlign: 'right' }}>{formatINR(bill.originalAmount)}</td>
                        <td style={{ padding: '0.5rem 0.65rem', textAlign: 'right', fontWeight: 600, color: '#b91c1c' }}>
                          {formatINR(bill.remainingAmount)}
                        </td>
                        <td style={{ padding: '0.5rem 0.65rem', textAlign: 'right', fontWeight: 700, color: alloc > 0 ? '#0284c7' : '#94a3b8' }}>
                          {alloc > 0 ? formatINR(alloc) : '₹0.00'}
                        </td>
                        <td style={{ padding: '0.5rem 0.65rem', textAlign: 'right', fontWeight: 600, color: remAfter === 0 && alloc > 0 ? '#059669' : '#b91c1c' }}>
                          {remAfter === 0 && alloc > 0 ? (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.2rem', color: '#059669' }}>
                              <ShieldCheck size={13} /> Settle Full
                            </span>
                          ) : (
                            formatINR(remAfter)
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

      {/* VIEW C: BILL-TO-BILL INTERACTIVE TABLE */}
      {allocationMethod === 'Bill-to-Bill' && (
        <div style={{ padding: '1rem 1.25rem' }}>
          {/* Action Bar for Bill-to-Bill */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.65rem', flexWrap: 'wrap', gap: '0.5rem' }}>
            <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#334155' }}>
              Select Bills to Settle ({currentAllocationState.billAllocations.length} selected):
            </div>
            {!readOnly && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <button
                  type="button"
                  onClick={handleAutoFillFifo}
                  style={{
                    fontSize: '0.74rem',
                    padding: '0.25rem 0.55rem',
                    borderRadius: '5px',
                    border: '1px solid #bae6fd',
                    backgroundColor: '#f0f9ff',
                    color: '#0284c7',
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.25rem',
                  }}
                  title="Auto fill allocations up to voucher amount"
                >
                  <Zap size={12} /> Auto Allocate (FIFO)
                </button>
                <button
                  type="button"
                  onClick={handleClearAllManual}
                  style={{
                    fontSize: '0.74rem',
                    padding: '0.25rem 0.55rem',
                    borderRadius: '5px',
                    border: '1px solid #cbd5e1',
                    backgroundColor: '#ffffff',
                    color: '#64748b',
                    cursor: 'pointer',
                  }}
                >
                  Clear Allocations
                </button>
                <button
                  type="button"
                  onClick={handleAddCustomBill}
                  style={{
                    fontSize: '0.74rem',
                    padding: '0.25rem 0.55rem',
                    borderRadius: '5px',
                    border: '1px solid #86efac',
                    backgroundColor: '#f0fdf4',
                    color: '#15803d',
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.25rem',
                  }}
                  title="Add custom bill or invoice reference"
                >
                  <Plus size={12} /> Add Bill Ref
                </button>
              </div>
            )}
          </div>

          {allEligibleBills.length === 0 ? (
            <div
              style={{
                textAlign: 'center',
                padding: '1.25rem',
                backgroundColor: '#f8fafc',
                borderRadius: '8px',
                border: '1px dashed #cbd5e1',
                color: '#64748b',
                fontSize: '0.82rem',
              }}
            >
              <div>No open bills on file for <strong>{activePartyName}</strong>.</div>
              <div style={{ marginTop: '0.5rem' }}>
                <button
                  type="button"
                  onClick={handleAddCustomBill}
                  style={{
                    fontSize: '0.76rem',
                    padding: '0.35rem 0.75rem',
                    borderRadius: '5px',
                    border: '1px solid #0284c7',
                    backgroundColor: '#0284c7',
                    color: '#ffffff',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  + Add Bill Reference to Settle
                </button>
                <span style={{ margin: '0 0.5rem', color: '#94a3b8' }}>or</span>
                <button
                  type="button"
                  onClick={() => setAllocationMethod('On Account (FIFO)')}
                  style={{
                    fontSize: '0.76rem',
                    padding: '0.35rem 0.75rem',
                    borderRadius: '5px',
                    border: '1px solid #cbd5e1',
                    backgroundColor: '#ffffff',
                    color: '#334155',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Switch to On Account (FIFO)
                </button>
              </div>
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem', color: '#334155' }}>
                <thead>
                  <tr style={{ backgroundColor: '#f8fafc', borderBottom: '2px solid #e2e8f0', textAlign: 'left' }}>
                    <th style={{ padding: '0.5rem 0.65rem', width: '38px', textAlign: 'center' }}>#</th>
                    <th style={{ padding: '0.5rem 0.65rem' }}>Bill Reference / Invoice #</th>
                    <th style={{ padding: '0.5rem 0.65rem' }}>Bill Date</th>
                    <th style={{ padding: '0.5rem 0.65rem' }}>Due Date</th>
                    <th style={{ padding: '0.5rem 0.65rem', textAlign: 'right' }}>Original (₹)</th>
                    <th style={{ padding: '0.5rem 0.65rem', textAlign: 'right' }}>Outstanding (₹)</th>
                    <th style={{ padding: '0.5rem 0.65rem', textAlign: 'right', color: '#0284c7' }}>Allocated (₹)</th>
                    {!readOnly && <th style={{ padding: '0.5rem 0.65rem', textAlign: 'center' }}>Action</th>}
                    <th style={{ padding: '0.5rem 0.65rem', textAlign: 'right' }}>Remaining (₹)</th>
                  </tr>
                </thead>
                <tbody>
                  {allEligibleBills.map((bill) => {
                    const isSelected = selectedBillKeys.has(bill.id);
                    const allocAmount = manualAllocations[bill.id] || 0;
                    const remAfter = Math.max(0, Math.round((bill.remainingAmount - allocAmount) * 100) / 100);

                    return (
                      <tr
                        key={bill.id}
                        style={{
                          borderBottom: '1px solid #f1f5f9',
                          backgroundColor: allocAmount > 0 ? (remAfter === 0 ? '#f0fdf4' : '#f0f9ff') : '#ffffff',
                        }}
                      >
                        <td style={{ padding: '0.5rem 0.65rem', textAlign: 'center' }}>
                          <button
                            type="button"
                            onClick={() => handleToggleBillSelect(bill)}
                            disabled={readOnly}
                            style={{
                              background: 'none',
                              border: 'none',
                              cursor: readOnly ? 'default' : 'pointer',
                              padding: 0,
                              display: 'inline-flex',
                              alignItems: 'center',
                              color: isSelected ? '#0284c7' : '#94a3b8',
                            }}
                          >
                            {isSelected ? <CheckSquare size={16} /> : <Square size={16} />}
                          </button>
                        </td>

                        <td style={{ padding: '0.5rem 0.65rem', fontWeight: 600, color: '#0f172a' }}>
                          {bill.billReference || bill.voucherNumber}
                          {bill.isOpening && (
                            <span style={{ fontSize: '0.65rem', marginLeft: '0.35rem', backgroundColor: '#fef3c7', color: '#92400e', padding: '0.1rem 0.35rem', borderRadius: '3px', fontWeight: 700 }}>
                              Opening
                            </span>
                          )}
                        </td>

                        <td style={{ padding: '0.5rem 0.65rem', color: '#64748b' }}>
                          {bill.billDate ? new Date(bill.billDate).toLocaleDateString('en-IN') : '-'}
                        </td>

                        <td style={{ padding: '0.5rem 0.65rem', color: '#64748b' }}>
                          {bill.dueDate ? new Date(bill.dueDate).toLocaleDateString('en-IN') : '-'}
                        </td>

                        <td style={{ padding: '0.5rem 0.65rem', textAlign: 'right' }}>{formatINR(bill.originalAmount)}</td>

                        <td style={{ padding: '0.5rem 0.65rem', textAlign: 'right', fontWeight: 600, color: '#b91c1c' }}>
                          {formatINR(bill.remainingAmount)}
                        </td>

                        {/* Editable Allocated Amount */}
                        <td style={{ padding: '0.5rem 0.65rem', textAlign: 'right' }}>
                          {!readOnly ? (
                            <div style={{ display: 'inline-flex', alignItems: 'center', position: 'relative' }}>
                              <span style={{ position: 'absolute', left: '0.45rem', fontSize: '0.74rem', color: '#64748b', fontWeight: 600 }}>₹</span>
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                max={bill.remainingAmount}
                                value={manualAllocations[bill.id] !== undefined ? manualAllocations[bill.id] : ''}
                                onChange={(e) => handleManualAmountChange(bill, e.target.value)}
                                placeholder="0.00"
                                style={{
                                  width: '105px',
                                  textAlign: 'right',
                                  padding: '0.25rem 0.4rem 0.25rem 1.15rem',
                                  fontSize: '0.8rem',
                                  fontWeight: 700,
                                  borderRadius: '5px',
                                  border: isSelected ? '2px solid #0284c7' : '1px solid #cbd5e1',
                                  backgroundColor: isSelected ? '#ffffff' : '#f8fafc',
                                  outline: 'none',
                                }}
                              />
                            </div>
                          ) : (
                            <span style={{ fontWeight: 700, color: allocAmount > 0 ? '#0284c7' : '#94a3b8' }}>
                              {allocAmount > 0 ? formatINR(allocAmount) : '₹0.00'}
                            </span>
                          )}
                        </td>

                        {!readOnly && (
                          <td style={{ padding: '0.5rem 0.65rem', textAlign: 'center' }}>
                            <button
                              type="button"
                              onClick={() => handleSettleFull(bill)}
                              style={{
                                fontSize: '0.72rem',
                                padding: '0.2rem 0.5rem',
                                borderRadius: '4px',
                                border: '1px solid #cbd5e1',
                                backgroundColor: '#f1f5f9',
                                color: '#0f172a',
                                fontWeight: 600,
                                cursor: 'pointer',
                              }}
                              title="Allocate full balance for this bill"
                            >
                              Pay Full
                            </button>
                          </td>
                        )}

                        <td style={{ padding: '0.5rem 0.65rem', textAlign: 'right', fontWeight: 600, color: remAfter === 0 && allocAmount > 0 ? '#059669' : '#b91c1c' }}>
                          {remAfter === 0 && allocAmount > 0 ? (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.2rem', color: '#059669' }}>
                              <ShieldCheck size={13} /> Settle Full
                            </span>
                          ) : (
                            formatINR(remAfter)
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

      {/* 4. Allocation Summary Metric Bar */}
      <div
        style={{
          padding: '0.85rem 1.25rem',
          backgroundColor: '#f8fafc',
          borderTop: '1px solid #e2e8f0',
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
          gap: '0.75rem',
        }}
      >
        <div style={{ backgroundColor: '#ffffff', padding: '0.65rem 0.85rem', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
          <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
            Voucher Amount
          </div>
          <div style={{ fontSize: '1rem', fontWeight: 700, color: '#0f172a', marginTop: '0.15rem' }}>
            {formatINR(numericVoucherAmount)}
          </div>
        </div>

        <div style={{ backgroundColor: '#ffffff', padding: '0.65rem 0.85rem', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
          <div style={{ fontSize: '0.72rem', color: '#0284c7', fontWeight: 600, textTransform: 'uppercase' }}>
            Total Allocated to Bills
          </div>
          <div style={{ fontSize: '1rem', fontWeight: 700, color: '#0284c7', marginTop: '0.15rem' }}>
            {formatINR(currentAllocationState.totalAllocated)}
          </div>
        </div>

        <div
          style={{
            backgroundColor: currentAllocationState.unallocatedAmount > 0 ? '#fef3c7' : '#ffffff',
            padding: '0.65rem 0.85rem',
            borderRadius: '6px',
            border: currentAllocationState.unallocatedAmount > 0 ? '1px solid #fde68a' : '1px solid #e2e8f0',
          }}
        >
          <div
            style={{
              fontSize: '0.72rem',
              color: currentAllocationState.unallocatedAmount > 0 ? '#92400e' : '#64748b',
              fontWeight: 600,
              textTransform: 'uppercase',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <span>Advance / On-Account</span>
            {currentAllocationState.unallocatedAmount > 0 && (
              <span style={{ fontSize: '0.65rem', backgroundColor: '#f59e0b', color: '#ffffff', padding: '0.1rem 0.35rem', borderRadius: '3px', fontWeight: 700 }}>
                Advance
              </span>
            )}
          </div>
          <div
            style={{
              fontSize: '1rem',
              fontWeight: 700,
              color: currentAllocationState.unallocatedAmount > 0 ? '#b45309' : '#0f172a',
              marginTop: '0.15rem',
            }}
          >
            {formatINR(currentAllocationState.unallocatedAmount)}
          </div>
        </div>
      </div>

      {/* Validation warning if allocated > voucher amount in Bill-to-Bill */}
      {currentAllocationState.isExceeded && (
        <div style={{ padding: '0.55rem 1.25rem', backgroundColor: '#fef2f2', color: '#b91c1c', fontSize: '0.78rem', display: 'flex', alignItems: 'center', gap: '0.4rem', borderTop: '1px solid #fecaca' }}>
          <AlertCircle size={14} />
          <span>
            Total allocated amount ({formatINR(currentAllocationState.totalAllocated)}) exceeds the voucher amount (
            {formatINR(numericVoucherAmount)}). Please adjust your allocations.
          </span>
        </div>
      )}

      {/* 5. Prior Unadjusted Advances Accordion */}
      {unadjustedAdvances.length > 0 && (
        <div style={{ borderTop: '1px solid #e2e8f0', backgroundColor: '#ffffff' }}>
          <button
            type="button"
            onClick={() => setShowAdvanceAccordion(!showAdvanceAccordion)}
            style={{
              width: '100%',
              padding: '0.65rem 1.25rem',
              backgroundColor: '#fffbeb',
              border: 'none',
              textAlign: 'left',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              cursor: 'pointer',
              fontSize: '0.8rem',
              color: '#92400e',
              fontWeight: 600,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Coins size={15} color="#b45309" />
              <span>
                Prior Advances Available for {activePartyName}: <strong>{unadjustedAdvances.length}</strong> record(s) totaling{' '}
                <strong>{formatINR(partySummary?.totalAdvances || 0)}</strong>
              </span>
            </div>
            {showAdvanceAccordion ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>

          {showAdvanceAccordion && (
            <div style={{ padding: '0.75rem 1.25rem', backgroundColor: '#fffdf5' }}>
              <div style={{ fontSize: '0.75rem', color: '#78350f', marginBottom: '0.5rem' }}>
                Unadjusted advance balance on file for this party:
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.75rem', color: '#451a03' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid #fde68a', textAlign: 'left' }}>
                      <th style={{ padding: '0.35rem 0.5rem' }}>Voucher / Ref #</th>
                      <th style={{ padding: '0.35rem 0.5rem' }}>Date</th>
                      <th style={{ padding: '0.35rem 0.5rem', textAlign: 'right' }}>Original Amount</th>
                      <th style={{ padding: '0.35rem 0.5rem', textAlign: 'right' }}>Prior TDS Deducted</th>
                      <th style={{ padding: '0.35rem 0.5rem', textAlign: 'right' }}>Available Advance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {unadjustedAdvances.map((adv, idx) => (
                      <tr key={adv.voucherId || idx} style={{ borderBottom: '1px solid #fef3c7' }}>
                        <td style={{ padding: '0.35rem 0.5rem', fontWeight: 600 }}>{adv.voucherNumber}</td>
                        <td style={{ padding: '0.35rem 0.5rem' }}>
                          {adv.date ? new Date(adv.date).toLocaleDateString('en-IN') : '-'}
                        </td>
                        <td style={{ padding: '0.35rem 0.5rem', textAlign: 'right' }}>{formatINR(adv.originalAmount)}</td>
                        <td style={{ padding: '0.35rem 0.5rem', textAlign: 'right', color: '#7e22ce', fontWeight: 600 }}>
                          {adv.tdsDeductedOnAdvance > 0
                            ? `${formatINR(adv.tdsDeductedOnAdvance)}${adv.tdsSection ? ` (${adv.tdsSection.split('_')[0]})` : ''}`
                            : '—'}
                        </td>
                        <td style={{ padding: '0.35rem 0.5rem', textAlign: 'right', fontWeight: 700, color: '#047857' }}>
                          {formatINR(adv.availableAdvance)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
