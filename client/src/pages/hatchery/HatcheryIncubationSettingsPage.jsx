import React, { useState, useEffect, useCallback } from 'react';
import {
  Thermometer,
  Plus,
  Search,
  Eye,
  Edit2,
  Power,
  Trash2,
  Save,
  RefreshCw,
} from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useBranch } from '../../context/BranchContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useNotification } from '../../context/NotificationContext.jsx';
import { hatcheryApi } from '../../api/hatchery.js';
import Modal, { ModalBody, ModalFooter } from '../../components/common/Modal.jsx';
import AutoCodeField from '../../components/common/AutoCodeField.jsx';
import { LoadingState, EmptyState, ErrorBanner } from '../../components/common/Feedback.jsx';
import StepperForm, { FormReview, FormStep, StepperActions } from '../../components/common/StepperForm.jsx';

const SETTING_STEPS = [
  { id: 'profile', title: 'Profile', subtitle: 'Branch, name, breed' },
  { id: 'climate', title: 'Temperature & Humidity', subtitle: 'Setter and hatcher' },
  { id: 'schedule', title: 'Turning & Days', subtitle: 'Turning and key days' },
  { id: 'protocols', title: 'Protocols & Status', subtitle: 'Cooling, fumigation' },
  { id: 'review', title: 'Review & Save', subtitle: 'Check and save' },
];

const EMPTY_FORM = {
  branchId: '',
  settingCode: '',
  settingName: '',
  breed: '',
  tempUnit: 'C',
  setterTemperature: '',
  setterTemperatureMin: '',
  setterTemperatureMax: '',
  hatcherTemperature: '',
  hatcherTemperatureMin: '',
  hatcherTemperatureMax: '',
  setterHumidityPct: '',
  setterHumidityMinPct: '',
  setterHumidityMaxPct: '',
  hatcherHumidityPct: '',
  hatcherHumidityMinPct: '',
  hatcherHumidityMaxPct: '',
  turningIntervalMinutes: '',
  turningFrequencyPerDay: '',
  turningAngleDegrees: '',
  expectedCandlingDay: '',
  expectedTransferDay: '',
  expectedHatchDay: '',
  ventilationCo2MaxPpm: '',
  coolingProtocol: '',
  fumigationProtocol: '',
  remarks: '',
  isDefault: false,
  status: 'active',
};

