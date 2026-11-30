import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Users,
  Plus,
  Search,
  RotateCcw,
  Eye,
  Edit2,
  Trash2,
  CheckCircle2,
  XCircle,
  AlertCircle,
  ChevronRight,
  Download,
  Building,
  MapPin,
  TrendingUp,
  Percent,
  ShieldCheck,
  FileText,
} from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { agentsApi } from '../../api/agents.js';
import AgentFormModal from './AgentFormModal.jsx';
import AgentDisplayModal from './AgentDisplayModal.jsx';

export default function AgentsPage() {
  const { selectedCompany } = useCompany();
  const companyId = selectedCompany?._id;
  const { hasPermission } = useAuth();

  const canCreate = hasPermission('ledgers.create');
  const canUpdate = hasPermission('ledgers.update');
  const canDelete = hasPermission('ledgers.delete');

  // State
  const [agents, setAgents] = useState([]);
  const [stats, setStats] = useState({ total: 0, active: 0, inactive: 0, percentageCount: 0 });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [successToast, setSuccessToast] = useState(null);

  // Filters
  const [search, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [typeFilter, setTypeFilter] = useState('All');
  const [commissionTypeFilter, setCommissionTypeFilter] = useState('All');
  const [sortField, setSortField] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState('desc');

  // Modals
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [isDisplayModalOpen, setIsDisplayModalOpen] = useState(false);
  const [selectedAgent, setSelectedAgent] = useState(null);
  const [agentToDelete, setAgentToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // Auto-dismiss success toast
  useEffect(() => {
    if (!successToast) return;
    const timer = setTimeout(() => setSuccessToast(null), 3500);
    return () => clearTimeout(timer);
  }, [successToast]);

  // Load Agents
  const fetchAgents = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    setError(null);

    try {
      const params = {};
      if (search.trim()) params.search = search.trim();
      if (statusFilter !== 'All') params.status = statusFilter;
      if (typeFilter !== 'All') params.agentType = typeFilter;
      if (commissionTypeFilter !== 'All') params.commissionType = commissionTypeFilter;
      params.sortField = sortField;
      params.sortOrder = sortOrder;
      params.limit = 100;

      const res = await agentsApi.list(companyId, params);
      if (res?.success) {
        setAgents(res.data || []);
        if (res.stats) {
          setStats(res.stats);
        }
      } else {
        setError(res?.error?.message || 'Failed to load agents.');
      }
    } catch (err) {
      setError(err?.message || 'Network error fetching agents.');
    } finally {
      setLoading(false);
    }
  }, [companyId, search, statusFilter, typeFilter, commissionTypeFilter, sortField, sortOrder]);

  useEffect(() => {
    fetchAgents();
  }, [fetchAgents]);

  // Handle Status Toggle
  const handleToggleStatus = async (agent) => {
    if (!canUpdate) return;
    const newStatus = agent.status === 'Active' ? 'Inactive' : 'Active';
    try {
      const res = await agentsApi.toggleStatus(companyId, agent._id, newStatus);
      if (res?.success) {
        setSuccessToast(`Agent "${agent.agentName}" is now ${newStatus}.`);
        fetchAgents();
      } else {
        alert(res?.error?.message || 'Failed to update agent status.');
      }
    } catch (err) {
      alert(err?.message || 'Network error updating status.');
    }
  };

  // Handle Delete
  const confirmDelete = async () => {
    if (!agentToDelete || !canDelete) return;
    setDeleting(true);
    try {
      const res = await agentsApi.delete(companyId, agentToDelete._id);
      if (res?.success) {
        setSuccessToast(`Agent "${agentToDelete.agentName}" was deleted.`);
        setAgentToDelete(null);
        fetchAgents();
      } else {
        alert(res?.error?.message || 'Failed to delete agent.');
      }
    } catch (err) {
      alert(err?.message || 'Network error deleting agent.');
    } finally {
      setDeleting(false);
    }
  };

  // Export to CSV
  const handleExportCSV = () => {
    if (!agents.length) return;
    const headers = [
      'Agent Code',
      'Agent Name',
      'Agent Type',
      'Contact Person',
      'Mobile',
      'Alternate Mobile',
      'Email',
      'Address',
      'City',
      'State',
      'PIN Code',
      'PAN',
      'GSTIN',
      'Commission Type',
      'Commission Rate',
      'Fixed Commission Amount',
      'Commission Basis',
      'TDS Applicable',
      'TDS Section',
      'TDS Rate',
      'TDS Threshold',
      'Payment Terms',
      'Status',
    ];

    const rows = agents.map((a) => [
      a.agentCode || '',
      `"${(a.agentName || '').replace(/"/g, '""')}"`,
      a.agentType || '',
      `"${(a.contactPerson || '').replace(/"/g, '""')}"`,
      a.mobile || '',
      a.alternateMobile || '',
      a.email || '',
      `"${(a.address || '').replace(/"/g, '""')}"`,
      a.city || '',
      a.state || '',
      a.pincode || '',
      a.pan || '',
      a.gstin || '',
      a.commissionType || '',
      a.commissionRate || 0,
      a.fixedCommissionAmount || 0,
      `"${(a.commissionBasis || '').replace(/"/g, '""')}"`,
      a.tdsApplicable ? 'Yes' : 'No',
      a.tdsSection || '',
      a.tdsRate || '',
      a.tdsThreshold || '',
      `"${(a.paymentTerms || '').replace(/"/g, '""')}"`,
      a.status || '',
    ]);

    const csvContent =
      'data:text/csv;charset=utf-8,' +
      [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Agents_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="agents-page" style={{ padding: '1.5rem', minHeight: '100%' }}>
      {/* Toast Notification */}
      {successToast && (
        <div
          style={{
            position: 'fixed',
            top: 24,
            right: 24,
            zIndex: 9999,
            backgroundColor: '#10b981',
            color: '#fff',
            padding: '0.75rem 1.25rem',
            borderRadius: 8,
            boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            fontSize: '0.875rem',
            fontWeight: 500,
          }}
        >
          <CheckCircle2 size={18} />
          {successToast}
        </div>
      )}

      {/* Header & Breadcrumbs */}
      <div style={{ marginBottom: '1.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem', color: '#64748b', marginBottom: '0.5rem' }}>
          <Link to="/master-management" style={{ color: '#64748b', textDecoration: 'none' }}>Master Management</Link>
          <ChevronRight size={14} />
          <span>Party Masters</span>
          <ChevronRight size={14} />
          <span style={{ color: '#0f172a', fontWeight: 600 }}>Agent / Broker Master</span>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
          <div>
            <h1 style={{ margin: 0, fontSize: '1.6rem', fontWeight: 700, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Users size={28} color="#7c3aed" /> Agent / Broker Master
            </h1>
            <p style={{ margin: '0.25rem 0 0', color: '#64748b', fontSize: '0.9rem' }}>
              Manage commercial agents, sales commission structures, Section 194H TDS rules, and ledger mappings.
            </p>
          </div>

          <div style={{ display: 'flex', gap: '0.75rem' }}>
            <button
              type="button"
              onClick={handleExportCSV}
              disabled={!agents.length}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
                padding: '0.55rem 0.95rem',
                border: '1px solid #cbd5e1',
                borderRadius: 6,
                backgroundColor: '#fff',
                color: '#334155',
                fontSize: '0.85rem',
                fontWeight: 500,
                cursor: agents.length ? 'pointer' : 'not-allowed',
                opacity: agents.length ? 1 : 0.6,
              }}
            >
              <Download size={16} /> Export CSV
            </button>

            {canCreate && (
              <button
                type="button"
                onClick={() => {
                  setSelectedAgent(null);
                  setIsFormModalOpen(true);
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  padding: '0.55rem 1.15rem',
                  backgroundColor: '#7c3aed',
                  color: '#fff',
                  border: 'none',
                  borderRadius: 6,
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  boxShadow: '0 1px 3px rgba(124, 58, 237, 0.3)',
                }}
              >
                <Plus size={18} /> Add Agent / Broker
              </button>
            )}
          </div>
        </div>
      </div>

      {/* KPI Stats Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem', marginBottom: '1.5rem' }}>
        <div style={{ backgroundColor: '#fff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem', display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <div style={{ width: 44, height: 44, borderRadius: 8, backgroundColor: '#f5f3ff', color: '#7c3aed', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Users size={22} />
          </div>
          <div>
            <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>Total Agents</div>
            <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#0f172a' }}>{stats.total}</div>
          </div>
        </div>

        <div style={{ backgroundColor: '#fff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem', display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <div style={{ width: 44, height: 44, borderRadius: 8, backgroundColor: '#ecfdf5', color: '#059669', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <CheckCircle2 size={22} />
          </div>
          <div>
            <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>Active Agents</div>
            <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#059669' }}>{stats.active}</div>
          </div>
        </div>

        <div style={{ backgroundColor: '#fff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem', display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <div style={{ width: 44, height: 44, borderRadius: 8, backgroundColor: '#fef2f2', color: '#dc2626', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <XCircle size={22} />
          </div>
          <div>
            <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>Inactive Agents</div>
            <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#dc2626' }}>{stats.inactive}</div>
          </div>
        </div>

        <div style={{ backgroundColor: '#fff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem', display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <div style={{ width: 44, height: 44, borderRadius: 8, backgroundColor: '#eff6ff', color: '#2563eb', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Percent size={22} />
          </div>
          <div>
            <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>Percentage Based</div>
            <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#2563eb' }}>{stats.percentageCount || 0}</div>
          </div>
        </div>
      </div>

      {/* Filter / Search Bar */}
      <div
        style={{
          backgroundColor: '#fff',
          border: '1px solid #e2e8f0',
          borderRadius: 8,
          padding: '1rem',
          marginBottom: '1rem',
          display: 'flex',
          flexWrap: 'wrap',
          gap: '0.75rem',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center', flex: 1 }}>
          {/* Search Input */}
          <div style={{ position: 'relative', minWidth: 260, flex: 1, maxWidth: 360 }}>
            <Search size={16} color="#94a3b8" style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)' }} />
            <input
              type="text"
              placeholder="Search by Name, Code, PAN, GSTIN, Mobile..."
              value={search}
              onChange={(e) => setSearchTerm(e.target.value)}
              style={{
                width: '100%',
                padding: '0.45rem 0.75rem 0.45rem 2.1rem',
                border: '1px solid #cbd5e1',
                borderRadius: 6,
                fontSize: '0.85rem',
                outline: 'none',
              }}
            />
          </div>

          {/* Status Filter */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            style={{
              padding: '0.45rem 0.75rem',
              border: '1px solid #cbd5e1',
              borderRadius: 6,
              fontSize: '0.85rem',
              color: '#334155',
              backgroundColor: '#fff',
            }}
          >
            <option value="All">All Statuses</option>
            <option value="Active">Active Only</option>
            <option value="Inactive">Inactive Only</option>
          </select>

          {/* Agent Type Filter */}
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            style={{
              padding: '0.45rem 0.75rem',
              border: '1px solid #cbd5e1',
              borderRadius: 6,
              fontSize: '0.85rem',
              color: '#334155',
              backgroundColor: '#fff',
            }}
          >
            <option value="All">All Types</option>
            <option value="Individual">Individual</option>
            <option value="Agency">Agency</option>
            <option value="Broker">Broker</option>
          </select>

          {/* Commission Type Filter */}
          <select
            value={commissionTypeFilter}
            onChange={(e) => setCommissionTypeFilter(e.target.value)}
            style={{
              padding: '0.45rem 0.75rem',
              border: '1px solid #cbd5e1',
              borderRadius: 6,
              fontSize: '0.85rem',
              color: '#334155',
              backgroundColor: '#fff',
            }}
          >
            <option value="All">All Commission Types</option>
            <option value="Percentage">Percentage (%)</option>
            <option value="Fixed">Fixed (₹)</option>
          </select>
        </div>

        {/* Reset Filter Button */}
        <button
          type="button"
          onClick={() => {
            setSearchTerm('');
            setStatusFilter('All');
            setTypeFilter('All');
            setCommissionTypeFilter('All');
          }}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.35rem',
            padding: '0.45rem 0.75rem',
            backgroundColor: '#f8fafc',
            border: '1px solid #cbd5e1',
            borderRadius: 6,
            fontSize: '0.82rem',
            color: '#475569',
            cursor: 'pointer',
          }}
        >
          <RotateCcw size={14} /> Reset Filters
        </button>
      </div>

      {/* Main Table / State Render */}
      <div style={{ backgroundColor: '#fff', border: '1px solid #e2e8f0', borderRadius: 8, overflow: 'hidden' }}>
        {loading ? (
          <div style={{ padding: '3rem', textAlign: 'center', color: '#64748b' }}>
            <div className="spinner" style={{ margin: '0 auto 1rem', width: 32, height: 32, border: '3px solid #f3f3f3', borderTop: '3px solid #7c3aed', borderRadius: '50%', animation: 'spin 1s linear infinite' }} />
            Loading agents...
          </div>
        ) : error ? (
          <div style={{ padding: '2.5rem', textAlign: 'center', color: '#dc2626' }}>
            <AlertCircle size={36} style={{ margin: '0 auto 0.5rem', display: 'block' }} />
            <h4 style={{ margin: '0 0 0.5rem' }}>Error Loading Agents</h4>
            <p style={{ margin: '0 0 1rem', fontSize: '0.9rem' }}>{error}</p>
            <button
              type="button"
              onClick={fetchAgents}
              style={{
                padding: '0.45rem 1rem',
                backgroundColor: '#7c3aed',
                color: '#fff',
                border: 'none',
                borderRadius: 6,
                fontSize: '0.85rem',
                cursor: 'pointer',
              }}
            >
              Retry
            </button>
          </div>
        ) : agents.length === 0 ? (
          <div style={{ padding: '3rem', textAlign: 'center', color: '#64748b' }}>
            <Users size={44} color="#94a3b8" style={{ margin: '0 auto 0.75rem', display: 'block' }} />
            <h4 style={{ margin: '0 0 0.25rem', color: '#334155' }}>No Agents or Brokers Found</h4>
            <p style={{ margin: '0 0 1rem', fontSize: '0.85rem' }}>
              {search || statusFilter !== 'All' || typeFilter !== 'All' || commissionTypeFilter !== 'All'
                ? 'Try adjusting your search query or filter criteria.'
                : 'Get started by creating your first commercial agent or commission broker.'}
            </p>
            {canCreate && (
              <button
                type="button"
                onClick={() => {
                  setSelectedAgent(null);
                  setIsFormModalOpen(true);
                }}
                style={{
                  padding: '0.5rem 1rem',
                  backgroundColor: '#7c3aed',
                  color: '#fff',
                  border: 'none',
                  borderRadius: 6,
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <Plus size={16} style={{ display: 'inline', verticalAlign: 'text-bottom', marginRight: 4 }} />
                Add Agent / Broker
              </button>
            )}
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
              <thead>
                <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569', fontSize: '0.78rem', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  <th style={{ padding: '0.75rem 1rem' }}>Agent Code</th>
                  <th style={{ padding: '0.75rem 1rem' }}>Agent Name & Type</th>
                  <th style={{ padding: '0.75rem 1rem' }}>Contact</th>
                  <th style={{ padding: '0.75rem 1rem' }}>Location</th>
                  <th style={{ padding: '0.75rem 1rem' }}>Commission Schedule</th>
                  <th style={{ padding: '0.75rem 1rem' }}>Sec 194H TDS</th>
                  <th style={{ padding: '0.75rem 1rem' }}>Status</th>
                  <th style={{ padding: '0.75rem 1rem', textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody style={{ divideY: '1px solid #f1f5f9' }}>
                {agents.map((agent) => (
                  <tr
                    key={agent._id}
                    style={{
                      borderBottom: '1px solid #f1f5f9',
                      transition: 'background-color 0.15s ease',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#faf5ff')}
                    onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#fff')}
                  >
                    {/* Agent Code */}
                    <td style={{ padding: '0.75rem 1rem', whiteSpace: 'nowrap' }}>
                      <span
                        style={{
                          backgroundColor: '#f1f5f9',
                          color: '#334155',
                          fontWeight: 600,
                          fontSize: '0.78rem',
                          padding: '2px 8px',
                          borderRadius: 4,
                          fontFamily: 'monospace',
                        }}
                      >
                        {agent.agentCode}
                      </span>
                    </td>

                    {/* Agent Name & Type */}
                    <td style={{ padding: '0.75rem 1rem' }}>
                      <div style={{ fontWeight: 600, color: '#0f172a' }}>{agent.agentName}</div>
                      <div style={{ display: 'flex', gap: '0.5rem', marginTop: 2 }}>
                        <span
                          style={{
                            fontSize: '0.72rem',
                            color: '#64748b',
                            backgroundColor: '#f8fafc',
                            padding: '1px 6px',
                            borderRadius: 4,
                            border: '1px solid #e2e8f0',
                          }}
                        >
                          {agent.agentType || 'Individual'}
                        </span>
                        {agent.contactPerson && (
                          <span style={{ fontSize: '0.72rem', color: '#64748b' }}>
                            Attn: {agent.contactPerson}
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Contact */}
                    <td style={{ padding: '0.75rem 1rem', whiteSpace: 'nowrap' }}>
                      <div style={{ color: '#0f172a', fontWeight: 500 }}>{agent.mobile || '—'}</div>
                      <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{agent.email || '—'}</div>
                    </td>

                    {/* Location */}
                    <td style={{ padding: '0.75rem 1rem' }}>
                      <div style={{ color: '#0f172a' }}>{agent.city || '—'}</div>
                      <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{agent.state || '—'}</div>
                    </td>

                    {/* Commission Schedule */}
                    <td style={{ padding: '0.75rem 1rem', whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                        <span
                          style={{
                            fontWeight: 700,
                            color: '#0f172a',
                            fontSize: '0.9rem',
                          }}
                        >
                          {agent.commissionType === 'Fixed'
                            ? `₹${Number(agent.fixedCommissionAmount || 0).toLocaleString('en-IN')}`
                            : `${agent.commissionRate || 0}%`}
                        </span>
                        <span
                          style={{
                            fontSize: '0.7rem',
                            fontWeight: 600,
                            padding: '1px 5px',
                            borderRadius: 4,
                            backgroundColor: agent.commissionType === 'Percentage' ? '#eff6ff' : '#f0fdf4',
                            color: agent.commissionType === 'Percentage' ? '#2563eb' : '#16a34a',
                          }}
                        >
                          {agent.commissionType === 'Fixed' ? 'Fixed' : 'Rate'}
                        </span>
                      </div>
                      <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: 2 }}>
                        {agent.commissionBasis || 'Net Sales Amount'}
                      </div>
                    </td>

                    {/* Sec 194H TDS */}
                    <td style={{ padding: '0.75rem 1rem', whiteSpace: 'nowrap' }}>
                      {agent.tdsApplicable ? (
                        <div>
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.25rem',
                              fontSize: '0.72rem',
                              fontWeight: 600,
                              backgroundColor: '#fff7ed',
                              color: '#ea580c',
                              border: '1px solid #fed7aa',
                              padding: '1px 6px',
                              borderRadius: 4,
                            }}
                          >
                            <ShieldCheck size={12} /> {agent.tdsSection || '194H'} ({agent.tdsRate !== undefined ? `${agent.tdsRate}%` : '5%'})
                          </span>
                          <div style={{ fontSize: '0.7rem', color: '#64748b', marginTop: 2 }}>
                            Limit: ₹{Number(agent.tdsThreshold || 15000).toLocaleString('en-IN')}
                          </div>
                        </div>
                      ) : (
                        <span style={{ color: '#94a3b8', fontSize: '0.75rem' }}>Exempt / Not Applicable</span>
                      )}
                    </td>

                    {/* Status */}
                    <td style={{ padding: '0.75rem 1rem', whiteSpace: 'nowrap' }}>
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(agent)}
                        disabled={!canUpdate}
                        title={canUpdate ? 'Click to toggle status' : 'Permission required'}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.25rem',
                          backgroundColor: agent.status === 'Active' ? '#ecfdf5' : '#fef2f2',
                          color: agent.status === 'Active' ? '#059669' : '#dc2626',
                          border: `1px solid ${agent.status === 'Active' ? '#a7f3d0' : '#fecaca'}`,
                          fontSize: '0.75rem',
                          fontWeight: 600,
                          padding: '2px 8px',
                          borderRadius: 12,
                          cursor: canUpdate ? 'pointer' : 'default',
                        }}
                      >
                        {agent.status === 'Active' ? (
                          <>
                            <CheckCircle2 size={12} /> Active
                          </>
                        ) : (
                          <>
                            <XCircle size={12} /> Inactive
                          </>
                        )}
                      </button>
                    </td>

                    {/* Actions */}
                    <td style={{ padding: '0.75rem 1rem', textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedAgent(agent);
                            setIsDisplayModalOpen(true);
                          }}
                          title="View Agent Profile"
                          style={{
                            padding: '0.35rem',
                            border: '1px solid #cbd5e1',
                            borderRadius: 4,
                            backgroundColor: '#fff',
                            color: '#2563eb',
                            cursor: 'pointer',
                          }}
                        >
                          <Eye size={15} />
                        </button>

                        {canUpdate && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedAgent(agent);
                              setIsFormModalOpen(true);
                            }}
                            title="Edit Agent Details"
                            style={{
                              padding: '0.35rem',
                              border: '1px solid #cbd5e1',
                              borderRadius: 4,
                              backgroundColor: '#fff',
                              color: '#0891b2',
                              cursor: 'pointer',
                            }}
                          >
                            <Edit2 size={15} />
                          </button>
                        )}

                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => setAgentToDelete(agent)}
                            title="Delete Agent"
                            style={{
                              padding: '0.35rem',
                              border: '1px solid #fecaca',
                              borderRadius: 4,
                              backgroundColor: '#fff',
                              color: '#dc2626',
                              cursor: 'pointer',
                            }}
                          >
                            <Trash2 size={15} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Stepper Form Modal (Add / Edit) */}
      <AgentFormModal
        isOpen={isFormModalOpen}
        onClose={() => {
          setIsFormModalOpen(false);
          setSelectedAgent(null);
        }}
        agent={selectedAgent}
        onSuccess={() => {
          setSuccessToast(
            selectedAgent
              ? `Agent "${selectedAgent.agentName}" updated successfully.`
              : 'New Agent / Broker added successfully.'
          );
          fetchAgents();
        }}
      />

      {/* Read-Only Profile Display Modal */}
      <AgentDisplayModal
        isOpen={isDisplayModalOpen}
        onClose={() => {
          setIsDisplayModalOpen(false);
          setSelectedAgent(null);
        }}
        agent={selectedAgent}
      />

      {/* Delete Confirmation Modal */}
      {agentToDelete && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            backgroundColor: 'rgba(15, 23, 42, 0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
          }}
        >
          <div
            style={{
              backgroundColor: '#fff',
              borderRadius: 8,
              maxWidth: 440,
              width: '100%',
              padding: '1.5rem',
              boxShadow: '0 10px 25px rgba(0,0,0,0.2)',
            }}
          >
            <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-start' }}>
              <div
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 8,
                  backgroundColor: '#fee2e2',
                  color: '#dc2626',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <Trash2 size={20} />
              </div>
              <div>
                <h3 style={{ margin: '0 0 0.5rem', fontSize: '1.1rem', color: '#0f172a' }}>
                  Delete Agent / Broker?
                </h3>
                <p style={{ margin: 0, fontSize: '0.85rem', color: '#64748b', lineHeight: 1.5 }}>
                  Are you sure you want to delete <strong>{agentToDelete.agentName}</strong> (
                  {agentToDelete.agentCode})? This action cannot be undone if the agent is not referenced in existing transactions.
                </p>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1.5rem' }}>
              <button
                type="button"
                onClick={() => setAgentToDelete(null)}
                disabled={deleting}
                style={{
                  padding: '0.5rem 1rem',
                  borderRadius: 6,
                  border: '1px solid #cbd5e1',
                  backgroundColor: '#f8fafc',
                  color: '#334155',
                  fontSize: '0.85rem',
                  fontWeight: 500,
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                disabled={deleting}
                style={{
                  padding: '0.5rem 1rem',
                  borderRadius: 6,
                  border: 'none',
                  backgroundColor: '#dc2626',
                  color: '#fff',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {deleting ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
