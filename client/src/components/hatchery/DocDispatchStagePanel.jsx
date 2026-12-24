import React, { useState, useEffect, useMemo } from 'react';
import { Truck, CheckCircle2, Save, Info, MapPin } from 'lucide-react';
import { hatcheryApi } from '../../api/hatchery.js';
import { ErrorBanner } from '../common/Feedback.jsx';

function getTodayKey() {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
}

function formatInt(v) {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return '—';
  return Number(v).toLocaleString('en-IN');
}

function makeClientRequestId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `dd-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

const DISPATCH_TYPE_LABELS = {
  village_cooperative_indent: 'Village / Cooperative Indent',
  direct_commercial_sale: 'Direct Commercial Sale',
};

const DISPATCH_STATUS_LABELS = {
  dispatched: 'Dispatched',
  in_transit: 'In Transit',
  delivered: 'Delivered',
};

export default function DocDispatchStagePanel({
  companyId,
  branchId,
  batch,
  vaccinationPackings = [],
  docDispatches = [],
  lookups = {},
  employees = [],
  permissions,
  onChanged,
  notify,
}) {
  const { canCreate, canUpdate } = permissions;
  const savedPacking = vaccinationPackings[0] || null;
  const totalPacked = Number(savedPacking?.totalChicksPacked || 0);
  const totalDispatched = useMemo(
    () => docDispatches.reduce((sum, d) => sum + Number(d.dispatchQuantity || 0), 0),
    [docDispatches]
  );
  const remainingPacked = Math.max(0, totalPacked - totalDispatched);

  const branchEmployees = useMemo(
    () => employees.filter((e) => !e.branchId || !branchId || String(e.branchId) === String(branchId)),
    [employees, branchId]
  );
  const branchCustomers = useMemo(
    () =>
      (lookups?.customers || []).filter(
        (c) => !c.branchId || !branchId || String(c.branchId) === String(branchId)
      ),
    [lookups, branchId]
  );
  const branchCustomerVendors = useMemo(
    () =>
      (lookups?.customerVendors || []).filter(
        (v) => !v.branchId || !branchId || String(v.branchId) === String(branchId)
      ),
    [lookups, branchId]
  );
  const branchTransporters = useMemo(
    () =>
      (lookups?.transporters || []).filter(
        (t) => !t.branchId || !branchId || String(t.branchId) === String(branchId)
      ),
    [lookups, branchId]
  );
  const fpos = useMemo(() => lookups?.fpos || [], [lookups]);
  const villages = useMemo(() => lookups?.villages || [], [lookups]);

  const [previewCode, setPreviewCode] = useState('');
  const [clientRequestId, setClientRequestId] = useState(() => makeClientRequestId());
  const [form, setForm] = useState({
    dispatchDate: getTodayKey(),
    dispatchTime: '14:00',
    dispatchType: 'village_cooperative_indent',
    customer: '',
    vendor: '',
    fpo: '',
    village: '',
    receiverName: '',
    receiverContact: '',
    destinationLocation: '',
    dispatchQuantity: remainingPacked > 0 ? String(remainingPacked) : '',
    boxesDispatched: '',
    transporter: '',
    vehicleNumber: '',
    driverName: '',
    driverContact: '',
    deliveryChallanNumber: '',
    dispatchedByEmployee: '',
    dispatchStatus: 'dispatched',
    remarks: '',
  });
  const [saving, setSaving] = useState(false);
  const [updatingId, setUpdatingId] = useState('');
  const [formError, setFormError] = useState('');

  useEffect(() => {
    setFormError('');
    setForm((p) => ({
      ...p,
      dispatchQuantity: remainingPacked > 0 ? String(remainingPacked) : '',
      boxesDispatched:
        remainingPacked > 0 && Number(savedPacking?.chicksPerBox || 0) > 0
          ? String(Math.floor(remainingPacked / Number(savedPacking.chicksPerBox)))
          : '',
    }));
  }, [batch._id, remainingPacked, savedPacking?.chicksPerBox]);

  useEffect(() => {
    if (!companyId || !branchId || remainingPacked <= 0 || !canCreate) {
      setPreviewCode('');
      return;
    }
    hatcheryApi.docDispatches
      .getNextCode(companyId, { branchId })
      .then((res) => setPreviewCode(res?.code || ''))
      .catch(() => setPreviewCode(''));
  }, [companyId, branchId, remainingPacked, docDispatches.length, canCreate]);

  const qtyNum = Number(form.dispatchQuantity || 0);
  const projectedRemaining =
    Number.isFinite(qtyNum) && qtyNum >= 0 ? Math.max(0, remainingPacked - qtyNum) : remainingPacked;
  const qtyInvalid =
    form.dispatchQuantity !== '' &&
    (!Number.isInteger(qtyNum) || qtyNum < 1 || qtyNum > remainingPacked);

  const handleSave = async (e) => {
    e.preventDefault();
    if (!companyId || saving) return;
    setFormError('');

    if (!Number.isInteger(qtyNum) || qtyNum < 1) {
      return setFormError('Dispatch quantity must be a positive whole integer.');
    }
    if (qtyNum > remainingPacked) {
      return setFormError(
        `Dispatch quantity (${qtyNum}) cannot exceed remaining packed chicks (${remainingPacked}).`
      );
    }
    if (!form.receiverName.trim() && !form.customer && !form.vendor && !form.fpo && !form.village) {
      return setFormError('Select or enter a Customer / Cooperative / Receiver.');
    }

    setSaving(true);
    try {
      const res = await hatcheryApi.docDispatches.create(companyId, {
        branchId,
        batch: batch._id,
        clientRequestId,
        dispatchDate: form.dispatchDate,
        dispatchTime: form.dispatchTime,
        dispatchType: form.dispatchType,
        customer: form.customer || null,
        vendor: form.vendor || null,
        fpo: form.fpo || null,
        village: form.village || null,
        receiverName: form.receiverName.trim(),
        receiverContact: form.receiverContact.trim(),
        destinationLocation: form.destinationLocation.trim(),
        dispatchQuantity: qtyNum,
        boxesDispatched: form.boxesDispatched !== '' ? Number(form.boxesDispatched) : null,
        transporter: form.transporter || null,
        vehicleNumber: form.vehicleNumber.trim(),
        driverName: form.driverName.trim(),
        driverContact: form.driverContact.trim(),
        deliveryChallanNumber: form.deliveryChallanNumber.trim(),
        dispatchedByEmployee: form.dispatchedByEmployee || null,
        dispatchStatus: form.dispatchStatus,
        remarks: form.remarks.trim(),
      });
      notify.success(
        `DOC Dispatch ${res?.docDispatch?.dispatchNumber || ''} saved (${formatInt(qtyNum)} chicks).`
      );
      setClientRequestId(makeClientRequestId());
      setForm((p) => ({
        ...p,
        customer: '',
        vendor: '',
        fpo: '',
        village: '',
        receiverName: '',
        receiverContact: '',
        destinationLocation: '',
        dispatchQuantity: '',
        boxesDispatched: '',
        deliveryChallanNumber: '',
        remarks: '',
      }));
      await onChanged(batch._id);
    } catch (err) {
      setFormError(err?.message || 'Failed to record DOC dispatch.');
    } finally {
      setSaving(false);
    }
  };

  const handleMarkDelivered = async (dispatchRow) => {
    if (!companyId || updatingId) return;
    setUpdatingId(dispatchRow._id);
    try {
      await hatcheryApi.docDispatches.update(companyId, dispatchRow._id, {
        branchId,
        dispatchStatus: 'delivered',
      });
      notify.success(`Marked dispatch ${dispatchRow.dispatchNumber} as Delivered.`);
      await onChanged(batch._id);
    } catch (err) {
      notify.error(err?.message || 'Failed to update dispatch status.');
    } finally {
      setUpdatingId('');
    }
  };

  const canDispatchMore =
    ['Vaccination & Packing Completed', 'Partially Dispatched'].includes(batch.lifecycleStatus) &&
    remainingPacked > 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
      <div>
        <strong style={{ fontSize: '0.95rem', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
          <Truck size={16} /><span>DOC Stock & Dispatch</span>
        </strong>
        <div style={{ fontSize: '0.8rem', color: '#64748b', marginTop: '0.15rem' }}>
          Batch {batch.batchNumber} • Packing Ref {savedPacking?.recordNumber || '—'} • Multiple partial dispatches supported up to packed DOC total
        </div>
      </div>

      {/* Quantity Reconciliation Summary */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(155px, 1fr))', gap: '0.65rem' }}>
        <div style={{ padding: '0.65rem', borderRadius: '6px', background: '#eff6ff', border: '1px solid #bfdbfe' }}>
          <div style={{ fontSize: '0.72rem', color: '#1d4ed8' }}>Total Packed (Step 8)</div>
          <div style={{ fontWeight: 700, color: '#1d4ed8' }}>{formatInt(totalPacked)} DOCs</div>
        </div>
        <div style={{ padding: '0.65rem', borderRadius: '6px', background: '#f8fafc', border: '1px solid #e2e8f0' }}>
          <div style={{ fontSize: '0.72rem', color: '#64748b' }}>Dispatched So Far</div>
          <div style={{ fontWeight: 700, color: '#0f172a' }}>{formatInt(totalDispatched)} DOCs</div>
        </div>
        <div style={{ padding: '0.65rem', borderRadius: '6px', background: remainingPacked > 0 ? '#fffbeb' : '#ecfdf5', border: `1px solid ${remainingPacked > 0 ? '#fde68a' : '#a7f3d0'}` }}>
          <div style={{ fontSize: '0.72rem', color: remainingPacked > 0 ? '#92400e' : '#047857' }}>Remaining Available</div>
          <div style={{ fontWeight: 700, color: remainingPacked > 0 ? '#b45309' : '#047857' }}>{formatInt(remainingPacked)} DOCs</div>
        </div>
        <div style={{ padding: '0.65rem', borderRadius: '6px', background: '#f8fafc', border: '1px solid #e2e8f0' }}>
          <div style={{ fontSize: '0.72rem', color: '#64748b' }}>Dispatch Entries</div>
          <div style={{ fontWeight: 700 }}>{docDispatches.length}</div>
        </div>
      </div>

      {/* Pending Downstream Integrations Banner */}
      <div style={{ padding: '0.6rem 0.85rem', borderRadius: '6px', background: '#f8fafc', border: '1px solid #e2e8f0', fontSize: '0.79rem', color: '#475569', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
        <Info size={15} color="#2563eb" style={{ flexShrink: 0 }} />
        <span>
          <strong>Pending ERP Integrations:</strong> GST Sales Invoice, E-Way Bill, Inventory Stock Posting, and Accounting Journal posting remain pending future integration and are intentionally not auto-generated from DOC Dispatch.
        </span>
      </div>

      {/* Dispatch History */}
      {docDispatches.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
          <strong style={{ fontSize: '0.86rem' }}>Dispatch History for {batch.batchNumber}</strong>
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table" style={{ width: '100%' }}>
              <thead>
                <tr>
                  <th>Dispatch #</th>
                  <th>Date / Time</th>
                  <th>Type</th>
                  <th>Receiver / Customer / Cooperative</th>
                  <th>Destination</th>
                  <th>Vehicle / Challan</th>
                  <th style={{ textAlign: 'right' }}>Dispatched</th>
                  <th style={{ textAlign: 'right' }}>Remaining</th>
                  <th>Status</th>
                  {canUpdate && <th>Action</th>}
                </tr>
              </thead>
              <tbody>
                {docDispatches.map((d) => (
                  <tr key={d._id}>
                    <td style={{ fontFamily: 'monospace', fontWeight: 700 }}>{d.dispatchNumber}</td>
                    <td>{d.dispatchDateKey} {d.dispatchTime}</td>
                    <td>{DISPATCH_TYPE_LABELS[d.dispatchType] || d.dispatchType}</td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{d.receiverName}</div>
                      {d.receiverContact && <div style={{ fontSize: '0.74rem', color: '#64748b' }}>{d.receiverContact}</div>}
                    </td>
                    <td>{d.destinationLocation || '—'}</td>
                    <td>
                      <div>{d.vehicleNumber || '—'}</div>
                      {d.deliveryChallanNumber && <div style={{ fontSize: '0.74rem', color: '#64748b' }}>DC: {d.deliveryChallanNumber}</div>}
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: 700, color: '#047857' }}>{formatInt(d.dispatchQuantity)}</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(d.remainingPackedAfterDispatch)}</td>
                    <td>
                      <span style={{
                        padding: '0.12rem 0.5rem',
                        borderRadius: '999px',
                        fontSize: '0.73rem',
                        fontWeight: 600,
                        background: d.dispatchStatus === 'delivered' ? '#ecfdf5' : '#eff6ff',
                        color: d.dispatchStatus === 'delivered' ? '#047857' : '#1d4ed8',
                        border: `1px solid ${d.dispatchStatus === 'delivered' ? '#a7f3d0' : '#bfdbfe'}`,
                      }}>
                        {DISPATCH_STATUS_LABELS[d.dispatchStatus] || d.dispatchStatus}
                      </span>
                    </td>
                    {canUpdate && (
                      <td>
                        {d.dispatchStatus !== 'delivered' ? (
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ padding: '0.2rem 0.55rem', fontSize: '0.74rem' }}
                            disabled={updatingId === d._id}
                            onClick={() => handleMarkDelivered(d)}
                          >
                            {updatingId === d._id ? 'Updating...' : 'Mark Delivered'}
                          </button>
                        ) : (
                          <span style={{ fontSize: '0.74rem', color: '#047857', display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}>
                            <CheckCircle2 size={13} /> Done
                          </span>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Fully Dispatched Banner */}
      {remainingPacked === 0 && docDispatches.length > 0 && (
        <div style={{ padding: '0.75rem 0.9rem', borderRadius: '8px', background: '#ecfdf5', border: '1px solid #a7f3d0', color: '#047857', fontSize: '0.84rem', display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600 }}>
          <CheckCircle2 size={16} />
          <span>All {formatInt(totalPacked)} packed day-old chicks for batch {batch.batchNumber} have been dispatched.</span>
        </div>
      )}

      {/* New Dispatch Entry Form */}
      {canDispatchMore && canCreate && (
        <form onSubmit={handleSave} style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '0.9rem', display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
            <strong style={{ fontSize: '0.86rem' }}>
              New DOC Dispatch ({formatInt(remainingPacked)} chicks available to dispatch)
            </strong>
            {previewCode && (
              <span style={{ fontSize: '0.78rem', fontFamily: 'monospace', fontWeight: 700, color: '#1d4ed8' }}>
                Next Dispatch #: {previewCode}
              </span>
            )}
          </div>

          {formError && <ErrorBanner message={formError} />}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.75rem' }}>
            <div className="form-group">
              <label className="form-label">Dispatch Number</label>
              <input type="text" className="form-control" value={previewCode || 'Auto-generated'} disabled style={{ fontFamily: 'monospace', fontWeight: 600 }} />
            </div>
            <div className="form-group">
              <label className="form-label">Dispatch Date *</label>
              <input type="date" className="form-control" value={form.dispatchDate} onChange={(e) => setForm((p) => ({ ...p, dispatchDate: e.target.value }))} required />
            </div>
            <div className="form-group">
              <label className="form-label">Dispatch Time *</label>
              <input type="time" className="form-control" value={form.dispatchTime} onChange={(e) => setForm((p) => ({ ...p, dispatchTime: e.target.value }))} required />
            </div>
            <div className="form-group">
              <label className="form-label">Dispatch Type *</label>
              <select className="form-control" value={form.dispatchType} onChange={(e) => setForm((p) => ({ ...p, dispatchType: e.target.value }))} required>
                <option value="village_cooperative_indent">Village / Cooperative Indent</option>
                <option value="direct_commercial_sale">Direct Commercial Sale</option>
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Dispatch Status</label>
              <select className="form-control" value={form.dispatchStatus} onChange={(e) => setForm((p) => ({ ...p, dispatchStatus: e.target.value }))}>
                <option value="dispatched">Dispatched</option>
                <option value="in_transit">In Transit</option>
                <option value="delivered">Delivered</option>
              </select>
            </div>
          </div>

          <strong style={{ fontSize: '0.84rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
            <MapPin size={14} /><span>Customer / Cooperative / Village Receiver Details</span>
          </strong>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '0.75rem' }}>
            {form.dispatchType === 'village_cooperative_indent' ? (
              <>
                <div className="form-group">
                  <label className="form-label">Cooperative / FPO (ERP Lookup)</label>
                  <select
                    className="form-control"
                    value={form.fpo}
                    onChange={(e) => {
                      const fId = e.target.value;
                      const fDoc = fpos.find((f) => String(f._id) === String(fId));
                      setForm((p) => ({
                        ...p,
                        fpo: fId,
                        receiverName: fDoc ? fDoc.fpoName : p.receiverName,
                        receiverContact: fDoc?.mobile || p.receiverContact,
                        destinationLocation: fDoc?.officeAddress || p.destinationLocation,
                      }));
                    }}
                  >
                    <option value="">Select Cooperative / FPO...</option>
                    {fpos.map((f) => <option key={f._id} value={f._id}>{f.fpoName} ({f.fpoCode})</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Village (ERP Village Master)</label>
                  <select
                    className="form-control"
                    value={form.village}
                    onChange={(e) => {
                      const vId = e.target.value;
                      const vDoc = villages.find((v) => String(v._id) === String(vId));
                      const loc = vDoc
                        ? [vDoc.villageName, vDoc.blockName, vDoc.district, vDoc.stateName].filter(Boolean).join(', ')
                        : '';
                      setForm((p) => ({
                        ...p,
                        village: vId,
                        receiverName: p.receiverName || vDoc?.villageName || '',
                        destinationLocation: loc || p.destinationLocation,
                      }));
                    }}
                  >
                    <option value="">Select Village...</option>
                    {villages.map((v) => (
                      <option key={v._id} value={v._id}>
                        {v.villageName} ({v.villageCode}) — {v.district}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            ) : (
              <>
                <div className="form-group">
                  <label className="form-label">Buyer / Customer (ERP Customer Master)</label>
                  <select
                    className="form-control"
                    value={form.customer}
                    onChange={(e) => {
                      const cId = e.target.value;
                      const cDoc = branchCustomers.find((c) => String(c._id) === String(cId));
                      const loc = cDoc ? [cDoc.city, cDoc.district, cDoc.state].filter(Boolean).join(', ') : '';
                      setForm((p) => ({
                        ...p,
                        customer: cId,
                        vendor: '',
                        receiverName: cDoc ? cDoc.customerName : p.receiverName,
                        receiverContact: cDoc?.mobile || p.receiverContact,
                        destinationLocation: loc || p.destinationLocation,
                      }));
                    }}
                  >
                    <option value="">Select Customer...</option>
                    {branchCustomers.map((c) => (
                      <option key={c._id} value={c._id}>
                        {c.customerName} ({c.customerCode})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Or Party Master (Customer Role)</label>
                  <select
                    className="form-control"
                    value={form.vendor}
                    onChange={(e) => {
                      const vId = e.target.value;
                      const vDoc = branchCustomerVendors.find((v) => String(v._id) === String(vId));
                      const loc = vDoc ? [vDoc.city, vDoc.state].filter(Boolean).join(', ') : '';
                      setForm((p) => ({
                        ...p,
                        vendor: vId,
                        customer: '',
                        receiverName: vDoc ? vDoc.vendorName : p.receiverName,
                        receiverContact: vDoc?.mobile || p.receiverContact,
                        destinationLocation: loc || p.destinationLocation,
                      }));
                    }}
                  >
                    <option value="">Select Party...</option>
                    {branchCustomerVendors.map((v) => (
                      <option key={v._id} value={v._id}>
                        {v.vendorName} ({v.vendorCode})
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}

            <div className="form-group">
              <label className="form-label">Receiver / Customer Name *</label>
              <input type="text" className="form-control" value={form.receiverName} onChange={(e) => setForm((p) => ({ ...p, receiverName: e.target.value }))} placeholder="Auto-filled or enter receiver name" required />
            </div>
            <div className="form-group">
              <label className="form-label">Receiver Contact</label>
              <input type="text" className="form-control" value={form.receiverContact} onChange={(e) => setForm((p) => ({ ...p, receiverContact: e.target.value }))} placeholder="Mobile / phone" />
            </div>
            <div className="form-group">
              <label className="form-label">Destination / Delivery Location</label>
              <input type="text" className="form-control" value={form.destinationLocation} onChange={(e) => setForm((p) => ({ ...p, destinationLocation: e.target.value }))} placeholder="Village, block, or buyer address" />
            </div>
          </div>

          <strong style={{ fontSize: '0.84rem' }}>Dispatch Quantity & Logistics</strong>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))', gap: '0.75rem' }}>
            <div className="form-group">
              <label className="form-label">Available Packed (Step 8)</label>
              <input type="text" className="form-control" value={formatInt(remainingPacked)} disabled style={{ fontWeight: 700 }} />
            </div>
            <div className="form-group">
              <label className="form-label">Dispatch Quantity *</label>
              <input type="number" min={1} max={remainingPacked} step={1} className="form-control" value={form.dispatchQuantity} onChange={(e) => setForm((p) => ({ ...p, dispatchQuantity: e.target.value }))} required />
            </div>
            <div className="form-group">
              <label className="form-label">Remaining After Dispatch</label>
              <input
                type="text"
                className="form-control"
                value={formatInt(projectedRemaining)}
                disabled
                style={{
                  fontWeight: 700,
                  color: qtyInvalid ? '#b91c1c' : '#047857',
                  background: qtyInvalid ? '#fef2f2' : '#ecfdf5',
                }}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Boxes Dispatched</label>
              <input type="number" min={0} step={1} className="form-control" value={form.boxesDispatched} onChange={(e) => setForm((p) => ({ ...p, boxesDispatched: e.target.value }))} placeholder="Optional" />
            </div>
            <div className="form-group">
              <label className="form-label">Delivery Challan Number</label>
              <input type="text" className="form-control" value={form.deliveryChallanNumber} onChange={(e) => setForm((p) => ({ ...p, deliveryChallanNumber: e.target.value }))} placeholder="e.g., DC-2026-001" />
            </div>
            <div className="form-group">
              <label className="form-label">Transporter (ERP Lookup)</label>
              <select
                className="form-control"
                value={form.transporter}
                onChange={(e) => {
                  const tId = e.target.value;
                  const tDoc = branchTransporters.find((t) => String(t._id) === String(tId));
                  setForm((p) => ({
                    ...p,
                    transporter: tId,
                    vehicleNumber: p.vehicleNumber || tDoc?.defaultVehicleNumber || '',
                  }));
                }}
              >
                <option value="">Select Transporter (Optional)...</option>
                {branchTransporters.map((t) => (
                  <option key={t._id} value={t._id}>
                    {t.transporterName} ({t.transporterCode})
                  </option>
                ))}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Vehicle Number</label>
              <input type="text" className="form-control" value={form.vehicleNumber} onChange={(e) => setForm((p) => ({ ...p, vehicleNumber: e.target.value }))} placeholder="e.g., MP18G1234" />
            </div>
            <div className="form-group">
              <label className="form-label">Driver Name</label>
              <input type="text" className="form-control" value={form.driverName} onChange={(e) => setForm((p) => ({ ...p, driverName: e.target.value }))} />
            </div>
            <div className="form-group">
              <label className="form-label">Driver Contact</label>
              <input type="text" className="form-control" value={form.driverContact} onChange={(e) => setForm((p) => ({ ...p, driverContact: e.target.value }))} />
            </div>
            <div className="form-group">
              <label className="form-label">Dispatched By (Optional)</label>
              <select className="form-control" value={form.dispatchedByEmployee} onChange={(e) => setForm((p) => ({ ...p, dispatchedByEmployee: e.target.value }))}>
                <option value="">Select Employee...</option>
                {branchEmployees.map((emp) => (
                  <option key={emp._id} value={emp._id}>
                    {emp.fullName} ({emp.employeeCode})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Remarks</label>
            <input type="text" className="form-control" value={form.remarks} onChange={(e) => setForm((p) => ({ ...p, remarks: e.target.value }))} placeholder="Indent reference, cold-chain notes, delivery instructions" />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button type="submit" className="btn btn-primary" disabled={saving || qtyInvalid}>
              <Save size={15} /> <span>{saving ? 'Recording Dispatch...' : 'Record DOC Dispatch'}</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
