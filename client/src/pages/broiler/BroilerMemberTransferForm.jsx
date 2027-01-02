import React, { useEffect, useState } from 'react';
import { X, Lock, AlertTriangle } from 'lucide-react';
import broilerMemberTransfersApi from '../../api/broilerMemberTransfers.js';
import StepperForm, { FormReview, FormStep, StepperActions } from '../../components/common/StepperForm.jsx';

const TRANSFER_STEPS = [
  { id: 'member', title: 'Member & Branch', subtitle: 'From, member, to' },
  { id: 'assignment', title: 'New Assignment', subtitle: 'FPO, village, reason' },
  { id: 'review', title: 'Review & Save', subtitle: 'Check and save' },
];

const EMPTY = {
  documentDate: new Date().toISOString().slice(0, 10),
  fromBranchId: '',
  memberId: '',
  toBranchId: '',
  toFpoId: '',
  toVillageId: '',
  fromLine: '',
  toLine: '',
  newSupervisorId: '',
  transferReason: '',
};

export default function BroilerMemberTransferForm({ isOpen, onClose, companyId, initialData = null, onSaved }) {
  const isEdit = Boolean(initialData?._id);
  const [nextCode, setNextCode] = useState('');
  const [options, setOptions] = useState({ branches: [], fromBranches: [], fpos: [], villages: [], employees: [], members: [] });
  const [form, setForm] = useState(EMPTY);
  const [selectedMember, setSelectedMember] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen || !companyId) return;
    setError('');
    broilerMemberTransfersApi.getMemberOptions(companyId)
      .then((r) => setOptions(r || { branches: [], fromBranches: [], fpos: [], villages: [], employees: [], members: [] }))
      .catch(() => {});

    if (initialData?._id) {
      setForm({
        documentDate: initialData.documentDate ? new Date(initialData.documentDate).toISOString().slice(0, 10) : EMPTY.documentDate,
        fromBranchId: initialData.fromBranchId?._id || initialData.fromBranchId || '',
        memberId: initialData.memberId?._id || initialData.memberId || '',
        toBranchId: initialData.toBranchId?._id || initialData.toBranchId || '',
        toFpoId: initialData.toFpoId?._id || initialData.toFpoId || '',
        toVillageId: initialData.toVillageId?._id || initialData.toVillageId || '',
        fromLine: initialData.fromLine || '',
        toLine: initialData.toLine || '',
        newSupervisorId: initialData.newSupervisorId?._id || initialData.newSupervisorId || '',
        transferReason: initialData.transferReason || '',
      });
    } else {
      setForm(EMPTY);
      setSelectedMember(null);
      setNextCode('');
      broilerMemberTransfersApi.getNextCode(companyId)
        .then((r) => setNextCode(r?.nextDocumentNumber || ''))
        .catch(() => {});
    }
  }, [isOpen, companyId, initialData]);

  useEffect(() => {
    if (!form.memberId) { setSelectedMember(null); return; }
    const found = options.members.find((m) => String(m._id) === String(form.memberId)) || null;
    setSelectedMember(found);
  }, [form.memberId, options.members]);

  if (!isOpen) return null;

  const eligibleMembers = form.fromBranchId
    ? options.members.filter((m) => String(m.branchId?._id || m.branchId) === String(form.fromBranchId))
    : options.members;

  const f = (k, v) => setForm((p) => ({ ...p, [k]: v }));

  // The rules of handleSave, tied to their fields
  const collectErrors = () => {
    const errs = {};
    if (form.toBranchId && form.fromBranchId === form.toBranchId) errs.toBranchId = 'From Branch and To Branch cannot be the same.';
    if (!form.transferReason.trim()) errs.transferReason = 'Transfer Reason is required.';
    return errs;
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.fromBranchId || !form.memberId || !form.toBranchId || !form.transferReason.trim()) {
      setError('From Branch, Member, To Branch, and Transfer Reason are required.');
      return;
    }
    if (form.fromBranchId === form.toBranchId) {
      setError('From Branch and To Branch cannot be the same.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const payload = {
        ...form,
        toFpoId: form.toFpoId || null,
        toVillageId: form.toVillageId || null,
        newSupervisorId: form.newSupervisorId || null,
      };
      if (isEdit) await broilerMemberTransfersApi.update(companyId, initialData._id, payload);
      else await broilerMemberTransfersApi.create(companyId, payload);
      onSaved?.();
      onClose();
    } catch (err) {
      setError(err?.message || 'Failed to save Member Transfer draft.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '820px', width: '96%', maxHeight: '92vh', overflowY: 'auto', padding: '20px 24px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
          <h3 style={{ margin: 0 }}>{isEdit ? `Edit Transfer Draft — ${initialData.documentNumber}` : 'New Member Transfer'}</h3>
          <button type="button" className="btn btn-icon" onClick={onClose}><X size={18} /></button>
        </div>

        {error && <div style={{ marginBottom: '10px', padding: '8px 12px', borderRadius: '8px', background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', fontSize: '0.82rem' }}>{error}</div>}

        <StepperForm steps={TRANSFER_STEPS} getErrors={collectErrors} onSubmit={handleSave} style={{ flex: '0 0 auto', display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <FormStep id="member" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '10px' }}>
            <div><label className="form-label">Document Number <Lock size={11} /></label><input className="form-input" value={isEdit ? initialData.documentNumber : nextCode || 'Loading...'} readOnly disabled style={{ background: '#f1f5f9', fontWeight: 700, fontFamily: 'monospace' }} /></div>
            <div><label className="form-label">Document Date *</label><input className="form-input" type="date" value={form.documentDate} onChange={(e) => f('documentDate', e.target.value)} required /></div>
            <div><label className="form-label">From Branch *</label><select className="form-input" value={form.fromBranchId} onChange={(e) => setForm((p) => ({ ...p, fromBranchId: e.target.value, memberId: '' }))} required><option value="">Select From Branch</option>{options.fromBranches.map((b) => <option key={b._id} value={b._id}>{b.name} ({b.code})</option>)}</select></div>
            <div><label className="form-label">Member / Farm *</label><select className="form-input" value={form.memberId} onChange={(e) => f('memberId', e.target.value)} required><option value="">Select Member</option>{eligibleMembers.map((m) => <option key={m._id} value={m._id}>{m.memberName} ({m.memberCode})</option>)}</select></div>
            <div><label className="form-label">To Branch *</label><select className="form-input" data-field="toBranchId" value={form.toBranchId} onChange={(e) => f('toBranchId', e.target.value)} required><option value="">Select To Branch</option>{options.branches.map((b) => <option key={b._id} value={b._id}>{b.name} ({b.code})</option>)}</select></div>
          </div>

          {selectedMember && (
            <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '12px', fontSize: '0.82rem', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '8px' }}>
              <div><strong>Member Code:</strong> {selectedMember.memberCode}</div>
              <div><strong>Current FPO:</strong> {selectedMember.fpoId?.fpoName || '—'}</div>
              <div><strong>Village:</strong> {selectedMember.villageId?.villageName || '—'}</div>
              <div><strong>Farm Status:</strong> {selectedMember.farmStatus || 'Active'}</div>
              <div><strong>Farm Capacity:</strong> {selectedMember.farmCapacitySqFt ?? 0} sq.ft</div>
              <div><strong>No. of Sheds:</strong> {selectedMember.numberOfSheds ?? 0}</div>
              <div><strong>Supervisor:</strong> {selectedMember.supervisorId?.fullName || '—'}</div>
              <div><strong>Active Batch:</strong> None (Phase 2 pending)</div>
            </div>
          )}
          </FormStep>

          <FormStep id="assignment" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '10px' }}>
            <div><label className="form-label">To FPO (optional)</label><select className="form-input" value={form.toFpoId} onChange={(e) => f('toFpoId', e.target.value)}><option value="">Keep current</option>{options.fpos.map((fp) => <option key={fp._id} value={fp._id}>{fp.fpoName}</option>)}</select></div>
            <div><label className="form-label">To Village (optional)</label><select className="form-input" value={form.toVillageId} onChange={(e) => f('toVillageId', e.target.value)}><option value="">Keep current</option>{options.villages.map((v) => <option key={v._id} value={v._id}>{v.villageName} ({v.villageCode})</option>)}</select></div>
            <div><label className="form-label">From Line</label><input className="form-input" value={form.fromLine} onChange={(e) => f('fromLine', e.target.value)} placeholder="Optional" /></div>
            <div><label className="form-label">To Line</label><input className="form-input" value={form.toLine} onChange={(e) => f('toLine', e.target.value)} placeholder="Optional" /></div>
            <div><label className="form-label">New Supervisor (optional)</label><select className="form-input" value={form.newSupervisorId} onChange={(e) => f('newSupervisorId', e.target.value)}><option value="">Keep current</option>{options.employees.map((em) => <option key={em._id} value={em._id}>{em.fullName} ({em.employeeCode})</option>)}</select></div>
            <div style={{ gridColumn: '1 / -1' }}><label className="form-label">Transfer Reason *</label><textarea className="form-input" data-field="transferReason" rows={2} value={form.transferReason} onChange={(e) => f('transferReason', e.target.value)} required placeholder="Reason for administrative branch transfer" /></div>
          </FormStep>

          <FormStep id="review" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <FormReview />
          <div style={{ padding: '10px 12px', borderRadius: '8px', background: '#fffbeb', border: '1px solid #fde68a', fontSize: '0.78rem', color: '#92400e', display: 'flex', gap: '8px' }}>
            <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: '1px' }} />
            <div>
              <div><strong>Last Batch Performance:</strong> No completed batch performance available (Phase 2 BroilerBatch pending).</div>
              <div><strong>Ledger Balance:</strong> Member sub-ledger balance unavailable (Phase 5 integration pending). No journal voucher or stock movement will be auto-created.</div>
            </div>
          </div>
          </FormStep>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
            <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
            <StepperActions disabled={saving}>
              <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving...' : 'Save Draft'}</button>
            </StepperActions>
          </div>
        </StepperForm>
      </div>
    </div>
  );
}
