import React, { useState, useEffect, useCallback } from 'react';
import { Dna, Plus, Upload, Search, Edit2, Trash2, Save, ListPlus } from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useNotification } from '../../context/NotificationContext.jsx';
import { breederApi } from '../../api/breeder.js';
import Modal from '../../components/common/Modal.jsx';
import AutoCodeField from '../../components/common/AutoCodeField.jsx';
import BreederDeleteModal from '../../components/breeder/BreederDeleteModal.jsx';
import BreedBulkImportModal from '../../components/breeder/BreedBulkImportModal.jsx';
import StepperForm, { FormReview, FormStep, StepperActions } from '../../components/common/StepperForm.jsx';

const BREED_STEPS = [
  { id: 'breed', title: 'Breed Details', subtitle: 'Name, ratio and weeks' },
  { id: 'standards', title: 'Weekly Standards', subtitle: 'Optional targets' },
  { id: 'review', title: 'Review & Save', subtitle: 'Check and save' },
];

const SPECIES_CATEGORIES = [
  'Parent Stock - Broiler',
  'Parent Stock - Layer',
  'Grandparent Stock',
  'Commercial Layer',
  'Other',
];

const EMPTY_FORM = {
  breedCode: '',
  breedName: '',
  speciesCategory: 'Parent Stock - Broiler',
  maleFemaleRatio: 10,
  layStartWeek: 24,
  peakLayWeek: 32,
  depletionWeek: 68,
  status: 'active',
  remarks: '',
  weeklyStandards: [],
};

