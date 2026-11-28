import React, { useState, useEffect, useCallback } from 'react';
import {
  Building2,
  Plus,
  Search,
  Edit2,
  Archive,
  RotateCcw,
  CheckCircle,
  GitBranch,
} from 'lucide-react';
import { companiesApi } from '../api/companies.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useCompany } from '../context/CompanyContext.jsx';
import Badge from '../components/common/Badge.jsx';
import { LoadingState, EmptyState, ErrorBanner } from '../components/common/Feedback.jsx';
import CompanyFormModal from './CompanyFormModal.jsx';

export default function CompaniesPage() {
  const { hasPermission } = useAuth();
  const { selectedCompany, setSelectedCompany, refreshCompanies } = useCompany();

  const [companies, setCompanies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingCompany, setEditingCompany] = useState(null);

  const fetchCompanies = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const params = {};
      if (search) params.search = search;
      if (statusFilter) params.status = statusFilter;

      const res = await companiesApi.list(params);
      setCompanies(res.companies || []);
    } catch (err) {
      setError(err.message || 'Failed to fetch companies.');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    fetchCompanies();
  }, [fetchCompanies]);

  const handleOpenCreate = () => {
    setEditingCompany(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (comp) => {
    setEditingCompany(comp);
    setModalOpen(true);
  };

  const handleToggleArchive = async (comp) => {
    const nextStatus = comp.status === 'active' ? 'archived' : 'active';
    const actionText = nextStatus === 'archived' ? 'archive' : 'restore';
    if (!window.confirm(`Are you sure you want to ${actionText} "${comp.name}"?`)) {
      return;
    }

    try {
      await companiesApi.updateStatus(comp._id, nextStatus);
      await fetchCompanies();
      await refreshCompanies();
    } catch (err) {
      alert(`Error updating company status: ${err.message}`);
    }
  };

  const handleFormSuccess = async () => {
    await fetchCompanies();
    await refreshCompanies();
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Company Management</h1>
          <p className="page-subtitle">
            Configure enterprise companies, financial years, branches, and multi-company structures.
          </p>
        </div>

        {hasPermission('companies.create') && (
          <button type="button" className="btn btn-primary" onClick={handleOpenCreate}>
            <Plus size={16} /> Create Company
          </button>
        )}
      </div>

      <ErrorBanner error={error} onDismiss={() => setError(null)} />

      {/* Filter and Search Bar */}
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
            placeholder="Search by company name, mailing name, or city..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Search
            size={16}
            color="#94a3b8"
            style={{ position: 'absolute', left: '0.85rem', top: '50%', transform: 'translateY(-50%)' }}
          />
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <select
            className="form-select"
            style={{ width: '150px' }}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="">All Statuses</option>
            <option value="active">Active Only</option>
            <option value="archived">Archived Only</option>
          </select>
        </div>
      </div>

      {loading ? (
        <LoadingState message="Fetching saved companies..." />
      ) : companies.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="No Companies Found"
          description={
            search || statusFilter
              ? 'No companies match your search criteria.'
              : 'No accounting companies have been created yet.'
          }
          action={
            hasPermission('companies.create') && (
              <button type="button" className="btn btn-primary" onClick={handleOpenCreate}>
                <Plus size={16} /> Create First Company
              </button>
            )
          }
        />
      ) : (
        <div className="table-container">
          <table className="data-table">
            <thead>
              <tr>
                <th>Company Name</th>
                <th>Group</th>
                <th>Branches</th>
                <th>Financial Year</th>
                <th>Currency</th>
                <th>Last Entry Date</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {companies.map((comp) => {
                const isSelected = selectedCompany?._id === comp._id;
                const fyFormatted = comp.financialYearFrom
                  ? `${new Date(comp.financialYearFrom).getFullYear()}-${(
                      new Date(comp.financialYearFrom).getFullYear() + 1
                    )
                      .toString()
                      .slice(-2)}`
                  : '—';

                const lastEntryFormatted = comp.lastEntryDate
                  ? new Date(comp.lastEntryDate).toLocaleDateString('en-IN', {
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric',
                    })
                  : 'No entries yet';

                return (
                  <tr key={comp._id} style={{ backgroundColor: isSelected ? '#f8fafc' : undefined }}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <span style={{ fontWeight: 600, color: '#0f172a' }}>{comp.name}</span>
                        {isSelected && (
                          <span
                            title="Currently active company in workspace"
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.2rem',
                              fontSize: '0.7rem',
                              fontWeight: 700,
                              color: '#2563eb',
                              backgroundColor: '#eff6ff',
                              padding: '0.15rem 0.4rem',
                              borderRadius: '4px',
                            }}
                          >
                            <CheckCircle size={12} /> ACTIVE
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: '0.75rem', color: '#64748b', display: 'flex', flexWrap: 'wrap', gap: '4px', alignItems: 'center' }}>
                        <span>{comp.mailingName || comp.name}</span>
                        {comp.city && <span>• {comp.city}</span>}
                        {comp.gstin ? (
                          <span
                            style={{
                              backgroundColor: '#e0f2fe',
                              color: '#0369a1',
                              fontSize: '0.7rem',
                              fontWeight: 600,
                              padding: '1px 5px',
                              borderRadius: '3px',
                            }}
                          >
                            GST: {comp.gstin}
                          </span>
                        ) : comp.pan ? (
                          <span
                            style={{
                              backgroundColor: '#f1f5f9',
                              color: '#475569',
                              fontSize: '0.7rem',
                              fontWeight: 600,
                              padding: '1px 5px',
                              borderRadius: '3px',
                            }}
                          >
                            PAN: {comp.pan}
                          </span>
                        ) : null}
                      </div>
                    </td>

                    <td>
                      {comp.group ? (
                        <span style={{ fontWeight: 500, fontSize: '0.85rem', color: '#4338ca' }}>
                          {comp.group.name}
                        </span>
                      ) : (
                        <span style={{ color: '#94a3b8', fontSize: '0.8rem' }}>Independent</span>
                      )}
                    </td>

                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', color: '#475569', fontSize: '0.85rem' }}>
                        <GitBranch size={14} color="#64748b" />
                        <span>{comp.branchCount || 0}</span>
                      </div>
                    </td>

                    <td style={{ fontSize: '0.85rem', fontWeight: 500 }}>{fyFormatted}</td>

                    <td style={{ fontSize: '0.85rem' }}>
                      <span style={{ fontWeight: 600 }}>{comp.currencySymbol || '₹'}</span> {comp.currencyCode || 'INR'}
                    </td>

                    <td style={{ fontSize: '0.825rem', color: comp.lastEntryDate ? '#047857' : '#94a3b8', fontWeight: comp.lastEntryDate ? 600 : 400 }}>
                      {lastEntryFormatted}
                    </td>

                    <td>
                      <Badge status={comp.status} />
                    </td>

                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: '0.45rem', alignItems: 'center' }}>
                        {!isSelected && (
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ padding: '0.35rem 0.65rem', fontSize: '0.75rem' }}
                            onClick={() => setSelectedCompany(comp)}
                          >
                            Select
                          </button>
                        )}

                        {hasPermission('companies.update') && (
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ padding: '0.35rem 0.55rem' }}
                            title="Alter Company"
                            onClick={() => handleOpenEdit(comp)}
                          >
                            <Edit2 size={14} />
                          </button>
                        )}

                        {hasPermission('companies.archive') && (
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{
                              padding: '0.35rem 0.55rem',
                              color: comp.status === 'active' ? '#dc2626' : '#16a34a',
                            }}
                            title={comp.status === 'active' ? 'Archive Company' : 'Restore Company'}
                            onClick={() => handleToggleArchive(comp)}
                          >
                            {comp.status === 'active' ? <Archive size={14} /> : <RotateCcw size={14} />}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Alter / Create Company Modal */}
      <CompanyFormModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        company={editingCompany}
        onSuccess={handleFormSuccess}
      />
    </div>
  );
}
