import React, { useState, useEffect, useCallback } from 'react';
import { Network, Plus, Edit2, Trash2, UserPlus, Building, Archive } from 'lucide-react';
import { groupsApi } from '../api/groups.js';
import { companiesApi } from '../api/companies.js';
import { useAuth } from '../context/AuthContext.jsx';
import Badge from '../components/common/Badge.jsx';
import { LoadingState, EmptyState, ErrorBanner } from '../components/common/Feedback.jsx';
import GroupFormModal from './GroupFormModal.jsx';
import Modal from '../components/common/Modal.jsx';

export default function GroupsPage() {
  const { hasPermission } = useAuth();
  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState(null);

  // Add member modal state
  const [addMemberModalOpen, setAddMemberModalOpen] = useState(false);
  const [targetGroup, setTargetGroup] = useState(null);
  const [availableCompanies, setAvailableCompanies] = useState([]);
  const [selectedCompanyToAdd, setSelectedCompanyToAdd] = useState('');

  const fetchGroups = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await groupsApi.list();
      setGroups(res.groups || []);
    } catch (err) {
      setError(err.message || 'Failed to fetch groups.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchGroups();
  }, [fetchGroups]);

  const handleOpenCreate = () => {
    setEditingGroup(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (group) => {
    setEditingGroup(group);
    setModalOpen(true);
  };

  const handleOpenAddMember = async (group) => {
    setTargetGroup(group);
    try {
      const res = await companiesApi.list({ limit: 100 });
      // Exclude companies already in this group
      const existingIds = (group.members || []).map((m) => m._id);
      const candidates = (res.companies || []).filter((c) => !existingIds.includes(c._id));
      setAvailableCompanies(candidates);
      setSelectedCompanyToAdd(candidates.length > 0 ? candidates[0]._id : '');
      setAddMemberModalOpen(true);
    } catch (err) {
      alert(`Failed to load companies: ${err.message}`);
    }
  };

  const handleAddMemberSubmit = async (e) => {
    e.preventDefault();
    if (!selectedCompanyToAdd || !targetGroup) return;

    try {
      await groupsApi.addMember(targetGroup._id, selectedCompanyToAdd);
      setAddMemberModalOpen(false);
      await fetchGroups();
    } catch (err) {
      alert(`Error adding member company: ${err.message}`);
    }
  };

  const handleRemoveMember = async (groupId, companyId, companyName) => {
    if (
      !window.confirm(
        `Remove "${companyName}" from this group? The company and its business records will remain safe and intact.`
      )
    ) {
      return;
    }

    try {
      await groupsApi.removeMember(groupId, companyId);
      await fetchGroups();
    } catch (err) {
      alert(`Failed to remove company from group: ${err.message}`);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Group Companies</h1>
          <p className="page-subtitle">
            Manage organizational parent groups and associated member companies.
          </p>
        </div>

        {hasPermission('groups.manage') && (
          <button type="button" className="btn btn-primary" onClick={handleOpenCreate}>
            <Plus size={16} /> Create Group
          </button>
        )}
      </div>

      <ErrorBanner error={error} onDismiss={() => setError(null)} />

      {loading ? (
        <LoadingState message="Loading company groups..." />
      ) : groups.length === 0 ? (
        <EmptyState
          icon={Network}
          title="No Groups Found"
          description="Groups allow you to organize multiple related companies under an umbrella structure."
          action={
            hasPermission('groups.manage') && (
              <button type="button" className="btn btn-primary" onClick={handleOpenCreate}>
                <Plus size={16} /> Create First Group
              </button>
            )
          }
        />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {groups.map((group) => (
            <div key={group._id} className="card">
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  borderBottom: '1px solid #e2e8f0',
                  paddingBottom: '1rem',
                  marginBottom: '1rem',
                  flexWrap: 'wrap',
                  gap: '0.75rem',
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                    <Network size={20} color="#2563eb" />
                    <h3 style={{ fontSize: '1.15rem', fontWeight: 700, color: '#0f172a' }}>
                      {group.name}
                    </h3>
                    <Badge status={group.status} />
                  </div>
                  {group.description && (
                    <p style={{ fontSize: '0.825rem', color: '#64748b', marginTop: '0.25rem' }}>
                      {group.description}
                    </p>
                  )}
                </div>

                {hasPermission('groups.manage') && (
                  <div style={{ display: 'flex', gap: '0.5rem' }}>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ padding: '0.4rem 0.75rem', fontSize: '0.8rem' }}
                      onClick={() => handleOpenAddMember(group)}
                    >
                      <UserPlus size={14} /> Add Member
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ padding: '0.4rem 0.65rem' }}
                      title="Edit Group"
                      onClick={() => handleOpenEdit(group)}
                    >
                      <Edit2 size={14} />
                    </button>
                  </div>
                )}
              </div>

              {/* Member Companies List */}
              <div>
                <h4 style={{ fontSize: '0.8rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase', marginBottom: '0.65rem' }}>
                  Member Companies ({group.members?.length || 0})
                </h4>

                {(!group.members || group.members.length === 0) ? (
                  <p style={{ fontSize: '0.85rem', color: '#94a3b8', fontStyle: 'italic' }}>
                    No member companies linked yet. Click "Add Member" to attach companies.
                  </p>
                ) : (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '0.75rem' }}>
                    {group.members.map((member) => (
                      <div
                        key={member._id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '0.65rem 0.85rem',
                          backgroundColor: '#f8fafc',
                          border: '1px solid #e2e8f0',
                          borderRadius: '6px',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                          <Building size={16} color="#64748b" />
                          <span style={{ fontSize: '0.85rem', fontWeight: 600, color: '#0f172a' }}>
                            {member.name}
                          </span>
                        </div>

                        {hasPermission('groups.manage') && (
                          <button
                            type="button"
                            title="Remove from group"
                            style={{
                              background: 'none',
                              border: 'none',
                              color: '#ef4444',
                              cursor: 'pointer',
                              padding: '0.2rem',
                            }}
                            onClick={() => handleRemoveMember(group._id, member._id, member.name)}
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Edit / Create Group Modal */}
      <GroupFormModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        group={editingGroup}
        onSuccess={fetchGroups}
      />

      {/* Add Member Company Modal */}
      <Modal
        isOpen={addMemberModalOpen}
        onClose={() => setAddMemberModalOpen(false)}
        title={`Add Member Company to ${targetGroup?.name || ''}`}
        maxWidth="500px"
      >
        <form onSubmit={handleAddMemberSubmit}>
          <div className="modal-body">
            {availableCompanies.length === 0 ? (
              <p style={{ fontSize: '0.875rem', color: '#64748b' }}>
                All accessible companies are already members of this group.
              </p>
            ) : (
              <div className="form-group">
                <label className="form-label required">Select Company</label>
                <select
                  className="form-select"
                  value={selectedCompanyToAdd}
                  onChange={(e) => setSelectedCompanyToAdd(e.target.value)}
                >
                  {availableCompanies.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.name} {c.group ? `(currently in ${c.group.name})` : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
          <div className="modal-footer">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setAddMemberModalOpen(false)}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={availableCompanies.length === 0}
            >
              Add to Group
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
