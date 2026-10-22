import React, { useState, useEffect, useCallback } from 'react';
import {
  Network,
  Plus,
  Edit2,
  Trash2,
  UserPlus,
  Building,
  MapPin,
  FolderOpen,
} from 'lucide-react';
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
            Configure parent group companies and linked member entities.
          </p>
        </div>

        {hasPermission('groups.manage') && (
          <button type="button" className="btn btn-primary" onClick={handleOpenCreate}>
            <Plus size={16} /> Create Group Company
          </button>
        )}
      </div>

      <ErrorBanner error={error} onDismiss={() => setError(null)} />

      {loading ? (
        <LoadingState message="Loading group companies..." />
      ) : groups.length === 0 ? (
        <EmptyState
          icon={Network}
          title="No Group Companies Found"
          description="Groups allow you to organize multiple related companies under an umbrella structure with shared addresses and locations."
          action={
            hasPermission('groups.manage') && (
              <button type="button" className="btn btn-primary" onClick={handleOpenCreate}>
                <Plus size={16} /> Create First Group Company
              </button>
            )
          }
        />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.75rem' }}>
          {groups.map((group) => (
            <div
              key={group._id}
              className="card"
              style={{
                padding: 0,
                overflow: 'hidden',
                border: '1px solid #cbd5e1',
                boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.05)',
              }}
            >
              {/* Tally-inspired Top Banner */}
              <div
                style={{
                  backgroundColor: '#166534',
                  color: '#f0fdf4',
                  padding: '0.65rem 1.25rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                  <Network size={18} />
                  <span style={{ fontWeight: 700, fontSize: '0.95rem', letterSpacing: '0.02em' }}>
                    Group Company : {group.name}
                  </span>
                  <Badge status={group.status} />
                </div>

                {hasPermission('groups.manage') && (
                  <div style={{ display: 'flex', gap: '0.5rem' }}>
                    <button
                      type="button"
                      className="btn"
                      style={{
                        padding: '0.3rem 0.65rem',
                        fontSize: '0.75rem',
                        backgroundColor: '#15803d',
                        color: '#ffffff',
                        border: '1px solid #4ade80',
                      }}
                      onClick={() => handleOpenAddMember(group)}
                    >
                      <UserPlus size={13} /> Add Member
                    </button>

                    <button
                      type="button"
                      className="btn"
                      style={{
                        padding: '0.3rem 0.65rem',
                        fontSize: '0.75rem',
                        backgroundColor: '#ffffff',
                        color: '#0f172a',
                      }}
                      onClick={() => handleOpenEdit(group)}
                    >
                      <Edit2 size={13} /> Alter Group
                    </button>
                  </div>
                )}
              </div>

              {/* Tally-inspired Structured Table Details */}
              <div
                style={{
                  backgroundColor: '#f8fafc',
                  padding: '1.25rem 1.5rem',
                  display: 'grid',
                  gridTemplateColumns: 'minmax(280px, 1fr) minmax(320px, 1.2fr)',
                  gap: '1.5rem',
                  borderBottom: '1px solid #e2e8f0',
                }}
              >
                {/* Left Side: Directory, Address & Identification */}
                <div
                  style={{
                    backgroundColor: '#ffffff',
                    border: '1px solid #e2e8f0',
                    borderRadius: '8px',
                    padding: '1rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.65rem',
                    fontSize: '0.85rem',
                  }}
                >
                  <div style={{ display: 'grid', gridTemplateColumns: '130px 1fr', gap: '0.5rem' }}>
                    <span style={{ color: '#64748b', fontWeight: 600 }}>Directory</span>
                    <span style={{ fontFamily: 'monospace', color: '#0f172a', fontSize: '0.8rem' }}>
                      : FIDS Storage / fids_accounting_erp
                    </span>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '130px 1fr', gap: '0.5rem' }}>
                    <span style={{ color: '#64748b', fontWeight: 600 }}>Name</span>
                    <span style={{ fontWeight: 700, color: '#0f172a' }}>: {group.name}</span>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '130px 1fr', gap: '0.5rem' }}>
                    <span style={{ color: '#64748b', fontWeight: 600 }}>Mailing name</span>
                    <span style={{ color: '#1e293b' }}>: {group.mailingName || group.name}</span>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '130px 1fr', gap: '0.5rem' }}>
                    <span style={{ color: '#64748b', fontWeight: 600 }}>Address</span>
                    <span style={{ color: '#1e293b' }}>: {group.address || '—'}</span>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '130px 1fr', gap: '0.5rem' }}>
                    <span style={{ color: '#64748b', fontWeight: 600 }}>Country</span>
                    <span style={{ color: '#1e293b' }}>: {group.country || 'India'}</span>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '130px 1fr', gap: '0.5rem' }}>
                    <span style={{ color: '#64748b', fontWeight: 600 }}>State</span>
                    <span style={{ color: '#1e293b', fontWeight: 600 }}>: {group.state || '—'}</span>
                  </div>

                  {(group.city || group.pinCode) && (
                    <div style={{ display: 'grid', gridTemplateColumns: '130px 1fr', gap: '0.5rem' }}>
                      <span style={{ color: '#64748b', fontWeight: 600 }}>City / PIN</span>
                      <span style={{ color: '#1e293b' }}>
                        : {group.city ? `${group.city} ` : ''}{group.pinCode ? `(${group.pinCode})` : ''}
                      </span>
                    </div>
                  )}

                  {(group.phone || group.email) && (
                    <div style={{ display: 'grid', gridTemplateColumns: '130px 1fr', gap: '0.5rem' }}>
                      <span style={{ color: '#64748b', fontWeight: 600 }}>Contact</span>
                      <span style={{ color: '#1e293b' }}>
                        : {group.phone ? `${group.phone} ` : ''}{group.email ? `• ${group.email}` : ''}
                      </span>
                    </div>
                  )}
                </div>

                {/* Right Side: Member Companies */}
                <div
                  style={{
                    backgroundColor: '#ffffff',
                    border: '1px solid #e2e8f0',
                    borderRadius: '8px',
                    padding: '1rem',
                    display: 'flex',
                    flexDirection: 'column',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      borderBottom: '1px solid #f1f5f9',
                      paddingBottom: '0.5rem',
                      marginBottom: '0.75rem',
                    }}
                  >
                    <span style={{ fontSize: '0.85rem', fontWeight: 700, color: '#166534' }}>
                      Members companies ({group.members?.length || 0})
                    </span>
                    <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
                      Associated entities
                    </span>
                  </div>

                  {!group.members || group.members.length === 0 ? (
                    <div style={{ padding: '1.5rem', textAlign: 'center', color: '#94a3b8', fontSize: '0.85rem' }}>
                      No member companies linked yet.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', maxHeight: '220px', overflowY: 'auto' }}>
                      {group.members.map((member) => (
                        <div
                          key={member._id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            padding: '0.5rem 0.75rem',
                            backgroundColor: '#f8fafc',
                            border: '1px solid #f1f5f9',
                            borderRadius: '6px',
                            fontSize: '0.85rem',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <Building size={15} color="#2563eb" />
                            <div>
                              <strong style={{ color: '#0f172a' }}>{member.name}</strong>
                              <div style={{ fontSize: '0.725rem', color: '#64748b' }}>
                                {member.city ? `${member.city}, ` : ''}{member.state || member.country}
                              </div>
                            </div>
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
                                padding: '0.25rem',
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
                      {c.name} {c.state ? `(${c.state})` : ''}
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
