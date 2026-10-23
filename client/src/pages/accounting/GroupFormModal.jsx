import React, { useState, useEffect, useMemo } from 'react';
import Modal from '../../components/common/Modal.jsx';
import { accountingGroupsApi } from '../../api/accountingGroups.js';
import SearchableSelect from '../../components/common/SearchableSelect.jsx';
import { Shield, Trash2, AlertTriangle, Info, Check } from 'lucide-react';

export default function GroupFormModal({
  isOpen,
  onClose,
  companyId,
  group = null,
  initialParentId = '',
  existingGroups = [],
  onSuccess,
}) {
  const isEditing = !!group;
  const isSystem = Boolean(group?.isSystem);

  const [name, setName] = useState('');
  const [alias, setAlias] = useState('');
  const [code, setCode] = useState('');
  const [parent, setParent] = useState('');
  const [nature, setNature] = useState('Assets');
  const [affectsGrossProfit, setAffectsGrossProfit] = useState(false);
  const [isSubLedger, setIsSubLedger] = useState(false);
  const [description, setDescription] = useState('');

  const [loading, setLoading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  // Initialize or reset form fields
  useEffect(() => {
    if (!isOpen) return;

    if (group) {
      setName(group.name || '');
      setAlias(group.alias || '');
      setCode(group.code || '');
      setParent(group.parent?._id || group.parent || '');
      setNature(group.nature || 'Assets');
      setAffectsGrossProfit(Boolean(group.affectsGrossProfit));
      setIsSubLedger(Boolean(group.isSubLedger));
      setDescription(group.description || '');
    } else {
      setName('');
      setAlias('');
      setCode('');
      setParent(initialParentId || '');
      setNature('Assets');
      setAffectsGrossProfit(false);
      setIsSubLedger(false);
      setDescription('');
    }

    setError('');
    setShowDeleteConfirm(false);
  }, [isOpen, group, initialParentId]);

  // When parent changes, automatically inherit nature & affectsGrossProfit from parent
  const handleParentChange = (newParentId) => {
    setParent(newParentId);
    if (newParentId) {
      const parentObj = existingGroups.find((g) => g._id === newParentId);
      if (parentObj) {
        setNature(parentObj.nature);
        setAffectsGrossProfit(Boolean(parentObj.affectsGrossProfit));
      }
    }
  };

  // Filter available parent options to eliminate circular hierarchy
  const parentOptions = useMemo(() => {
    // Collect all descendants of the group being edited
    const descendantIds = new Set();
    if (group) {
      descendantIds.add(group._id);
      let added = true;
      while (added) {
        added = false;
        for (const g of existingGroups) {
          const pId = g.parent?._id || g.parent;
          if (pId && descendantIds.has(pId) && !descendantIds.has(g._id)) {
            descendantIds.add(g._id);
            added = true;
          }
        }
      }
    }

    const available = existingGroups.filter((g) => !descendantIds.has(g._id));

    return [
      { label: '\u25A0 Primary (Top-level Group)', value: '' },
      ...available.map((g) => ({
        label: `${g.name} (${g.nature}${g.isSystem ? ' \u2022 System' : ''})`,
        value: g._id,
      })),
    ];
  }, [existingGroups, group]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Group Name is required.');
      return;
    }

    setLoading(true);
    setError('');

    try {
      const payload = {
        name: name.trim(),
        alias: alias.trim(),
        code: code.trim(),
        parent: parent || null,
        nature,
        affectsGrossProfit,
        isSubLedger,
        description: description.trim(),
      };

      let result;
      if (isEditing) {
        result = await accountingGroupsApi.update(companyId, group._id, payload);
      } else {
        result = await accountingGroupsApi.create(companyId, payload);
      }

      onSuccess(result.group);
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to save accounting group.');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!isEditing || isSystem) return;

    setDeleting(true);
    setError('');

    try {
      await accountingGroupsApi.delete(companyId, group._id);
      onSuccess(null, { deletedId: group._id });
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to delete accounting group.');
      setShowDeleteConfirm(false);
    } finally {
      setDeleting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? `Alter Group \u2014 ${group.name}` : 'Create Accounting Group'}
      maxWidth="640px"
    >
      <form onSubmit={handleSubmit}>
        <div className="modal-body" style={{ padding: '1.25rem' }}>
          {error && (
            <div
              style={{
                backgroundColor: '#fef2f2',
                border: '1px solid #fecaca',
                padding: '0.65rem 0.85rem',
                borderRadius: 6,
                color: '#b91c1c',
                fontSize: '0.84rem',
                marginBottom: '1rem',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <AlertTriangle size={16} style={{ flexShrink: 0 }} />
              <span>{error}</span>
            </div>
          )}

          {isSystem && (
            <div
              style={{
                backgroundColor: '#eff6ff',
                border: '1px solid #bfdbfe',
                padding: '0.65rem 0.85rem',
                borderRadius: 6,
                color: '#1e40af',
                fontSize: '0.825rem',
                marginBottom: '1rem',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <Shield size={16} style={{ flexShrink: 0, color: '#2563eb' }} />
              <div>
                <strong>Predefined Tally System Group:</strong> Name, Parent, and Accounting Nature are protected to
                maintain balance sheet integrity. Alias, code, sub-ledger status, and description can be modified.
              </div>
            </div>
          )}

          {/* Group Name & Alias */}
          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '0.75rem' }}>
            <div className="form-group">
              <label className="form-label required">Group Name</label>
              <input
                type="text"
                className="form-input"
                required
                disabled={isSystem}
                placeholder="e.g. North Zone Debtors, Printing Overheads"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Alias / Abbreviation</label>
              <input
                type="text"
                className="form-input"
                placeholder="e.g. NZD"
                value={alias}
                onChange={(e) => setAlias(e.target.value)}
              />
            </div>
          </div>

          {/* Parent Group Selection */}
          <div style={{ marginTop: '0.75rem' }}>
            <div className="form-group">
              <label className="form-label required">Parent Group (Under)</label>
              {isSystem ? (
                <input
                  type="text"
                  className="form-input"
                  disabled
                  value={group.parent ? `${group.parent.name} (${group.nature})` : 'Primary'}
                />
              ) : (
                <SearchableSelect
                  name="parent"
                  value={parent}
                  onChange={handleParentChange}
                  options={parentOptions}
                  placeholder="Select Parent Group"
                  searchPlaceholder="Search parent group..."
                />
              )}
              <span className="form-hint">
                {parent
                  ? 'Subgroup will inherit classification and P&L behavior from the chosen parent.'
                  : 'Primary creates a top-level classification on the Balance Sheet or P&L.'}
              </span>
            </div>
          </div>

          {/* Nature of Group */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', marginTop: '0.75rem' }}>
            <div className="form-group">
              <label className="form-label required">Nature of Group</label>
              <select
                className="form-select"
                disabled={Boolean(parent) || isSystem}
                value={nature}
                onChange={(e) => setNature(e.target.value)}
              >
                <option value="Assets">Assets (Balance Sheet)</option>
                <option value="Liabilities">Liabilities (Balance Sheet)</option>
                <option value="Income">Income (Profit & Loss / Trading)</option>
                <option value="Expenses">Expenses (Profit & Loss / Trading)</option>
              </select>
              {Boolean(parent) && <span className="form-hint">Automatically inherited from parent group</span>}
            </div>

            <div className="form-group">
              <label className="form-label">Group Code</label>
              <input
                type="text"
                className="form-input"
                placeholder="e.g. 1010, G-200"
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </div>
          </div>

          {/* Tally Specific Accounting Behaviors */}
          <div
            style={{
              marginTop: '1rem',
              padding: '0.85rem',
              backgroundColor: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: 6,
            }}
          >
            <h5 style={{ margin: '0 0 0.5rem', fontSize: '0.8rem', color: '#1e40af', textTransform: 'uppercase' }}>
              Accounting Behavior & Options
            </h5>

            {/* Affects Gross Profit */}
            {(nature === 'Income' || nature === 'Expenses') && (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.4rem 0' }}>
                <div>
                  <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1e293b' }}>
                    Does it affect Gross Profit?
                  </div>
                  <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                    Yes = Direct (Trading Account); No = Indirect (Profit & Loss Account)
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input
                    type="checkbox"
                    id="affectsGrossProfit"
                    disabled={Boolean(parent) || isSystem}
                    checked={affectsGrossProfit}
                    onChange={(e) => setAffectsGrossProfit(e.target.checked)}
                    style={{ width: 16, height: 16, cursor: 'pointer' }}
                  />
                  <label htmlFor="affectsGrossProfit" style={{ fontSize: '0.85rem', cursor: 'pointer' }}>
                    {affectsGrossProfit ? 'Yes (Direct)' : 'No (Indirect)'}
                  </label>
                </div>
              </div>
            )}

            {/* Sub-Ledger Behavior */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '0.4rem 0',
                borderTop: nature === 'Income' || nature === 'Expenses' ? '1px solid #f1f5f9' : 'none',
              }}
            >
              <div>
                <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1e293b' }}>
                  Group behaves like Sub-Ledger?
                </div>
                <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                  Enables consolidated net balance displays (standard for Sundry Debtors & Creditors)
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <input
                  type="checkbox"
                  id="isSubLedger"
                  checked={isSubLedger}
                  onChange={(e) => setIsSubLedger(e.target.checked)}
                  style={{ width: 16, height: 16, cursor: 'pointer' }}
                />
                <label htmlFor="isSubLedger" style={{ fontSize: '0.85rem', cursor: 'pointer' }}>
                  {isSubLedger ? 'Yes' : 'No'}
                </label>
              </div>
            </div>
          </div>

          {/* Description */}
          <div className="form-group" style={{ marginTop: '0.75rem' }}>
            <label className="form-label">Description / Accounting Notes</label>
            <textarea
              className="form-textarea"
              rows="2"
              placeholder="Optional notes regarding nature or operational usage of this group..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
        </div>

        {/* Modal Footer */}
        <div className="modal-footer" style={{ justifyContent: 'space-between' }}>
          <div>
            {isEditing && !isSystem && (
              <>
                {!showDeleteConfirm ? (
                  <button
                    type="button"
                    className="btn btn-danger"
                    style={{ padding: '0.45rem 0.75rem', fontSize: '0.8rem' }}
                    onClick={() => setShowDeleteConfirm(true)}
                    disabled={loading || deleting}
                  >
                    <Trash2 size={14} /> Delete Group
                  </button>
                ) : (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ fontSize: '0.8rem', color: '#b91c1c', fontWeight: 600 }}>Confirm delete?</span>
                    <button
                      type="button"
                      className="btn btn-danger"
                      style={{ padding: '0.35rem 0.65rem', fontSize: '0.75rem' }}
                      onClick={handleDelete}
                      disabled={deleting}
                    >
                      {deleting ? 'Deleting...' : 'Yes, Delete'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ padding: '0.35rem 0.65rem', fontSize: '0.75rem' }}
                      onClick={() => setShowDeleteConfirm(false)}
                      disabled={deleting}
                    >
                      No
                    </button>
                  </div>
                )}
              </>
            )}
          </div>

          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={loading || deleting}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={loading || deleting}>
              {loading ? (
                <span className="loading-spinner" />
              ) : isEditing ? (
                'Save Changes'
              ) : (
                'Create Group'
              )}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
