import React, { useState, useEffect } from 'react';
import { Search, X, Check, Building2, AlertCircle } from 'lucide-react';
import Modal from '../components/common/Modal.jsx';
import AutoCodeField from '../components/common/AutoCodeField.jsx';
import { branchGroupsApi } from '../api/branchGroups.js';

export default function BranchGroupFormModal({
  isOpen,
  onClose,
  companyId,
  group,
  allBranches = [],
  onSuccess,
}) {
  const isEditing = Boolean(group);

  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [codeLoading, setCodeLoading] = useState(false);
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState('active');
  const [selectedBranchIds, setSelectedBranchIds] = useState([]);
  const [branchSearch, setBranchSearch] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;
    if (isOpen) {
      if (group) {
        setName(group.name || '');
        setCode(group.code || '');
        setDescription(group.description || '');
        setStatus(group.status || 'active');
        const bIds = Array.isArray(group.branches)
          ? group.branches.map((b) => (b._id ? b._id.toString() : b.toString()))
          : [];
        setSelectedBranchIds(bIds);
        setCodeLoading(false);
      } else {
        setName('');
        setCode('');
        setDescription('');
        setStatus('active');
        setSelectedBranchIds([]);
        if (companyId) {
          setCodeLoading(true);
          branchGroupsApi
            .getNextCode(companyId)
            .then((res) => {
              if (active && res?.nextCode) setCode(res.nextCode);
            })
            .catch(() => {})
            .finally(() => {
              if (active) setCodeLoading(false);
            });
        }
      }
      setBranchSearch('');
      setError(null);
    }
    return () => {
      active = false;
    };
  }, [isOpen, companyId, group]);

  const handleToggleBranch = (branchId) => {
    setSelectedBranchIds((prev) => {
      const idStr = branchId.toString();
      if (prev.includes(idStr)) {
        return prev.filter((id) => id !== idStr);
      } else {
        return [...prev, idStr];
      }
    });
  };

  const handleRemoveSelectedBranch = (branchId) => {
    setSelectedBranchIds((prev) => prev.filter((id) => id !== branchId.toString()));
  };

  const handleSelectAllFiltered = () => {
    const filteredIds = filteredBranches.map((b) => b._id.toString());
    setSelectedBranchIds((prev) => [...new Set([...prev, ...filteredIds])]);
  };

  const handleClearAll = () => {
    setSelectedBranchIds([]);
  };

  // Filter available branches by search term
  const filteredBranches = allBranches.filter((b) => {
    if (!branchSearch) return true;
    const term = branchSearch.toLowerCase();
    const bName = (b.name || '').toLowerCase();
    const bCode = (b.code || '').toLowerCase();
    const bCity = (b.city || '').toLowerCase();
    return bName.includes(term) || bCode.includes(term) || bCity.includes(term);
  });

  // Selected branches list objects
  const selectedBranchObjects = allBranches.filter((b) =>
    selectedBranchIds.includes(b._id.toString())
  );

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Branch group name is required.');
      return;
    }

    try {
      setLoading(true);
      setError(null);

      const payload = {
        name: name.trim(),
        description: description.trim(),
        status,
        branches: selectedBranchIds,
        ...(isEditing ? {} : { autoGenerateCode: true }),
      };

      if (isEditing) {
        await branchGroupsApi.update(group._id, payload);
      } else {
        await branchGroupsApi.createForCompany(companyId, payload);
      }

      onSuccess();
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to save branch group.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? 'Edit Branch Group' : 'Create Branch Group'}
      size="lg"
    >
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
        {error && (
          <div
            style={{
              padding: '0.75rem 1rem',
              backgroundColor: '#fef2f2',
              color: '#b91c1c',
              border: '1px solid #fecaca',
              borderRadius: '6px',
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

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 140px', gap: '1rem' }}>
          <div>
            <label className="form-label">
              Group Name <span style={{ color: '#ef4444' }}>*</span>
            </label>
            <input
              type="text"
              className="form-input"
              placeholder="e.g. Broiler Group, Breeder Group, North Region"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>

          <AutoCodeField
            label="Group Code"
            value={code}
            loading={codeLoading}
            isEditing={isEditing}
            required={false}
            hint="Auto-generated"
          />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 160px', gap: '1rem' }}>
          <div>
            <label className="form-label">Description (Optional)</label>
            <input
              type="text"
              className="form-input"
              placeholder="e.g. Commercial broiler farming production units"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div>
            <label className="form-label">Status</label>
            <select
              className="form-select"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>
        </div>

        {/* Assigned Branches Section */}
        <div
          style={{
            border: '1px solid #e2e8f0',
            borderRadius: '8px',
            padding: '1rem',
            backgroundColor: '#f8fafc',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: '0.75rem',
              flexWrap: 'wrap',
              gap: '0.5rem',
            }}
          >
            <div>
              <span style={{ fontWeight: 600, fontSize: '0.9rem', color: '#0f172a' }}>
                Assign Branches
              </span>
              <span
                style={{
                  marginLeft: '0.5rem',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  color: '#2563eb',
                  backgroundColor: '#eff6ff',
                  padding: '0.15rem 0.5rem',
                  borderRadius: '12px',
                }}
              >
                {selectedBranchIds.length} assigned
              </span>
            </div>

            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ fontSize: '0.75rem', padding: '0.25rem 0.6rem' }}
                onClick={handleSelectAllFiltered}
              >
                Select All
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ fontSize: '0.75rem', padding: '0.25rem 0.6rem' }}
                onClick={handleClearAll}
              >
                Clear All
              </button>
            </div>
          </div>

          {/* Selected branches pills preview */}
          {selectedBranchObjects.length > 0 && (
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: '0.4rem',
                marginBottom: '0.85rem',
                maxHeight: '100px',
                overflowY: 'auto',
                padding: '0.4rem',
                backgroundColor: '#ffffff',
                border: '1px solid #cbd5e1',
                borderRadius: '6px',
              }}
            >
              {selectedBranchObjects.map((b) => (
                <span
                  key={b._id}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    backgroundColor: '#e0e7ff',
                    color: '#3730a3',
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    padding: '0.2rem 0.5rem',
                    borderRadius: '4px',
                  }}
                >
                  <span>
                    {b.name} ({b.code})
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRemoveSelectedBranch(b._id)}
                    style={{
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      color: '#4338ca',
                      padding: 0,
                      display: 'flex',
                      alignItems: 'center',
                    }}
                    title="Remove branch from group"
                  >
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
          )}

          {/* Search available branches */}
          <div style={{ position: 'relative', marginBottom: '0.75rem' }}>
            <input
              type="text"
              className="form-input"
              style={{ paddingLeft: '2.25rem', fontSize: '0.85rem' }}
              placeholder="Search branches by name, code, or city..."
              value={branchSearch}
              onChange={(e) => setBranchSearch(e.target.value)}
            />
            <Search
              size={14}
              color="#94a3b8"
              style={{
                position: 'absolute',
                left: '0.75rem',
                top: '50%',
                transform: 'translateY(-50%)',
              }}
            />
          </div>

          {/* Available branches list */}
          <div
            style={{
              maxHeight: '180px',
              overflowY: 'auto',
              backgroundColor: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: '6px',
              padding: '0.25rem',
            }}
          >
            {filteredBranches.length === 0 ? (
              <div
                style={{
                  padding: '1rem',
                  textAlign: 'center',
                  fontSize: '0.8rem',
                  color: '#94a3b8',
                }}
              >
                No branches found.
              </div>
            ) : (
              filteredBranches.map((b) => {
                const isSelected = selectedBranchIds.includes(b._id.toString());
                return (
                  <div
                    key={b._id}
                    onClick={() => handleToggleBranch(b._id)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '0.5rem 0.75rem',
                      borderRadius: '4px',
                      cursor: 'pointer',
                      backgroundColor: isSelected ? '#f0fdf4' : 'transparent',
                      transition: 'background-color 0.15s ease',
                      borderBottom: '1px solid #f1f5f9',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => {}} // Controlled by div click
                        style={{ cursor: 'pointer' }}
                      />
                      <div>
                        <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1e293b' }}>
                          {b.name}
                        </div>
                        <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                          Code: <strong>{b.code}</strong> {b.city ? `• ${b.city}` : ''}
                        </div>
                      </div>
                    </div>

                    {isSelected && (
                      <span
                        style={{
                          fontSize: '0.7rem',
                          color: '#16a34a',
                          fontWeight: 600,
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.2rem',
                        }}
                      >
                        <Check size={14} /> Assigned
                      </span>
                    )}
                  </div>
                );
              })
            )}
          </div>
          <div style={{ marginTop: '0.4rem', fontSize: '0.75rem', color: '#64748b' }}>
            A branch can belong to multiple branch groups. Removing a branch from a group does not
            delete the branch.
          </div>
        </div>

        {/* Action Buttons */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'flex-end',
            gap: '0.75rem',
            marginTop: '0.5rem',
          }}
        >
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onClose}
            disabled={loading}
          >
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={loading}>
            {loading ? 'Saving...' : isEditing ? 'Update Group' : 'Create Group'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
