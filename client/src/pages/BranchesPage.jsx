import React, { useState, useEffect, useCallback } from 'react';
import { GitBranch, Plus, Search, Edit2, Power } from 'lucide-react';
import { branchesApi } from '../api/branches.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useCompany } from '../context/CompanyContext.jsx';
import Badge from '../components/common/Badge.jsx';
import { LoadingState, EmptyState, ErrorBanner } from '../components/common/Feedback.jsx';
import BranchFormModal from './BranchFormModal.jsx';

export default function BranchesPage() {
  const { hasPermission } = useAuth();
  const { selectedCompany, companies, setSelectedCompany } = useCompany();

  const [branches, setBranches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingBranch, setEditingBranch] = useState(null);

  const fetchBranches = useCallback(async () => {
    if (!selectedCompany) {
      setBranches([]);
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      setError(null);
      const params = {};
      if (search) params.search = search;

      const res = await branchesApi.listByCompany(selectedCompany._id, params);
      setBranches(res.branches || []);
    } catch (err) {
      setError(err.message || 'Failed to fetch branches.');
    } finally {
      setLoading(false);
    }
  }, [selectedCompany, search]);

  useEffect(() => {
    fetchBranches();
  }, [fetchBranches]);

  const handleOpenCreate = () => {
    setEditingBranch(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (branch) => {
    setEditingBranch(branch);
    setModalOpen(true);
  };

  const handleToggleStatus = async (branch) => {
    const nextStatus = branch.status === 'active' ? 'inactive' : 'active';
    try {
      await branchesApi.updateStatus(branch._id, nextStatus);
      await fetchBranches();
    } catch (err) {
      alert(`Failed to update branch status: ${err.message}`);
    }
  };

  if (!selectedCompany) {
    return (
      <EmptyState
        icon={GitBranch}
        title="No Company Selected"
        description="Please select a company to view or manage its branches."
      />
    );
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Branch Management</h1>
          <p className="page-subtitle">
            Branches for <strong style={{ color: '#0f172a' }}>{selectedCompany.name}</strong>.
          </p>
        </div>

        {hasPermission('branches.manage') && (
          <button type="button" className="btn btn-primary" onClick={handleOpenCreate}>
            <Plus size={16} /> Create Branch
          </button>
        )}
      </div>

      <ErrorBanner error={error} onDismiss={() => setError(null)} />

      {/* Search and Company Selector */}
      <div
        className="card"
        style={{
          display: 'flex',
          gap: '1rem',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: '1.25rem',
          padding: '0.85rem 1.25rem',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ position: 'relative', flex: 1, minWidth: '240px' }}>
          <input
            type="text"
            className="form-input"
            style={{ paddingLeft: '2.5rem' }}
            placeholder="Search branches by name, code, or city..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Search
            size={16}
            color="#94a3b8"
            style={{ position: 'absolute', left: '0.85rem', top: '50%', transform: 'translateY(-50%)' }}
          />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <span style={{ fontSize: '0.825rem', color: '#64748b' }}>Switch Company:</span>
          <select
            className="form-select"
            style={{ width: '220px' }}
            value={selectedCompany._id}
            onChange={(e) => setSelectedCompany(e.target.value)}
          >
            {companies.map((c) => (
              <option key={c._id} value={c._id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {loading ? (
        <LoadingState message="Loading branches..." />
      ) : branches.length === 0 ? (
        <EmptyState
          icon={GitBranch}
          title="No Branches Found"
          description={`No branch locations configured for ${selectedCompany.name} yet.`}
          action={
            hasPermission('branches.manage') && (
              <button type="button" className="btn btn-primary" onClick={handleOpenCreate}>
                <Plus size={16} /> Create First Branch
              </button>
            )
          }
        />
      ) : (
        <div className="table-container">
          <table className="data-table">
            <thead>
              <tr>
                <th>Branch Name</th>
                <th>Code</th>
                <th>Location</th>
                <th>Contact</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {branches.map((branch) => (
                <tr key={branch._id}>
                  <td>
                    <span style={{ fontWeight: 600, color: '#0f172a' }}>{branch.name}</span>
                    {branch.address && (
                      <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{branch.address}</div>
                    )}
                  </td>
                  <td>
                    <code
                      style={{
                        backgroundColor: '#f1f5f9',
                        padding: '0.2rem 0.45rem',
                        borderRadius: '4px',
                        fontSize: '0.8rem',
                        fontWeight: 600,
                        color: '#2563eb',
                      }}
                    >
                      {branch.code}
                    </code>
                  </td>
                  <td style={{ fontSize: '0.85rem' }}>
                    {branch.city ? `${branch.city}, ${branch.state || branch.country}` : '—'}
                  </td>
                  <td style={{ fontSize: '0.85rem' }}>
                    {branch.phone || branch.email || '—'}
                  </td>
                  <td>
                    <Badge status={branch.status} />
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <div style={{ display: 'inline-flex', gap: '0.45rem', alignItems: 'center' }}>
                      {hasPermission('branches.manage') && (
                        <>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ padding: '0.35rem 0.55rem' }}
                            title="Edit Branch"
                            onClick={() => handleOpenEdit(branch)}
                          >
                            <Edit2 size={14} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{
                              padding: '0.35rem 0.55rem',
                              color: branch.status === 'active' ? '#dc2626' : '#16a34a',
                            }}
                            title={branch.status === 'active' ? 'Deactivate Branch' : 'Activate Branch'}
                            onClick={() => handleToggleStatus(branch)}
                          >
                            <Power size={14} />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Create / Edit Branch Modal */}
      <BranchFormModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        companyId={selectedCompany._id}
        branch={editingBranch}
        onSuccess={fetchBranches}
      />
    </div>
  );
}
