import React, { useState, useEffect } from 'react';
import Modal from '../../components/common/Modal.jsx';
import { listBranchVoucherNumbering, updateBranchVoucherNumbering } from '../../api/vouchers.js';
import { LoadingState } from '../../components/common/Feedback.jsx';
import { Hash, Check, Save, AlertCircle, Edit2, RotateCcw } from 'lucide-react';

export default function BranchNumberingModal({ isOpen, onClose, companyId, branch, onSuccess }) {
  const [seriesList, setSeriesList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [savingId, setSavingId] = useState(null);
  const [successMessage, setSuccessMessage] = useState('');

  // Editing row state
  const [editingTypeId, setEditingTypeId] = useState(null);
  const [editForm, setEditForm] = useState({
    prefix: '',
    startingNumber: 1,
    widthOfNumericalPart: 0,
    prefillWithZero: false,
    suffix: '',
    restartPeriodicity: 'Yearly',
    numberingMethod: 'Automatic',
    isActive: true,
  });

  const fetchSeries = async () => {
    if (!isOpen || !companyId || !branch?._id) return;
    setLoading(true);
    setError('');
    try {
      const res = await listBranchVoucherNumbering(companyId, branch._id);
      const data = res.data || res;
      setSeriesList(data.series || []);
    } catch (err) {
      setError(err.message || 'Failed to load branch voucher numbering configuration.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSeries();
    setEditingTypeId(null);
    setSuccessMessage('');
  }, [isOpen, companyId, branch]);

  const handleStartEdit = (item) => {
    setEditingTypeId(item.voucherType._id);
    setEditForm({
      prefix: item.prefix || '',
      startingNumber: item.startingNumber || 1,
      widthOfNumericalPart: item.widthOfNumericalPart || 0,
      prefillWithZero: !!item.prefillWithZero,
      suffix: item.suffix || '',
      restartPeriodicity: item.restartPeriodicity || 'Yearly',
      numberingMethod: item.numberingMethod || 'Automatic',
      isActive: item.isActive !== false,
    });
    setError('');
    setSuccessMessage('');
  };

  const handleCancelEdit = () => {
    setEditingTypeId(null);
  };

  const handleSave = async (voucherTypeId) => {
    setSavingId(voucherTypeId);
    setError('');
    setSuccessMessage('');

    try {
      await updateBranchVoucherNumbering(companyId, branch._id, voucherTypeId, editForm);
      setSuccessMessage('Voucher numbering series saved successfully.');
      setEditingTypeId(null);
      await fetchSeries();
      if (onSuccess) onSuccess();
    } catch (err) {
      setError(err.message || 'Failed to update numbering series.');
    } finally {
      setSavingId(null);
    }
  };

  const formatPreview = (form) => {
    let numStr = String(form.startingNumber || 1);
    if (form.prefillWithZero && form.widthOfNumericalPart > 0) {
      numStr = numStr.padStart(form.widthOfNumericalPart, '0');
    }
    return `${form.prefix || ''}${numStr}${form.suffix || ''}`;
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Branch Voucher Numbering — ${branch?.name || 'Branch'} (${branch?.code || ''})`}
      maxWidth="820px"
    >
      <div className="modal-body" style={{ maxHeight: '75vh', overflowY: 'auto' }}>
        {error && (
          <div
            style={{
              backgroundColor: '#fef2f2',
              border: '1px solid #fecaca',
              padding: '0.75rem 1rem',
              borderRadius: '6px',
              color: '#b91c1c',
              fontSize: '0.85rem',
              marginBottom: '1rem',
            }}
          >
            <strong>Error: </strong> {error}
          </div>
        )}

        {successMessage && (
          <div
            style={{
              backgroundColor: '#ecfdf5',
              border: '1px solid #a7f3d0',
              padding: '0.75rem 1rem',
              borderRadius: '6px',
              color: '#065f46',
              fontSize: '0.85rem',
              marginBottom: '1rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            <Check size={16} />
            <span>{successMessage}</span>
          </div>
        )}

        <div style={{ marginBottom: '1rem', fontSize: '0.85rem', color: '#64748b' }}>
          Configure independent numbering series for <strong>{branch?.name}</strong>. Each branch can have its own prefixes and starting numbers for every voucher type without conflict.
        </div>

        {loading ? (
          <LoadingState message="Loading numbering configuration..." />
        ) : seriesList.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>
            No voucher types found for this company.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {seriesList.map((item) => {
              const isEditing = editingTypeId === item.voucherType._id;
              const isSaving = savingId === item.voucherType._id;

              return (
                <div
                  key={item.voucherType._id}
                  style={{
                    border: isEditing ? '2px solid #2563eb' : '1px solid #e2e8f0',
                    borderRadius: '8px',
                    padding: '0.85rem 1rem',
                    backgroundColor: isEditing ? '#eff6ff' : '#ffffff',
                    transition: 'border-color 0.15s ease',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      marginBottom: isEditing ? '0.75rem' : '0',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                      <span style={{ fontWeight: 700, fontSize: '0.95rem', color: '#1e293b' }}>
                        {item.voucherType.name}
                      </span>
                      <span
                        style={{
                          fontSize: '0.7rem',
                          fontWeight: 600,
                          padding: '0.1rem 0.4rem',
                          borderRadius: '4px',
                          backgroundColor: item.isCustomized ? '#dbeafe' : '#f1f5f9',
                          color: item.isCustomized ? '#1e40af' : '#64748b',
                        }}
                      >
                        {item.isCustomized ? 'Branch Specific' : 'Default / Inherited'}
                      </span>
                      {!isEditing && (
                        <code
                          style={{
                            fontSize: '0.82rem',
                            fontWeight: 700,
                            color: '#2563eb',
                            backgroundColor: '#f8fafc',
                            padding: '0.15rem 0.45rem',
                            borderRadius: '4px',
                            border: '1px solid #e2e8f0',
                          }}
                        >
                          Preview: {formatPreview(item)}
                        </code>
                      )}
                    </div>

                    {!isEditing && (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ padding: '0.3rem 0.65rem', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}
                        onClick={() => handleStartEdit(item)}
                      >
                        <Edit2 size={13} />
                        <span>Configure</span>
                      </button>
                    )}
                  </div>

                  {isEditing && (
                    <div style={{ marginTop: '0.5rem', paddingTop: '0.5rem', borderTop: '1px solid #dbeafe' }}>
                      <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 1fr 1.2fr', gap: '0.75rem', marginBottom: '0.75rem' }}>
                        <div className="form-group">
                          <label className="form-label" style={{ fontSize: '0.75rem' }}>Prefix</label>
                          <input
                            type="text"
                            className="form-input"
                            placeholder="e.g. PAY- or IND/PAY/"
                            value={editForm.prefix}
                            onChange={(e) => setEditForm((prev) => ({ ...prev, prefix: e.target.value }))}
                          />
                        </div>

                        <div className="form-group">
                          <label className="form-label" style={{ fontSize: '0.75rem' }}>Starting Number</label>
                          <input
                            type="number"
                            min={1}
                            className="form-input"
                            value={editForm.startingNumber}
                            onChange={(e) => setEditForm((prev) => ({ ...prev, startingNumber: parseInt(e.target.value, 10) || 1 }))}
                          />
                        </div>

                        <div className="form-group">
                          <label className="form-label" style={{ fontSize: '0.75rem' }}>Width (Digits)</label>
                          <input
                            type="number"
                            min={0}
                            max={10}
                            className="form-input"
                            placeholder="0 = no pad"
                            value={editForm.widthOfNumericalPart}
                            onChange={(e) => setEditForm((prev) => ({ ...prev, widthOfNumericalPart: parseInt(e.target.value, 10) || 0 }))}
                          />
                        </div>

                        <div className="form-group">
                          <label className="form-label" style={{ fontSize: '0.75rem' }}>Suffix (Optional)</label>
                          <input
                            type="text"
                            className="form-input"
                            placeholder="e.g. /26-27"
                            value={editForm.suffix}
                            onChange={(e) => setEditForm((prev) => ({ ...prev, suffix: e.target.value }))}
                          />
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                          <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.8rem', cursor: 'pointer' }}>
                            <input
                              type="checkbox"
                              checked={editForm.prefillWithZero}
                              onChange={(e) => setEditForm((prev) => ({ ...prev, prefillWithZero: e.target.checked }))}
                            />
                            <span>Prefill with zero (e.g. 001)</span>
                          </label>

                          <div style={{ fontSize: '0.82rem', color: '#1e40af', fontWeight: 600 }}>
                            Format Preview: <code style={{ backgroundColor: '#ffffff', padding: '0.15rem 0.4rem', borderRadius: '4px' }}>{formatPreview(editForm)}</code>
                          </div>
                        </div>

                        <div style={{ display: 'flex', gap: '0.5rem' }}>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ padding: '0.35rem 0.75rem', fontSize: '0.8rem' }}
                            onClick={handleCancelEdit}
                            disabled={isSaving}
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            className="btn btn-primary"
                            style={{ padding: '0.35rem 0.85rem', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}
                            onClick={() => handleSave(item.voucherType._id)}
                            disabled={isSaving}
                          >
                            {isSaving ? <span className="loading-spinner" /> : <Save size={13} />}
                            <span>Save Series</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="modal-footer">
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          Close
        </button>
      </div>
    </Modal>
  );
}
