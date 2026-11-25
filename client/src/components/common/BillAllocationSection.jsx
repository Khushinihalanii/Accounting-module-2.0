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
} from 'lucide-react';
import { getPartyBills } from '../../api/vouchers.js';
import { formatINR } from '../../utils/currency.js';
import { useCompany } from '../../context/CompanyContext.jsx';

/**
 * BillAllocationSection Component
 * Integrates Bill-to-Bill, On Account (FIFO), and Auto (FIFO) bill allocations
 * and advance payment/receipt tracking directly into voucher screens.
 */
export default function BillAllocationSection({
  party,
  partyType = 'Customer', // 'Customer' | 'Vendor'
  voucherAmount = 0,
  voucherDate = '',
  onChange,
  readOnly = false,
  initialData = null,
}) {
  const { selectedCompany } = useCompany();
  const activeCompId = selectedCompany?._id || localStorage.getItem('fids_active_company_id');

  const partyId = useMemo(() => {
    if (!party) return null;
    if (typeof party === 'object') return party._id || party.id || null;
    return party;
  }, [party]);

  const partyName = useMemo(() => {
    if (!party) return '';
    if (typeof party === 'object') return party.name || party.label || '';
    return 'Selected Party';
  }, [party]);

  // Method state: 'Bill-to-Bill' | 'On Account (FIFO)' | 'Auto (FIFO)' | 'None'
  const [allocationMethod, setAllocationMethod] = useState(() => {
    return initialData?.allocationMethod || 'Auto (FIFO)';
  });

  const [loadingBills, setLoadingBills] = useState(false);
  const [openBills, setOpenBills] = useState([]);
  const [unadjustedAdvances, setUnadjustedAdvances] = useState([]);
  const [partySummary, setPartySummary] = useState(null);
  const [loadError, setLoadError] = useState(null);

  // Manual Bill-to-Bill allocations: map of { [billId]: allocatedAmount }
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

  // Selected bills for Bill-to-Bill
  const [selectedBillKeys, setSelectedBillKeys] = useState(() => new Set());

  // Prior Advance Adjustments: map of { [advanceVoucherId]: adjustedAmount }
  const [showAdvanceAdjustments, setShowAdvanceAdjustments] = useState(false);
  const [advanceAdjustments, setAdvanceAdjustments] = useState({});

  const numericVoucherAmount = useMemo(() => {
    const val = parseFloat(voucherAmount);
    return isNaN(val) || val < 0 ? 0 : Math.round(val * 100) / 100;
  }, [voucherAmount]);

  // Fetch open bills whenever active company or party changes
  const fetchPartyBills = useCallback(async () => {
    if (!activeCompId || !partyId) {
      setOpenBills([]);
      setUnadjustedAdvances([]);
      setPartySummary(null);
      setLoadError(null);
      return;
    }

    try {
      setLoadingBills(true);
      setLoadError(null);
      const res = await getPartyBills(activeCompId, partyId, voucherDate || undefined);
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

      // If initial allocations existed, ensure selected keys are checked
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
  }, [activeCompId, partyId, voucherDate, initialData]);

  useEffect(() => {
    fetchPartyBills();
  }, [fetchPartyBills]);

  // Handle Auto FIFO Calculation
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

  // Compute Current Allocations based on active method
  const currentAllocationState = useMemo(() => {
    if (allocationMethod === 'None' || !partyId) {
      return {
        allocationMethod: 'None',
        billAllocations: [],
        totalAllocated: 0,
        unallocatedAmount: numericVoucherAmount,
        isAdvance: false,
        advanceRemaining: 0,
        advanceAdjustments: [],
        isValid: true,
      };
    }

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

    // Bill-to-Bill Method
    if (allocationMethod === 'Bill-to-Bill') {
      const allocations = [];
      let totalAlloc = 0;

      for (const bill of openBills) {
        const allocAmt = manualAllocations[bill.id];
        if (allocAmt !== undefined && allocAmt > 0) {
          const rem = Math.round(bill.remainingAmount * 100) / 100;
          const cleanAlloc = Math.round(Math.min(allocAmt, rem) * 100) / 100;

          allocations.push({
            billId: bill.id,
            billVoucher: bill.voucherId || null,
            billReference: bill.billReference || bill.voucherNumber,
            billDate: bill.billDate,
            dueDate: bill.dueDate,
            originalAmount: bill.originalAmount,
            previousOutstanding: rem,
            allocatedAmount: cleanAlloc,
            remainingOutstanding: Math.round((rem - cleanAlloc) * 100) / 100,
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
      allocationMethod: 'None',
      billAllocations: [],
      totalAllocated: 0,
      unallocatedAmount: numericVoucherAmount,
      isAdvance: false,
      advanceRemaining: 0,
      advanceAdjustments: [],
      isValid: true,
    };
  }, [allocationMethod, partyId, numericVoucherAmount, fifoAllocations, openBills, manualAllocations]);

  // Propagate allocation state to parent form
  useEffect(() => {
    if (onChange && typeof onChange === 'function') {
      onChange(currentAllocationState);
    }
  }, [currentAllocationState, onChange]);

  // Toggle selection for Bill-to-Bill row
  const handleToggleBillSelect = (bill) => {
    if (readOnly) return;
    const newSelected = new Set(selectedBillKeys);
    const newManual = { ...manualAllocations };

    if (newSelected.has(bill.id)) {
      newSelected.delete(bill.id);
      delete newManual[bill.id];
    } else {
      newSelected.add(bill.id);
      // Auto-fill full or available remaining amount
      const currentAllocated = Object.values(newManual).reduce((s, v) => s + (parseFloat(v) || 0), 0);
      const availableFromVoucher = Math.max(0, numericVoucherAmount - currentAllocated);
      const autoAmt = Math.min(bill.remainingAmount, availableFromVoucher > 0 ? availableFromVoucher : bill.remainingAmount);
      newManual[bill.id] = Math.round(autoAmt * 100) / 100;
    }

    setSelectedBillKeys(newSelected);
    setManualAllocations(newManual);
  };

  // Change individual allocation input in Bill-to-Bill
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

    const sorted = [...openBills].sort((a, b) => new Date(a.billDate) - new Date(b.billDate));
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

  if (!partyId) {
    return (
      <div
        style={{
          marginTop: '1.25rem',
          padding: '1rem 1.25rem',
          backgroundColor: '#f8fafc',
          border: '1px dashed #cbd5e1',
          borderRadius: '8px',
          display: 'flex',
          alignItems: 'center',
          gap: '0.75rem',
          color: '#64748b',
          fontSize: '0.85rem',
        }}
      >
        <Coins size={18} color="#94a3b8" />
        <span>
          Select a <strong>{partyType === 'Customer' ? 'Customer (Debtor)' : 'Vendor (Creditor)'}</strong> in the ledger
          grid above to enable <strong>Bill-to-Bill, On Account, or Auto FIFO</strong> allocation and advance tracking.
        </span>
      </div>
    );
  }

  return (
    <div
      style={{
        marginTop: '1.5rem',
        backgroundColor: '#ffffff',
        border: '1px solid #e2e8f0',
        borderRadius: '10px',
        boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)',
        overflow: 'hidden',
      }}
    >
      {/* 1. Header & Method Selector */}
      <div
        style={{
          padding: '0.85rem 1.25rem',
          backgroundColor: '#f8fafc',
          borderBottom: '1px solid #e2e8f0',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.75rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
          <div
            style={{
              padding: '0.35rem',
              backgroundColor: '#e0f2fe',
              color: '#0284c7',
              borderRadius: '6px',
              display: 'flex',
            }}
          >
            <Layers size={18} />
          </div>
          <div>
            <div style={{ fontSize: '0.88rem', fontWeight: 700, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span>Bill Allocation & Advance Settlement</span>
              <span
                style={{
                  fontSize: '0.72rem',
                  fontWeight: 600,
                  backgroundColor: partyType === 'Customer' ? '#ecfdf5' : '#eff6ff',
                  color: partyType === 'Customer' ? '#065f46' : '#1e40af',
                  padding: '0.15rem 0.5rem',
                  borderRadius: '9999px',
                }}
              >
                {partyType}: {partyName}
              </span>
            </div>
            <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
              Configure how this voucher settles pending bills or registers as an Advance
            </div>
          </div>
        </div>

        {/* Method Switcher Tabs */}
        <div
          style={{
            display: 'flex',
            backgroundColor: '#e2e8f0',
            borderRadius: '6px',
            padding: '2px',
            gap: '2px',
          }}
        >
          {[
            { id: 'Auto (FIFO)', label: 'Auto (FIFO)', icon: Zap, tip: 'Oldest bills cleared first; remaining held as advance' },
            { id: 'Bill-to-Bill', label: 'Bill-to-Bill', icon: CheckSquare, tip: 'Manually pick bills and specify exact settlement amounts' },
            { id: 'On Account (FIFO)', label: 'On Account', icon: Clock, tip: 'Held as advance on party ledger; auto-settled against future bills' },
            { id: 'None', label: 'None', icon: FileText, tip: 'Direct ledger entry without bill-level tracking' },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = allocationMethod === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => !readOnly && setAllocationMethod(tab.id)}
                disabled={readOnly}
                title={tab.tip}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  padding: '0.35rem 0.65rem',
                  fontSize: '0.78rem',
                  fontWeight: isActive ? 700 : 500,
                  backgroundColor: isActive ? '#ffffff' : 'transparent',
                  color: isActive ? '#0284c7' : '#475569',
                  borderRadius: '5px',
                  border: 'none',
                  cursor: readOnly ? 'default' : 'pointer',
                  boxShadow: isActive ? '0 1px 2px rgba(0,0,0,0.08)' : 'none',
                  transition: 'all 0.15s ease',
                }}
              >
                <Icon size={13} color={isActive ? '#0284c7' : '#64748b'} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. Method Explanation & Status Banner */}
      <div style={{ padding: '0.75rem 1.25rem', backgroundColor: '#f0f9ff', borderBottom: '1px solid #e0f2fe', fontSize: '0.8rem' }}>
        {allocationMethod === 'Auto (FIFO)' && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#0369a1' }}>
            <Zap size={15} />
            <span>
              <strong>Auto (FIFO) Mode:</strong> Voucher amount of <strong>{formatINR(numericVoucherAmount)}</strong> is
              automatically allocated to pending bills in chronological order (oldest first). Any leftover balance is
              held as an <strong>Unallocated Advance</strong>.
            </span>
          </div>
        )}
        {allocationMethod === 'Bill-to-Bill' && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', color: '#0369a1' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <CheckSquare size={15} />
              <span>
                <strong>Bill-to-Bill Mode:</strong> Select specific pending bills from the table below and enter partial
                or full settlement amounts.
              </span>
            </div>
            {!readOnly && (
              <div style={{ display: 'flex', gap: '0.4rem' }}>
                <button
                  type="button"
                  onClick={handleAutoFillFifo}
                  style={{
                    fontSize: '0.73rem',
                    padding: '0.2rem 0.5rem',
                    borderRadius: '4px',
                    border: '1px solid #bae6fd',
                    backgroundColor: '#ffffff',
                    color: '#0284c7',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Auto Fill FIFO
                </button>
                <button
                  type="button"
                  onClick={handleClearAllManual}
                  style={{
                    fontSize: '0.73rem',
                    padding: '0.2rem 0.5rem',
                    borderRadius: '4px',
                    border: '1px solid #cbd5e1',
                    backgroundColor: '#ffffff',
                    color: '#64748b',
                    cursor: 'pointer',
                  }}
                >
                  Clear All
                </button>
              </div>
            )}
          </div>
        )}
        {allocationMethod === 'On Account (FIFO)' && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#065f46' }}>
            <Clock size={15} />
            <span>
              <strong>On Account (Advance) Mode:</strong> The entire amount of{' '}
              <strong>{formatINR(numericVoucherAmount)}</strong> will be recorded as an unearmarked{' '}
              <strong>{partyType === 'Customer' ? 'Advance Receipt' : 'Advance Payment'}</strong> on{' '}
              {partyName}'s ledger, available to be adjusted against future invoices on a FIFO basis.
            </span>
          </div>
        )}
        {allocationMethod === 'None' && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#64748b' }}>
            <FileText size={15} />
            <span>Standard double-entry booking without tracking individual bill settlements or advances.</span>
          </div>
        )}
      </div>

      {/* 3. Bills Table (For Auto FIFO and Bill-to-Bill) */}
      {(allocationMethod === 'Auto (FIFO)' || allocationMethod === 'Bill-to-Bill') && (
        <div style={{ padding: '0.75rem 1.25rem' }}>
          {loadingBills ? (
            <div style={{ textAlign: 'center', padding: '1.5rem', color: '#64748b', fontSize: '0.85rem' }}>
              <RefreshCw size={16} className="animate-spin" style={{ display: 'inline', marginRight: '0.5rem' }} />
              Loading pending bills for {partyName}...
            </div>
          ) : loadError ? (
            <div style={{ padding: '0.75rem', backgroundColor: '#fef2f2', color: '#b91c1c', borderRadius: '6px', fontSize: '0.82rem' }}>
              <AlertCircle size={14} style={{ display: 'inline', marginRight: '0.35rem' }} />
              {loadError}
            </div>
          ) : openBills.length === 0 ? (
            <div
              style={{
                textAlign: 'center',
                padding: '1.5rem',
                backgroundColor: '#f8fafc',
                borderRadius: '6px',
                border: '1px dashed #cbd5e1',
                color: '#64748b',
                fontSize: '0.85rem',
              }}
            >
              <Coins size={20} color="#94a3b8" style={{ margin: '0 auto 0.4rem', display: 'block' }} />
              <div>No open or pending unpaid bills found for <strong>{partyName}</strong>.</div>
              <div style={{ fontSize: '0.75rem', color: '#94a3b8', marginTop: '0.25rem' }}>
                The full voucher amount of {formatINR(numericVoucherAmount)} will be designated as an Advance on Account.
              </div>
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table
                style={{
                  width: '100%',
                  borderCollapse: 'collapse',
                  fontSize: '0.8rem',
                  color: '#334155',
                }}
              >
                <thead>
                  <tr style={{ backgroundColor: '#f8fafc', borderBottom: '2px solid #e2e8f0', textAlign: 'left' }}>
                    {allocationMethod === 'Bill-to-Bill' && (
                      <th style={{ padding: '0.55rem 0.65rem', width: '38px', textAlign: 'center' }}>#</th>
                    )}
                    <th style={{ padding: '0.55rem 0.65rem' }}>Bill Reference / Voucher #</th>
                    <th style={{ padding: '0.55rem 0.65rem' }}>Bill Date</th>
                    <th style={{ padding: '0.55rem 0.65rem' }}>Due Date</th>
                    <th style={{ padding: '0.55rem 0.65rem', textAlign: 'right' }}>Original (₹)</th>
                    <th style={{ padding: '0.55rem 0.65rem', textAlign: 'right' }}>Outstanding (₹)</th>
                    <th style={{ padding: '0.55rem 0.65rem', textAlign: 'right', color: '#0284c7' }}>
                      Allocated (₹)
                    </th>
                    {allocationMethod === 'Bill-to-Bill' && !readOnly && (
                      <th style={{ padding: '0.55rem 0.65rem', textAlign: 'center' }}>Action</th>
                    )}
                    <th style={{ padding: '0.55rem 0.65rem', textAlign: 'right' }}>Remaining Due (₹)</th>
                  </tr>
                </thead>
                <tbody>
                  {openBills.map((bill) => {
                    const isSelected = selectedBillKeys.has(bill.id);
                    let allocAmount = 0;

                    if (allocationMethod === 'Auto (FIFO)') {
                      const match = fifoAllocations.find((f) => f.billId === bill.id);
                      allocAmount = match ? match.allocatedAmount : 0;
                    } else if (allocationMethod === 'Bill-to-Bill') {
                      allocAmount = manualAllocations[bill.id] || 0;
                    }

                    const remainingAfter = Math.max(0, Math.round((bill.remainingAmount - allocAmount) * 100) / 100);
                    const isFullySettled = allocAmount > 0 && remainingAfter === 0;

                    return (
                      <tr
                        key={bill.id}
                        style={{
                          borderBottom: '1px solid #f1f5f9',
                          backgroundColor: allocAmount > 0 ? (isFullySettled ? '#f0fdf4' : '#f0f9ff') : '#ffffff',
                          transition: 'background-color 0.1s ease',
                        }}
                      >
                        {allocationMethod === 'Bill-to-Bill' && (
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
                        )}

                        <td style={{ padding: '0.5rem 0.65rem', fontWeight: 600, color: '#0f172a' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                            <span>{bill.billReference || bill.voucherNumber}</span>
                            {bill.isOpening && (
                              <span
                                style={{
                                  fontSize: '0.65rem',
                                  padding: '0.1rem 0.35rem',
                                  borderRadius: '3px',
                                  backgroundColor: '#fef3c7',
                                  color: '#92400e',
                                  fontWeight: 600,
                                }}
                              >
                                Opening
                              </span>
                            )}
                          </div>
                        </td>

                        <td style={{ padding: '0.5rem 0.65rem', color: '#64748b' }}>
                          {bill.billDate ? new Date(bill.billDate).toLocaleDateString('en-IN') : '-'}
                        </td>

                        <td style={{ padding: '0.5rem 0.65rem', color: '#64748b' }}>
                          {bill.dueDate ? new Date(bill.dueDate).toLocaleDateString('en-IN') : '-'}
                        </td>

                        <td style={{ padding: '0.5rem 0.65rem', textAlign: 'right' }}>
                          {formatINR(bill.originalAmount)}
                        </td>

                        <td style={{ padding: '0.5rem 0.65rem', textAlign: 'right', fontWeight: 600, color: '#b91c1c' }}>
                          {formatINR(bill.remainingAmount)}
                        </td>

                        {/* Allocated Column */}
                        <td style={{ padding: '0.5rem 0.65rem', textAlign: 'right' }}>
                          {allocationMethod === 'Bill-to-Bill' && !readOnly ? (
                            <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'flex-end', position: 'relative' }}>
                              <span style={{ position: 'absolute', left: '0.45rem', fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>₹</span>
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                max={bill.remainingAmount}
                                value={manualAllocations[bill.id] !== undefined ? manualAllocations[bill.id] : ''}
                                onChange={(e) => handleManualAmountChange(bill, e.target.value)}
                                placeholder="0.00"
                                style={{
                                  width: '100px',
                                  textAlign: 'right',
                                  padding: '0.25rem 0.4rem 0.25rem 1.1rem',
                                  fontSize: '0.8rem',
                                  fontWeight: 600,
                                  borderRadius: '4px',
                                  border: isSelected ? '1px solid #0284c7' : '1px solid #cbd5e1',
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

                        {/* Action Column for Bill-to-Bill */}
                        {allocationMethod === 'Bill-to-Bill' && !readOnly && (
                          <td style={{ padding: '0.5rem 0.65rem', textAlign: 'center' }}>
                            <button
                              type="button"
                              onClick={() => handleSettleFull(bill)}
                              style={{
                                fontSize: '0.7rem',
                                padding: '0.15rem 0.45rem',
                                borderRadius: '3px',
                                border: '1px solid #cbd5e1',
                                backgroundColor: '#f1f5f9',
                                color: '#0f172a',
                                fontWeight: 600,
                                cursor: 'pointer',
                              }}
                              title="Allocate full outstanding amount for this bill"
                            >
                              Pay Full
                            </button>
                          </td>
                        )}

                        <td style={{ padding: '0.5rem 0.65rem', textAlign: 'right', fontWeight: 600, color: remainingAfter > 0 ? '#b91c1c' : '#059669' }}>
                          {remainingAfter === 0 && allocAmount > 0 ? (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem', color: '#059669' }}>
                              <ShieldCheck size={13} /> Fully Paid
                            </span>
                          ) : (
                            formatINR(remainingAfter)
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

      {/* 4. Allocation Summary Metric Cards */}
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
        <div style={{ padding: '0.5rem 1.25rem', backgroundColor: '#fef2f2', color: '#b91c1c', fontSize: '0.78rem', display: 'flex', alignItems: 'center', gap: '0.4rem', borderTop: '1px solid #fecaca' }}>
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
            onClick={() => setShowAdvanceAdjustments(!showAdvanceAdjustments)}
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
                Prior Advances Available: <strong>{unadjustedAdvances.length}</strong> record(s) totaling{' '}
                <strong>{formatINR(partySummary?.totalAdvances || 0)}</strong>
              </span>
            </div>
            {showAdvanceAdjustments ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>

          {showAdvanceAdjustments && (
            <div style={{ padding: '0.75rem 1.25rem', backgroundColor: '#fffdf5' }}>
              <div style={{ fontSize: '0.75rem', color: '#78350f', marginBottom: '0.5rem' }}>
                The party currently holds unadjusted advance funds. You can verify prior advances below:
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.75rem', color: '#451a03' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid #fde68a', textAlign: 'left' }}>
                      <th style={{ padding: '0.35rem 0.5rem' }}>Voucher / Ref #</th>
                      <th style={{ padding: '0.35rem 0.5rem' }}>Date</th>
                      <th style={{ padding: '0.35rem 0.5rem', textAlign: 'right' }}>Original Amount</th>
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
