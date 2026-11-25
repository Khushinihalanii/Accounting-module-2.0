import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Calendar,
  Plus,
  Search,
  Edit2,
  Trash2,
  Eye,
  RefreshCw,
  Power,
  TrendingUp,
  Filter,
  IndianRupee,
  AlertTriangle,
  CheckCircle,
  X,
  Layers,
  BookOpen,
} from 'lucide-react';
import { budgetsApi } from '../../api/budgets.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useCompany } from '../../context/CompanyContext.jsx';
import { LoadingState, ErrorBanner } from '../../components/common/Feedback.jsx';
import BudgetFormModal from './BudgetFormModal.jsx';
import BudgetDisplayModal from './BudgetDisplayModal.jsx';
import BudgetVsActualPage from '../reports/BudgetVsActualPage.jsx';

export default function BudgetsPage() {
  const { hasPermission, isSuperAdmin } = useAuth();
  const { selectedCompany } = useCompany();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get('tab') || 'master';

  const handleTabChange = (newTab, extraParams = {}) => {
    setSearchParams((prev) => {
      const p = new URLSearchParams(prev);
      if (newTab === 'master') {
        p.delete('tab');
      } else {
        p.set('tab', newTab);
      }
      Object.entries(extraParams).forEach(([k, v]) => {
        if (v) p.set(k, v);
        else p.delete(k);
      });
      return p;
    });
  };

  const [budgets, setBudgets] = useState([]);
  const [summary, setSummary] = useState({
    totalBudgets: 0,
    activeBudgets: 0,
    inactiveBudgets: 0,
    totalAllocatedAmount: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [successMessage, setSuccessMessage] = useState(null);

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [periodFilter, setPeriodFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [financialYearFilter, setFinancialYearFilter] = useState('all');

  // Modal states
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [displayModalOpen, setDisplayModalOpen] = useState(false);
  const [selectedBudget, setSelectedBudget] = useState(null);

  // Deletion Confirmation state
  const [budgetToDelete, setBudgetToDelete] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState(null);

  const canCreate = isSuperAdmin || hasPermission('budgets.create') || hasPermission('budgets.manage');
  const canUpdate = isSuperAdmin || hasPermission('budgets.update') || hasPermission('budgets.manage');
  const canDelete = isSuperAdmin || hasPermission('budgets.delete') || hasPermission('budgets.manage');

  // Fetch budgets
  const fetchBudgets = useCallback(async () => {
    if (!selectedCompany?._id) return;

    try {
      setLoading(true);
      setError(null);

      const params = {};
      if (search.trim()) params.search = search.trim();
      if (statusFilter !== 'all') params.status = statusFilter;
      if (periodFilter !== 'all') params.budgetPeriod = periodFilter;
      if (typeFilter !== 'all') params.budgetType = typeFilter;
      if (financialYearFilter !== 'all') params.financialYear = financialYearFilter;

      const response = await budgetsApi.list(selectedCompany._id, params);
      const data = response.data || response;
      setBudgets(data.budgets || []);
      setSummary(
        data.summary || {
          totalBudgets: 0,
          activeBudgets: 0,
          inactiveBudgets: 0,
          totalAllocatedAmount: 0,
        }
      );
    } catch (err) {
      setError(err.message || 'Failed to load budgets. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [selectedCompany?._id, search, statusFilter, periodFilter, typeFilter, financialYearFilter]);

  useEffect(() => {
    fetchBudgets();
  }, [fetchBudgets]);

  // Handle Toggle Active/Inactive status
  const handleToggleStatus = async (budget) => {
    if (!canUpdate) return;
    try {
      await budgetsApi.toggleStatus(selectedCompany._id, budget._id);
      setSuccessMessage(
        `Budget "${budget.name}" is now ${budget.status === 'active' ? 'Inactive' : 'Active'}.`
      );
      fetchBudgets();
    } catch (err) {
      setError(err.message || 'Failed to toggle budget status.');
    }
  };

  // Handle Safe Delete
  const handleConfirmDelete = async () => {
    if (!budgetToDelete) return;
    try {
      setDeleteLoading(true);
      setDeleteError(null);
      await budgetsApi.delete(selectedCompany._id, budgetToDelete._id);
      setSuccessMessage(`Budget "${budgetToDelete.name}" was safely deleted.`);
      setBudgetToDelete(null);
      fetchBudgets();
    } catch (err) {
      setDeleteError(err.message || 'Could not delete budget.');
    } finally {
      setDeleteLoading(false);
    }
  };

  const formatCurrency = (val) => {
    return `₹${(Number(val) || 0).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return '-';
    try {
      return new Date(dateStr).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
    } catch {
      return dateStr;
    }
  };

  return (
    <div className="report-page-container">
      {/* Page Title & Action Bar */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          marginBottom: '1.25rem',
          flexWrap: 'wrap',
          gap: '1rem',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <h1
              style={{
                fontSize: '1.5rem',
                fontWeight: 700,
                margin: 0,
                color: '#0f172a',
                letterSpacing: '-0.02em',
              }}
            >
              Budget Management
            </h1>
            <span
              style={{
                fontSize: '0.72rem',
                fontWeight: 700,
                padding: '2px 8px',
                borderRadius: 12,
                backgroundColor: '#eff6ff',
                color: '#1d4ed8',
                border: '1px solid #bfdbfe',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
              }}
            >
              Master Records
            </span>
          </div>
          <div style={{ marginTop: 4, fontSize: '0.85rem', color: '#64748b' }}>
            Define corporate operational budgets at Group, Ledger, Cost Category, and Cost Centre levels.
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
          {activeTab === 'master' ? (
            <button
              type="button"
              onClick={() => handleTabChange('vs-actual')}
              className="btn btn-secondary"
              style={{
                padding: '0.45rem 0.85rem',
                fontSize: '0.825rem',
                backgroundColor: '#ecfdf5',
                border: '1px solid #a7f3d0',
                color: '#047857',
                fontWeight: 600,
                borderRadius: 6,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                cursor: 'pointer',
              }}
            >
              <TrendingUp size={15} style={{ color: '#059669' }} />
              Budget vs Actual Report
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleTabChange('master')}
              className="btn btn-secondary"
              style={{
                padding: '0.45rem 0.85rem',
                fontSize: '0.825rem',
                backgroundColor: '#eff6ff',
                border: '1px solid #bfdbfe',
                color: '#1d4ed8',
                fontWeight: 600,
                borderRadius: 6,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                cursor: 'pointer',
              }}
            >
              <Layers size={15} style={{ color: '#2563eb' }} />
              Budgets Master
            </button>
          )}

          {canCreate && activeTab === 'master' && (
            <button
              type="button"
              onClick={() => {
                setSelectedBudget(null);
                setFormModalOpen(true);
              }}
              className="btn btn-primary"
              style={{
                padding: '0.45rem 0.95rem',
                fontSize: '0.825rem',
                fontWeight: 600,
                borderRadius: 6,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                cursor: 'pointer',
              }}
            >
              <Plus size={15} />
              Create Budget
            </button>
          )}

          {activeTab === 'master' && (
            <button
              type="button"
              onClick={fetchBudgets}
              className="btn btn-secondary"
              style={{
                padding: '0.45rem 0.75rem',
                backgroundColor: '#ffffff',
                border: '1px solid #cbd5e1',
                color: '#334155',
                borderRadius: 6,
                cursor: 'pointer',
              }}
              title="Refresh budget list"
            >
              <RefreshCw size={15} />
            </button>
          )}
        </div>
      </div>

      {/* Module Tabs */}
      <div style={{ display: 'flex', gap: '0.35rem', borderBottom: '1px solid #e2e8f0', marginBottom: '1.25rem' }}>
        <button
          type="button"
          onClick={() => handleTabChange('master')}
          style={{
            padding: '0.55rem 1rem',
            fontSize: '0.85rem',
            fontWeight: activeTab === 'master' ? 600 : 500,
            color: activeTab === 'master' ? '#2563eb' : '#64748b',
            border: 'none',
            borderBottom: activeTab === 'master' ? '2px solid #2563eb' : '2px solid transparent',
            background: 'transparent',
            cursor: 'pointer',
          }}
        >
          Budget Definitions & Allocations
        </button>
        <button
          type="button"
          onClick={() => handleTabChange('vs-actual')}
          style={{
            padding: '0.55rem 1rem',
            fontSize: '0.85rem',
            fontWeight: activeTab === 'vs-actual' ? 600 : 500,
            color: activeTab === 'vs-actual' ? '#2563eb' : '#64748b',
            border: 'none',
            borderBottom: activeTab === 'vs-actual' ? '2px solid #2563eb' : '2px solid transparent',
            background: 'transparent',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <TrendingUp size={14} />
          Budget vs Actual Analysis
        </button>
      </div>

      {activeTab === 'vs-actual' ? (
        <BudgetVsActualPage embedded={true} />
      ) : (
        <>

      {/* Success Notification Alert */}
      {successMessage && (
        <div
          style={{
            padding: '0.75rem 1rem',
            backgroundColor: '#ecfdf5',
            border: '1px solid #a7f3d0',
            borderRadius: 8,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            color: '#047857',
            fontSize: '0.875rem',
            marginBottom: '1rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
            <CheckCircle size={18} style={{ color: '#059669' }} />
            {successMessage}
          </div>
          <button
            type="button"
            onClick={() => setSuccessMessage(null)}
            style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#059669' }}
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* Error Notification Alert */}
      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}

      {/* KPI / Executive Summary Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '1rem',
          marginBottom: '1.25rem',
        }}
      >
        <div
          className="card"
          style={{
            padding: '1rem 1.25rem',
            backgroundColor: '#ffffff',
            boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
            borderLeft: '4px solid #64748b',
          }}
        >
          <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            Total Budgets
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginTop: 4 }}>
            <span style={{ fontSize: '1.6rem', fontWeight: 800, color: '#0f172a', fontFamily: 'monospace' }}>
              {summary.totalBudgets}
            </span>
            <span style={{ fontSize: '0.75rem', color: '#94a3b8' }}>records</span>
          </div>
        </div>

        <div
          className="card"
          style={{
            padding: '1rem 1.25rem',
            backgroundColor: '#ffffff',
            boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
            borderLeft: '4px solid #10b981',
          }}
        >
          <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#047857', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            Active Budgets
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginTop: 4 }}>
            <span style={{ fontSize: '1.6rem', fontWeight: 800, color: '#047857', fontFamily: 'monospace' }}>
              {summary.activeBudgets}
            </span>
            <span style={{ fontSize: '0.75rem', color: '#059669' }}>monitored</span>
          </div>
        </div>

        <div
          className="card"
          style={{
            padding: '1rem 1.25rem',
            backgroundColor: '#ffffff',
            boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
            borderLeft: '4px solid #94a3b8',
          }}
        >
          <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            Inactive Budgets
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginTop: 4 }}>
            <span style={{ fontSize: '1.6rem', fontWeight: 800, color: '#475569', fontFamily: 'monospace' }}>
              {summary.inactiveBudgets}
            </span>
            <span style={{ fontSize: '0.75rem', color: '#94a3b8' }}>dormant</span>
          </div>
        </div>

        <div
          className="card"
          style={{
            padding: '1rem 1.25rem',
            backgroundColor: '#ffffff',
            boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
            borderLeft: '4px solid #4f46e5',
          }}
        >
          <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#4f46e5', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            Total Allocated Budget
          </div>
          <div style={{ marginTop: 4 }}>
            <span style={{ fontSize: '1.45rem', fontWeight: 800, color: '#3730a3', fontFamily: 'monospace' }}>
              {formatCurrency(summary.totalAllocatedAmount)}
            </span>
          </div>
        </div>
      </div>

      {/* Filters Toolbar Card */}
      <div
        className="card"
        style={{
          padding: '1rem 1.25rem',
          marginBottom: '1.25rem',
          backgroundColor: '#ffffff',
        }}
      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
            gap: '0.75rem',
          }}
        >
          {/* Search Bar */}
          <div style={{ position: 'relative', gridColumn: 'span 2' }}>
            <Search
              size={14}
              style={{
                position: 'absolute',
                left: 10,
                top: '50%',
                transform: 'translateY(-50%)',
                color: '#94a3b8',
              }}
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by budget name, code or description..."
              style={{
                width: '100%',
                padding: '0.4rem 0.65rem 0.4rem 2rem',
                fontSize: '0.825rem',
                border: '1px solid #cbd5e1',
                borderRadius: 6,
                height: 36,
              }}
            />
          </div>

          {/* Status Filter */}
          <div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="form-select"
              style={{
                width: '100%',
                padding: '0.4rem 0.65rem',
                fontSize: '0.825rem',
                fontWeight: 500,
                border: '1px solid #cbd5e1',
                borderRadius: 6,
                backgroundColor: '#ffffff',
                height: 36,
              }}
            >
              <option value="all">All Statuses</option>
              <option value="active">Active Only</option>
              <option value="inactive">Inactive Only</option>
            </select>
          </div>

          {/* Period Filter */}
          <div>
            <select
              value={periodFilter}
              onChange={(e) => setPeriodFilter(e.target.value)}
              className="form-select"
              style={{
                width: '100%',
                padding: '0.4rem 0.65rem',
                fontSize: '0.825rem',
                fontWeight: 500,
                border: '1px solid #cbd5e1',
                borderRadius: 6,
                backgroundColor: '#ffffff',
                height: 36,
              }}
            >
              <option value="all">All Periods</option>
              <option value="Annually">Annually</option>
              <option value="Monthly">Monthly</option>
              <option value="Quarterly">Quarterly</option>
              <option value="Half-Yearly">Half-Yearly</option>
              <option value="Custom">Custom</option>
            </select>
          </div>

          {/* Type Filter */}
          <div>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="form-select"
              style={{
                width: '100%',
                padding: '0.4rem 0.65rem',
                fontSize: '0.825rem',
                fontWeight: 500,
                border: '1px solid #cbd5e1',
                borderRadius: 6,
                backgroundColor: '#ffffff',
                height: 36,
              }}
            >
              <option value="all">All Budget Types</option>
              <option value="Primary">Primary</option>
              <option value="Secondary">Secondary</option>
            </select>
          </div>
        </div>
      </div>

      {/* Main Budget Data Table Container */}
      <div className="table-container" style={{ backgroundColor: '#ffffff', overflow: 'hidden' }}>
        {loading ? (
          <div style={{ padding: '3.5rem 1rem', textAlign: 'center' }}>
            <LoadingState message="Loading corporate budgets..." />
          </div>
        ) : budgets.length === 0 ? (
          <div
            style={{
              padding: '3rem 2rem',
              textAlign: 'center',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <div
              style={{
                width: 56,
                height: 56,
                borderRadius: 28,
                backgroundColor: '#eff6ff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#2563eb',
                marginBottom: '1rem',
              }}
            >
              <Calendar size={28} />
            </div>
            <h3 style={{ fontSize: '1.15rem', fontWeight: 700, color: '#0f172a', margin: '0 0 0.5rem 0' }}>
              No Budgets Found
            </h3>
            <p style={{ fontSize: '0.85rem', color: '#64748b', maxWidth: 450, margin: '0 0 1.25rem 0' }}>
              {search || statusFilter !== 'all' || periodFilter !== 'all'
                ? 'No budgets match your active filter criteria. Try resetting filters.'
                : 'Get started by creating your first corporate or operational budget.'}
            </p>
            {canCreate && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setSelectedBudget(null);
                  setFormModalOpen(true);
                }}
                style={{ fontSize: '0.825rem', padding: '0.5rem 1rem' }}
              >
                <Plus size={14} /> Create First Budget
              </button>
            )}
          </div>
        ) : (
          <div style={{ overflowX: 'auto', width: '100%' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th style={{ width: 44, textAlign: 'center' }}>#</th>
                  <th style={{ minWidth: 220 }}>Budget Name & Code</th>
                  <th style={{ width: 120 }}>Financial Year</th>
                  <th style={{ width: 150 }}>Period Validity</th>
                  <th style={{ width: 130 }}>Period & Type</th>
                  <th style={{ minWidth: 170 }}>Allocations</th>
                  <th style={{ width: 140, textAlign: 'right' }}>Total Budget</th>
                  <th style={{ width: 100, textAlign: 'center' }}>Status</th>
                  <th style={{ width: 150, textAlign: 'center' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {budgets.map((b, idx) => (
                  <tr key={b._id}>
                    <td style={{ textAlign: 'center', color: '#94a3b8', fontWeight: 600 }}>
                      {idx + 1}
                    </td>

                    <td>
                      <div>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedBudget(b);
                            setDisplayModalOpen(true);
                          }}
                          style={{
                            border: 'none',
                            background: 'transparent',
                            padding: 0,
                            fontWeight: 700,
                            color: '#0f172a',
                            cursor: 'pointer',
                            fontSize: '0.875rem',
                            textAlign: 'left',
                          }}
                        >
                          {b.name}
                        </button>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 2 }}>
                        {b.code && (
                          <span
                            style={{
                              fontFamily: 'monospace',
                              fontSize: '0.7rem',
                              color: '#475569',
                              backgroundColor: '#f1f5f9',
                              padding: '1px 5px',
                              borderRadius: 4,
                              fontWeight: 600,
                            }}
                          >
                            {b.code}
                          </span>
                        )}
                        {b.description && (
                          <span
                            style={{
                              fontSize: '0.72rem',
                              color: '#94a3b8',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              maxWidth: 220,
                            }}
                          >
                            {b.description}
                          </span>
                        )}
                      </div>
                    </td>

                    <td style={{ fontWeight: 600, color: '#334155' }}>
                      {b.financialYear}
                    </td>

                    <td style={{ whiteSpace: 'nowrap' }}>
                      <div style={{ fontSize: '0.825rem', color: '#1e293b' }}>{formatDate(b.startDate)}</div>
                      <div style={{ fontSize: '0.72rem', color: '#64748b' }}>to {formatDate(b.endDate)}</div>
                    </td>

                    <td>
                      <div>
                        <span
                          style={{
                            fontSize: '0.7rem',
                            fontWeight: 600,
                            padding: '2px 6px',
                            borderRadius: 4,
                            backgroundColor: '#f1f5f9',
                            color: '#334155',
                            border: '1px solid #e2e8f0',
                          }}
                        >
                          {b.budgetPeriod}
                        </span>
                      </div>
                      <div style={{ marginTop: 3 }}>
                        <span
                          style={{
                            fontSize: '0.68rem',
                            fontWeight: 700,
                            textTransform: 'uppercase',
                            padding: '1px 5px',
                            borderRadius: 4,
                            backgroundColor: '#eff6ff',
                            color: '#1d4ed8',
                          }}
                        >
                          {b.budgetType}
                        </span>
                      </div>
                    </td>

                    <td>
                      <div style={{ fontWeight: 600, color: '#1e293b' }}>
                        {b.allocations?.length || 0} {b.allocations?.length === 1 ? 'Target' : 'Targets'}
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 2 }}>
                        {(b.allocations || []).slice(0, 3).map((a, aIdx) => (
                          <span
                            key={aIdx}
                            style={{
                              fontSize: '0.68rem',
                              backgroundColor: '#f1f5f9',
                              padding: '1px 5px',
                              borderRadius: 4,
                              color: '#475569',
                              textTransform: 'capitalize',
                            }}
                          >
                            {a.allocationType.replace('_', ' ')}
                          </span>
                        ))}
                        {(b.allocations || []).length > 3 && (
                          <span style={{ fontSize: '0.68rem', color: '#64748b', fontWeight: 600 }}>
                            +{b.allocations.length - 3} more
                          </span>
                        )}
                      </div>
                    </td>

                    <td
                      style={{
                        textAlign: 'right',
                        fontFamily: 'monospace',
                        fontWeight: 700,
                        color: '#1e3a8a',
                        fontSize: '0.875rem',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {formatCurrency(b.totalBudgetAmount)}
                    </td>

                    <td style={{ textAlign: 'center' }}>
                      <span
                        style={{
                          fontSize: '0.72rem',
                          fontWeight: 700,
                          padding: '2px 8px',
                          borderRadius: 12,
                          backgroundColor: b.status === 'active' ? '#ecfdf5' : '#f1f5f9',
                          color: b.status === 'active' ? '#047857' : '#64748b',
                          border: `1px solid ${b.status === 'active' ? '#a7f3d0' : '#cbd5e1'}`,
                          display: 'inline-block',
                        }}
                      >
                        {b.status === 'active' ? 'Active' : 'Inactive'}
                      </span>
                    </td>

                    <td style={{ textAlign: 'center' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedBudget(b);
                            setDisplayModalOpen(true);
                          }}
                          style={{
                            padding: '4px 6px',
                            border: '1px solid #cbd5e1',
                            borderRadius: 4,
                            backgroundColor: '#ffffff',
                            color: '#475569',
                            cursor: 'pointer',
                          }}
                          title="View Budget Details"
                        >
                          <Eye size={14} />
                        </button>

                        <button
                          type="button"
                          onClick={() => handleTabChange('vs-actual', { budgetId: b._id })}
                          style={{
                            padding: '4px 6px',
                            border: '1px solid #a7f3d0',
                            borderRadius: 4,
                            backgroundColor: '#ecfdf5',
                            color: '#047857',
                            cursor: 'pointer',
                          }}
                          title="View Budget vs Actual Report"
                        >
                          <TrendingUp size={14} />
                        </button>

                        {canUpdate && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedBudget(b);
                                setFormModalOpen(true);
                              }}
                              style={{
                                padding: '4px 6px',
                                border: '1px solid #cbd5e1',
                                borderRadius: 4,
                                backgroundColor: '#ffffff',
                                color: '#475569',
                                cursor: 'pointer',
                              }}
                              title="Edit Budget"
                            >
                              <Edit2 size={14} />
                            </button>

                            <button
                              type="button"
                              onClick={() => handleToggleStatus(b)}
                              style={{
                                padding: '4px 6px',
                                border: `1px solid ${b.status === 'active' ? '#fde68a' : '#a7f3d0'}`,
                                borderRadius: 4,
                                backgroundColor: b.status === 'active' ? '#fffbeb' : '#ecfdf5',
                                color: b.status === 'active' ? '#b45309' : '#047857',
                                cursor: 'pointer',
                              }}
                              title={b.status === 'active' ? 'Deactivate Budget' : 'Activate Budget'}
                            >
                              <Power size={14} />
                            </button>
                          </>
                        )}

                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => {
                              setBudgetToDelete(b);
                              setDeleteError(null);
                            }}
                            style={{
                              padding: '4px 6px',
                              border: '1px solid #fecaca',
                              borderRadius: 4,
                              backgroundColor: '#fef2f2',
                              color: '#dc2626',
                              cursor: 'pointer',
                            }}
                            title="Delete Budget"
                          >
                            <Trash2 size={14} />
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

      {/* Create / Edit Form Modal */}
      {formModalOpen && (
        <BudgetFormModal
          isOpen={formModalOpen}
          onClose={() => setFormModalOpen(false)}
          companyId={selectedCompany?._id}
          selectedCompany={selectedCompany}
          initialBudget={selectedBudget}
          onSuccess={(saved) => {
            setSuccessMessage(
              `Budget "${saved.name}" successfully ${selectedBudget ? 'updated' : 'created'}.`
            );
            fetchBudgets();
          }}
        />
      )}

      {/* View Display Modal */}
      {displayModalOpen && selectedBudget && (
        <BudgetDisplayModal
          isOpen={displayModalOpen}
          onClose={() => setDisplayModalOpen(false)}
          budget={selectedBudget}
          onEdit={
            canUpdate
              ? (b) => {
                  setSelectedBudget(b);
                  setFormModalOpen(true);
                }
              : null
          }
        />
      )}

      {/* Safe Delete Confirmation Dialog */}
      {budgetToDelete && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: 460 }}>
            <div className="modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#dc2626' }}>
                <AlertTriangle size={20} />
                <span className="modal-title" style={{ fontSize: '1.1rem' }}>Delete Budget</span>
              </div>
              <button
                type="button"
                onClick={() => setBudgetToDelete(null)}
                style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#64748b' }}
              >
                <X size={18} />
              </button>
            </div>

            <div className="modal-body">
              {budgetToDelete.status === 'active' ? (
                <div
                  style={{
                    padding: '0.85rem 1rem',
                    backgroundColor: '#fffbeb',
                    border: '1px solid #fde68a',
                    borderRadius: 8,
                    color: '#92400e',
                    fontSize: '0.825rem',
                  }}
                >
                  <div style={{ fontWeight: 700, marginBottom: 4 }}>Active Budget Safeguard</div>
                  Budget <strong>"{budgetToDelete.name}"</strong> is currently active. Active budgets cannot be deleted directly to protect live budget monitoring.
                  <div style={{ marginTop: 8, color: '#78350f' }}>
                    Please deactivate this budget first before deleting it.
                  </div>
                </div>
              ) : (
                <p style={{ fontSize: '0.875rem', color: '#475569', lineHeight: 1.5, margin: 0 }}>
                  Are you sure you want to permanently delete the budget{' '}
                  <strong style={{ color: '#0f172a' }}>"{budgetToDelete.name}"</strong>? This will remove the budget master and its target allocations. This action cannot be undone.
                </p>
              )}

              {deleteError && (
                <div
                  style={{
                    marginTop: '1rem',
                    padding: '0.65rem 0.85rem',
                    backgroundColor: '#fef2f2',
                    border: '1px solid #fecaca',
                    borderRadius: 6,
                    color: '#b91c1c',
                    fontSize: '0.8rem',
                  }}
                >
                  {deleteError}
                </div>
              )}
            </div>

            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setBudgetToDelete(null)}
                disabled={deleteLoading}
                style={{ fontSize: '0.825rem' }}
              >
                Cancel
              </button>
              {budgetToDelete.status !== 'active' && (
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={handleConfirmDelete}
                  disabled={deleteLoading}
                  style={{ fontSize: '0.825rem' }}
                >
                  {deleteLoading ? 'Deleting...' : 'Delete Budget'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
}
