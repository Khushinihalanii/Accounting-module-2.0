import React, { useState, useEffect } from 'react';
import Modal from '../../components/common/Modal.jsx';
import AutoCodeField from '../../components/common/AutoCodeField.jsx';
import { operationalBatchesApi } from '../../api/operationalBatches.js';
import { branchesApi } from '../../api/branches.js';
import { useBranch } from '../../context/BranchContext.jsx';
import { useSyncNotification } from '../../context/NotificationContext.jsx';
import { AlertCircle, Save, Plus, Layers } from 'lucide-react';
import StepperForm, { FormReview, FormStep, StepperActions } from '../../components/common/StepperForm.jsx';

const BATCH_STEPS = [
  { id: 'batch', title: 'Batch Details', subtitle: 'Code, unit and name' },
  { id: 'schedule', title: 'Dates & Quantity', subtitle: 'Period, birds, status' },
  { id: 'review', title: 'Review & Save', subtitle: 'Check and save' },
];

const BATCH_TYPES = [
  'Breeder Flock',
  'Hatchery Batch',
  'Broiler Batch',
  'Layer Flock',
  'Feed Production Batch',
  'Other',
];

export default function OperationalBatchFormModal({
  isOpen,
  onClose,
  companyId,
  batch = null,
  onSuccess,
}) {
  const isEditing = Boolean(batch?._id);
  const { selectedBranch } = useBranch();

  const [code, setCode] = useState('');
  const [loadingCode, setLoadingCode] = useState(false);
  const [branch, setBranch] = useState('');
  const [name, setName] = useState('');
  const [batchType, setBatchType] = useState('Broiler Batch');
  const [startDate, setStartDate] = useState('');
  const [expectedEndDate, setExpectedEndDate] = useState('');
  const [openingQuantity, setOpeningQuantity] = useState('0');
  const [status, setStatus] = useState('active');
  const [remarks, setRemarks] = useState('');

  const [branches, setBranches] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useSyncNotification(error, 'error', 'Operational Batch Validation');

  useEffect(() => {
    if (!isOpen || !companyId) return;
    branchesApi
      .listByCompany(companyId)
      .then((res) => setBranches(res.branches || []))
      .catch(() => setBranches([]));
  }, [isOpen, companyId]);

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    if (batch) {
      setCode(batch.code || '');
      setBranch(batch.branch?._id || batch.branch || '');
      setName(batch.name || '');
      setBatchType(batch.batchType || 'Broiler Batch');
      setStartDate(batch.startDate ? new Date(batch.startDate).toISOString().slice(0, 10) : '');
      setExpectedEndDate(batch.expectedEndDate ? new Date(batch.expectedEndDate).toISOString().slice(0, 10) : '');
      setOpeningQuantity(String(batch.openingQuantity ?? 0));
      setStatus(batch.status || 'active');
      setRemarks(batch.remarks || '');
    } else {
      setCode('');
      setBranch(selectedBranch?._id || '');
      setName('');
      setBatchType('Broiler Batch');
      setStartDate('');
      setExpectedEndDate('');
      setOpeningQuantity('0');
      setStatus('active');
      setRemarks('');
    }
  }, [isOpen, batch, selectedBranch?._id]);

  useEffect(() => {
    if (!isOpen || isEditing || !companyId) return;
    let active = true;
    setLoadingCode(true);
    operationalBatchesApi
      .getNextCode(companyId, branch || null)
      .then((res) => {
        if (active) setCode(res.data?.nextCode || res.nextCode || '');
      })
      .catch(() => {
        if (active) setCode('');
      })
      .finally(() => {
        if (active) setLoadingCode(false);
      });
    return () => {
      active = false;
    };
  }, [isOpen, isEditing, companyId, branch]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!name.trim()) {
      setError('Batch / Flock name is required.');
      return;
    }

    setLoading(true);
    const payload = {
      branch: branch || null,
      name: name.trim(),
      batchType,
      startDate: startDate || null,
      expectedEndDate: expectedEndDate || null,
      openingQuantity: Math.max(0, Number(openingQuantity) || 0),
      status,
      remarks: remarks.trim(),
    };

    try {
      if (isEditing) {
        await operationalBatchesApi.update(companyId, batch._id, payload);
      } else {
        await operationalBatchesApi.create(companyId, payload);
      }
      onSuccess?.();
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to save operational batch.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
          <Layers size={18} color="#2563eb" />
          <span>{isEditing ? `Edit Batch / Flock — ${batch?.name}` : 'Create Operational Batch / Flock'}</span>
        </div>
      }
      maxWidth="660px"
    >
      <StepperForm steps={BATCH_STEPS} getErrors={() => (name.trim() ? {} : { name: 'Batch / Flock name is required.' })} onSubmit={handleSubmit}>
        <div className="modal-body" style={{ padding: '1.25rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {error && (
            <div style={{ padding: '0.7rem 0.9rem', backgroundColor: '#fef2f2', border: '1px solid #fecaca', borderRadius: 6, color: '#b91c1c', fontSize: '0.84rem', display: 'flex', alignItems: 'center', gap: 8 }}>
              <AlertCircle size={16} />
              <span>{error}</span>
            </div>
          )}

          <FormStep id="batch" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
            <AutoCodeField
              label="Batch / Flock Code"
              value={code}
              loading={loadingCode}
              isEditing={isEditing}
              hint="Unit-wise auto-generated code (e.g. JAM-BAT-001)."
            />

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label" style={{ fontWeight: 600 }}>Unit / Farm / Plant</label>
              <select className="form-select" value={branch} onChange={(e) => setBranch(e.target.value)} disabled={loading}>
                <option value="">Organization-Level (BAT-XXX)</option>
                {branches.map((b) => (
                  <option key={b._id} value={b._id}>
                    {b.name} ({b.code})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label required" style={{ fontWeight: 600 }}>Batch / Flock Name</label>
              <input
                type="text"
                data-field="name"
                className="form-input"
                placeholder="e.g. Winter Broiler Lot A"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label" style={{ fontWeight: 600 }}>Operation Type</label>
              <select className="form-select" value={batchType} onChange={(e) => setBatchType(e.target.value)}>
                {BATCH_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
          </div>
          </FormStep>

          <FormStep id="schedule" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '1rem' }}>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label" style={{ fontWeight: 600 }}>Start Date</label>
              <input type="date" className="form-input" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label" style={{ fontWeight: 600 }}>Expected End Date</label>
              <input type="date" className="form-input" value={expectedEndDate} onChange={(e) => setExpectedEndDate(e.target.value)} />
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label" style={{ fontWeight: 600 }}>Opening Qty / Birds</label>
              <input type="number" min="0" className="form-input" value={openingQuantity} onChange={(e) => setOpeningQuantity(e.target.value)} />
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label" style={{ fontWeight: 600 }}>Status</label>
              <select className="form-select" value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="active">Active</option>
                <option value="closed">Closed</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          </div>

          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label" style={{ fontWeight: 600 }}>Remarks</label>
            <textarea className="form-input" rows={2} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
          </div>
          </FormStep>

          <FormStep id="review">
            <FormReview />
          </FormStep>
        </div>

        <div className="modal-footer" style={{ padding: '0.9rem 1.5rem', backgroundColor: '#f8fafc' }}>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={loading}>Cancel</button>
          <StepperActions disabled={loading}>
            <button type="submit" className="btn btn-primary" disabled={loading} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              {isEditing ? <Save size={15} /> : <Plus size={15} />}
              <span>{loading ? 'Saving...' : isEditing ? 'Save Changes' : 'Create Batch'}</span>
            </button>
          </StepperActions>
        </div>
      </StepperForm>
    </Modal>
  );
}
