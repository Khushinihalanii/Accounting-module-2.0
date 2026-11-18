import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useCompany } from '../../context/CompanyContext.jsx';
import {
  createInventoryVoucher,
  getNextInventoryVoucherNumber,
} from '../../api/inventoryVouchers.js';
import { getInventoryMasters } from '../../api/inventory.js';
import { listBranches } from '../../api/branches.js';
import Modal from '../../components/common/Modal.jsx';
import {
  Plus,
  Trash2,
  AlertCircle,
  CheckCircle2,
  FileText,
  Boxes,
  ArrowRightLeft,
  Calendar,
  Layers,
  Save,
  Send,
} from 'lucide-react';

const VOUCHER_TYPES = [
  { value: 'Stock Receipt', label: 'Stock Receipt (Inward)' },
  { value: 'Stock Issue', label: 'Stock Issue (Outward)' },
  { value: 'Stock Transfer', label: 'Stock Transfer (Inter-Godown)' },
  { value: 'Stock Adjustment', label: 'Stock Adjustment' },
  { value: 'Physical Stock Verification', label: 'Physical Stock Verification' },
  { value: 'Stock Reconciliation', label: 'Stock Reconciliation' },
];

export default function InventoryVoucherModal({
  isOpen,
  onClose,
  defaultVoucherType = 'Stock Receipt',
  onSuccess,
}) {
  const { selectedCompany } = useCompany();

  const [loading, setLoading] = useState(false);
  const [fetchingMasters, setFetchingMasters] = useState(true);
  const [error, setError] = useState(null);

  // Masters
  const [stockItems, setStockItems] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [parties, setParties] = useState([]);
  const [branches, setBranches] = useState([]);

  // Form State
  const [voucherType, setVoucherType] = useState(defaultVoucherType);
  const [voucherNumber, setVoucherNumber] = useState('');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [branch, setBranch] = useState('');
  const [party, setParty] = useState('');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [referenceDate, setReferenceDate] = useState('');
  const [sourceWarehouse, setSourceWarehouse] = useState('');
  const [destinationWarehouse, setDestinationWarehouse] = useState('');
  const [commonWarehouse, setCommonWarehouse] = useState('');
  const [narration, setNarration] = useState('');
  const [autoGenerateAccounting, setAutoGenerateAccounting] = useState(false);

  // Items State
  const [items, setItems] = useState([
    {
      stockItem: '',
      itemCode: '',
      itemName: '',
      warehouse: '',
      sourceWarehouse: '',
      destinationWarehouse: '',
      systemQuantity: 0,
      countedQuantity: 0,
      varianceQuantity: 0,
      quantity: 1,
      uom: 'PCS',
      rate: 0,
      discount: 0,
      discountType: 'percent',
      taxableAmount: 0,
      gstRate: 18,
      gstAmount: 0,
      totalAmount: 0,
      narration: '',
    },
  ]);

  // Load masters & next voucher number
  useEffect(() => {
    if (!isOpen || !selectedCompany?._id) return;

    let isMounted = true;
    async function loadData() {
      try {
        setFetchingMasters(true);
        setError(null);

        const [mastersRes, branchRes, nextNumRes] = await Promise.all([
          getInventoryMasters(selectedCompany._id),
          listBranches(selectedCompany._id),
          getNextInventoryVoucherNumber(selectedCompany._id, voucherType, date),
        ]);

        if (!isMounted) return;

        const mastersData = mastersRes?.data || mastersRes || {};
        if (mastersData.items || mastersData.warehouses) {
          setStockItems(mastersData.items || []);
          setWarehouses(mastersData.warehouses || []);
          setParties(mastersData.parties || []);

          if (mastersData.warehouses?.length > 0) {
            const defWh = mastersData.warehouses.find((w) => w.isDefault) || mastersData.warehouses[0];
            setCommonWarehouse(defWh._id);
            setSourceWarehouse(defWh._id);
            if (mastersData.warehouses.length > 1) {
              setDestinationWarehouse(mastersData.warehouses[1]._id);
            }
          }
        }

        const branchList = branchRes?.data || branchRes || [];
        if (Array.isArray(branchList) && branchList.length > 0) {
          setBranches(branchList);
          const activeBranch = branchList.find((b) => b.isHeadOffice) || branchList[0];
          setBranch(activeBranch._id);
        }

        const numData = nextNumRes?.data || nextNumRes;
        if (numData?.voucherNumber) {
          setVoucherNumber(numData.voucherNumber);
        }
      } catch (err) {
        console.error('Error loading inventory masters:', err);
        if (isMounted) setError(err.message || 'Failed to load master records');
      } finally {
        if (isMounted) setFetchingMasters(false);
      }
    }

    loadData();
    return () => {
      isMounted = false;
    };
  }, [isOpen, selectedCompany, voucherType, date]);

  // When voucherType changes, fetch next number
  const handleVoucherTypeChange = async (newType) => {
    setVoucherType(newType);
    try {
      const res = await getNextInventoryVoucherNumber(selectedCompany._id, newType, date);
      const resData = res?.data || res;
      if (resData?.voucherNumber) {
        setVoucherNumber(resData.voucherNumber);
      }
    } catch (err) {
      console.warn('Could not fetch next number:', err);
    }
  };

  // Row recalculation helper
  const recalculateRow = (row, field, val) => {
    const updated = { ...row, [field]: val };

    if (field === 'stockItem') {
      const selectedItem = stockItems.find((si) => si._id === val);
      if (selectedItem) {
        updated.stockItem = selectedItem._id;
        updated.itemCode = selectedItem.code || '';
        updated.itemName = selectedItem.name || '';
        updated.uom = selectedItem.uom?.symbol || selectedItem.uom || 'PCS';
        updated.rate = selectedItem.standardSellingPrice || selectedItem.standardCostPrice || 0;
        updated.gstRate = selectedItem.gstRate || 18;
        updated.systemQuantity = selectedItem.currentStock || 0;
        updated.countedQuantity = selectedItem.currentStock || 0;
        updated.varianceQuantity = 0;
      }
    }

    const isVerificationOrRecon =
      voucherType === 'Physical Stock Verification' || voucherType === 'Stock Reconciliation';

    if (isVerificationOrRecon) {
      if (field === 'countedQuantity' || field === 'systemQuantity') {
        const sys = Number(updated.systemQuantity || 0);
        const cnt = Number(updated.countedQuantity || 0);
        updated.varianceQuantity = cnt - sys;
        updated.quantity = Math.abs(cnt - sys);
      }
    }

    const qty = Math.max(0, Number(updated.quantity || 0));
    const rate = Math.max(0, Number(updated.rate || 0));
    const gross = Math.round(qty * rate * 100) / 100;

    const discountVal = Math.max(0, Number(updated.discount || 0));
    let discountAmount = 0;
    if (updated.discountType === 'percent') {
      discountAmount = Math.round(((gross * discountVal) / 100) * 100) / 100;
    } else {
      discountAmount = Math.min(gross, discountVal);
    }

    const taxable = Math.max(0, gross - discountAmount);
    const gstRateVal = Math.max(0, Number(updated.gstRate || 0));
    const gstAmount = Math.round(((taxable * gstRateVal) / 100) * 100) / 100;
    const total = Math.round((taxable + gstAmount) * 100) / 100;

    updated.taxableAmount = taxable;
    updated.gstAmount = gstAmount;
    updated.totalAmount = total;

    return updated;
  };

  const handleRowChange = (index, field, value) => {
    setItems((prev) => {
      const copy = [...prev];
      copy[index] = recalculateRow(copy[index], field, value);
      return copy;
    });
  };

  const handleAddItem = () => {
    setItems((prev) => [
      ...prev,
      {
        stockItem: '',
        itemCode: '',
        itemName: '',
        warehouse: commonWarehouse || warehouses[0]?._id || '',
        sourceWarehouse: sourceWarehouse || warehouses[0]?._id || '',
        destinationWarehouse: destinationWarehouse || warehouses[1]?._id || '',
        systemQuantity: 0,
        countedQuantity: 0,
        varianceQuantity: 0,
        quantity: 1,
        uom: 'PCS',
        rate: 0,
        discount: 0,
        discountType: 'percent',
        taxableAmount: 0,
        gstRate: 18,
        gstAmount: 0,
        totalAmount: 0,
        narration: '',
      },
    ]);
  };

  const handleRemoveItem = (index) => {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((_, i) => i !== index));
  };

  // Grand totals
  const totals = useMemo(() => {
    let subtotal = 0;
    let taxTotal = 0;
    let grandTotal = 0;
    let totalQty = 0;

    items.forEach((item) => {
      subtotal += item.taxableAmount || 0;
      taxTotal += item.gstAmount || 0;
      grandTotal += item.totalAmount || 0;
      totalQty += Number(item.quantity || 0);
    });

    return {
      subtotal: Math.round(subtotal * 100) / 100,
      taxTotal: Math.round(taxTotal * 100) / 100,
      grandTotal: Math.round(grandTotal * 100) / 100,
      totalQty,
    };
  }, [items]);

  const handleSubmit = async (targetStatus = 'posted') => {
    try {
      setLoading(true);
      setError(null);

      // Validate
      if (!voucherNumber.trim()) {
        throw new Error('Voucher number is required');
      }
      if (!date) {
        throw new Error('Voucher date is required');
      }

      if (voucherType === 'Stock Transfer') {
        if (!sourceWarehouse) throw new Error('Source warehouse is required for stock transfer');
        if (!destinationWarehouse) throw new Error('Destination warehouse is required for stock transfer');
        if (sourceWarehouse === destinationWarehouse) {
          throw new Error('Source and destination warehouses cannot be the same for stock transfer');
        }
      }

      if (items.length === 0) {
        throw new Error('Please add at least one stock item');
      }

      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (!item.stockItem) {
          throw new Error(`Row ${i + 1}: Please select a stock item`);
        }
        if (voucherType !== 'Physical Stock Verification' && Number(item.quantity || 0) <= 0) {
          throw new Error(`Row ${i + 1}: Quantity must be greater than zero`);
        }
      }

      // Payload
      const payload = {
        voucherType,
        voucherNumber: voucherNumber.trim(),
        date,
        branch: branch || null,
        party: party || null,
        referenceNumber: referenceNumber.trim(),
        referenceDate: referenceDate || null,
        sourceWarehouse: sourceWarehouse || null,
        destinationWarehouse: destinationWarehouse || null,
        narration: narration.trim(),
        status: targetStatus,
        autoGenerateAccounting:
          autoGenerateAccounting && (voucherType === 'Stock Receipt' || voucherType === 'Stock Issue'),
        items: items.map((it) => ({
          stockItem: it.stockItem,
          itemCode: it.itemCode,
          itemName: it.itemName,
          warehouse:
            voucherType === 'Stock Transfer'
              ? destinationWarehouse || commonWarehouse
              : it.warehouse || commonWarehouse || warehouses[0]?._id,
          sourceWarehouse: voucherType === 'Stock Transfer' ? sourceWarehouse : null,
          destinationWarehouse: voucherType === 'Stock Transfer' ? destinationWarehouse : null,
          systemQuantity: Number(it.systemQuantity || 0),
          countedQuantity: Number(it.countedQuantity || 0),
          varianceQuantity: Number(it.varianceQuantity || 0),
          quantity: Number(it.quantity || 0),
          uom: it.uom || 'PCS',
          rate: Number(it.rate || 0),
          discount: Number(it.discount || 0),
          discountType: it.discountType || 'percent',
          taxableAmount: Number(it.taxableAmount || 0),
          gstRate: Number(it.gstRate || 0),
          gstAmount: Number(it.gstAmount || 0),
          totalAmount: Number(it.totalAmount || 0),
          narration: it.narration || '',
        })),
      };

      const res = await createInventoryVoucher(selectedCompany._id, payload);
      alert(
        targetStatus === 'posted'
          ? 'Inventory voucher posted successfully and stock movements updated!'
          : 'Inventory voucher saved as draft!'
      );
      if (onSuccess) onSuccess(res?.voucher || res?.data?.voucher || res?.data || res);
    } catch (err) {
      console.error('Error saving inventory voucher:', err);
      setError(err.message || 'An error occurred while saving voucher');
    } finally {
      setLoading(false);
    }
  };

  const isTransfer = voucherType === 'Stock Transfer';
  const isVerificationOrRecon =
    voucherType === 'Physical Stock Verification' || voucherType === 'Stock Reconciliation';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
          <Boxes size={20} style={{ color: '#4f46e5' }} />
          <span>New Inventory Voucher Entry</span>
        </div>
      }
      maxWidth="1100px"
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', padding: '0.5rem 0' }}>
        {error && (
          <div
            style={{
              padding: '0.75rem 1rem',
              background: '#fef2f2',
              color: '#b91c1c',
              border: '1px solid #fecaca',
              borderRadius: '6px',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              fontSize: '0.82rem',
            }}
          >
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}

        {/* Voucher Header Configuration */}
        <div
          style={{
            background: '#f8fafc',
            border: '1px solid #e2e8f0',
            borderRadius: '8px',
            padding: '1rem',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
            gap: '0.85rem',
          }}
        >
          {/* Voucher Type */}
          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: '#475569', marginBottom: '0.25rem' }}>
              Voucher Type *
            </label>
            <select
              className="form-control"
              value={voucherType}
              onChange={(e) => handleVoucherTypeChange(e.target.value)}
              style={{ fontSize: '0.82rem', fontWeight: 600 }}
              disabled={loading}
            >
              {VOUCHER_TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>

          {/* Voucher Number */}
          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: '#475569', marginBottom: '0.25rem' }}>
              Voucher Number *
            </label>
            <input
              type="text"
              className="form-control"
              value={voucherNumber}
              onChange={(e) => setVoucherNumber(e.target.value)}
              placeholder="e.g. STK-REC-0001"
              style={{ fontSize: '0.82rem', fontWeight: 600 }}
              disabled={loading}
            />
          </div>

          {/* Voucher Date */}
          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: '#475569', marginBottom: '0.25rem' }}>
              Date *
            </label>
            <input
              type="date"
              className="form-control"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              style={{ fontSize: '0.82rem' }}
              disabled={loading}
            />
          </div>

          {/* Operational Branch */}
          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: '#475569', marginBottom: '0.25rem' }}>
              Branch
            </label>
            <select
              className="form-control"
              value={branch}
              onChange={(e) => setBranch(e.target.value)}
              style={{ fontSize: '0.82rem' }}
              disabled={loading}
            >
              <option value="">Select Branch</option>
              {branches.map((b) => (
                <option key={b._id} value={b._id}>
                  {b.name} ({b.code})
                </option>
              ))}
            </select>
          </div>

          {/* Conditional Party: for Receipt/Issue */}
          {(voucherType === 'Stock Receipt' || voucherType === 'Stock Issue') && (
            <div>
              <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: '#475569', marginBottom: '0.25rem' }}>
                {voucherType === 'Stock Receipt' ? 'Supplier / Party' : 'Customer / Recipient'}
              </label>
              <select
                className="form-control"
                value={party}
                onChange={(e) => setParty(e.target.value)}
                style={{ fontSize: '0.82rem' }}
                disabled={loading}
              >
                <option value="">Select Party Ledger (Optional)</option>
                {parties.map((p) => (
                  <option key={p._id} value={p._id}>
                    {p.name} ({p.accountType || p.group?.name || 'Party'})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Reference # */}
          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: '#475569', marginBottom: '0.25rem' }}>
              Reference / Challan #
            </label>
            <input
              type="text"
              className="form-control"
              value={referenceNumber}
              onChange={(e) => setReferenceNumber(e.target.value)}
              placeholder="e.g. DC-1049, PO-882"
              style={{ fontSize: '0.82rem' }}
              disabled={loading}
            />
          </div>

          {/* Warehouses configuration */}
          {isTransfer ? (
            <>
              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: '#1d4ed8', marginBottom: '0.25rem' }}>
                  Source Godown (Outgoing) *
                </label>
                <select
                  className="form-control"
                  value={sourceWarehouse}
                  onChange={(e) => setSourceWarehouse(e.target.value)}
                  style={{ fontSize: '0.82rem', borderColor: '#bfdbfe' }}
                  disabled={loading}
                >
                  <option value="">Select Source Warehouse</option>
                  {warehouses.map((w) => (
                    <option key={w._id} value={w._id}>
                      {w.name} {w.isDefault ? '(Default)' : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: '#047857', marginBottom: '0.25rem' }}>
                  Destination Godown (Incoming) *
                </label>
                <select
                  className="form-control"
                  value={destinationWarehouse}
                  onChange={(e) => setDestinationWarehouse(e.target.value)}
                  style={{ fontSize: '0.82rem', borderColor: '#a7f3d0' }}
                  disabled={loading}
                >
                  <option value="">Select Destination Warehouse</option>
                  {warehouses.map((w) => (
                    <option key={w._id} value={w._id}>
                      {w.name} {w.isDefault ? '(Default)' : ''}
                    </option>
                  ))}
                </select>
              </div>
            </>
          ) : (
            <div>
              <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: '#475569', marginBottom: '0.25rem' }}>
                Default Godown / Warehouse *
              </label>
              <select
                className="form-control"
                value={commonWarehouse}
                onChange={(e) => {
                  setCommonWarehouse(e.target.value);
                  setItems((prev) => prev.map((row) => ({ ...row, warehouse: e.target.value })));
                }}
                style={{ fontSize: '0.82rem' }}
                disabled={loading}
              >
                {warehouses.map((w) => (
                  <option key={w._id} value={w._id}>
                    {w.name} {w.isDefault ? '(Default)' : ''}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Stock Items Table */}
        <div style={{ border: '1px solid #e2e8f0', borderRadius: '8px', overflow: 'hidden' }}>
          <div
            style={{
              padding: '0.65rem 1rem',
              background: '#f1f5f9',
              borderBottom: '1px solid #e2e8f0',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <div style={{ fontWeight: 600, fontSize: '0.85rem', color: '#1e293b' }}>
              Stock Items ({items.length})
            </div>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleAddItem}
              style={{ fontSize: '0.78rem', padding: '0.3rem 0.65rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}
              disabled={loading}
            >
              <Plus size={14} />
              <span>Add Stock Item</span>
            </button>
          </div>

          <div style={{ overflowX: 'auto', maxHeight: '340px' }}>
            <table className="table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
              <thead>
                <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left', color: '#475569' }}>
                  <th style={{ width: '40px', padding: '0.6rem 0.65rem' }}>#</th>
                  <th style={{ minWidth: '220px', padding: '0.6rem 0.65rem' }}>Stock Item *</th>
                  {!isTransfer && (
                    <th style={{ minWidth: '130px', padding: '0.6rem 0.65rem' }}>Warehouse</th>
                  )}
                  {isVerificationOrRecon && (
                    <>
                      <th style={{ width: '90px', padding: '0.6rem 0.65rem' }}>Sys Qty</th>
                      <th style={{ width: '90px', padding: '0.6rem 0.65rem' }}>Counted *</th>
                      <th style={{ width: '90px', padding: '0.6rem 0.65rem' }}>Variance</th>
                    </>
                  )}
                  <th style={{ width: '90px', padding: '0.6rem 0.65rem' }}>
                    {isVerificationOrRecon ? 'Adj Qty' : 'Qty *'}
                  </th>
                  <th style={{ width: '70px', padding: '0.6rem 0.65rem' }}>UOM</th>
                  <th style={{ width: '95px', padding: '0.6rem 0.65rem' }}>Rate (₹)</th>
                  <th style={{ width: '90px', padding: '0.6rem 0.65rem' }}>Disc (%)</th>
                  <th style={{ width: '85px', padding: '0.6rem 0.65rem' }}>GST (%)</th>
                  <th style={{ width: '110px', padding: '0.6rem 0.65rem', textAlign: 'right' }}>Total (₹)</th>
                  <th style={{ width: '40px', padding: '0.6rem 0.65rem', textAlign: 'center' }}></th>
                </tr>
              </thead>
              <tbody>
                {items.map((row, idx) => {
                  return (
                    <tr key={idx} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: '0.5rem 0.65rem', color: '#94a3b8', fontWeight: 600 }}>
                        {idx + 1}
                      </td>

                      {/* Stock Item */}
                      <td style={{ padding: '0.5rem 0.65rem' }}>
                        <select
                          className="form-control"
                          value={row.stockItem}
                          onChange={(e) => handleRowChange(idx, 'stockItem', e.target.value)}
                          style={{ fontSize: '0.8rem', padding: '0.3rem 0.5rem' }}
                          disabled={loading}
                        >
                          <option value="">Select Stock Item</option>
                          {stockItems.map((si) => (
                            <option key={si._id} value={si._id}>
                              {si.name} ({si.code}) — Avail: {si.currentStock ?? 0} {si.uom?.symbol || ''}
                            </option>
                          ))}
                        </select>
                      </td>

                      {/* Warehouse (if not transfer) */}
                      {!isTransfer && (
                        <td style={{ padding: '0.5rem 0.65rem' }}>
                          <select
                            className="form-control"
                            value={row.warehouse || commonWarehouse}
                            onChange={(e) => handleRowChange(idx, 'warehouse', e.target.value)}
                            style={{ fontSize: '0.8rem', padding: '0.3rem 0.5rem' }}
                            disabled={loading}
                          >
                            {warehouses.map((w) => (
                              <option key={w._id} value={w._id}>
                                {w.name}
                              </option>
                            ))}
                          </select>
                        </td>
                      )}

                      {/* Verification / Recon columns */}
                      {isVerificationOrRecon && (
                        <>
                          <td style={{ padding: '0.5rem 0.65rem', color: '#475569' }}>
                            <input
                              type="number"
                              className="form-control"
                              value={row.systemQuantity}
                              readOnly
                              style={{ fontSize: '0.8rem', background: '#f8fafc', padding: '0.3rem 0.4rem' }}
                            />
                          </td>
                          <td style={{ padding: '0.5rem 0.65rem' }}>
                            <input
                              type="number"
                              className="form-control"
                              value={row.countedQuantity}
                              onChange={(e) => handleRowChange(idx, 'countedQuantity', e.target.value)}
                              style={{ fontSize: '0.8rem', padding: '0.3rem 0.4rem', borderColor: '#4f46e5' }}
                              disabled={loading}
                            />
                          </td>
                          <td style={{ padding: '0.5rem 0.65rem' }}>
                            <span
                              style={{
                                fontWeight: 700,
                                color: row.varianceQuantity >= 0 ? '#047857' : '#dc2626',
                              }}
                            >
                              {row.varianceQuantity > 0 ? `+${row.varianceQuantity}` : row.varianceQuantity}
                            </span>
                          </td>
                        </>
                      )}

                      {/* Quantity */}
                      <td style={{ padding: '0.5rem 0.65rem' }}>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          className="form-control"
                          value={row.quantity}
                          onChange={(e) => handleRowChange(idx, 'quantity', e.target.value)}
                          style={{ fontSize: '0.8rem', padding: '0.3rem 0.4rem' }}
                          disabled={loading || isVerificationOrRecon}
                        />
                      </td>

                      {/* UOM */}
                      <td style={{ padding: '0.5rem 0.65rem', color: '#64748b' }}>
                        <span style={{ fontSize: '0.78rem', fontWeight: 600 }}>{row.uom || 'PCS'}</span>
                      </td>

                      {/* Rate */}
                      <td style={{ padding: '0.5rem 0.65rem' }}>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          className="form-control"
                          value={row.rate}
                          onChange={(e) => handleRowChange(idx, 'rate', e.target.value)}
                          style={{ fontSize: '0.8rem', padding: '0.3rem 0.4rem' }}
                          disabled={loading}
                        />
                      </td>

                      {/* Discount % */}
                      <td style={{ padding: '0.5rem 0.65rem' }}>
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="any"
                          className="form-control"
                          value={row.discount}
                          onChange={(e) => handleRowChange(idx, 'discount', e.target.value)}
                          style={{ fontSize: '0.8rem', padding: '0.3rem 0.4rem' }}
                          disabled={loading}
                        />
                      </td>

                      {/* GST % */}
                      <td style={{ padding: '0.5rem 0.65rem' }}>
                        <select
                          className="form-control"
                          value={row.gstRate}
                          onChange={(e) => handleRowChange(idx, 'gstRate', e.target.value)}
                          style={{ fontSize: '0.8rem', padding: '0.3rem 0.4rem' }}
                          disabled={loading}
                        >
                          <option value={0}>0%</option>
                          <option value={5}>5%</option>
                          <option value={12}>12%</option>
                          <option value={18}>18%</option>
                          <option value={28}>28%</option>
                        </select>
                      </td>

                      {/* Total */}
                      <td style={{ padding: '0.5rem 0.65rem', textAlign: 'right', fontWeight: 600, color: '#1e293b' }}>
                        ₹{(row.totalAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>

                      {/* Delete */}
                      <td style={{ padding: '0.5rem 0.65rem', textAlign: 'center' }}>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => handleRemoveItem(idx)}
                          disabled={loading || items.length <= 1}
                          style={{ padding: '0.25rem', border: 'none', background: 'transparent', color: '#94a3b8' }}
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Narration & Hybrid Integration Checkbox */}
        <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 0.8fr', gap: '1rem', alignItems: 'flex-start' }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: '#475569', marginBottom: '0.25rem' }}>
              Narration / Notes
            </label>
            <textarea
              className="form-control"
              rows={3}
              value={narration}
              onChange={(e) => setNarration(e.target.value)}
              placeholder="Enter remarks or delivery details for this inventory voucher..."
              style={{ fontSize: '0.82rem' }}
              disabled={loading}
            />

            {(voucherType === 'Stock Receipt' || voucherType === 'Stock Issue') && (
              <div
                style={{
                  marginTop: '0.75rem',
                  padding: '0.65rem 0.85rem',
                  background: '#f5f3ff',
                  border: '1px solid #ddd6fe',
                  borderRadius: '6px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                }}
              >
                <input
                  type="checkbox"
                  id="autoAccountingCheckbox"
                  checked={autoGenerateAccounting}
                  onChange={(e) => setAutoGenerateAccounting(e.target.checked)}
                  disabled={loading}
                />
                <label
                  htmlFor="autoAccountingCheckbox"
                  style={{ fontSize: '0.8rem', fontWeight: 600, color: '#6d28d9', cursor: 'pointer' }}
                >
                  Hybrid Auto-Link: Generate corresponding{' '}
                  {voucherType === 'Stock Receipt' ? 'Accounting Purchase Voucher' : 'Accounting Sales Voucher'} automatically
                </label>
              </div>
            )}
          </div>

          {/* Valuation Summary Card */}
          <div
            style={{
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: '8px',
              padding: '0.85rem 1.1rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.45rem',
              fontSize: '0.82rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', color: '#64748b' }}>
              <span>Total Quantity:</span>
              <span style={{ fontWeight: 600, color: '#1e293b' }}>{totals.totalQty}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', color: '#64748b' }}>
              <span>Taxable Value:</span>
              <span style={{ fontWeight: 600, color: '#1e293b' }}>
                ₹{totals.subtotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', color: '#64748b' }}>
              <span>GST Total:</span>
              <span style={{ fontWeight: 600, color: '#1e293b' }}>
                ₹{totals.taxTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            </div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                borderTop: '1px solid #cbd5e1',
                paddingTop: '0.45rem',
                marginTop: '0.2rem',
                fontSize: '0.95rem',
                fontWeight: 700,
                color: '#4f46e5',
              }}
            >
              <span>Grand Total:</span>
              <span>₹{totals.grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
            </div>
          </div>
        </div>

        {/* Modal Actions */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'flex-end',
            gap: '0.65rem',
            borderTop: '1px solid #e2e8f0',
            paddingTop: '0.85rem',
            marginTop: '0.5rem',
          }}
        >
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onClose}
            disabled={loading}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => handleSubmit('draft')}
            disabled={loading || fetchingMasters}
            style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}
          >
            <Save size={15} />
            <span>Save as Draft</span>
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => handleSubmit('posted')}
            disabled={loading || fetchingMasters}
            style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}
          >
            <Send size={15} />
            <span>{loading ? 'Posting...' : 'Post Inventory Voucher'}</span>
          </button>
        </div>
      </div>
    </Modal>
  );
}
