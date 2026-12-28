import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Clock,
  Coins,
  Info,
  Layers,
  RefreshCw,
  ShieldCheck,
  Square,
  User,
  Zap,
} from 'lucide-react';
import { getPartyBills } from '../../api/vouchers.js';
import { formatINR } from '../../utils/currency.js';
import { todayInput } from '../../utils/localDate.js';
import { useCompany } from '../../context/CompanyContext.jsx';
import BillAllocationMethodSelect from './BillAllocationMethodSelect.jsx';
import {
  BILL_ALLOCATION,
  NO_ALLOCATION,
  billAllocationLabel,
  buildAllocation,
  fillOldestFirst,
  isBillSelectable,
} from '../../utils/billAllocation.js';

const HELP = {
  [BILL_ALLOCATION.AGAINST_BILL]: 'Settle one or more outstanding bills. Any amount left over stays On Account.',
  [BILL_ALLOCATION.ADVANCE]: 'Money paid or received before the bill. Adjust it later from Manual Bill Allocation.',
  [BILL_ALLOCATION.ON_ACCOUNT]: 'No bill is named. The amount stays unadjusted on the party until it is allocated.',
};

const cell = { padding: '0.5rem 0.65rem' };
const numCell = { ...cell, textAlign: 'right' };
const formatDate = (value) => (value ? new Date(value).toLocaleDateString('en-IN') : '-');

function Tag({ children }) {
  return (
    <span style={{ fontSize: '0.65rem', marginLeft: '0.35rem', backgroundColor: '#fef3c7', color: '#92400e', padding: '0.1rem 0.35rem', borderRadius: '3px', fontWeight: 700 }}>
      {children}
    </span>
  );
}

function Notice({ children }) {
  return (
    <div style={{ textAlign: 'center', padding: '1.1rem', margin: '1rem 1.25rem', backgroundColor: '#f8fafc', borderRadius: '8px', border: '1px dashed #cbd5e1', color: '#64748b', fontSize: '0.82rem' }}>
      {children}
    </div>
  );
}

function Metric({ label, value, color = '#0f172a', highlight = false }) {
  return (
    <div style={{ backgroundColor: highlight ? '#fef3c7' : '#ffffff', padding: '0.65rem 0.85rem', borderRadius: '6px', border: `1px solid ${highlight ? '#fde68a' : '#e2e8f0'}` }}>
      <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>{label}</div>
      <div style={{ fontSize: '1rem', fontWeight: 700, color, marginTop: '0.15rem' }}>{formatINR(value)}</div>
    </div>
  );
}

const billColumns = (
  <>
    <th style={cell}>Bill Reference / Invoice #</th>
    <th style={cell}>Bill Date</th>
    <th style={cell}>Due Date</th>
    <th style={numCell}>Original (₹)</th>
    <th style={numCell}>Outstanding (₹)</th>
    <th style={{ ...numCell, color: '#0284c7' }}>Adjusted (₹)</th>
  </>
);