export default function HatcheryIncubationSettingsPage() {
  const { selectedCompany } = useCompany();
  const { selectedBranch, authorizedBranches, loadingBranches, hasNoAssignedBranches } = useBranch();
  const { hasPermission } = useAuth();
  const { notify } = useNotification();

  const companyId = selectedCompany?._id;
  const activeBranchId = selectedBranch?._id || '';

  const canCreate = hasPermission('hatchery_masters.create');
  const canUpdate = hasPermission('hatchery_masters.update');
  const canDelete = hasPermission('hatchery_masters.delete');

  const [settings, setSettings] = useState([]);
  const [breeds, setBreeds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [loadingCode, setLoadingCode] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const [viewing, setViewing] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    if (!companyId || loadingBranches) {
      setLoading(false);
      return;
    }
    if (hasNoAssignedBranches) {
      setError('No operational Hatchery branch is assigned to your user account.');
      setSettings([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError('');
    try {
      const [listRes, lookupRes] = await Promise.all([
        hatcheryApi.listIncubationSettings(companyId, {
          branchId: activeBranchId || undefined,
          status: statusFilter || undefined,
          search: search.trim() || undefined,
          limit: 50,
        }),
        hatcheryApi.getLookups(companyId, { branchId: activeBranchId || undefined }).catch(() => ({})),
      ]);
      setSettings(listRes?.settings || []);
      setBreeds(lookupRes?.breeds || []);
    } catch (err) {
      setError(err?.message || 'Failed to load incubation settings.');
    } finally {
      setLoading(false);
    }
  }, [companyId, loadingBranches, hasNoAssignedBranches, activeBranchId, statusFilter, search]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const fetchNextCode = async (branchIdVal) => {
    if (!companyId || !branchIdVal) return;
    setLoadingCode(true);
    try {
      const res = await hatcheryApi.getNextIncubationSettingCode(companyId, { branchId: branchIdVal });
      setForm((p) => ({ ...p, settingCode: res?.code || '' }));
    } catch {
      // ignore preview error
    } finally {
      setLoadingCode(false);
    }
  };

  const openCreateModal = async () => {
    const defaultBr =
      activeBranchId ||
      authorizedBranches.find((b) => /hatchery|anuppur/i.test(b.name))?._id ||
      authorizedBranches[0]?._id ||
      '';
    setEditing(null);
    setForm({ ...EMPTY_FORM, branchId: defaultBr });
    setFormError('');
    setModalOpen(true);
    if (defaultBr) {
      await fetchNextCode(defaultBr);
    }
  };

  const openEditModal = (doc) => {
    setEditing(doc);
    setFormError('');
    setForm({
      branchId: doc.branch?._id || doc.branch || '',
      settingCode: doc.settingCode || '',
      settingName: doc.settingName || '',
      breed: doc.breed?._id || doc.breed || '',
      tempUnit: doc.tempUnit || 'C',
      setterTemperature: doc.setterTemperature ?? '',
      setterTemperatureMin: doc.setterTemperatureMin ?? '',
      setterTemperatureMax: doc.setterTemperatureMax ?? '',
      hatcherTemperature: doc.hatcherTemperature ?? '',
      hatcherTemperatureMin: doc.hatcherTemperatureMin ?? '',
      hatcherTemperatureMax: doc.hatcherTemperatureMax ?? '',
      setterHumidityPct: doc.setterHumidityPct ?? '',
      setterHumidityMinPct: doc.setterHumidityMinPct ?? '',
      setterHumidityMaxPct: doc.setterHumidityMaxPct ?? '',
      hatcherHumidityPct: doc.hatcherHumidityPct ?? '',
      hatcherHumidityMinPct: doc.hatcherHumidityMinPct ?? '',
      hatcherHumidityMaxPct: doc.hatcherHumidityMaxPct ?? '',
      turningIntervalMinutes: doc.turningIntervalMinutes ?? '',
      turningFrequencyPerDay: doc.turningFrequencyPerDay ?? '',
      turningAngleDegrees: doc.turningAngleDegrees ?? '',
      expectedCandlingDay: doc.expectedCandlingDay ?? '',
      expectedTransferDay: doc.expectedTransferDay ?? '',
      expectedHatchDay: doc.expectedHatchDay ?? '',
      ventilationCo2MaxPpm: doc.ventilationCo2MaxPpm ?? '',
      coolingProtocol: doc.coolingProtocol || '',
      fumigationProtocol: doc.fumigationProtocol || '',
      remarks: doc.remarks || '',
      isDefault: Boolean(doc.isDefault),
      status: doc.status || 'active',
    });
    setModalOpen(true);
  };

  // The rules of handleSave, tied to their fields
  const collectErrors = () => {
    const errs = {};
    if (!form.settingName.trim()) errs.settingName = 'Setting name is required.';
    if (Number(form.expectedCandlingDay) > Number(form.expectedTransferDay)) {
      errs.expectedTransferDay = 'Transfer Day cannot be before Candling Day.';
    }
    if (Number(form.expectedTransferDay) > Number(form.expectedHatchDay)) {
      errs.expectedHatchDay = 'Hatch Day cannot be before Transfer Day.';
    }
    return errs;
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!companyId) return;

    if (!form.branchId) {
      setFormError('Branch is required.');
      return;
    }
    if (!form.settingName.trim()) {
      setFormError('Setting name is required.');
      return;
    }

    const candlingDay = Number(form.expectedCandlingDay);
    const transferDay = Number(form.expectedTransferDay);
    const hatchDay = Number(form.expectedHatchDay);
    if (
      !Number.isInteger(candlingDay) ||
      !Number.isInteger(transferDay) ||
      !Number.isInteger(hatchDay) ||
      candlingDay < 1 ||
      candlingDay > transferDay ||
      transferDay > hatchDay
    ) {
      setFormError('Days must be positive integers satisfying: Candling Day <= Transfer Day <= Hatch Day.');
      return;
    }

    const optionalNum = (v) => (v === '' || v === null || v === undefined ? null : Number(v));

    setSaving(true);
    setFormError('');
    try {
      const payload = {
        branchId: form.branchId,
        ...(!editing && form.settingCode.trim() ? { settingCode: form.settingCode.trim().toUpperCase() } : {}),
        settingName: form.settingName.trim(),
        breed: form.breed || null,
        tempUnit: form.tempUnit,
        setterTemperature: Number(form.setterTemperature),
        setterTemperatureMin: optionalNum(form.setterTemperatureMin),
        setterTemperatureMax: optionalNum(form.setterTemperatureMax),
        hatcherTemperature: Number(form.hatcherTemperature),
        hatcherTemperatureMin: optionalNum(form.hatcherTemperatureMin),
        hatcherTemperatureMax: optionalNum(form.hatcherTemperatureMax),
        setterHumidityPct: Number(form.setterHumidityPct),
        setterHumidityMinPct: optionalNum(form.setterHumidityMinPct),
        setterHumidityMaxPct: optionalNum(form.setterHumidityMaxPct),
        hatcherHumidityPct: Number(form.hatcherHumidityPct),
        hatcherHumidityMinPct: optionalNum(form.hatcherHumidityMinPct),
        hatcherHumidityMaxPct: optionalNum(form.hatcherHumidityMaxPct),
        turningIntervalMinutes: Number(form.turningIntervalMinutes),
        turningFrequencyPerDay: optionalNum(form.turningFrequencyPerDay),
        turningAngleDegrees: optionalNum(form.turningAngleDegrees),
        expectedCandlingDay: candlingDay,
        expectedTransferDay: transferDay,
        expectedHatchDay: hatchDay,
        ventilationCo2MaxPpm: optionalNum(form.ventilationCo2MaxPpm),
        coolingProtocol: form.coolingProtocol.trim(),
        fumigationProtocol: form.fumigationProtocol.trim(),
        remarks: form.remarks.trim(),
        isDefault: Boolean(form.isDefault),
        status: form.status,
      };

      if (editing) {
        await hatcheryApi.updateIncubationSetting(companyId, editing._id, payload);
        notify.success('Incubation setting updated.');
      } else {
        await hatcheryApi.createIncubationSetting(companyId, payload);
        notify.success('Incubation setting created.');
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      setFormError(err?.message || 'Failed to save incubation setting.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (doc) => {
    const nextStatus = doc.status === 'active' ? 'inactive' : 'active';
    try {
      await hatcheryApi.updateIncubationSettingStatus(companyId, doc._id, nextStatus);
      notify.success(`Incubation setting marked ${nextStatus}.`);
      await loadData();
    } catch (err) {
      notify.error(err?.message || 'Failed to update status.');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await hatcheryApi.deleteIncubationSetting(companyId, deleteTarget._id);
      notify.success('Incubation setting deleted.');
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      notify.error(err?.message || 'Failed to delete incubation setting.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div style={{ padding: '1.25rem', maxWidth: '1240px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: 'var(--color-primary-light, #eff6ff)', color: 'var(--color-primary, #2563eb)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Thermometer size={20} />
          </div>
          <div>
            <h1 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 700 }}>Incubation Settings Master</h1>
            <p style={{ margin: '0.15rem 0 0', fontSize: '0.84rem', color: 'var(--text-muted, #64748b)' }}>
              Configurable temperature, humidity, turning frequency, and expected candling/transfer/hatch days per branch.
            </p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button type="button" className="btn btn-secondary" onClick={loadData} title="Refresh">
            <RefreshCw size={15} />
          </button>
          {canCreate && (
            <button type="button" className="btn btn-primary" onClick={openCreateModal} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <Plus size={16} />
              <span>Add Incubation Setting</span>
            </button>
          )}
        </div>
      </div>

      <div className="card" style={{ padding: '0.9rem', display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center' }}>
        <div style={{ position: 'relative', flex: '1 1 240px' }}>
          <Search size={15} style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: '#64748b' }} />
          <input
            type="text"
            className="form-control"
            style={{ paddingLeft: '2.2rem' }}
            placeholder="Search by code, setting name, fumigation protocol..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select className="form-control" style={{ width: '160px' }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="">All Status</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
      </div>

      {error && <ErrorBanner message={error} />}

      {loading ? (
        <LoadingState message="Loading incubation settings..." />
      ) : settings.length === 0 ? (
        <EmptyState
          title="No Incubation Settings Configured"
          message="Create a branch-scoped incubation profile specifying temperature, humidity, turning, and milestone days."
        />
      ) : (
        <div className="card" style={{ overflowX: 'auto' }}>
          <table className="data-table" style={{ width: '100%' }}>
            <thead>
              <tr>
                <th>Code</th>
                <th>Setting Name</th>
                <th>Branch</th>
                <th>Breed</th>
                <th>Setter (Temp / Hum)</th>
                <th>Hatcher (Temp / Hum)</th>
                <th>Turning</th>
                <th>Days (C / T / H)</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {settings.map((s) => (
                <tr key={s._id}>
                  <td style={{ fontWeight: 600, fontFamily: 'monospace', whiteSpace: 'nowrap' }}>{s.settingCode}</td>
                  <td style={{ fontWeight: 600 }}>
                    {s.settingName}{' '}
                    {s.isDefault && (
                      <span style={{ fontSize: '0.7rem', padding: '0.1rem 0.45rem', borderRadius: '999px', background: '#dbeafe', color: '#1d4ed8', marginLeft: '0.25rem' }}>
                        Default
                      </span>
                    )}
                  </td>
                  <td>{s.branch ? `${s.branch.name} (${s.branch.code})` : '—'}</td>
                  <td>{s.breed ? s.breed.breedName : 'All Breeds'}</td>
                  <td>{s.setterTemperature}°{s.tempUnit} / {s.setterHumidityPct}%</td>
                  <td>{s.hatcherTemperature}°{s.tempUnit} / {s.hatcherHumidityPct}%</td>
                  <td>Every {s.turningIntervalMinutes}m</td>
                  <td>Day {s.expectedCandlingDay} / {s.expectedTransferDay} / {s.expectedHatchDay}</td>
                  <td>
                    <span
                      style={{
                        padding: '0.18rem 0.55rem',
                        borderRadius: '999px',
                        fontSize: '0.76rem',
                        fontWeight: 600,
                        background: s.status === 'active' ? '#dcfce7' : '#f1f5f9',
                        color: s.status === 'active' ? '#166534' : '#475569',
                      }}
                    >
                      {s.status === 'active' ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    <div style={{ display: 'inline-flex', justifyContent: 'flex-end', gap: '0.35rem', width: '100%' }}>
                      <button type="button" className="btn-icon" title="View Details" aria-label={`View ${s.settingCode}`} onClick={() => setViewing(s)}>
                        <Eye size={15} />
                      </button>
                      {canUpdate && (
                        <>
                          <button type="button" className="btn-icon" style={{ color: '#2563eb' }} title="Edit" aria-label={`Edit ${s.settingCode}`} onClick={() => openEditModal(s)}>
                            <Edit2 size={15} />
                          </button>
                          <button
                            type="button"
                            className="btn-icon"
                            style={{ color: s.status === 'active' ? '#d97706' : '#059669' }}
                            title={s.status === 'active' ? 'Deactivate' : 'Activate'}
                            aria-label={`${s.status === 'active' ? 'Deactivate' : 'Activate'} ${s.settingCode}`}
                            onClick={() => handleToggleStatus(s)}
                          >
                            <Power size={15} />
                          </button>
                        </>
                      )}
                      {canDelete && (
                        <button type="button" className="btn-icon" style={{ color: '#dc2626' }} title="Delete" aria-label={`Delete ${s.settingCode}`} onClick={() => setDeleteTarget(s)}>
                          <Trash2 size={15} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Incubation Setting — ${editing.settingCode}` : 'Create Incubation Setting'}
        size="lg"
      >
        <StepperForm steps={SETTING_STEPS} getErrors={collectErrors} onSubmit={handleSave}>
          <ModalBody style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
            {formError && <ErrorBanner message={formError} />}

            <FormStep id="profile" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.8rem' }}>
              <div className="form-group">
                <label className="form-label">Branch *</label>
                <select
                  className="form-control"
                  value={form.branchId}
                  disabled={Boolean(editing) || Boolean(activeBranchId)}
                  onChange={async (e) => {
                    const nextBr = e.target.value;
                    setForm((p) => ({ ...p, branchId: nextBr }));
                    if (!editing && nextBr) await fetchNextCode(nextBr);
                  }}
                  required
                >
                  <option value="">Select Branch...</option>
                  {authorizedBranches.map((b) => (
                    <option key={b._id} value={b._id}>
                      {b.name} ({b.code})
                    </option>
                  ))}
                </select>
              </div>

              <AutoCodeField
                label="Setting Code"
                value={form.settingCode}
                onChange={(val) => setForm((p) => ({ ...p, settingCode: val }))}
                loading={loadingCode}
                disabled={Boolean(editing)}
                placeholder="Auto-generated"
              />

              <div className="form-group">
                <label className="form-label">Setting Name *</label>
                <input
                  type="text"
                  className="form-control"
                  data-field="settingName"
                  value={form.settingName}
                  onChange={(e) => setForm((p) => ({ ...p, settingName: e.target.value }))}
                  placeholder="e.g. Broiler Parent Profile"
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label">Breed (Optional)</label>
                <select className="form-control" value={form.breed} onChange={(e) => setForm((p) => ({ ...p, breed: e.target.value }))}>
                  <option value="">All / Generic Breeds</option>
                  {breeds.map((b) => (
                    <option key={b._id} value={b._id}>
                      {b.breedName} ({b.breedCode})
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label className="form-label">Temp Unit</label>
                <select className="form-control" value={form.tempUnit} onChange={(e) => setForm((p) => ({ ...p, tempUnit: e.target.value }))}>
                  <option value="C">Celsius (°C)</option>
                  <option value="F">Fahrenheit (°F)</option>
                </select>
              </div>

            </FormStep>

            <FormStep id="climate" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.8rem' }}>
              <div className="form-group">
                <label className="form-label">Setter Temp *</label>
                <input type="number" step="0.01" className="form-control" value={form.setterTemperature} onChange={(e) => setForm((p) => ({ ...p, setterTemperature: e.target.value }))} required />
              </div>

              <div className="form-group">
                <label className="form-label">Setter Temp Min / Max</label>
                <div style={{ display: 'flex', gap: '0.4rem' }}>
                  <input type="number" step="0.01" placeholder="Min" className="form-control" value={form.setterTemperatureMin} onChange={(e) => setForm((p) => ({ ...p, setterTemperatureMin: e.target.value }))} />
                  <input type="number" step="0.01" placeholder="Max" className="form-control" value={form.setterTemperatureMax} onChange={(e) => setForm((p) => ({ ...p, setterTemperatureMax: e.target.value }))} />
                </div>
              </div>

              <div className="form-group">
                <label className="form-label">Setter Humidity (%) *</label>
                <input type="number" step="0.1" min={1} max={100} className="form-control" value={form.setterHumidityPct} onChange={(e) => setForm((p) => ({ ...p, setterHumidityPct: e.target.value }))} required />
              </div>

              <div className="form-group">
                <label className="form-label">Hatcher Temp *</label>
                <input type="number" step="0.01" className="form-control" value={form.hatcherTemperature} onChange={(e) => setForm((p) => ({ ...p, hatcherTemperature: e.target.value }))} required />
              </div>

              <div className="form-group">
                <label className="form-label">Hatcher Temp Min / Max</label>
                <div style={{ display: 'flex', gap: '0.4rem' }}>
                  <input type="number" step="0.01" placeholder="Min" className="form-control" value={form.hatcherTemperatureMin} onChange={(e) => setForm((p) => ({ ...p, hatcherTemperatureMin: e.target.value }))} />
                  <input type="number" step="0.01" placeholder="Max" className="form-control" value={form.hatcherTemperatureMax} onChange={(e) => setForm((p) => ({ ...p, hatcherTemperatureMax: e.target.value }))} />
                </div>
              </div>

              <div className="form-group">
                <label className="form-label">Hatcher Humidity (%) *</label>
                <input type="number" step="0.1" min={1} max={100} className="form-control" value={form.hatcherHumidityPct} onChange={(e) => setForm((p) => ({ ...p, hatcherHumidityPct: e.target.value }))} required />
              </div>

            </FormStep>

            <FormStep id="schedule" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.8rem' }}>
              <div className="form-group">
                <label className="form-label">Turning Interval (Mins) *</label>
                <input type="number" min={1} max={1440} className="form-control" value={form.turningIntervalMinutes} onChange={(e) => setForm((p) => ({ ...p, turningIntervalMinutes: e.target.value }))} required />
              </div>

              <div className="form-group">
                <label className="form-label">Turning Freq / Day</label>
                <input type="number" step="0.1" min={0} className="form-control" value={form.turningFrequencyPerDay} onChange={(e) => setForm((p) => ({ ...p, turningFrequencyPerDay: e.target.value }))} placeholder="Auto if blank" />
              </div>

              <div className="form-group">
                <label className="form-label">Turning Angle (°)</label>
                <input type="number" step="0.1" min={0} max={90} className="form-control" value={form.turningAngleDegrees} onChange={(e) => setForm((p) => ({ ...p, turningAngleDegrees: e.target.value }))} />
              </div>

              <div className="form-group">
                <label className="form-label">Expected Candling Day *</label>
                <input type="number" min={1} max={60} step={1} className="form-control" value={form.expectedCandlingDay} onChange={(e) => setForm((p) => ({ ...p, expectedCandlingDay: e.target.value }))} required />
              </div>

              <div className="form-group">
                <label className="form-label">Expected Transfer Day *</label>
                <input type="number" min={1} max={60} step={1} className="form-control" data-field="expectedTransferDay" value={form.expectedTransferDay} onChange={(e) => setForm((p) => ({ ...p, expectedTransferDay: e.target.value }))} required />
              </div>

              <div className="form-group">
                <label className="form-label">Expected Hatch Day *</label>
                <input type="number" min={1} max={60} step={1} className="form-control" data-field="expectedHatchDay" value={form.expectedHatchDay} onChange={(e) => setForm((p) => ({ ...p, expectedHatchDay: e.target.value }))} required />
              </div>

            </FormStep>

            <FormStep id="protocols" style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.8rem' }}>
              <div className="form-group">
                <label className="form-label">Max CO2 (ppm)</label>
                <input type="number" min={0} className="form-control" value={form.ventilationCo2MaxPpm} onChange={(e) => setForm((p) => ({ ...p, ventilationCo2MaxPpm: e.target.value }))} />
              </div>

              <div className="form-group">
                <label className="form-label">Status</label>
                <select className="form-control" value={form.status} onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>

              <div className="form-group" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', paddingTop: '1.6rem' }}>
                <input id="settingIsDefault" type="checkbox" checked={form.isDefault} onChange={(e) => setForm((p) => ({ ...p, isDefault: e.target.checked }))} />
                <label htmlFor="settingIsDefault" style={{ margin: 0, cursor: 'pointer' }}>Default Profile for Branch</label>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.8rem' }}>
              <div className="form-group">
                <label className="form-label">Cooling Protocol</label>
                <input type="text" className="form-control" value={form.coolingProtocol} onChange={(e) => setForm((p) => ({ ...p, coolingProtocol: e.target.value }))} />
              </div>
              <div className="form-group">
                <label className="form-label">Fumigation Protocol</label>
                <input type="text" className="form-control" value={form.fumigationProtocol} onChange={(e) => setForm((p) => ({ ...p, fumigationProtocol: e.target.value }))} />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">Remarks</label>
              <textarea rows={2} className="form-control" value={form.remarks} onChange={(e) => setForm((p) => ({ ...p, remarks: e.target.value }))} />
            </div>
            </FormStep>

            <FormStep id="review">
              <FormReview />
            </FormStep>
          </ModalBody>

          <ModalFooter>
            <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Cancel</button>
            <StepperActions disabled={saving}>
              <button type="submit" className="btn btn-primary" disabled={saving} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <Save size={15} />
                <span>{saving ? 'Saving...' : editing ? 'Update Setting' : 'Create Setting'}</span>
              </button>
            </StepperActions>
          </ModalFooter>
        </StepperForm>
      </Modal>

      <Modal isOpen={Boolean(viewing)} onClose={() => setViewing(null)} title={`Incubation Setting — ${viewing?.settingCode || ''}`}>
        {viewing && (
          <>
            <ModalBody>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.75rem', fontSize: '0.9rem' }}>
                <div><strong>Name:</strong> {viewing.settingName}</div>
                <div><strong>Branch:</strong> {viewing.branch ? `${viewing.branch.name} (${viewing.branch.code})` : '—'}</div>
                <div><strong>Breed:</strong> {viewing.breed ? viewing.breed.breedName : 'All Breeds'}</div>
                <div><strong>Status:</strong> {viewing.status}</div>
                <div><strong>Setter Temp:</strong> {viewing.setterTemperature}°{viewing.tempUnit}</div>
                <div><strong>Setter Humidity:</strong> {viewing.setterHumidityPct}%</div>
                <div><strong>Hatcher Temp:</strong> {viewing.hatcherTemperature}°{viewing.tempUnit}</div>
                <div><strong>Hatcher Humidity:</strong> {viewing.hatcherHumidityPct}%</div>
                <div><strong>Turning Interval:</strong> {viewing.turningIntervalMinutes} mins</div>
                <div><strong>Expected Days (C / T / H):</strong> {viewing.expectedCandlingDay} / {viewing.expectedTransferDay} / {viewing.expectedHatchDay}</div>
                <div style={{ gridColumn: '1 / -1' }}><strong>Cooling Protocol:</strong> {viewing.coolingProtocol || '—'}</div>
                <div style={{ gridColumn: '1 / -1' }}><strong>Fumigation Protocol:</strong> {viewing.fumigationProtocol || '—'}</div>
                <div style={{ gridColumn: '1 / -1' }}><strong>Remarks:</strong> {viewing.remarks || '—'}</div>
              </div>
            </ModalBody>
            <ModalFooter>
              <button type="button" className="btn btn-secondary" onClick={() => setViewing(null)}>Close</button>
            </ModalFooter>
          </>
        )}
      </Modal>

      <Modal isOpen={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} title="Delete Incubation Setting">
        {deleteTarget && (
          <>
            <ModalBody>
              <p style={{ margin: 0 }}>
                Delete incubation setting <strong>{deleteTarget.settingName}</strong> ({deleteTarget.settingCode})?
              </p>
            </ModalBody>
            <ModalFooter>
              <button type="button" className="btn btn-secondary" onClick={() => setDeleteTarget(null)}>Cancel</button>
              <button type="button" className="btn btn-danger" disabled={deleting} onClick={handleDelete}>
                {deleting ? 'Deleting...' : 'Delete'}
              </button>
            </ModalFooter>
          </>
        )}
      </Modal>
    </div>
  );
}
