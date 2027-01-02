import React, { useState, useEffect, useMemo } from 'react';
import { Target, AlertCircle, Save, Plus, Tag, HelpCircle } from 'lucide-react';
import Modal from '../../components/common/Modal.jsx';
import AutoCodeField from '../../components/common/AutoCodeField.jsx';
import { costCentresApi } from '../../api/costCentres.js';
import { costCategoriesApi } from '../../api/costCategories.js';
import { branchesApi } from '../../api/branches.js';
import { useBranch } from '../../context/BranchContext.jsx';
import CostCategoryFormModal from './CostCategoryFormModal.jsx';
import { useSyncNotification } from '../../context/NotificationContext.jsx';
import StepperForm, { FormReview, FormStep, StepperActions } from '../../components/common/StepperForm.jsx';

const COST_CENTRE_STEPS = [
  { id: 'details', title: 'Centre Details', subtitle: 'Name, code and unit' },
  { id: 'category', title: 'Category & Status', subtitle: 'Category, parent, notes' },
  { id: 'review', title: 'Review & Save', subtitle: 'Check and save' },
];

export default function CostCentreFormModal({
  isOpen,
  onClose,
  companyId,
  centre = null,
  mode = 'create', // 'create' | 'edit' | 'view'
  onSuccess,
}) {
  const isView = mode === 'view';
  const isEdit = mode === 'edit';
  const { selectedBranch } = useBranch();

  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [codeLoading, setCodeLoading] = useState(false);
  const [branch, setBranch] = useState('');
  const [category, setCategory] = useState('');
  const [parent, setParent] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState('active');

  const [branches, setBranches] = useState([]);
  const [categories, setCategories] = useState([]);
  const [existingCentres, setExistingCentres] = useState([]);
  const [loadingOptions, setLoadingOptions] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [errors, setErrors] = useState({});

  useSyncNotification(error, 'error', 'Cost Centre Validation');

  // Quick category creation modal from inside cost centre modal
  const [quickCategoryOpen, setQuickCategoryOpen] = useState(false);

  const loadDropdownOptions = (preferredCategoryId = null) => {
    if (!companyId) return;
    setLoadingOptions(true);
    Promise.all([
      costCategoriesApi.list(companyId, { status: 'active' }),
      costCentresApi.list(companyId, { status: 'active' }),
      branchesApi.list(companyId).catch(() => ({ branches: [] })),
    ])
      .then(([catRes, centreRes, branchRes]) => {
        const catList = catRes.categories || [];
        setCategories(catList);
        setExistingCentres(centreRes.centres || []);
        setBranches(branchRes?.branches || branchRes || []);
        if (preferredCategoryId) {
          setCategory(preferredCategoryId);
          if (errors.category) setErrors((prev) => ({ ...prev, category: null }));
        } else if (!centre && catList.length > 0 && !category) {
          // Auto-select first category if creating and none selected yet
          setCategory(catList[0]._id);
        }
      })
      .catch((err) => {
        console.warn('Failed to load categories or centres:', err);
      })
      .finally(() => {
        setLoadingOptions(false);
      });
  };

  useEffect(() => {
    if (isOpen && companyId) {
      setError(null);
      setErrors({});
      loadDropdownOptions();

      if (centre) {
        setName(centre.name || '');
        setCode(centre.code || '');
        setBranch(centre.branch?._id || centre.branch || '');
        setCategory(centre.category?._id || centre.category || '');
        setParent(centre.parent?._id || centre.parent || '');
        setDescription(centre.description || '');
        setStatus(centre.status || 'active');
      } else {
        setName('');
        setCode('');
        setBranch(selectedBranch?._id || '');
        setCategory('');
        setParent('');
        setDescription('');
        setStatus('active');
      }
    }
  }, [isOpen, companyId, centre]);

  useEffect(() => {
    let active = true;
    if (isOpen && companyId && !centre && !isEdit && !isView) {
      setCodeLoading(true);
      costCentresApi
        .getNextCode(companyId, branch || null)
        .then((res) => {
          if (active && res?.nextCode) setCode(res.nextCode);
        })
        .catch(() => {})
        .finally(() => {
          if (active) setCodeLoading(false);
        });
    }
    return () => {
      active = false;
    };
  }, [isOpen, companyId, centre, isEdit, isView, branch]);

  // Filter available parent cost centres:
  // Cannot select itself, and preferably within the same category
  const availableParents = useMemo(() => {
    return existingCentres.filter((c) => {
      if (centre && c._id === centre._id) return false;
      if (category && c.category?._id && c.category._id !== category) {
        return false;
      }
      return true;
    });
  }, [existingCentres, centre, category]);

  const collectErrors = () => {
    const errs = {};
    if (!name.trim()) {
      errs.name = 'Cost centre name is required.';
    }
    if (!category) {
      errs.category = 'Cost category is required.';
    }
    if (parent && centre && parent === centre._id) {
      errs.parent = 'A cost centre cannot be its own parent.';
    }
    return errs;
  };

  const validate = () => {
    const errs = collectErrors();
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isView) {
      onClose();
      return;
    }

    if (!validate()) return;

    setLoading(true);
    setError(null);

    const payload = {
      name: name.trim(),
      category,
      branch: branch || null,
      parent: parent || null,
      description: description.trim(),
      status,
      ...(isEdit ? {} : { autoGenerateCode: true }),
    };

    try {
      if (isEdit) {
        await costCentresApi.update(companyId, centre._id, payload);
      } else {
        await costCentresApi.create(companyId, payload);
      }
      if (onSuccess) onSuccess();
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to save cost centre.');
    } finally {
      setLoading(false);
    }
  };

  const modalTitle = (
    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
      <div
        style={{
          width: '36px',
          height: '36px',
          borderRadius: '8px',
          backgroundColor: '#e0f2fe',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#0284c7',
        }}
      >
        <Target size={18} />
      </div>
      <div>
        <div style={{ fontSize: '1.05rem', fontWeight: 700, color: '#0f172a' }}>
          {isView ? 'Cost Centre Details' : isEdit ? 'Edit Cost Centre' : 'Create Cost Centre'}
        </div>
        <div style={{ fontSize: '0.75rem', fontWeight: 400, color: '#64748b', marginTop: '0.1rem' }}>
          {isView
            ? 'View allocation parameters and parent linkage'
            : isEdit
            ? 'Update cost centre attributes and hierarchical placement'
            : 'Define a new project, branch, or department allocation unit'}
        </div>
      </div>
    </div>
  );

  return (
    <>
      <Modal isOpen={isOpen} onClose={onClose} title={modalTitle} maxWidth="620px">
        <StepperForm steps={COST_CENTRE_STEPS} plain={isView} getErrors={collectErrors} onErrors={setErrors} onSubmit={handleSubmit}>
          <div className="modal-body" style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            {error && (
              <div
                style={{
                  padding: '0.75rem 1rem',
                  backgroundColor: '#fef2f2',
                  border: '1px solid #fecaca',
                  borderRadius: '6px',
                  color: '#b91c1c',
                  fontSize: '0.85rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                }}
              >
                <AlertCircle size={16} />
                <span>{error}</span>
              </div>
            )}

            <FormStep id="details" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {/* Row 1: Centre Name & Code */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label required" style={{ fontWeight: 600, color: '#1e293b' }}>
                  Cost Centre Name
                </label>
                <input
                  type="text"
                  data-field="name"
                  className="form-input"
                  placeholder="e.g. Mumbai Head Office, Sales North"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (errors.name) setErrors((prev) => ({ ...prev, name: null }));
                  }}
                  disabled={isView || loading}
                  style={{
                    borderColor: errors.name ? '#fca5a5' : undefined,
                    backgroundColor: isView ? '#f8fafc' : undefined,
                  }}
                />
                {errors.name ? (
                  <span className="form-error">{errors.name}</span>
                ) : (
                  <span className="form-hint">Operational unit or project title</span>
                )}
              </div>

              <AutoCodeField
                label="Cost Centre Code"
                value={code}
                loading={codeLoading}
                isEditing={isEdit || isView}
                required={!isEdit}
                hint={branch ? 'Unit-wise auto-generated code (e.g. JAM-CC-001)' : 'Auto-generated code (select a unit below)'}
              />
            </div>

            {/* Unit / Branch */}
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label" style={{ fontWeight: 600, color: '#1e293b' }}>
                Unit / Branch
              </label>
              <select
                className="form-select"
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                disabled={isView || loading}
                style={{ backgroundColor: isView ? '#f8fafc' : undefined }}
              >
                <option value="">Central / Company-Wide (No Specific Unit)</option>
                {branches.map((b) => (
                  <option key={b._id} value={b._id}>
                    {b.name} ({b.code || b.shortCode || 'BR'})
                  </option>
                ))}
              </select>
              <span className="form-hint">
                {isEdit
                  ? 'Unit association for cost reporting (code remains unchanged).'
                  : 'Determines unit prefix in the auto-generated cost centre code.'}
              </span>
            </div>
            </FormStep>

            <FormStep id="category" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {/* Row 2: Cost Category & Parent Cost Centre */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
              {/* Cost Category */}
              <div className="form-group" style={{ marginBottom: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.35rem' }}>
                  <label className="form-label required" style={{ margin: 0, fontWeight: 600, color: '#1e293b' }}>
                    Cost Category
                  </label>
                  {!isView && (
                    <button
                      type="button"
                      onClick={() => setQuickCategoryOpen(true)}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: '#4f46e5',
                        fontSize: '0.75rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.25rem',
                        padding: 0,
                      }}
                    >
                      <Plus size={13} /> New Category
                    </button>
                  )}
                </div>

                <select
                  data-field="category"
                  className="form-select"
                  value={category}
                  onChange={(e) => {
                    setCategory(e.target.value);
                    if (errors.category) setErrors((prev) => ({ ...prev, category: null }));
                  }}
                  disabled={isView || loading || loadingOptions}
                  style={{
                    borderColor: errors.category ? '#fca5a5' : undefined,
                    backgroundColor: isView ? '#f8fafc' : undefined,
                  }}
                >
                  <option value="">-- Select Cost Category --</option>
                  {categories.map((cat) => (
                    <option key={cat._id} value={cat._id}>
                      {cat.name} ({cat.code})
                    </option>
                  ))}
                </select>

                {errors.category && <span className="form-error">{errors.category}</span>}

                {categories.length === 0 && !loadingOptions && (
                  <div
                    style={{
                      marginTop: '0.5rem',
                      padding: '0.65rem 0.85rem',
                      backgroundColor: '#fffbeb',
                      border: '1px solid #fde68a',
                      borderRadius: '6px',
                      fontSize: '0.78rem',
                      color: '#92400e',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.35rem',
                    }}
                  >
                    <div>No active cost categories found. A cost centre must belong to a cost category.</div>
                    <button
                      type="button"
                      onClick={() => setQuickCategoryOpen(true)}
                      className="btn btn-secondary"
                      style={{
                        alignSelf: 'flex-start',
                        fontSize: '0.72rem',
                        padding: '0.25rem 0.6rem',
                        borderColor: '#fcd34d',
                        backgroundColor: '#ffffff',
                        color: '#b45309',
                        fontWeight: 600,
                      }}
                    >
                      <Plus size={12} /> Create Cost Category Now
                    </button>
                  </div>
                )}
              </div>

              {/* Parent Cost Centre (Hierarchy) */}
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600, color: '#1e293b' }}>
                  Parent Cost Centre <span style={{ fontSize: '0.75rem', fontWeight: 400, color: '#64748b' }}>(Optional)</span>
                </label>
                <select
                  data-field="parent"
                  className="form-select"
                  value={parent}
                  onChange={(e) => {
                    setParent(e.target.value);
                    if (errors.parent) setErrors((prev) => ({ ...prev, parent: null }));
                  }}
                  disabled={isView || loading || loadingOptions}
                  style={{
                    borderColor: errors.parent ? '#fca5a5' : undefined,
                    backgroundColor: isView ? '#f8fafc' : undefined,
                  }}
                >
                  <option value="">-- None (Primary Top-Level Centre) --</option>
                  {availableParents.map((p) => (
                    <option key={p._id} value={p._id}>
                      {p.name} ({p.code})
                    </option>
                  ))}
                </select>
                {errors.parent ? (
                  <span className="form-error">{errors.parent}</span>
                ) : (
                  <span className="form-hint">Build hierarchical multi-level sub-centres</span>
                )}
              </div>
            </div>

            {/* Description */}
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label" style={{ fontWeight: 600, color: '#1e293b' }}>
                Description <span style={{ fontSize: '0.75rem', fontWeight: 400, color: '#64748b' }}>(Optional)</span>
              </label>
              <textarea
                className="form-input"
                rows={2}
                placeholder="Provide cost allocation or location notes..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                disabled={isView || loading}
                style={{ backgroundColor: isView ? '#f8fafc' : undefined, resize: 'vertical' }}
              />
            </div>

            {/* Status */}
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label" style={{ fontWeight: 600, color: '#1e293b' }}>
                Centre Status
              </label>
              <select
                className="form-select"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                disabled={isView || loading}
                style={{ backgroundColor: isView ? '#f8fafc' : undefined, width: '100%', maxWidth: '240px' }}
              >
                <option value="active">Active (Available for Vouchers)</option>
                <option value="inactive">Inactive (Disabled)</option>
              </select>
            </div>
            </FormStep>

            <FormStep id="review">
              <FormReview />
            </FormStep>
          </div>

          {/* Modal Footer */}
          <div className="modal-footer" style={{ padding: '1rem 1.5rem', backgroundColor: '#f8fafc' }}>
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={loading}>
              {isView ? 'Close' : 'Cancel'}
            </button>
            {!isView && (
              <StepperActions disabled={loading}>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={loading}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}
              >
                {loading ? (
                  <span className="loading-spinner" />
                ) : isEdit ? (
                  <>
                    <Save size={15} /> Save Changes
                  </>
                ) : (
                  <>
                    <Plus size={15} /> Create Cost Centre
                  </>
                )}
              </button>
              </StepperActions>
            )}
          </div>
        </StepperForm>
      </Modal>

      {/* Quick Category Creation Modal */}
      {quickCategoryOpen && (
        <CostCategoryFormModal
          isOpen={quickCategoryOpen}
          onClose={() => setQuickCategoryOpen(false)}
          companyId={companyId}
          mode="create"
          onSuccess={(newCat) => {
            loadDropdownOptions(newCat?._id);
            setQuickCategoryOpen(false);
          }}
        />
      )}
    </>
  );
}
