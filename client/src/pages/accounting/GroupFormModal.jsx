import React, { useState, useEffect, useMemo } from 'react';
import Modal from '../../components/common/Modal.jsx';
import { accountingGroupsApi } from '../../api/accountingGroups.js';
import SearchableSelect from '../../components/common/SearchableSelect.jsx';
import {
  Shield,
  Trash2,
  AlertTriangle,
  Info,
  Check,
  Sparkles,
  HelpCircle,
  FileText,
  Settings2,
  FolderTree,
} from 'lucide-react';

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

  // Section A: Basic Information
  const [name, setName] = useState('');
  const [alias, setAlias] = useState('');
  const [code, setCode] = useState('');
  const [parent, setParent] = useState('');
  const [nature, setNature] = useState('Assets');

  // Section B: Accounting Configuration
  const [scheduleRequired, setScheduleRequired] = useState(false);
  const [scheduleNumber, setScheduleNumber] = useState('');
  const [isSubLedger, setIsSubLedger] = useState(false);
  const [affectsGrossProfit, setAffectsGrossProfit] = useState(false);
  const [nettBalance, setNettBalance] = useState(false);

  // Section C: Additional Information
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState('active');

  const [loading, setLoading] = useState(false);
  const [loadingCode, setLoadingCode] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  // Fetch next available code
  const fetchNextCode = async () => {
    if (!companyId) return;
    setLoadingCode(true);
    try {
      const res = await accountingGroupsApi.getNextCode(companyId);
      if (res?.nextCode) {
        setCode(res.nextCode);
      }
    } catch (err) {
      console.warn('Could not auto-fetch group code:', err.message);
    } finally {
      setLoadingCode(false);
    }
  };

  // Initialize or reset form fields
  useEffect(() => {
    if (!isOpen) return;

    if (group) {
      setName(group.name || '');
      setAlias(group.alias || '');
      setCode(group.code || '');
      setParent(group.parent?._id || group.parent || '');
      setNature(group.nature || 'Assets');
      setScheduleRequired(Boolean(group.scheduleRequired));
      setScheduleNumber(group.scheduleNumber || '');
      setIsSubLedger(Boolean(group.isSubLedger));
      setAffectsGrossProfit(Boolean(group.affectsGrossProfit));
      setNettBalance(Boolean(group.nettBalance));
      setDescription(group.description || '');
      setStatus(group.status || 'active');
    } else {
      setName('');
      setAlias('');
      setCode('');
      setParent(initialParentId || '');
      setNature('Assets');
      setScheduleRequired(false);
      setScheduleNumber('');
      setIsSubLedger(false);
      setAffectsGrossProfit(false);
      setNettBalance(false);
      setDescription('');
      setStatus('active');

      // Auto-fetch next sequential group code on create
      fetchNextCode();
    }

    setError('');
    setShowDeleteConfirm(false);
  }, [isOpen, group, initialParentId, companyId]);

  // When parent changes, inherit nature & affectsGrossProfit from parent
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
      { label: '■ Primary (Top-level Group)', value: '' },
      ...available.map((g) => ({
        label: `${g.name} (${g.nature}${g.isSystem ? ' • System' : ''})`,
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
        scheduleRequired,
        scheduleNumber: scheduleRequired ? scheduleNumber.trim() : '',
        isSubLedger,
        affectsGrossProfit,
        nettBalance,
        description: description.trim(),
        status,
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
      title={isEditing ? `Edit Group Master — ${group.name}` : 'Create Accounting Group'}
      maxWidth="720px"
    >
      <form onSubmit={handleSubmit}>
        <div className="modal-body" style={{ padding: '1.25rem', maxHeight: '78vh', overflowY: 'auto' }}>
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
                marginBottom: '1.25rem',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <Shield size={16} style={{ flexShrink: 0, color: '#2563eb' }} />
              <div>
                <strong>Predefined Tally System Group:</strong> Name, Parent, and Accounting Nature are protected to
                maintain balance sheet integrity. Code, schedule, sub-ledger status, nett balance, description, and status can be configured.
              </div>
            </div>
          )}

          {/* ======================================================== */}
          {/* SECTION A: BASIC INFORMATION */}
          {/* ======================================================== */}
          <div
            style={{
              marginBottom: '1.25rem',
              border: '1px solid #e2e8f0',
              borderRadius: 8,
              padding: '1rem',
              backgroundColor: '#ffffff',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                marginBottom: '0.85rem',
                paddingBottom: '0.5rem',
                borderBottom: '1px solid #f1f5f9',
              }}
            >
              <FolderTree size={16} style={{ color: '#4f46e5' }} />
              <h4 style={{ margin: 0, fontSize: '0.88rem', fontWeight: 700, color: '#1e293b' }}>
                Section A: Basic Information
              </h4>
            </div>

            {/* Group Code & Auto Generate */}
            <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 2fr', gap: '0.75rem', marginBottom: '0.75rem' }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label className="form-label required">Group Code</label>
                  {!isEditing && (
                    <button
                      type="button"
                      onClick={fetchNextCode}
                      disabled={loadingCode}
                      style={{
                        background: 'transparent',
                        border: 'none',
                        color: '#4f46e5',
                        fontSize: '0.72rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 3,
                        padding: 0,
                      }}
                      title="Generate next sequential code"
                    >
                      <Sparkles size={11} />
                      {loadingCode ? 'Generating...' : 'Auto Code'}
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  className="form-input"
                  placeholder="e.g. GRP-029"
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  required
                />
              </div>

              {/* Group Name */}
              <div className="form-group" style={{ marginBottom: 0 }}>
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
            </div>

            {/* Alias / Abbreviation */}
            <div className="form-group" style={{ marginBottom: '0.75rem' }}>
              <label className="form-label">Alias / Abbreviation (Optional)</label>
              <input
                type="text"
                className="form-input"
                placeholder="e.g. NZD, PRNT-OVH"
                value={alias}
                onChange={(e) => setAlias(e.target.value)}
              />
            </div>

            {/* Parent Group Selection */}
            <div className="form-group" style={{ marginBottom: '0.75rem' }}>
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
              <span className="form-hint" style={{ fontSize: '0.72rem', color: '#64748b' }}>
                {parent
                  ? 'Child groups automatically inherit accounting classification and nature from their parent.'
                  : 'Primary creates a top-level classification on the Balance Sheet or P&L statement.'}
              </span>
            </div>

            {/* Nature of Group */}
            <div className="form-group" style={{ marginBottom: 0 }}>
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
              {Boolean(parent) && (
                <span className="form-hint" style={{ fontSize: '0.72rem', color: '#64748b' }}>
                  Automatically inherited from parent group: <strong>{nature}</strong>
                </span>
              )}
            </div>
          </div>

          {/* ======================================================== */}
          {/* SECTION B: ACCOUNTING CONFIGURATION */}
          {/* ======================================================== */}
          <div
            style={{
              marginBottom: '1.25rem',
              border: '1px solid #e2e8f0',
              borderRadius: 8,
              padding: '1rem',
              backgroundColor: '#f8fafc',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                marginBottom: '0.85rem',
                paddingBottom: '0.5rem',
                borderBottom: '1px solid #e2e8f0',
              }}
            >
              <Settings2 size={16} style={{ color: '#4f46e5' }} />
              <h4 style={{ margin: 0, fontSize: '0.88rem', fontWeight: 700, color: '#1e293b' }}>
                Section B: Accounting Configuration
              </h4>
            </div>

            {/* Schedule Required & Number */}
            <div
              style={{
                padding: '0.65rem 0.75rem',
                backgroundColor: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: 6,
                marginBottom: '0.75rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div>
                  <div style={{ fontSize: '0.84rem', fontWeight: 600, color: '#1e293b' }}>
                    Schedule Required?
                  </div>
                  <div style={{ fontSize: '0.74rem', color: '#64748b' }}>
                    Enable if this group maps to a statutory financial schedule (e.g. Schedule III)
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input
                    type="checkbox"
                    id="scheduleRequired"
                    checked={scheduleRequired}
                    onChange={(e) => {
                      setScheduleRequired(e.target.checked);
                      if (!e.target.checked) setScheduleNumber('');
                    }}
                    style={{ width: 16, height: 16, cursor: 'pointer' }}
                  />
                  <label htmlFor="scheduleRequired" style={{ fontSize: '0.825rem', cursor: 'pointer', fontWeight: 600 }}>
                    {scheduleRequired ? 'Yes' : 'No'}
                  </label>
                </div>
              </div>

              {scheduleRequired && (
                <div style={{ marginTop: '0.65rem', paddingTop: '0.5rem', borderTop: '1px dashed #e2e8f0' }}>
                  <label className="form-label" style={{ fontSize: '0.78rem' }}>Schedule Number / Code</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="e.g. SCH-01, Note 5, Schedule III Div I"
                    value={scheduleNumber}
                    onChange={(e) => setScheduleNumber(e.target.value)}
                  />
                </div>
              )}
            </div>

            {/* Behaves Like Sub-Ledger */}
            <div
              style={{
                padding: '0.65rem 0.75rem',
                backgroundColor: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: 6,
                marginBottom: '0.75rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <div>
                <div style={{ fontSize: '0.84rem', fontWeight: 600, color: '#1e293b' }}>
                  Behaves Like Sub-Ledger?
                </div>
                <div style={{ fontSize: '0.74rem', color: '#64748b' }}>
                  Consolidates group balances into a single net line item (standard for Sundry Debtors / Creditors).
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
                <label htmlFor="isSubLedger" style={{ fontSize: '0.825rem', cursor: 'pointer', fontWeight: 600 }}>
                  {isSubLedger ? 'Yes' : 'No'}
                </label>
              </div>
            </div>

            {/* Affects Gross Profit */}
            <div
              style={{
                padding: '0.65rem 0.75rem',
                backgroundColor: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: 6,
                marginBottom: '0.75rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <div>
                <div style={{ fontSize: '0.84rem', fontWeight: 600, color: '#1e293b' }}>
                  Affects Gross Profit?
                </div>
                <div style={{ fontSize: '0.74rem', color: '#64748b' }}>
                  Yes = Direct (Trading Account); No = Indirect (Profit & Loss Account).
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <input
                  type="checkbox"
                  id="affectsGrossProfit"
                  disabled={Boolean(parent) || isSystem || (nature !== 'Income' && nature !== 'Expenses')}
                  checked={affectsGrossProfit}
                  onChange={(e) => setAffectsGrossProfit(e.target.checked)}
                  style={{ width: 16, height: 16, cursor: 'pointer' }}
                />
                <label htmlFor="affectsGrossProfit" style={{ fontSize: '0.825rem', cursor: 'pointer', fontWeight: 600 }}>
                  {affectsGrossProfit ? 'Yes (Direct)' : 'No (Indirect)'}
                </label>
              </div>
            </div>

            {/* Nett Debit/Credit Balance */}
            <div
              style={{
                padding: '0.65rem 0.75rem',
                backgroundColor: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: 6,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <div>
                <div style={{ fontSize: '0.84rem', fontWeight: 600, color: '#1e293b' }}>
                  Nett Debit / Credit Balance?
                </div>
                <div style={{ fontSize: '0.74rem', color: '#64748b' }}>
                  Controls whether balances are netted for financial reporting without restricting entries.
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <input
                  type="checkbox"
                  id="nettBalance"
                  checked={nettBalance}
                  onChange={(e) => setNettBalance(e.target.checked)}
                  style={{ width: 16, height: 16, cursor: 'pointer' }}
                />
                <label htmlFor="nettBalance" style={{ fontSize: '0.825rem', cursor: 'pointer', fontWeight: 600 }}>
                  {nettBalance ? 'Yes' : 'No'}
                </label>
              </div>
            </div>
          </div>

          {/* ======================================================== */}
          {/* SECTION C: ADDITIONAL INFORMATION */}
          {/* ======================================================== */}
          <div
            style={{
              border: '1px solid #e2e8f0',
              borderRadius: 8,
              padding: '1rem',
              backgroundColor: '#ffffff',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                marginBottom: '0.85rem',
                paddingBottom: '0.5rem',
                borderBottom: '1px solid #f1f5f9',
              }}
            >
              <FileText size={16} style={{ color: '#4f46e5' }} />
              <h4 style={{ margin: 0, fontSize: '0.88rem', fontWeight: 700, color: '#1e293b' }}>
                Section C: Additional Information
              </h4>
            </div>

            {/* Description */}
            <div className="form-group" style={{ marginBottom: '0.75rem' }}>
              <label className="form-label">Description / Accounting Notes</label>
              <textarea
                className="form-textarea"
                rows="2"
                placeholder="Optional notes regarding nature or operational usage of this group..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            {/* Status */}
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label required">Status</label>
              <select
                className="form-select"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                <option value="active">Active (Available for Ledgers & Transactions)</option>
                <option value="inactive">Inactive (Restricted from New Ledger Creation)</option>
              </select>
            </div>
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
