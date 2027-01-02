import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Eye, CheckCircle2, XCircle, X } from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import broilerApi from '../../api/broiler.js';
import StepperForm, { FormReview, FormStep, StepperActions } from '../../components/common/StepperForm.jsx';

const AGREEMENT_STEPS = [
  { id: 'member', title: 'Member & Period', subtitle: 'Start and expiry' },
  { id: 'document', title: 'Document & Remarks', subtitle: 'Link and notes' },
  { id: 'review', title: 'Review & Save', subtitle: 'Check and save' },
];

const EMPTY = { memberId: '', startDate: '', expiryDate: '', documentUrl: '', remarks: '' };

export default function BroilerAgreementPage() {
  const { selectedCompany } = useCompany();
  const { hasPermission } = useAuth();
  const companyId = selectedCompany?._id;
  const canCreate = hasPermission('broiler_masters.create');
  const canApprove = hasPermission('broiler_masters.approve');

  const [lookups, setLookups] = useState({ members: [] });
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [viewing, setViewing] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);

  const loadLookups = useCallback(async () => {
    if (!companyId) return;
    try { const r = await broilerApi.getLookups(companyId); setLookups(r || { members: [] }); } catch { /* ignore */ }
  }, [companyId]);

  const loadRows = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    setError('');
    try { const r = await broilerApi.listAgreements(companyId); setItems(r?.items || []); }
    catch (e) { setError(e?.message || 'Failed to load agreements.'); }
    finally { setLoading(false); }
  }, [companyId]);

  useEffect(() => { loadLookups(); }, [loadLookups]);
  useEffect(() => { loadRows(); }, [loadRows]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await broilerApi.createAgreement(companyId, form);
      setModalOpen(false);
      setForm(EMPTY);
      loadRows();
    } catch (err) { setError(err?.message || 'Save failed.'); }
    finally { setSaving(false); }
  };

  const decide = async (r, action) => {
    if (!window.confirm(`${action === 'Approved' ? 'Approve' : 'Reject'} Agreement ${r.agreementNumber}?`)) return;
    try { await broilerApi.decideAgreement(companyId, r._id, action); loadRows(); }
    catch (err) { setError(err?.message || 'Decision failed.'); }
  };

  const badge = (s) => {
    if (s === 'Approved') return { bg: '#dcfce7', fg: '#166534' };
    if (s === 'Rejected') return { bg: '#fee2e2', fg: '#991b1b' };
    return { bg: '#fef3c7', fg: '#92400e' };
  };

  return (
    <div style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 700, color: '#0f172a' }}>Agreement Master</h2>
          <p style={{ margin: '3px 0 0', fontSize: '0.84rem', color: '#64748b' }}>Member agreements with start/expiry tracking and RBAC-gated approval workflow.</p>
        </div>
        {canCreate && <button type="button" className="btn btn-primary" onClick={() => { setForm(EMPTY); setError(''); setModalOpen(true); }}><Plus size={15} /> Add Agreement</button>}
      </div>

      {error && !modalOpen && <div style={{ padding: '10px 12px', borderRadius: '8px', background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', fontSize: '0.82rem' }}>{error}</div>}

      <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '10px', overflowX: 'auto' }}>
        <table className="table" style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr><th>Agreement No.</th><th>Member</th><th>Start Date</th><th>Expiry Date</th><th>Renewal</th><th>Approval</th><th style={{ textAlign: 'right' }}>Actions</th></tr></thead>
          <tbody>
            {loading ? <tr><td colSpan={7} style={{ textAlign: 'center', padding: '24px', color: '#64748b' }}>Loading agreements...</td></tr>
              : items.length === 0 ? <tr><td colSpan={7} style={{ textAlign: 'center', padding: '24px', color: '#64748b' }}>No agreements found.</td></tr>
              : items.map((r) => {
                const b = badge(r.approvalStatus);
                return (
                  <tr key={r._id}>
                    <td><strong>{r.agreementNumber}</strong></td>
                    <td>{r.memberId?.memberName || '—'}</td>
                    <td>{r.startDate ? new Date(r.startDate).toLocaleDateString('en-IN') : '—'}</td>
                    <td>{r.expiryDate ? new Date(r.expiryDate).toLocaleDateString('en-IN') : '—'}</td>
                    <td>{r.renewalStatus}</td>
                    <td><span style={{ fontSize: '0.72rem', fontWeight: 700, padding: '2px 8px', borderRadius: '999px', background: b.bg, color: b.fg }}>{r.approvalStatus}</span></td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <button type="button" className="btn btn-icon" title="View" onClick={() => setViewing(r)}><Eye size={15} /></button>
                      {canApprove && r.approvalStatus === 'Pending' && (
                        <>
                          <button type="button" className="btn btn-icon" title="Approve" onClick={() => decide(r, 'Approved')}><CheckCircle2 size={15} color="#16a34a" /></button>
                          <button type="button" className="btn btn-icon" title="Reject" onClick={() => decide(r, 'Rejected')}><XCircle size={15} color="#dc2626" /></button>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
          </tbody>
        </table>
      </div>

      {modalOpen && (
        <div className="modal-overlay" onClick={() => setModalOpen(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '520px', width: '95%', overflowY: 'auto', padding: '20px 24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '12px' }}><h3 style={{ margin: 0 }}>Add Agreement</h3><button type="button" className="btn btn-icon" onClick={() => setModalOpen(false)}><X size={18} /></button></div>
            {error && <div style={{ marginBottom: '10px', padding: '8px 12px', borderRadius: '8px', background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', fontSize: '0.82rem' }}>{error}</div>}
            <StepperForm steps={AGREEMENT_STEPS} onSubmit={handleSave} style={{ flex: '0 0 auto', display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <FormStep id="member" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div style={{ gridColumn: '1 / -1' }}><label className="form-label">Member *</label><select className="form-input" value={form.memberId} onChange={(e) => setForm((p) => ({ ...p, memberId: e.target.value }))} required><option value="">Select Member</option>{lookups.members.map((m) => <option key={m._id} value={m._id}>{m.memberName} ({m.memberCode})</option>)}</select></div>
              <div><label className="form-label">Start Date *</label><input className="form-input" type="date" value={form.startDate} onChange={(e) => setForm((p) => ({ ...p, startDate: e.target.value }))} required /></div>
              <div><label className="form-label">Expiry Date *</label><input className="form-input" type="date" value={form.expiryDate} onChange={(e) => setForm((p) => ({ ...p, expiryDate: e.target.value }))} required /></div>
              </FormStep>

              <FormStep id="document" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div style={{ gridColumn: '1 / -1' }}><label className="form-label">Document URL (optional)</label><input className="form-input" value={form.documentUrl} onChange={(e) => setForm((p) => ({ ...p, documentUrl: e.target.value }))} /></div>
              <div style={{ gridColumn: '1 / -1' }}><label className="form-label">Remarks</label><input className="form-input" value={form.remarks} onChange={(e) => setForm((p) => ({ ...p, remarks: e.target.value }))} /></div>
              </FormStep>

              <FormStep id="review">
                <FormReview />
              </FormStep>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '8px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Cancel</button>
                <StepperActions disabled={saving}>
                  <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving...' : 'Submit Agreement'}</button>
                </StepperActions>
              </div>
            </StepperForm>
          </div>
        </div>
      )}

      {viewing && (
        <div className="modal-overlay" onClick={() => setViewing(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '460px', width: '95%', overflowY: 'auto', padding: '20px 24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '12px' }}><h3 style={{ margin: 0 }}>{viewing.agreementNumber}</h3><button type="button" className="btn btn-icon" onClick={() => setViewing(null)}><X size={18} /></button></div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '0.88rem' }}>
              <div><strong>Member:</strong> {viewing.memberId?.memberName || '—'}</div>
              <div><strong>Start:</strong> {viewing.startDate ? new Date(viewing.startDate).toLocaleDateString('en-IN') : '—'}</div>
              <div><strong>Expiry:</strong> {viewing.expiryDate ? new Date(viewing.expiryDate).toLocaleDateString('en-IN') : '—'}</div>
              <div><strong>Renewal Status:</strong> {viewing.renewalStatus}</div>
              <div><strong>Approval Status:</strong> {viewing.approvalStatus}</div>
              <div><strong>Remarks:</strong> {viewing.remarks || '—'}</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
