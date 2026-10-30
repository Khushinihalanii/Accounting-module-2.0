import React, { useState, useEffect, useMemo } from 'react';
import { Target, X, AlertCircle } from 'lucide-react';
import Modal from '../../components/common/Modal.jsx';
import { costCentresApi } from '../../api/costCentres.js';
import { costCategoriesApi } from '../../api/costCategories.js';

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

  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [category, setCategory] = useState('');
  const [parent, setParent] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState('active');

  const [categories, setCategories] = useState([]);
  const [existingCentres, setExistingCentres] = useState([]);
  const [loadingOptions, setLoadingOptions] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [errors, setErrors] = useState({});

  // Fetch categories and existing centres when opening modal
  useEffect(() => {
    if (isOpen && companyId) {
      setError(null);
      setErrors({});
      setLoadingOptions(true);

      Promise.all([
        costCategoriesApi.list(companyId, { status: 'active' }),
        costCentresApi.list(companyId, { status: 'active' }),
      ])
        .then(([catRes, centreRes]) => {
          setCategories(catRes.categories || []);
          setExistingCentres(centreRes.centres || []);
        })
        .catch((err) => {
          console.warn('Failed to load categories or centres:', err);
        })
        .finally(() => {
          setLoadingOptions(false);
        });

      if (centre) {
        setName(centre.name || '');
        setCode(centre.code || '');
        setCategory(centre.category?._id || centre.category || '');
        setParent(centre.parent?._id || centre.parent || '');
        setDescription(centre.description || '');
        setStatus(centre.status || 'active');
      } else {
        setName('');
        setCode('');
        setCategory('');
        setParent('');
        setDescription('');
        setStatus('active');
      }
    }
  }, [isOpen, companyId, centre]);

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

  const validate = () => {
    const errs = {};
    if (!name.trim()) {
      errs.name = 'Cost centre name is required.';
    }
    if (!code.trim()) {
      errs.code = 'Cost centre code is required.';
    }
    if (!category) {
      errs.category = 'Cost category is required.';
    }
    if (parent && centre && parent === centre._id) {
      errs.parent = 'A cost centre cannot be its own parent.';
    }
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
      code: code.trim().toUpperCase(),
      category,
      parent: parent || null,
      description: description.trim(),
      status,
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

  const title = isView
    ? 'View Cost Centre'
    : isEdit
    ? 'Edit Cost Centre'
    : 'Create Cost Centre';

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title} maxWidth="580px">
      <form onSubmit={handleSubmit}>
        {error && (
          <div
            style={{
              padding: '0.75rem 1rem',
              backgroundColor: '#fef2f2',
              border: '1px solid #fecaca',
              borderRadius: '6px',
              color: '#b91c1c',
              fontSize: '0.85rem',
              marginBottom: '1rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {/* Cost Centre Name */}
          <div>
            <label className="form-label" style={{ fontWeight: 600, color: '#1e293b' }}>
              Cost Centre Name <span style={{ color: '#dc2626' }}>*</span>
            </label>
            <input
              type="text"
              className="form-input"
              placeholder="e.g. Mumbai Head Office, Sales North, Project Apollo"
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
            {errors.name && (
              <span style={{ fontSize: '0.75rem', color: '#dc2626', marginTop: '0.25rem', display: 'block' }}>
                {errors.name}
              </span>
            )}
          </div>

          {/* Cost Centre Code */}
          <div>
            <label className="form-label" style={{ fontWeight: 600, color: '#1e293b' }}>
              Cost Centre Code <span style={{ color: '#dc2626' }}>*</span>
            </label>
            <input
              type="text"
              className="form-input"
              placeholder="e.g. CC-001, DEPT-MUM, PRJ-01"
              value={code}
              onChange={(e) => {
                setCode(e.target.value.toUpperCase());
                if (errors.code) setErrors((prev) => ({ ...prev, code: null }));
              }}
              disabled={isView || loading}
              style={{
                borderColor: errors.code ? '#fca5a5' : undefined,
                backgroundColor: isView ? '#f8fafc' : undefined,
                textTransform: 'uppercase',
                fontWeight: 600,
                letterSpacing: '0.02em',
              }}
            />
            {errors.code && (
              <span style={{ fontSize: '0.75rem', color: '#dc2626', marginTop: '0.25rem', display: 'block' }}>
                {errors.code}
              </span>
            )}
            <span style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '0.2rem', display: 'block' }}>
              Unique alphanumeric code within this company.
            </span>
          </div>

          {/* Cost Category Dropdown */}
          <div>
            <label className="form-label" style={{ fontWeight: 600, color: '#1e293b' }}>
              Cost Category <span style={{ color: '#dc2626' }}>*</span>
            </label>
            <select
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
            {errors.category && (
              <span style={{ fontSize: '0.75rem', color: '#dc2626', marginTop: '0.25rem', display: 'block' }}>
                {errors.category}
              </span>
            )}
            {categories.length === 0 && !loadingOptions && (
              <span style={{ fontSize: '0.72rem', color: '#b45309', marginTop: '0.2rem', display: 'block' }}>
                No active cost categories available. Please create a cost category first.
              </span>
            )}
          </div>

          {/* Parent Cost Centre (Optional for Hierarchy) */}
          <div>
            <label className="form-label" style={{ fontWeight: 600, color: '#1e293b' }}>
              Parent Cost Centre <span style={{ fontSize: '0.75rem', fontWeight: 400, color: '#64748b' }}>(Optional - for hierarchy)</span>
            </label>
            <select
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
              <option value="">-- None (Top-Level Primary Centre) --</option>
              {availableParents.map((p) => (
                <option key={p._id} value={p._id}>
                  {p.name} ({p.code})
                </option>
              ))}
            </select>
            {errors.parent && (
              <span style={{ fontSize: '0.75rem', color: '#dc2626', marginTop: '0.25rem', display: 'block' }}>
                {errors.parent}
              </span>
            )}
            <span style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '0.2rem', display: 'block' }}>
              Select a parent cost centre to build sub-centre structures (e.g., Regional Sales under Corporate Sales).
            </span>
          </div>

          {/* Description */}
          <div>
            <label className="form-label" style={{ fontWeight: 600, color: '#1e293b' }}>
              Description <span style={{ fontSize: '0.75rem', fontWeight: 400, color: '#64748b' }}>(Optional)</span>
            </label>
            <textarea
              className="form-input"
              rows={3}
              placeholder="Provide cost allocation or location notes..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={isView || loading}
              style={{ backgroundColor: isView ? '#f8fafc' : undefined, resize: 'vertical' }}
            />
          </div>

          {/* Status */}
          <div>
            <label className="form-label" style={{ fontWeight: 600, color: '#1e293b' }}>
              Status
            </label>
            <select
              className="form-select"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              disabled={isView || loading}
              style={{ backgroundColor: isView ? '#f8fafc' : undefined }}
            >
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="modal-footer" style={{ marginTop: '1.5rem', display: 'flex', justifyContent: 'flex-end', gap: '0.65rem' }}>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={loading}>
            {isView ? 'Close' : 'Cancel'}
          </button>
          {!isView && (
            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? <span className="loading-spinner" /> : isEdit ? 'Save Changes' : 'Create Cost Centre'}
            </button>
          )}
        </div>
      </form>
    </Modal>
  );
}

