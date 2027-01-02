import React, { useState, useEffect, useCallback } from 'react';
import {
  TrendingUp,
  Plus,
  Search,
  Eye,
  Edit2,
  Save,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Info,
} from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useNotification } from '../../context/NotificationContext.jsx';
import { breederApi } from '../../api/breeder.js';
import Modal from '../../components/common/Modal.jsx';
import BreederDeleteModal from '../../components/breeder/BreederDeleteModal.jsx';
import StepperForm, { FormReview, FormStep, StepperActions } from '../../components/common/StepperForm.jsx';

const CURVE_STEPS = [
  { id: 'breed', title: 'Breed', subtitle: 'Curve ID and breed' },
  { id: 'standards', title: 'Week Standards', subtitle: 'Target per week' },
  { id: 'review', title: 'Review & Save', subtitle: 'Check and save' },
];

const EMPTY_WEEK_ROW = {
  age_week: '',
  std_hdp_pct: '',
  std_hatchable_egg_pct: '',
  std_cum_mortality_pct: '',
};

const EMPTY_FORM = {
  curve_id: '',
  breed_master_id: '',
  age_week: '',
  std_hdp_pct: '',
  std_hatchable_egg_pct: '',
  std_cum_mortality_pct: '',
};

function validatePctInput(raw, label) {
  if (raw === '' || raw === null || raw === undefined) {
    return `${label} is required.`;
  }
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0 || num > 100) {
    return `${label} must be between 0 and 100.`;
  }
  return null;
}

