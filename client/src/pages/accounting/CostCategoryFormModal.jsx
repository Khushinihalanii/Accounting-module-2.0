import React, { useState, useEffect } from 'react';
import { Tag, AlertCircle, Save, Plus, CheckCircle2 } from 'lucide-react';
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
      let savedCategory = null;
      if (isEdit) {
        const res = await costCategoriesApi.update(companyId, category._id, payload);
        savedCategory = res.category;
      } else {
        const res = await costCategoriesApi.create(companyId, payload);
        savedCategory = res.category;
      }
      if (onSuccess) onSuccess(savedCategory);
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to save cost category.');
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
          backgroundColor: '#eef2ff',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#4f46e5',
        }}
      >
        <Tag size={18} />
      </div>
      <div>
        <div style={{ fontSize: '1.05rem', fontWeight: 700, color: '#0f172a' }}>
          {isView ? 'Cost Category Details' : isEdit ? 'Edit Cost Category' : 'Create Cost Category'}
        </div>
        <div style={{ fontSize: '0.75rem', fontWeight: 400, color: '#64748b', marginTop: '0.1rem' }}>
          {isView
            ? 'View configuration and allocation details'
            : isEdit
            ? 'Update cost category master settings'
            : 'Define a new revenue and expense classification category'}
        </div>
      </div>
    </div>
  );

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={modalTitle} maxWidth="580px">
      <form onSubmit={handleSubmit}>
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

          {/* Row 1: Name and Code */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '1rem' }}>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label required" style={{ fontWeight: 600, color: '#1e293b' }}>
                Category Name
              </label>
              <input
                type="text"
                className="form-input"
                placeholder="e.g. Primary Cost Category, Projects"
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
                <span className="form-hint">Descriptive name for expenditure grouping</span>
              )}
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label required" style={{ fontWeight: 600, color: '#1e293b' }}>
                Category Code
              </label>
              <input
                type="text"
                className="form-input"
                placeholder="e.g. CAT-001, PRJ"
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
                  letterSpacing: '0.03em',
                }}
              />
              {errors.code ? (
                <span className="form-error">{errors.code}</span>
              ) : (
                <span className="form-hint">Unique company-wide identifier</span>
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
              rows={3}
              placeholder="Provide background context or allocation notes..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={isView || loading}
              style={{ backgroundColor: isView ? '#f8fafc' : undefined, resize: 'vertical' }}
            />
          </div>

          {/* Status */}
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label" style={{ fontWeight: 600, color: '#1e293b' }}>
              Category Status
            </label>
            <select
              className="form-select"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              disabled={isView || loading}
              style={{ backgroundColor: isView ? '#f8fafc' : undefined, width: '100%', maxWidth: '240px' }}
            >
              <option value="active">Active (Available for Cost Centres)</option>
              <option value="inactive">Inactive (Disabled)</option>
            </select>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="modal-footer" style={{ padding: '1rem 1.5rem', backgroundColor: '#f8fafc' }}>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={loading}>
            {isView ? 'Close' : 'Cancel'}
          </button>
          {!isView && (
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
                  <Plus size={15} /> Create Category
                </>
              )}
            </button>
          )}
        </div>
      </form>
    </Modal>
  );
}