const tableStyle = { width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem', color: '#334155' };
const headRowStyle = { backgroundColor: '#f8fafc', borderBottom: '2px solid #e2e8f0', textAlign: 'left' };

/** Bills already saved on a voucher that is only being viewed. */
function SavedBills({ rows }) {
  return (
    <div style={{ overflowX: 'auto', padding: '1rem 1.25rem' }}>
      <table style={tableStyle}>
        <thead>
          <tr style={headRowStyle}>
            {billColumns}
            <th style={numCell}>Remaining (₹)</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, idx) => (
            <tr key={`${row.billVoucher || row.billReference}-${idx}`} style={{ borderBottom: '1px solid #f1f5f9' }}>
              <td style={{ ...cell, fontWeight: 600, color: '#0f172a' }}>
                {row.billReference}
                {row.isOpening && <Tag>Opening</Tag>}
              </td>
              <td style={cell}>{formatDate(row.billDate)}</td>
              <td style={cell}>{formatDate(row.dueDate)}</td>
              <td style={numCell}>{formatINR(row.originalAmount)}</td>
              <td style={numCell}>{formatINR(row.previousOutstanding)}</td>
              <td style={{ ...numCell, fontWeight: 700, color: '#0284c7' }}>{formatINR(row.allocatedAmount)}</td>
              <td style={numCell}>{formatINR(row.remainingOutstanding)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Bill allocation of the party row of a voucher: Against Bill, Advance or On Account.
 *
 * `partyType` says which side the voucher settles: 'Vendor' (payments, debit notes) or
 * 'Customer' (receipts, credit notes). `onChange` receives the payload built by buildAllocation();
 * the page must not post while its `blockReason` is set.
 */
export default function BillAllocationSection({
  party,
  onPartySelect,
  ledgers = [],
  partyType = 'Vendor',
  voucherAmount = 0,
  voucherDate = '',
  onChange,
  readOnly = false,
  initialData = null,
  fixedMethod = '',
}) {
  const { selectedCompany } = useCompany() || {};
  const companyId = selectedCompany?._id || localStorage.getItem('fids_active_company_id');
  const isVendor = partyType === 'Vendor';
  const partyId = party && typeof party === 'object' ? party._id || party.id || '' : party || '';
  const partyName = ledgers.find((l) => (l._id || l.id) === partyId)?.name || party?.name || 'this party';
  const amount = Math.max(0, Math.round((parseFloat(voucherAmount) || 0) * 100) / 100);

  const partyCandidates = useMemo(() => {
    const byGroup = isVendor ? /creditor|vendor|payable|supplier/ : /debtor|customer|receivable/;
    const byName = isVendor ? /supplier|vendor/ : /customer|debtor/;
    return ledgers.filter(
      (l) =>
        (l.accountType || '').toLowerCase() === (isVendor ? 'vendor' : 'customer') ||
        byGroup.test((l.group?.name || l.groupName || '').toLowerCase()) ||
        byName.test((l.name || '').toLowerCase())
    );
  }, [ledgers, isVendor]);

  const savedBills = useMemo(() => initialData?.billAllocations || [], [initialData]);
  const savedMethod = billAllocationLabel(initialData?.allocationMethod, savedBills.length > 0);

  const [pickedMethod, setPickedMethod] = useState(savedMethod);
  const [amounts, setAmounts] = useState({});
  // Until the user touches the bill list, "Against Bill" follows the voucher amount, oldest bill first.
  const [isManual, setIsManual] = useState(false);
  const [showAdvances, setShowAdvances] = useState(false);
  const [loaded, setLoaded] = useState({ key: '', bills: [], advances: [], nature: '', totals: null, error: '' });
  const [reloadCount, setReloadCount] = useState(0);
  const restoredRef = useRef(false);

  // Bills are read as they stand today, so payments entered after a back-dated voucher are counted.
  const today = todayInput();
  const asOfDate = voucherDate && voucherDate > today ? voucherDate : today;
  const loadKey = !readOnly && companyId && partyId ? `${companyId}|${partyId}|${asOfDate}|${reloadCount}` : '';
  const isReady = loaded.key === loadKey && !loaded.error;

  useEffect(() => {
    if (!loadKey) return undefined;
    let isCurrent = true;
    getPartyBills(companyId, partyId, asOfDate)
      .then((res) => {
        if (!isCurrent) return;
        const data = res?.data || res || {};
        const bills = Array.isArray(data.openBills) ? data.openBills : [];
        if (!restoredRef.current && savedBills.length > 0) {
          const restored = {};
          savedBills.forEach((row) => {
            const bill = bills.find((b) =>
              row.billVoucher ? String(b.voucherId) === String(row.billVoucher) : b.billReference === row.billReference
            );
            if (bill) restored[bill.id] = row.allocatedAmount;
          });
          setAmounts(restored);
          setIsManual(true);
        }
        restoredRef.current = true;
        setLoaded({
          key: loadKey,
          bills,
          advances: Array.isArray(data.unadjustedAdvances) ? data.unadjustedAdvances : [],
          nature: data.party?.nature || '',
          totals: { outstanding: data.totalOutstanding || 0, advances: data.totalAdvances || 0 },
          error: '',
        });
      })
      .catch((err) => {
        if (!isCurrent) return;
        setLoaded({
          key: loadKey,
          bills: [],
          advances: [],
          nature: '',
          totals: null,
          error: err?.message || 'The outstanding bills could not be loaded.',
        });
      });
    return () => {
      isCurrent = false;
    };
  }, [loadKey, companyId, partyId, asOfDate, savedBills]);

  // Amounts typed for one party never carry over to another
  const lastPartyRef = useRef(partyId);
  useEffect(() => {
    if (lastPartyRef.current && lastPartyRef.current !== partyId) {
      setAmounts({});
      setIsManual(false);
    }
    lastPartyRef.current = partyId;
  }, [partyId]);

  const bills = isReady ? loaded.bills : [];
  const advances = isReady ? loaded.advances : [];
  const selectableCount = bills.filter(isBillSelectable).length;
  // Expense and income ledgers have no bills; a refund adds to what the party owes instead of settling it.
  const settles = !isReady || !loaded.nature || loaded.nature === (isVendor ? 'payable' : 'receivable');

  let method = fixedMethod || pickedMethod;
  if (!method) method = isReady && selectableCount === 0 ? BILL_ALLOCATION.ON_ACCOUNT : BILL_ALLOCATION.AGAINST_BILL;
  if (readOnly) method = savedMethod || NO_ALLOCATION;
  if (!partyId || (!readOnly && !settles)) method = NO_ALLOCATION;
  const isAgainstBill = method === BILL_ALLOCATION.AGAINST_BILL;

  const shownAmounts = useMemo(
    () => (isManual ? amounts : fillOldestFirst(bills, amount, voucherDate)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isManual, amounts, loaded, loadKey, amount, voucherDate]
  );

  const allocation = useMemo(() => {
    if (readOnly) {
      return {
        // A voucher whose bills were released later holds its money on account.
        allocationMethod: isAgainstBill && savedBills.length === 0 ? BILL_ALLOCATION.ON_ACCOUNT : method,
        billAllocations: savedBills,
        advanceAdjustments: [],
        totalAllocated: savedBills.reduce((sum, row) => sum + (row.allocatedAmount || 0), 0),
        unallocatedAmount: Math.max(
          0,
          Math.round((amount - savedBills.reduce((sum, row) => sum + (row.allocatedAmount || 0), 0)) * 100) / 100
        ),
        blockReason: '',
      };
    }
    const built = buildAllocation({ method, bills, amounts: shownAmounts, voucherAmount: amount });
    if (isAgainstBill && loaded.key !== loadKey) {
      built.blockReason = 'The outstanding bills of this party are still loading. Please wait a moment.';
    } else if (isAgainstBill && loaded.error) {
      built.blockReason = 'The outstanding bills could not be loaded. Refresh them, or choose "Advance" or "On Account".';
    }
    return built;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readOnly, method, isAgainstBill, savedBills, loaded, loadKey, shownAmounts, amount]);

  const lastSentRef = useRef('');
  useEffect(() => {
    const text = JSON.stringify(allocation);
    if (!onChange || lastSentRef.current === text) return;
    lastSentRef.current = text;
    onChange(allocation);
  }, [allocation, onChange]);

  const editAmounts = useCallback(
    (change) => {
      setAmounts(change({ ...shownAmounts }));
      setIsManual(true);
    },
    [shownAmounts]
  );

  const setBillAmount = (bill, value) =>
    editAmounts((next) => {
      if (value === '') delete next[bill.id];
      else next[bill.id] = value;
      return next;
    });

  const toggleBill = (bill) =>
    editAmounts((next) => {
      if (next[bill.id] !== undefined) {
        delete next[bill.id];
        return next;
      }
      const used = Object.values(next).reduce((sum, value) => sum + (parseFloat(value) || 0), 0);
      const left = Math.max(0, amount - used);
      next[bill.id] = Math.round(Math.min(bill.remainingAmount, left > 0 ? left : bill.remainingAmount) * 100) / 100;
      return next;
    });

  const handlePartyChange = (e) => {
    const ledger = ledgers.find((l) => (l._id || l.id) === e.target.value);
    if (ledger) onPartySelect(ledger);
  };

  const handleMethodChange = (next) => {
    setPickedMethod(next);
    if (next === BILL_ALLOCATION.AGAINST_BILL && Object.keys(amounts).length === 0) setIsManual(false);
  };

  const isEditableMethod = Boolean(partyId) && settles && !readOnly && !fixedMethod;

  return (
    <div
      data-testid="bill-allocation"
      style={{ flexShrink: 0, marginTop: '1.25rem', backgroundColor: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '10px', boxShadow: '0 2px 6px -1px rgba(0, 0, 0, 0.08)', overflow: 'hidden' }}
    >
      <div style={{ padding: '0.9rem 1.25rem', backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '1rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
          <div style={{ padding: '0.45rem', backgroundColor: '#0284c7', color: '#ffffff', borderRadius: '8px', display: 'flex' }}>
            <Layers size={18} />
          </div>
          <div>
            <div style={{ fontSize: '0.92rem', fontWeight: 700, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <span>Bill Allocation</span>
              <span style={{ fontSize: '0.72rem', fontWeight: 700, backgroundColor: isVendor ? '#eff6ff' : '#ecfdf5', color: isVendor ? '#1e40af' : '#065f46', padding: '0.15rem 0.55rem', borderRadius: '9999px', border: `1px solid ${isVendor ? '#bfdbfe' : '#a7f3d0'}` }}>
                {isVendor ? 'Vendor (Accounts Payable)' : 'Customer (Accounts Receivable)'}
              </span>
            </div>
            <div style={{ fontSize: '0.76rem', color: '#64748b', marginTop: '0.1rem' }}>
              Settle outstanding bills, or keep the amount as an Advance or On Account
            </div>
          </div>
        </div>

        {onPartySelect ? (
          <label style={{ fontSize: '0.78rem', fontWeight: 600, color: '#475569', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <User size={13} color="#0284c7" />
            <span>{partyType}:</span>
            <select
              value={partyId}
              onChange={handlePartyChange}
              disabled={readOnly}
              style={{ fontSize: '0.82rem', fontWeight: 600, padding: '0.35rem 0.65rem', borderRadius: '6px', border: `1px solid ${partyId ? '#0284c7' : '#f59e0b'}`, backgroundColor: partyId ? '#f0f9ff' : '#fffbeb', color: partyId ? '#0369a1' : '#92400e', maxWidth: '240px' }}
            >
              <option value="">-- Select {partyType} Ledger --</option>
              {partyCandidates.map((l) => (
                <option key={l._id || l.id} value={l._id || l.id}>
                  {l.name} {l.code ? `(${l.code})` : ''}
                </option>
              ))}
            </select>
          </label>
        ) : (
          partyId && (
            <span style={{ fontSize: '0.82rem', fontWeight: 600, color: '#0369a1', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
              <User size={13} /> {partyName}
            </span>
          )
        )}
      </div>

      {!partyId ? (
        <Notice>Select the {partyType.toLowerCase()} in the voucher to choose its bill allocation.</Notice>
      ) : method === NO_ALLOCATION ? (
        <Notice>
          {readOnly
            ? 'This voucher was saved without a bill allocation.'
            : `Bill allocation does not apply: this entry does not settle any ${isVendor ? 'payable' : 'receivable'} of ${partyName}.`}
        </Notice>
      ) : (
        <>
          <div style={{ padding: '0.85rem 1.25rem', borderBottom: '1px solid #e2e8f0', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '1rem' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', fontSize: '0.82rem', fontWeight: 700, color: '#1e293b' }}>
              Bill Allocation Method:
              <BillAllocationMethodSelect
                value={method}
                onChange={handleMethodChange}
                disabled={!isEditableMethod}
                className=""
                style={{ padding: '0.45rem 0.85rem', fontSize: '0.84rem', fontWeight: 700, color: '#0f172a', borderRadius: '6px', border: '2px solid #0284c7', backgroundColor: '#f0f9ff', minWidth: '200px' }}
              />
            </label>
            <div style={{ fontSize: '0.78rem', color: '#64748b', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <Info size={14} color="#0284c7" />
              <span>{fixedMethod ? 'Set by the advance TDS calculation.' : HELP[method]}</span>
            </div>
          </div>

          {!isAgainstBill && (
            <div style={{ margin: '1rem 1.25rem', padding: '0.9rem 1.1rem', backgroundColor: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: '8px', display: 'flex', gap: '0.75rem', color: '#047857', fontSize: '0.82rem' }}>
              <Clock size={18} />
              <span>
                <strong>{formatINR(amount)}</strong> will be kept as{' '}
                <strong>{method === BILL_ALLOCATION.ADVANCE ? (isVendor ? 'Advance paid' : 'Advance received') : 'On Account'}</strong>{' '}
                for <strong>{partyName}</strong> until it is adjusted against a bill.
                {loaded.totals && isReady && <> Outstanding bills now: {formatINR(loaded.totals.outstanding)}.</>}
              </span>
            </div>
          )}

          {isAgainstBill && readOnly && savedBills.length > 0 && <SavedBills rows={savedBills} />}
          {isAgainstBill && readOnly && savedBills.length === 0 && (
            <Notice>No bill is set against this voucher now; its amount stands on account.</Notice>
          )}

          {isAgainstBill && !readOnly && !isReady && (
            <Notice>
              {loaded.key === loadKey ? (
                <>
                  <div>{loaded.error}</div>
                  <button type="button" className="btn btn-secondary" style={{ marginTop: '0.5rem', fontSize: '0.76rem' }} onClick={() => setReloadCount((n) => n + 1)}>
                    <RefreshCw size={12} /> Refresh bills
                  </button>
                </>
              ) : (
                'Loading outstanding bills...'
              )}
            </Notice>
          )}
          {isAgainstBill && !readOnly && isReady && bills.length === 0 && (
            <Notice>
              No outstanding bills for <strong>{partyName}</strong>. Choose Advance or On Account.
            </Notice>
          )}

          {isAgainstBill && !readOnly && bills.length > 0 && (
            <div style={{ padding: '1rem 1.25rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.65rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#334155' }}>
                  Outstanding bills ({allocation.billAllocations.length} selected)
                </div>
                <div style={{ display: 'flex', gap: '0.4rem' }}>
                  <button
                    type="button"
                    onClick={() => editAmounts(() => fillOldestFirst(bills, amount, voucherDate))}
                    title="Fill the voucher amount from the oldest bill onwards"
                    style={{ fontSize: '0.74rem', padding: '0.25rem 0.55rem', borderRadius: '5px', border: '1px solid #bae6fd', backgroundColor: '#f0f9ff', color: '#0284c7', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.25rem' }}
                  >
                    <Zap size={12} /> Fill Oldest First
                  </button>
                  <button
                    type="button"
                    onClick={() => editAmounts(() => ({}))}
                    style={{ fontSize: '0.74rem', padding: '0.25rem 0.55rem', borderRadius: '5px', border: '1px solid #cbd5e1', backgroundColor: '#ffffff', color: '#64748b', cursor: 'pointer' }}
                  >
                    Clear
                  </button>
                </div>
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table style={tableStyle}>
                  <thead>
                    <tr style={headRowStyle}>
                      <th style={{ ...cell, width: '38px' }} aria-label="Select" />
                      {billColumns}
                      <th style={numCell}>Remaining (₹)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bills.map((bill) => {
                      const isHeld = !isBillSelectable(bill);
                      const typed = shownAmounts[bill.id];
                      const adjusted = parseFloat(typed) || 0;
                      const isSelected = typed !== undefined;
                      const isTooMuch = adjusted > bill.remainingAmount + 0.005;
                      const remaining = Math.max(0, Math.round((bill.remainingAmount - adjusted) * 100) / 100);
                      const reference = bill.billReference || bill.voucherNumber;
                      return (
                        <tr key={bill.id} style={{ borderBottom: '1px solid #f1f5f9', backgroundColor: isTooMuch ? '#fef2f2' : isSelected ? '#f0f9ff' : '#ffffff' }}>
                          <td style={{ ...cell, textAlign: 'center' }}>
                            <button
                              type="button"
                              onClick={() => toggleBill(bill)}
                              disabled={isHeld}
                              aria-pressed={isSelected}
                              aria-label={`Select bill ${reference}`}
                              style={{ background: 'none', border: 'none', cursor: isHeld ? 'not-allowed' : 'pointer', padding: 0, display: 'inline-flex', color: isSelected ? '#0284c7' : '#94a3b8' }}
                            >
                              {isSelected ? <CheckSquare size={16} /> : <Square size={16} />}
                            </button>
                          </td>
                          <td style={{ ...cell, fontWeight: 600, color: '#0f172a' }}>
                            {reference}
                            {bill.isOpening && <Tag>Opening</Tag>}
                            {bill.isPaymentHold && <Tag>On hold</Tag>}
                          </td>
                          <td style={{ ...cell, color: '#64748b' }}>{formatDate(bill.billDate)}</td>
                          <td style={{ ...cell, color: '#64748b' }}>{formatDate(bill.dueDate)}</td>
                          <td style={numCell}>{formatINR(bill.originalAmount)}</td>
                          <td style={{ ...numCell, fontWeight: 600, color: '#b91c1c' }}>{formatINR(bill.remainingAmount)}</td>
                          <td style={numCell}>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              max={bill.remainingAmount}
                              value={typed ?? ''}
                              onChange={(e) => setBillAmount(bill, e.target.value)}
                              disabled={isHeld}
                              placeholder="0.00"
                              aria-label={`Amount adjusted against bill ${reference}`}
                              aria-invalid={isTooMuch}
                              style={{ width: '110px', textAlign: 'right', padding: '0.25rem 0.4rem', fontSize: '0.8rem', fontWeight: 700, borderRadius: '5px', border: isTooMuch ? '2px solid #dc2626' : isSelected ? '2px solid #0284c7' : '1px solid #cbd5e1' }}
                            />
                          </td>
                          <td style={{ ...numCell, fontWeight: 600, color: remaining === 0 ? '#059669' : '#b91c1c' }}>
                            {remaining === 0 && adjusted > 0 ? (
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}>
                                <ShieldCheck size={13} /> Settled
                              </span>
                            ) : (
                              formatINR(remaining)
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div style={{ padding: '0.85rem 1.25rem', backgroundColor: '#f8fafc', borderTop: '1px solid #e2e8f0', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem' }}>
            <Metric label="Voucher Amount" value={amount} />
            <Metric label="Against Bills" value={allocation.totalAllocated} color="#0284c7" />
            <Metric
              label={method === BILL_ALLOCATION.ADVANCE ? 'Advance' : 'On Account'}
              value={allocation.unallocatedAmount}
              color="#b45309"
              highlight={allocation.unallocatedAmount > 0}
            />
          </div>

          {allocation.blockReason && amount > 0 && isReady && (
            <div role="alert" style={{ padding: '0.55rem 1.25rem', backgroundColor: '#fef2f2', color: '#b91c1c', fontSize: '0.78rem', display: 'flex', alignItems: 'center', gap: '0.4rem', borderTop: '1px solid #fecaca' }}>
              <AlertCircle size={14} />
              <span>{allocation.blockReason}</span>
            </div>
          )}

          {advances.length > 0 && (
            <div style={{ borderTop: '1px solid #e2e8f0' }}>
              <button
                type="button"
                onClick={() => setShowAdvances((open) => !open)}
                style={{ width: '100%', padding: '0.65rem 1.25rem', backgroundColor: '#fffbeb', border: 'none', textAlign: 'left', display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer', fontSize: '0.8rem', color: '#92400e', fontWeight: 600 }}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Coins size={15} color="#b45309" />
                  Earlier unadjusted amounts of {partyName}: {advances.length} totalling {formatINR(loaded.totals?.advances || 0)}
                </span>
                {showAdvances ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
              </button>
              {showAdvances && (
                <div style={{ overflowX: 'auto', padding: '0.75rem 1.25rem', backgroundColor: '#fffdf5' }}>
                  <table style={{ ...tableStyle, fontSize: '0.75rem', color: '#451a03' }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid #fde68a', textAlign: 'left' }}>
                        <th style={cell}>Voucher / Ref #</th>
                        <th style={cell}>Type</th>
                        <th style={cell}>Date</th>
                        <th style={numCell}>Original Amount</th>
                        <th style={numCell}>TDS Deducted</th>
                        <th style={numCell}>Available</th>
                      </tr>
                    </thead>
                    <tbody>
                      {advances.map((adv, idx) => (
                        <tr key={adv.voucherId || idx} style={{ borderBottom: '1px solid #fef3c7' }}>
                          <td style={{ ...cell, fontWeight: 600 }}>{adv.voucherNumber}</td>
                          <td style={cell}>{adv.allocationType || BILL_ALLOCATION.ON_ACCOUNT}</td>
                          <td style={cell}>{formatDate(adv.date)}</td>
                          <td style={numCell}>{formatINR(adv.originalAmount)}</td>
                          <td style={{ ...numCell, color: '#7e22ce', fontWeight: 600 }}>
                            {adv.tdsDeductedOnAdvance > 0
                              ? `${formatINR(adv.tdsDeductedOnAdvance)}${adv.tdsSection ? ` (${adv.tdsSection.split('_')[0]})` : ''}`
                              : '—'}
                          </td>
                          <td style={{ ...numCell, fontWeight: 700, color: '#047857' }}>{formatINR(adv.availableAdvance)}</td>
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
    </div>
  );
}