export default function BreederBreedCurvesPage() {
  const { selectedCompany } = useCompany();
  const { hasPermission } = useAuth();
  const { notify } = useNotification();
  const companyId = selectedCompany?._id;

  const canCreate = hasPermission('breeder_masters.create');
  const canUpdate = hasPermission('breeder_masters.update');
  const canDelete = hasPermission('breeder_masters.delete');

  const [curves, setCurves] = useState([]);
  const [breeds, setBreeds] = useState([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [breedFilter, setBreedFilter] = useState('');
  const [weekFilter, setWeekFilter] = useState('');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, pages: 1 });

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [createRows, setCreateRows] = useState([{ ...EMPTY_WEEK_ROW }]);
  const [loadingCode, setLoadingCode] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const [viewModalOpen, setViewModalOpen] = useState(false);
  const [viewingCurve, setViewingCurve] = useState(null);
  const [loadingView, setLoadingView] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const loadData = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    try {
      const [curveRes, breedRes] = await Promise.all([
        breederApi.listBreedStandardCurves(companyId, {
          page,
          limit: 10,
          search: search || undefined,
          breed_master_id: breedFilter || undefined,
          age_week: weekFilter || undefined,
        }),
        breederApi.listBreeds(companyId, { status: 'active' }).catch(() => []),
      ]);

      setCurves(curveRes?.curves || []);
      setPagination(curveRes?.pagination || { page: 1, limit: 10, total: 0, pages: 1 });
      setBreeds(Array.isArray(breedRes) ? breedRes : breedRes?.data || []);
    } catch (err) {
      notify.error(err.message || 'Failed to load Breeder-Breed Standard Curve Master records.');
    } finally {
      setLoading(false);
    }
  }, [companyId, page, search, breedFilter, weekFilter, notify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openCreateModal = async () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setCreateRows([{ ...EMPTY_WEEK_ROW }]);
    setFormError('');
    setModalOpen(true);
    if (!companyId) return;
    setLoadingCode(true);
    try {
      const res = await breederApi.getNextBreedStandardCurveCode(companyId);
      setForm((prev) => ({
        ...prev,
        curve_id: res?.code || res?.nextCode || res?.data?.code || '',
      }));
    } catch {
      // ignore preview failure; backend allocates on save
    } finally {
      setLoadingCode(false);
    }
  };

  const openEditModal = (curve) => {
    setEditing(curve);
    setFormError('');
    setLoadingCode(false);
    setForm({
      curve_id: curve.curve_id || curve.curveCode || curve._id || '',
      breed_master_id: curve.breed_master_id || curve.breed?._id || curve.breed || '',
      age_week: String(curve.age_week ?? curve.ageWeek ?? ''),
      std_hdp_pct: String(curve.std_hdp_pct ?? curve.stdHdpPct ?? ''),
      std_hatchable_egg_pct: String(curve.std_hatchable_egg_pct ?? curve.stdHatchableEggPct ?? ''),
      std_cum_mortality_pct: String(curve.std_cum_mortality_pct ?? curve.stdCumMortalityPct ?? ''),
    });
    setModalOpen(true);
  };

  const openViewModal = async (curve) => {
    if (!companyId) return;
    setViewingCurve(curve);
    setViewModalOpen(true);
    setLoadingView(true);
    try {
      const detail = await breederApi.getBreedStandardCurve(companyId, curve.curve_id || curve._id);
      setViewingCurve(detail?.data || detail);
    } catch (err) {
      notify.error(err.message || 'Failed to load standard curve details.');
    } finally {
      setLoadingView(false);
    }
  };

  const openDeleteModal = (curve) => {
    setDeleteError('');
    setDeleteTarget(curve);
  };

  const handleConfirmDelete = async () => {
    if (!companyId || !deleteTarget || deleting) return;
    setDeleting(true);
    setDeleteError('');
    try {
      await breederApi.deleteBreedStandardCurve(companyId, deleteTarget._id || deleteTarget.curve_id);
      setDeleteTarget(null);
      notify.success('Standard curve deleted successfully.');
      if (curves.length === 1 && page > 1) {
        setPage((p) => Math.max(1, p - 1));
      } else {
        await loadData();
      }
    } catch (err) {
      setDeleteError(err.message || 'Failed to delete standard curve record.');
    } finally {
      setDeleting(false);
    }
  };

  const addCreateRow = () => {
    setCreateRows((prev) => [...prev, { ...EMPTY_WEEK_ROW }]);
  };

  const updateCreateRow = (idx, field, value) => {
    setCreateRows((prev) => prev.map((row, i) => (i === idx ? { ...row, [field]: value } : row)));
  };

  const removeCreateRow = (idx) => {
    setCreateRows((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev));
  };

  const readRows = () => {
    const seenWeeks = new Set();
    const cleanedRows = [];
    for (let i = 0; i < createRows.length; i += 1) {
      const row = createRows[i];
      const weekNum = Number(row.age_week);
      if (row.age_week === '' || !Number.isFinite(weekNum) || !Number.isInteger(weekNum) || weekNum < 1) {
        return { error: `Row #${i + 1}: Age Week must be a valid positive whole number (>= 1).` };
      }
      if (seenWeeks.has(weekNum)) {
        return { error: `Duplicate Age Week (${weekNum}) within the same breed is not allowed.` };
      }
      seenWeeks.add(weekNum);

      const hdpErr = validatePctInput(row.std_hdp_pct, `Week ${weekNum} Standard HDP %`);
      if (hdpErr) {
        return { error: hdpErr };
      }
      const hatchErr = validatePctInput(row.std_hatchable_egg_pct, `Week ${weekNum} Standard Hatchable Egg %`);
      if (hatchErr) {
        return { error: hatchErr };
      }
      const mortErr = validatePctInput(row.std_cum_mortality_pct, `Week ${weekNum} Standard Cumulative Mortality %`);
      if (mortErr) {
        return { error: mortErr };
      }

      cleanedRows.push({
        age_week: weekNum,
        std_hdp_pct: Number(row.std_hdp_pct),
        std_hatchable_egg_pct: Number(row.std_hatchable_egg_pct),
        std_cum_mortality_pct: Number(row.std_cum_mortality_pct),
      });
    }
    return { rows: cleanedRows };
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!companyId) return;
    setFormError('');

    if (!form.breed_master_id) {
      setFormError('Breed selection is required.');
      return;
    }

    if (editing?.curve_id || editing?._id) {
      const weekNum = Number(form.age_week);
      if (!Number.isFinite(weekNum) || !Number.isInteger(weekNum) || weekNum < 1) {
        setFormError('Age Week must be a valid positive whole number (>= 1).');
        return;
      }

      const hdpErr = validatePctInput(form.std_hdp_pct, 'Standard HDP %');
      if (hdpErr) {
        setFormError(hdpErr);
        return;
      }
      const hatchErr = validatePctInput(form.std_hatchable_egg_pct, 'Standard Hatchable Egg %');
      if (hatchErr) {
        setFormError(hatchErr);
        return;
      }
      const mortErr = validatePctInput(form.std_cum_mortality_pct, 'Standard Cumulative Mortality %');
      if (mortErr) {
        setFormError(mortErr);
        return;
      }

      setSaving(true);
      try {
        const payload = {
          breed_master_id: form.breed_master_id,
          age_week: weekNum,
          std_hdp_pct: Number(form.std_hdp_pct),
          std_hatchable_egg_pct: Number(form.std_hatchable_egg_pct),
          std_cum_mortality_pct: Number(form.std_cum_mortality_pct),
        };
        await breederApi.updateBreedStandardCurve(companyId, editing.curve_id || editing._id, payload);
        notify.success('Breeder-Breed Standard Curve Master record updated successfully.');
        setModalOpen(false);
        await loadData();
      } catch (err) {
        setFormError(err.message || 'Failed to save standard curve record.');
      } finally {
        setSaving(false);
      }
      return;
    }

    if (!Array.isArray(createRows) || createRows.length === 0) {
      setFormError('At least one week row is required.');
      return;
    }

    const { error: rowsError, rows: cleanedRows } = readRows();
    if (rowsError) {
      setFormError(rowsError);
      return;
    }

    setSaving(true);
    try {
      if (cleanedRows.length === 1) {
        await breederApi.createBreedStandardCurve(companyId, {
          breed_master_id: form.breed_master_id,
          ...cleanedRows[0],
        });
        notify.success('Breeder-Breed Standard Curve Master record created successfully.');
      } else {
        await breederApi.createBreedStandardCurvesBulk(companyId, {
          breed_master_id: form.breed_master_id,
          rows: cleanedRows,
        });
        notify.success(`${cleanedRows.length} Breeder-Breed Standard Curve Master records created successfully.`);
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      setFormError(err.message || 'Failed to save standard curve record.');
    } finally {
      setSaving(false);
    }
  };

  if (!companyId) {
    return (
      <div className="card" style={{ padding: '2rem', textAlign: 'center', color: '#64748b' }}>
        Select a company first to access Breeder-Breed Standard Curve Master.
      </div>
    );
  }

  return (
    <div className="breeder-page">
      <div className="breeder-page-header">
        <div>
          <h1 className="breeder-page-title">
            <TrendingUp size={22} style={{ color: '#059669', flexShrink: 0 }} aria-hidden="true" />
            <span>Breeder-Breed Standard Curve Master</span>
          </h1>
          <p className="breeder-page-subtitle">
            Store approved age-week expected performance standards per Breed Master under {selectedCompany.name}.
          </p>
        </div>

        {canCreate && (
          <button
            type="button"
            className="btn btn-primary breeder-modal-btn"
            onClick={openCreateModal}
          >
            <Plus size={16} aria-hidden="true" />
            <span>Add Standard Curve</span>
          </button>
        )}
      </div>

      {/* Policy Notice */}
      <div className="breeder-notice-banner">
        <Info size={16} style={{ color: '#2563eb', flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
        <span>
          Only approved breed-specific standards provided by the business/technical team should be entered here. Values are not auto-populated or assumed.
        </span>
      </div>

      {/* Search & Filters */}
      <div className="breeder-filter-bar">
        <div className="breeder-search-wrap">
          <Search size={15} style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} aria-hidden="true" />
          <input
            type="text"
            className="form-input"
            placeholder="Search by Curve ID or Breed Name..."
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
          />
        </div>

        <select
          className="form-select breeder-filter-control"
          aria-label="Filter by Breed"
          value={breedFilter}
          onChange={(e) => {
            setPage(1);
            setBreedFilter(e.target.value);
          }}
          style={{ width: 220 }}
        >
          <option value="">All Breeds</option>
          {breeds.map((b) => (
            <option key={b._id} value={b._id}>
              {b.breedName} ({b.breedCode})
            </option>
          ))}
        </select>

        <input
          type="number"
          min="1"
          step="1"
          className="form-input breeder-filter-control"
          aria-label="Filter by Age Week"
          placeholder="Filter Age Week..."
          value={weekFilter}
          onChange={(e) => {
            setPage(1);
            setWeekFilter(e.target.value);
          }}
          style={{ width: 155 }}
        />
      </div>

      {/* Standard Curve Table */}
      <div className="breeder-table-card">
        <div className="breeder-table-scroll">
          <table className="data-table breeder-data-table">
            <thead>
              <tr>
                <th>Curve ID</th>
                <th>Breed Name</th>
                <th style={{ textAlign: 'right' }}>Age Week</th>
                <th style={{ textAlign: 'right' }}>Standard HDP %</th>
                <th style={{ textAlign: 'right' }}>Standard Hatchable Egg %</th>
                <th style={{ textAlign: 'right' }}>Standard Cumulative Mortality %</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>
                    Loading Breeder-Breed Standard Curve Master records...
                  </td>
                </tr>
              ) : curves.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: '2.25rem 1rem', color: '#64748b' }}>
                    No approved Breed Standard Curve records found.
                  </td>
                </tr>
              ) : (
                curves.map((c) => {
                  const idStr = c.curve_id || c.curveCode || c._id || '';
                  const displayId = idStr.length > 12 ? `...${idStr.slice(-8)}` : idStr;

                  return (
                    <tr key={c._id || idStr}>
                      <td>
                        <span
                          title={idStr}
                          style={{
                            display: 'inline-block',
                            whiteSpace: 'nowrap',
                            fontFamily: 'monospace',
                            fontSize: '0.8rem',
                            fontWeight: 700,
                            color: '#065f46',
                            backgroundColor: '#ecfdf5',
                            padding: '2px 8px',
                            borderRadius: 4,
                          }}
                        >
                          {displayId}
                        </span>
                      </td>
                      <td style={{ fontWeight: 600, color: '#0f172a' }}>
                        {c.breed ? `${c.breed.breedName} (${c.breed.breedCode})` : '-'}
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                        Week {c.age_week ?? c.ageWeek}
                      </td>
                      <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: '#059669', fontWeight: 600 }}>
                        {c.std_hdp_pct ?? c.stdHdpPct}%
                      </td>
                      <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: '#2563eb', fontWeight: 600 }}>
                        {c.std_hatchable_egg_pct ?? c.stdHatchableEggPct}%
                      </td>
                      <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: '#dc2626', fontWeight: 600 }}>
                        {c.std_cum_mortality_pct ?? c.stdCumMortalityPct}%
                      </td>
                      <td className="breeder-actions-cell">
                        <button
                          type="button"
                          className="btn btn-sm btn-secondary breeder-action-btn"
                          title="View Standard Curve"
                          aria-label={`View curve Week ${c.age_week ?? c.ageWeek}`}
                          onClick={() => openViewModal(c)}
                        >
                          <Eye size={14} aria-hidden="true" />
                        </button>
                        {canUpdate && (
                          <button
                            type="button"
                            className="btn btn-sm btn-secondary breeder-action-btn"
                            title="Edit Standard Curve"
                            aria-label={`Edit curve Week ${c.age_week ?? c.ageWeek}`}
                            onClick={() => openEditModal(c)}
                          >
                            <Edit2 size={14} aria-hidden="true" />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            className="btn btn-sm btn-secondary breeder-action-btn"
                            title="Delete Standard Curve"
                            aria-label={`Delete curve Week ${c.age_week ?? c.ageWeek}`}
                            onClick={() => openDeleteModal(c)}
                            style={{ color: '#dc2626' }}
                          >
                            <Trash2 size={14} aria-hidden="true" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        <div className="breeder-pagination-bar">
          <span>
            Total: <strong>{pagination.total}</strong> record(s) &bull; Page <strong>{pagination.page}</strong> of{' '}
            <strong>{pagination.pages}</strong>
          </span>
          <div style={{ display: 'flex', gap: '0.4rem' }}>
            <button
              type="button"
              className="btn btn-sm btn-secondary"
              disabled={pagination.page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
            >
              <ChevronLeft size={14} aria-hidden="true" /> Prev
            </button>
            <button
              type="button"
              className="btn btn-sm btn-secondary"
              disabled={pagination.page >= pagination.pages}
              onClick={() => setPage((p) => Math.min(pagination.pages, p + 1))}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
            >
              Next <ChevronRight size={14} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* Add / Edit Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          editing
            ? `Edit Breeder-Breed Standard Curve Master — Week ${editing.age_week ?? editing.ageWeek}`
            : 'Add Standard Curve — Breeder-Breed Standard Curve Master'
        }
        maxWidth={editing ? '640px' : '780px'}
        className={editing ? 'breeder-modal' : 'breeder-modal breeder-modal-lg'}
      >
        <StepperForm steps={CURVE_STEPS} getErrors={() => (editing ? {} : { curveRows: readRows().error })} onSubmit={handleSave}>
          <div className="modal-body">
            {formError && (
              <div role="alert" className="breeder-error-banner">
                {formError}
              </div>
            )}

            <FormStep id="breed" className="breeder-form-grid">
              <div className={editing ? 'breeder-field breeder-field-full' : 'breeder-field'}>
                <label className="form-label breeder-field-label" htmlFor="curve-pk-id">
                  Curve ID
                </label>
                <input
                  id="curve-pk-id"
                  className="form-input"
                  value={
                    loadingCode
                      ? 'Generating...'
                      : !editing && createRows.length > 1 && form.curve_id
                        ? `${form.curve_id} (+${createRows.length - 1} more)`
                        : form.curve_id
                  }
                  disabled
                  readOnly
                  style={{
                    fontFamily: 'monospace',
                    fontWeight: 700,
                    backgroundColor: '#f1f5f9',
                    borderColor: '#cbd5e1',
                    color: '#1e293b',
                    cursor: 'not-allowed',
                  }}
                />
              </div>

              <div className="breeder-field">
                <label className="form-label required breeder-field-label" htmlFor="curve-breed-select">
                  Breed Master 
                </label>
                <select
                  id="curve-breed-select"
                  className="form-select"
                  value={form.breed_master_id}
                  onChange={(e) => setForm((p) => ({ ...p, breed_master_id: e.target.value }))}
                  required
                >
                  <option value="">Select Breed</option>
                  {breeds.map((b) => (
                    <option key={b._id} value={b._id}>
                      {b.breedName} ({b.breedCode})
                    </option>
                  ))}
                </select>
              </div>

            </FormStep>

            <FormStep id="standards" className="breeder-form-grid">
              {editing ? (
                <>
                  <div className="breeder-field">
                    <label className="form-label required breeder-field-label" htmlFor="curve-age-week">
                      Age Week (age_week)
                    </label>
                    <input
                      id="curve-age-week"
                      type="number"
                      min="1"
                      step="1"
                      className="form-input"
                      value={form.age_week}
                      onChange={(e) => setForm((p) => ({ ...p, age_week: e.target.value }))}
                      placeholder="Enter age in weeks"
                      required
                    />
                  </div>

                  <div className="breeder-field">
                    <label className="form-label required breeder-field-label" htmlFor="curve-std-hdp">
                      Standard HDP % (std_hdp_pct)
                    </label>
                    <input
                      id="curve-std-hdp"
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      className="form-input"
                      value={form.std_hdp_pct}
                      onChange={(e) => setForm((p) => ({ ...p, std_hdp_pct: e.target.value }))}
                      placeholder="0.00 - 100.00"
                      required
                    />
                  </div>

                  <div className="breeder-field">
                    <label className="form-label required breeder-field-label" htmlFor="curve-std-hatch">
                      Standard Hatchable Egg %
                    </label>
                    <input
                      id="curve-std-hatch"
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      className="form-input"
                      value={form.std_hatchable_egg_pct}
                      onChange={(e) => setForm((p) => ({ ...p, std_hatchable_egg_pct: e.target.value }))}
                      placeholder="0.00 - 100.00"
                      required
                    />
                  </div>

                  <div className="breeder-field breeder-field-full">
                    <label className="form-label required breeder-field-label" htmlFor="curve-std-mort">
                      Standard Cumulative Mortality % (std_cum_mortality_pct)
                    </label>
                    <input
                      id="curve-std-mort"
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      className="form-input"
                      value={form.std_cum_mortality_pct}
                      onChange={(e) => setForm((p) => ({ ...p, std_cum_mortality_pct: e.target.value }))}
                      placeholder="0.00 - 100.00"
                      required
                    />
                  </div>
                </>
              ) : (
                <div className="breeder-field breeder-field-full" style={{ marginTop: 6 }} data-field="curveRows" data-review-label="Week-wise standard rows" data-review-value={`${createRows.length} ${createRows.length === 1 ? 'week' : 'weeks'} (${createRows.map((r) => r.age_week).filter(Boolean).join(', ')})`}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      marginBottom: 8,
                      gap: 8,
                      flexWrap: 'wrap',
                    }}
                  >
                    <span className="form-label breeder-field-label" style={{ marginBottom: 0 }}>
                      Week-Wise Standard Rows (no default values pre-filled)
                    </span>
                    <button
                      type="button"
                      className="btn btn-sm btn-secondary"
                      onClick={addCreateRow}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                    >
                      <Plus size={14} aria-hidden="true" />
                      <span>Add Week Row</span>
                    </button>
                  </div>
                  <div className="breeder-table-card" style={{ maxHeight: 280, overflowY: 'auto' }}>
                    <div className="breeder-table-scroll">
                      <table className="data-table breeder-data-table" style={{ fontSize: '0.82rem' }}>
                        <thead>
                          <tr>
                            <th>Week # *</th>
                            <th>Expected HDP % *</th>
                            <th>Hatchable Egg % *</th>
                            <th>Normal Cum. Mort. % *</th>
                            <th style={{ width: 48 }} />
                          </tr>
                        </thead>
                        <tbody>
                          {createRows.map((row, idx) => (
                            <tr key={idx}>
                              <td>
                                <input
                                  type="number"
                                  min="1"
                                  step="1"
                                  className="form-input"
                                  aria-label={`Row ${idx + 1} Age Week`}
                                  placeholder="e.g. 24"
                                  style={{ width: 92, height: 34 }}
                                  value={row.age_week}
                                  onChange={(e) => updateCreateRow(idx, 'age_week', e.target.value)}
                                  required
                                />
                              </td>
                              <td>
                                <input
                                  type="number"
                                  min="0"
                                  max="100"
                                  step="0.01"
                                  className="form-input"
                                  aria-label={`Row ${idx + 1} Standard HDP %`}
                                  placeholder="0.00 - 100"
                                  style={{ width: 120, height: 34 }}
                                  value={row.std_hdp_pct}
                                  onChange={(e) => updateCreateRow(idx, 'std_hdp_pct', e.target.value)}
                                  required
                                />
                              </td>
                              <td>
                                <input
                                  type="number"
                                  min="0"
                                  max="100"
                                  step="0.01"
                                  className="form-input"
                                  aria-label={`Row ${idx + 1} Standard Hatchable Egg %`}
                                  placeholder="0.00 - 100"
                                  style={{ width: 128, height: 34 }}
                                  value={row.std_hatchable_egg_pct}
                                  onChange={(e) => updateCreateRow(idx, 'std_hatchable_egg_pct', e.target.value)}
                                  required
                                />
                              </td>
                              <td>
                                <input
                                  type="number"
                                  min="0"
                                  max="100"
                                  step="0.01"
                                  className="form-input"
                                  aria-label={`Row ${idx + 1} Standard Cumulative Mortality %`}
                                  placeholder="0.00 - 100"
                                  style={{ width: 136, height: 34 }}
                                  value={row.std_cum_mortality_pct}
                                  onChange={(e) => updateCreateRow(idx, 'std_cum_mortality_pct', e.target.value)}
                                  required
                                />
                              </td>
                              <td style={{ textAlign: 'center' }}>
                                {createRows.length > 1 && (
                                  <button
                                    type="button"
                                    className="btn btn-sm btn-secondary breeder-action-btn"
                                    onClick={() => removeCreateRow(idx)}
                                    style={{ color: '#dc2626' }}
                                    title="Remove Row"
                                    aria-label={`Remove Row ${idx + 1}`}
                                  >
                                    <Trash2 size={14} aria-hidden="true" />
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}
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
                <span>{saving ? 'Saving...' : 'Save Standard Curve'}</span>
              </button>
            </StepperActions>
          </div>
        </StepperForm>
      </Modal>

      {/* View Modal */}
      <Modal
        isOpen={viewModalOpen}
        onClose={() => setViewModalOpen(false)}
        title="View Breeder-Breed Standard Curve Master"
        maxWidth="640px"
        className="breeder-modal"
      >
        {loadingView && !viewingCurve ? (
          <div className="modal-body" style={{ textAlign: 'center', color: '#64748b' }}>Loading standard curve details...</div>
        ) : viewingCurve ? (
          <>
            <div className="modal-body">
              <div className="breeder-detail-grid">
                <div>
                  <div className="breeder-detail-label">Curve ID (curve_id)</div>
                  <div className="breeder-detail-value" style={{ fontFamily: 'monospace', fontSize: '0.84rem' }}>
                    {viewingCurve.curve_id || viewingCurve._id}
                  </div>
                </div>
                <div>
                  <div className="breeder-detail-label">Breed Master (breed_master_id)</div>
                  <div className="breeder-detail-value">
                    {viewingCurve.breed ? `${viewingCurve.breed.breedName} (${viewingCurve.breed.breedCode})` : '-'}
                    {viewingCurve.breed_master_id ? (
                      <div style={{ fontFamily: 'monospace', fontSize: '0.72rem', color: '#64748b', marginTop: 2 }}>
                        {viewingCurve.breed_master_id}
                      </div>
                    ) : null}
                  </div>
                </div>
                <div>
                  <div className="breeder-detail-label">Age Week (age_week)</div>
                  <div className="breeder-detail-value">
                    Week {viewingCurve.age_week ?? viewingCurve.ageWeek}
                  </div>
                </div>
                <div>
                  <div className="breeder-detail-label">Standard HDP %</div>
                  <div className="breeder-detail-value" style={{ color: '#059669' }}>
                    {viewingCurve.std_hdp_pct ?? viewingCurve.stdHdpPct}%
                  </div>
                </div>
                <div>
                  <div className="breeder-detail-label">Standard Hatchable Egg %</div>
                  <div className="breeder-detail-value" style={{ color: '#2563eb' }}>
                    {viewingCurve.std_hatchable_egg_pct ?? viewingCurve.stdHatchableEggPct}%
                  </div>
                </div>
                <div>
                  <div className="breeder-detail-label">Standard Cumulative Mortality %</div>
                  <div className="breeder-detail-value" style={{ color: '#dc2626' }}>
                    {viewingCurve.std_cum_mortality_pct ?? viewingCurve.stdCumMortalityPct}%
                  </div>
                </div>
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary breeder-modal-btn" onClick={() => setViewModalOpen(false)}>
                Close
              </button>
            </div>
          </>
        ) : null}
      </Modal>

      <BreederDeleteModal
        isOpen={Boolean(deleteTarget)}
        title="Delete Breed Standard Curve"
        recordLabel={
          deleteTarget
            ? `${deleteTarget.curve_id || deleteTarget.curveCode || ''} — ${deleteTarget.breed?.breedName || 'Breed'} (Week ${deleteTarget.age_week ?? deleteTarget.ageWeek})`
            : ''
        }
        deleting={deleting}
        error={deleteError}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
