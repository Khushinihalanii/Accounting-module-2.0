import React, { useState, useEffect } from 'react';
import { Tag, X, AlertCircle } from 'lucide-react';
import Modal from '../../components/common/Modal.jsx';
import { costCategoriesApi } from '../../api/costCategories.js';

export default function CostCategoryFormModal({
  isOpen,
  onClose,
  companyId,
  category = null,
  mode = 'create', // 'create' | 'edit' | 'view'
  onSuccess,
}) {
  const isView = mode === 'view';
  const isEdit = mode === 'edit';

  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState('active');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [errors, setErrors] = useState({});

  useEffect(() => {
    if (isOpen) {
      setError(null);
      setErrors({});
      if (category) {
        setName(category.name || '');
        setCode(category.code || '');
        setDescription(category.description || '');
        setStatus(category.status || 'active');
      } else {
        setName('');
        setCode('');
        setDescription('');
        setStatus('active');
      }
    }
  }, [isOpen, category]);

  const validate = () => {
    const errs = {};
    if (!name.trim()) {
      errs.name = 'Cost category name is required.';
    }
    if (!code.trim()) {
      errs.code = 'Cost category code is required.';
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
      description: description.trim(),
      status,
    };

    try {
      if (isEdit) {
        await costCategoriesApi.update(companyId, category._id, payload);
      } else {
        await costCategoriesApi.create(companyId, payload);
      }
      if (onSuccess) onSuccess();
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to save cost category.');
    } finally {
      setLoading(false);
    }
  };

  const title = isView
    ? 'View Cost Category'
    : isEdit
    ? 'Edit Cost Category'
    : 'Create Cost Category';

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title} maxWidth="560px">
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
          {/* Category Name */}
          <div>
            <label className="form-label" style={{ fontWeight: 600, color: '#1e293b' }}>
              Category Name <span style={{ color: '#dc2626' }}>*</span>
            </label>
            <input
              type="text"
              className="form-input"
              placeholder="e.g. Primary Cost Category, Projects, Branches"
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

          {/* Category Code */}
          <div>
            <label className="form-label" style={{ fontWeight: 600, color: '#1e293b' }}>
              Category Code <span style={{ color: '#dc2626' }}>*</span>
            </label>
            <input
              type="text"
              className="form-input"
              placeholder="e.g. CAT-001, PRJ, DEPT"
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
              Unique identifier for this cost category across the company.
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
              placeholder="Provide context or classification details..."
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
              {loading ? <span className="loading-spinner" /> : isEdit ? 'Save Changes' : 'Create Category'}
            </button>
          )}
        </div>
      </form>
    </Modal>
  );
}