export default function BreederBreedsPage() {
  const { selectedCompany } = useCompany();
  const { hasPermission } = useAuth();
  const { notify } = useNotification();
  const companyId = selectedCompany?._id;

  const canCreate = hasPermission('breeder_masters.create');
  const canUpdate = hasPermission('breeder_masters.update');
  const canDelete = hasPermission('breeder_masters.delete');

  const [breeds, setBreeds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [loadingCode, setLoadingCode] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [bulkImportOpen, setBulkImportOpen] = useState(false);

  const loadBreeds = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    try {
      const res = await breederApi.listBreeds(companyId, {
        search: search || undefined,
        status: statusFilter || undefined,
      });
      setBreeds(Array.isArray(res) ? res : res?.data || []);
    } catch (err) {
      notify.error(err.message || 'Failed to load breeds.');
    } finally {
      setLoading(false);
    }
  }, [companyId, search, statusFilter, notify]);

  useEffect(() => {
    loadBreeds();
  }, [loadBreeds]);

  const openCreateModal = async () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormError('');
    setModalOpen(true);
    if (!companyId) return;
    setLoadingCode(true);
    try {
      const res = await breederApi.getNextBreedCode(companyId);
      setForm((prev) => ({ ...prev, breedCode: res?.code || res?.nextCode || res?.data?.code || '' }));
    } catch {
      // Optional manual entry fallback
    } finally {
      setLoadingCode(false);
    }
  };

  const openEditModal = (breed) => {
    setEditing(breed);
    setFormError('');
    setForm({
      breedCode: breed.breedCode || '',
      breedName: breed.breedName || '',
      speciesCategory: breed.speciesCategory || 'Parent Stock - Broiler',
      maleFemaleRatio: breed.maleFemaleRatio ?? 10,
      layStartWeek: breed.layStartWeek ?? 24,
      peakLayWeek: breed.peakLayWeek ?? 32,
      depletionWeek: breed.depletionWeek ?? 68,
      status: breed.status || 'active',
      remarks: breed.remarks || '',
      weeklyStandards: Array.isArray(breed.weeklyStandards) ? breed.weeklyStandards : [],
    });
    setModalOpen(true);
  };

  const addStandardRow = () => {
    setForm((prev) => ({
      ...prev,
      weeklyStandards: [
        ...prev.weeklyStandards,
        {
          weekNumber: '',
          stdHenDayPct: '',
          stdHatchingEggPct: '',
          stdMortalityPct: '',
          stdFeedGmsPerBird: '',
          stdBodyWeightGms: '',
        },
      ],
    }));
  };

  const updateStandardField = (idx, field, val) => {
    setForm((prev) => ({
      ...prev,
      weeklyStandards: prev.weeklyStandards.map((row, i) =>
        i === idx ? { ...row, [field]: val === '' ? '' : Number(val) } : row
      ),
    }));
  };

  const removeStandardRow = (idx) => {
    setForm((prev) => ({
      ...prev,
      weeklyStandards: prev.weeklyStandards.filter((_, i) => i !== idx),
    }));
  };

  const readStandards = () => {
    const seenWeeks = new Set();
    const cleanedStandards = [];
    for (let i = 0; i < (form.weeklyStandards || []).length; i += 1) {
      const row = form.weeklyStandards[i];
      const wk = Number(row.weekNumber);
      if (row.weekNumber === '' || !Number.isInteger(wk) || wk < 1 || wk > 120) {
        return { error: `Weekly target row #${i + 1}: Week Number must be a whole number between 1 and 120.` };
      }
      if (seenWeeks.has(wk)) {
        return { error: `Duplicate Week Number (${wk}) is not allowed for the same breed.` };
      }
      seenWeeks.add(wk);

      const hdp = Number(row.stdHenDayPct);
      const hatch = Number(row.stdHatchingEggPct);
      const mort = Number(row.stdMortalityPct);
      if (
        row.stdHenDayPct === '' ||
        !Number.isFinite(hdp) ||
        hdp < 0 ||
        hdp > 100 ||
        row.stdHatchingEggPct === '' ||
        !Number.isFinite(hatch) ||
        hatch < 0 ||
        hatch > 100 ||
        row.stdMortalityPct === '' ||
        !Number.isFinite(mort) ||
        mort < 0 ||
        mort > 100
      ) {
        return { error: `Weekly target Week ${wk}: HDP %, Hatch Egg %, and Mortality % must be between 0 and 100.` };
      }

      cleanedStandards.push({
        weekNumber: wk,
        stdHenDayPct: hdp,
        stdHatchingEggPct: hatch,
        stdMortalityPct: mort,
        stdFeedGmsPerBird: row.stdFeedGmsPerBird === '' ? 0 : Math.max(0, Number(row.stdFeedGmsPerBird)),
        stdBodyWeightGms: row.stdBodyWeightGms === '' ? 0 : Math.max(0, Number(row.stdBodyWeightGms)),
      });
    }
    return { rows: cleanedStandards };
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!companyId) return;
    setFormError('');

    const { error: standardsError, rows: cleanedStandards } = readStandards();
    if (standardsError) {
      setFormError(standardsError);
      return;
    }

    setSaving(true);
    try {
      const payload = {
        ...form,
        remarks: String(form.remarks || '').trim(),
        maleFemaleRatio: Number(form.maleFemaleRatio),
        layStartWeek: Number(form.layStartWeek),
        peakLayWeek: Number(form.peakLayWeek),
        depletionWeek: Number(form.depletionWeek),
        weeklyStandards: cleanedStandards,
      };
      if (editing?._id) {
        await breederApi.updateBreed(companyId, editing._id, payload);
        notify.success('Breed updated successfully.');
      } else {
        await breederApi.createBreed(companyId, payload);
        notify.success('Breed created successfully.');
      }
      setModalOpen(false);
      await loadBreeds();
    } catch (err) {
      setFormError(err.message || 'Failed to save breed.');
    } finally {
      setSaving(false);
    }
  };

  const openDeleteModal = (breed) => {
    setDeleteError('');
    setDeleteTarget(breed);
  };

  const handleConfirmDelete = async () => {
    if (!companyId || !deleteTarget || deleting) return;
    setDeleting(true);
    setDeleteError('');
    try {
      await breederApi.deleteBreed(companyId, deleteTarget._id);
      setDeleteTarget(null);
      notify.success('Breed deleted successfully.');
      await loadBreeds();
    } catch (err) {
      setDeleteError(err.message || 'Failed to delete breed.');
    } finally {
      setDeleting(false);
    }
  };

  if (!companyId) {
    return <div className="card" style={{ padding: '2rem', textAlign: 'center', color: '#64748b' }}>Select a company first.</div>;
  }

  return (
    <div className="breeder-page">
      <div className="breeder-page-header">
        <div>
          <h1 className="breeder-page-title">
            <Dna size={22} style={{ color: '#059669', flexShrink: 0 }} aria-hidden="true" />
            <span>Breed Master</span>
          </h1>
          <p className="breeder-page-subtitle">
            Configure genetic breeder strains, lay/depletion weeks, male:female ratios, and weekly KPI benchmarks.
          </p>
        </div>
        {canCreate && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-secondary breeder-modal-btn"
              onClick={() => setBulkImportOpen(true)}
            >
              <Upload size={16} aria-hidden="true" />
              <span>Bulk Import</span>
            </button>
            <button type="button" className="btn btn-primary breeder-modal-btn" onClick={openCreateModal}>
              <Plus size={16} aria-hidden="true" />
              <span>New Breed</span>
            </button>
          </div>
        )}
      </div>

      <div className="breeder-filter-bar">
        <div className="breeder-search-wrap">
          <Search size={15} style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} aria-hidden="true" />
          <input
            type="text"
            className="form-input"
            placeholder="Search by code, strain name, species..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select
          className="form-select breeder-filter-control"
          aria-label="Filter by Status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          style={{ width: 170 }}
        >
          <option value="">All Statuses</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
      </div>

      <div className="breeder-table-card">
        <div className="breeder-table-scroll">
          <table className="data-table breeder-data-table">
            <thead>
              <tr>
                <th>Breed Code</th>
                <th>Breed Name</th>
                <th>Species Category</th>
                <th>M:F Ratio (1:N)</th>
                <th>Lay / Peak / Depletion Wks</th>
                <th>Weekly Targets</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={8} style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>Loading breeds...</td></tr>
              ) : breeds.length === 0 ? (
                <tr><td colSpan={8} style={{ textAlign: 'center', padding: '2.25rem', color: '#64748b' }}>No breeds configured yet.</td></tr>
              ) : (
                breeds.map((b) => (
                  <tr key={b._id}>
                    <td>
                      <span style={{ fontFamily: 'monospace', fontWeight: 700, backgroundColor: '#ecfdf5', color: '#065f46', padding: '2px 8px', borderRadius: 4, fontSize: '0.8rem' }}>
                        {b.breedCode}
                      </span>
                    </td>
                    <td style={{ color: '#0f172a' }}>
                      <div style={{ fontWeight: 600 }}>{b.breedName}</div>
                      {b.remarks && (
                        <div style={{ fontSize: '0.76rem', color: '#64748b', marginTop: 2 }}>{b.remarks}</div>
                      )}
                    </td>
                    <td>{b.speciesCategory}</td>
                    <td>1 : {b.maleFemaleRatio}</td>
                    <td>Wk {b.layStartWeek} / {b.peakLayWeek} / {b.depletionWeek}</td>
                    <td>{b.weeklyStandards?.length || 0} weeks</td>
                    <td>
                      <span style={{
                        padding: '2px 9px',
                        borderRadius: 999,
                        fontSize: '0.75rem',
                        fontWeight: 600,
                        backgroundColor: b.status === 'active' ? '#dcfce7' : '#f1f5f9',
                        color: b.status === 'active' ? '#166534' : '#475569',
                      }}>
                        {b.status === 'active' ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="breeder-actions-cell">
                      {canUpdate && (
                        <button
                          type="button"
                          className="btn btn-sm btn-secondary breeder-action-btn"
                          title="Edit Breed"
                          aria-label={`Edit ${b.breedName}`}
                          onClick={() => openEditModal(b)}
                        >
                          <Edit2 size={14} aria-hidden="true" />
                        </button>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          className="btn btn-sm btn-secondary breeder-action-btn"
                          title="Delete Breed"
                          aria-label={`Delete ${b.breedName}`}
                          onClick={() => openDeleteModal(b)}
                          style={{ color: '#dc2626' }}
                        >
                          <Trash2 size={14} aria-hidden="true" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Breed — ${editing.breedCode}` : 'New Breeder Breed'}
        maxWidth="780px"
        className="breeder-modal breeder-modal-lg"
      >
        <StepperForm steps={BREED_STEPS} getErrors={() => ({ weeklyStandards: readStandards().error })} onSubmit={handleSave}>
          <div className="modal-body">
            {formError && (
              <div role="alert" className="breeder-error-banner">
                {formError}
              </div>
            )}

            <FormStep id="breed" className="breeder-form-grid">
              <div className="breeder-field">
                <AutoCodeField
                  label="Breed Code"
                  value={form.breedCode}
                  loading={loadingCode}
                  isEditing={Boolean(editing)}
                  compactBadge
                  required
                />
              </div>
              <div className="breeder-field">
                <label className="form-label required breeder-field-label" htmlFor="breed-name-input">
                  Breed Name
                </label>
                <input
                  id="breed-name-input"
                  className="form-input"
                  value={form.breedName}
                  onChange={(e) => setForm((p) => ({ ...p, breedName: e.target.value }))}
                  placeholder="e.g. Cobb 430Y Parent Stock"
                  required
                />
              </div>
              <div className="breeder-field">
                <label className="form-label breeder-field-label" htmlFor="breed-species-select">
                  Species Category
                </label>
                <select
                  id="breed-species-select"
                  className="form-select"
                  value={form.speciesCategory}
                  onChange={(e) => setForm((p) => ({ ...p, speciesCategory: e.target.value }))}
                >
                  {SPECIES_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div className="breeder-field">
                <label className="form-label breeder-field-label" htmlFor="breed-ratio-input">
                  Females per Male (1:N)
                </label>
                <input
                  id="breed-ratio-input"
                  type="number"
                  step="0.1"
                  min="1"
                  className="form-input"
                  value={form.maleFemaleRatio}
                  onChange={(e) => setForm((p) => ({ ...p, maleFemaleRatio: e.target.value }))}
                />
              </div>
              <div className="breeder-field">
                <label className="form-label breeder-field-label" htmlFor="breed-lay-start">
                  Lay Start Week
                </label>
                <input
                  id="breed-lay-start"
                  type="number"
                  min="1"
                  max="60"
                  className="form-input"
                  value={form.layStartWeek}
                  onChange={(e) => setForm((p) => ({ ...p, layStartWeek: e.target.value }))}
                />
              </div>
              <div className="breeder-field">
                <label className="form-label breeder-field-label" htmlFor="breed-peak-lay">
                  Peak Lay Week
                </label>
                <input
                  id="breed-peak-lay"
                  type="number"
                  min="1"
                  max="80"
                  className="form-input"
                  value={form.peakLayWeek}
                  onChange={(e) => setForm((p) => ({ ...p, peakLayWeek: e.target.value }))}
                />
              </div>
              <div className="breeder-field">
                <label className="form-label breeder-field-label" htmlFor="breed-depletion-week">
                  Depletion Week
                </label>
                <input
                  id="breed-depletion-week"
                  type="number"
                  min="10"
                  max="120"
                  className="form-input"
                  value={form.depletionWeek}
                  onChange={(e) => setForm((p) => ({ ...p, depletionWeek: e.target.value }))}
                />
              </div>
              <div className="breeder-field">
                <label className="form-label breeder-field-label" htmlFor="breed-status-select">
                  Status
                </label>
                <select
                  id="breed-status-select"
                  className="form-select"
                  value={form.status}
                  onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}
                >
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>
              <div className="breeder-field breeder-field-full">
                <label className="form-label breeder-field-label" htmlFor="breed-remarks-input">
                  Description (Optional)
                </label>
                <textarea
                  id="breed-remarks-input"
                  className="form-input"
                  rows={2}
                  value={form.remarks}
                  onChange={(e) => setForm((p) => ({ ...p, remarks: e.target.value }))}
                  placeholder="Optional strain characteristics, hatchery notes, or standard curve notes..."
                  style={{ minHeight: 62, resize: 'vertical' }}
                />
              </div>
            </FormStep>

            <FormStep id="standards">
            <div data-field="weeklyStandards" data-review-label="Weekly KPI Standards" data-review-value={form.weeklyStandards.length ? `${form.weeklyStandards.length} ${form.weeklyStandards.length === 1 ? 'week' : 'weeks'}` : ''}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', gap: '8px', flexWrap: 'wrap' }}>
                <span style={{ fontWeight: 600, fontSize: '0.875rem', color: '#0f172a' }}>
                  Weekly KPI Standards (Optional)
                </span>
                <button
                  type="button"
                  className="btn btn-sm btn-secondary"
                  onClick={addStandardRow}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                >
                  <ListPlus size={14} aria-hidden="true" /> Add Week Target
                </button>
              </div>
              {form.weeklyStandards.length > 0 && (
                <div className="breeder-table-card" style={{ maxHeight: 220, overflowY: 'auto' }}>
                  <div className="breeder-table-scroll">
                    <table className="data-table breeder-data-table" style={{ fontSize: '0.8rem' }}>
                      <thead>
                        <tr>
                          <th>Week #</th>
                          <th>Hen-Day %</th>
                          <th>Hatch Egg %</th>
                          <th>Mortality %</th>
                          <th>Feed g/Bird</th>
                          <th>Body Wt (g)</th>
                          <th />
                        </tr>
                      </thead>
                      <tbody>
                        {form.weeklyStandards.map((row, idx) => (
                          <tr key={idx}>
                            <td><input type="number" min="1" max="120" className="form-input" style={{ width: 68, height: 34 }} value={row.weekNumber} onChange={(e) => updateStandardField(idx, 'weekNumber', e.target.value)} /></td>
                            <td><input type="number" step="0.1" className="form-input" style={{ width: 74, height: 34 }} value={row.stdHenDayPct} onChange={(e) => updateStandardField(idx, 'stdHenDayPct', e.target.value)} /></td>
                            <td><input type="number" step="0.1" className="form-input" style={{ width: 74, height: 34 }} value={row.stdHatchingEggPct} onChange={(e) => updateStandardField(idx, 'stdHatchingEggPct', e.target.value)} /></td>
                            <td><input type="number" step="0.01" className="form-input" style={{ width: 74, height: 34 }} value={row.stdMortalityPct} onChange={(e) => updateStandardField(idx, 'stdMortalityPct', e.target.value)} /></td>
                            <td><input type="number" step="0.5" className="form-input" style={{ width: 78, height: 34 }} value={row.stdFeedGmsPerBird} onChange={(e) => updateStandardField(idx, 'stdFeedGmsPerBird', e.target.value)} /></td>
                            <td><input type="number" className="form-input" style={{ width: 82, height: 34 }} value={row.stdBodyWeightGms} onChange={(e) => updateStandardField(idx, 'stdBodyWeightGms', e.target.value)} /></td>
                            <td><button type="button" className="btn btn-sm btn-secondary breeder-action-btn" onClick={() => removeStandardRow(idx)} style={{ color: '#dc2626' }} aria-label="Remove week target">x</button></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
            </FormStep>

            <FormStep id="review">
              <FormReview />
            </FormStep>
          </div>

          <div className="modal-footer">
            <button type="button" className="btn btn-secondary breeder-modal-btn" onClick={() => setModalOpen(false)}>
              Cancel
            </button>
            <StepperActions disabled={saving}>
              <button type="submit" className="btn btn-primary breeder-modal-btn" disabled={saving}>
                <Save size={15} aria-hidden="true" />
                <span>{saving ? 'Saving...' : 'Save Breed'}</span>
              </button>
            </StepperActions>
          </div>
        </StepperForm>
      </Modal>

      <BreederDeleteModal
        isOpen={Boolean(deleteTarget)}
        title="Delete Breed"
        recordLabel={deleteTarget ? `${deleteTarget.breedName} (${deleteTarget.breedCode})` : ''}
        deleting={deleting}
        error={deleteError}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />

      <BreedBulkImportModal
        isOpen={bulkImportOpen}
        onClose={() => setBulkImportOpen(false)}
        companyId={companyId}
        onImportSuccess={loadBreeds}
      />
    </div>
  );
}
