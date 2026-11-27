import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Percent,
  Plus,
  Search,
  Edit2,
  Trash2,
  RefreshCw,
  TrendingUp,
  AlertTriangle,
  CheckCircle,
  X,
  Layers,
  Clock,
  BookOpen,
  ArrowDownLeft,
  ArrowUpRight,
  Filter,
} from 'lucide-react';
import { interestApi } from '../../api/interest.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useCompany } from '../../context/CompanyContext.jsx';
import { LoadingState, ErrorBanner } from '../../components/common/Feedback.jsx';
import InterestRuleModal from './InterestRuleModal.jsx';

export default function InterestParametersPage() {
  const { hasPermission, isSuperAdmin } = useAuth();
  const { selectedCompany } = useCompany();
  const navigate = useNavigate();

  const [rules, setRules] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [successMessage, setSuccessMessage] = useState(null);

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [interestTypeFilter, setInterestTypeFilter] = useState('all');

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedRule, setSelectedRule] = useState(null);

  // Deletion confirmation
  const [ruleToDelete, setRuleToDelete] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState(null);

  const canCreate = isSuperAdmin || hasPermission('interest_calculation.configure') || hasPermission('interest_calculation.create') || hasPermission('interest_calculation.manage');
  const canUpdate = isSuperAdmin || hasPermission('interest_calculation.configure') || hasPermission('interest_calculation.update') || hasPermission('interest_calculation.manage');
  const canDelete = isSuperAdmin || hasPermission('interest_calculation.configure') || hasPermission('interest_calculation.delete') || hasPermission('interest_calculation.manage');

  // Fetch rules
  const fetchRules = useCallback(async () => {
    if (!selectedCompany?._id) return;

    try {
      setLoading(true);
      setError(null);

      const params = {};
      if (search.trim()) params.search = search.trim();
      if (statusFilter !== 'all') params.status = statusFilter;
      if (interestTypeFilter !== 'all') params.interestType = interestTypeFilter;

      const response = await interestApi.listRules(selectedCompany._id, params);
      const data = response.data || response;
      setRules(data.rules || []);
    } catch (err) {
      setError(err.message || 'Failed to load interest rules.');
    } finally {
      setLoading(false);
    }
  }, [selectedCompany?._id, search, statusFilter, interestTypeFilter]);

  useEffect(() => {
    fetchRules();
  }, [fetchRules]);

  // Handle Toggle Status
  const handleToggleStatus = async (rule) => {
    if (!canUpdate) return;
    try {
      const newStatus = rule.status === 'active' ? 'inactive' : 'active';
      await interestApi.updateRule(selectedCompany._id, rule._id, { status: newStatus });
      setSuccessMessage(`Rule "${rule.name}" is now ${newStatus === 'active' ? 'Active' : 'Inactive'}.`);
      fetchRules();
    } catch (err) {
      setError(err.message || 'Failed to toggle rule status.');
    }
  };

  // Handle Delete Confirmation
  const handleConfirmDelete = async () => {
    if (!ruleToDelete) return;
    try {
      setDeleteLoading(true);
      setDeleteError(null);
      await interestApi.deleteRule(selectedCompany._id, ruleToDelete._id);
      setSuccessMessage(`Rule "${ruleToDelete.name}" deleted successfully.`);
      setRuleToDelete(null);
      fetchRules();
    } catch (err) {
      setDeleteError(err.message || 'Failed to delete interest rule.');
    } finally {
      setDeleteLoading(false);
    }
  };

  // KPI calculations
  const totalRules = rules.length;
  const activeRules = rules.filter((r) => r.status === 'active').length;
  const receivableRules = rules.filter((r) => r.interestType === 'receivable').length;
  const payableRules = rules.filter((r) => r.interestType === 'payable').length;

  return (
    <div className="report-page-container" style={{ padding: '1.5rem', maxWidth: '1440px', margin: '0 auto' }}>
      {/* Page Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '1rem',
          marginBottom: '1.5rem',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: 8,
                backgroundColor: '#eff6ff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#2563eb',
              }}
            >
              <Percent size={18} />
            </div>
            <h1 style={{ fontSize: '1.5rem', fontWeight: 700, color: '#0f172a', margin: 0 }}>
              Interest Parameters
            </h1>
          </div>
          <p style={{ margin: 0, fontSize: '0.875rem', color: '#64748b' }}>
            Configure TallyPrime-inspired interest rules, overdue grace periods, and rates for receivables & payables.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => navigate('/reports/interest-calculation')}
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
            Interest Calculation Report
          </button>

          {canCreate && (
            <button
              type="button"
              onClick={() => {
                setSelectedRule(null);
                setIsModalOpen(true);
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
                backgroundColor: '#2563eb',
                color: '#ffffff',
                border: 'none',
              }}
            >
              <Plus size={15} />
              Add Interest Rule
            </button>
          )}

          <button
            type="button"
            onClick={fetchRules}
            className="btn btn-secondary"
            style={{
              padding: '0.45rem 0.75rem',
              backgroundColor: '#ffffff',
              border: '1px solid #cbd5e1',
              color: '#334155',
              borderRadius: 6,
              cursor: 'pointer',
            }}
            title="Refresh rules"
          >
            <RefreshCw size={15} />
          </button>
        </div>
      </div>

      {/* Success Notification */}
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

      {/* Error Notification */}
      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}

      {/* KPI / Executive Summary Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '1rem',
          marginBottom: '1.5rem',
        }}
      >
        <div
          style={{
            backgroundColor: '#ffffff',
            borderRadius: 8,
            padding: '1rem 1.25rem',
            border: '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'center',
            gap: '1rem',
            boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
          }}
        >
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 8,
              backgroundColor: '#eff6ff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#2563eb',
              flexShrink: 0,
            }}
          >
            <Layers size={22} />
          </div>
          <div>
            <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>
              Total Rules
            </div>
            <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#0f172a' }}>{totalRules}</div>
          </div>
        </div>

        <div
          style={{
            backgroundColor: '#ffffff',
            borderRadius: 8,
            padding: '1rem 1.25rem',
            border: '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'center',
            gap: '1rem',
            boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
          }}
        >
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 8,
              backgroundColor: '#ecfdf5',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#059669',
              flexShrink: 0,
            }}
          >
            <CheckCircle size={22} />
          </div>
          <div>
            <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>
              Active Rules
            </div>
            <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#047857' }}>{activeRules}</div>
          </div>
        </div>

        <div
          style={{
            backgroundColor: '#ffffff',
            borderRadius: 8,
            padding: '1rem 1.25rem',
            border: '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'center',
            gap: '1rem',
            boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
          }}
        >
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 8,
              backgroundColor: '#eff6ff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#2563eb',
              flexShrink: 0,
            }}
          >
            <ArrowDownLeft size={22} />
          </div>
          <div>
            <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>
              Receivables Rules
            </div>
            <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#1d4ed8' }}>{receivableRules}</div>
          </div>
        </div>

        <div
          style={{
            backgroundColor: '#ffffff',
            borderRadius: 8,
            padding: '1rem 1.25rem',
            border: '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'center',
            gap: '1rem',
            boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
          }}
        >
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 8,
              backgroundColor: '#fef3c7',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#d97706',
              flexShrink: 0,
            }}
          >
            <ArrowUpRight size={22} />
          </div>
          <div>
            <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>
              Payables Rules
            </div>
            <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#b45309' }}>{payableRules}</div>
          </div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div
        style={{
          backgroundColor: '#ffffff',
          borderRadius: 8,
          padding: '0.875rem 1.25rem',
          border: '1px solid #e2e8f0',
          marginBottom: '1rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.75rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flex: 1, minWidth: 260 }}>
          <div style={{ position: 'relative', width: '100%', maxWidth: 360 }}>
            <Search
              size={16}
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
              placeholder="Search rules by name or description..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="form-input"
              style={{
                width: '100%',
                paddingLeft: 34,
                paddingRight: 10,
                paddingTop: 6,
                paddingBottom: 6,
                fontSize: '0.85rem',
                borderRadius: 6,
                border: '1px solid #cbd5e1',
              }}
            />
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: 500 }}>Type:</span>
            <select
              value={interestTypeFilter}
              onChange={(e) => setInterestTypeFilter(e.target.value)}
              className="form-select"
              style={{
                padding: '0.35rem 0.65rem',
                fontSize: '0.825rem',
                borderRadius: 6,
                border: '1px solid #cbd5e1',
                backgroundColor: '#ffffff',
              }}
            >
              <option value="all">All Types</option>
              <option value="receivable">Receivables (Customers)</option>
              <option value="payable">Payables (Vendors)</option>
            </select>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: 500 }}>Status:</span>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="form-select"
              style={{
                padding: '0.35rem 0.65rem',
                fontSize: '0.825rem',
                borderRadius: 6,
                border: '1px solid #cbd5e1',
                backgroundColor: '#ffffff',
              }}
            >
              <option value="all">All Statuses</option>
              <option value="active">Active Only</option>
              <option value="inactive">Inactive Only</option>
            </select>
          </div>
        </div>
      </div>

      {/* Rules Table */}
      <div
        style={{
          backgroundColor: '#ffffff',
          borderRadius: 8,
          border: '1px solid #e2e8f0',
          boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
          overflow: 'hidden',
        }}
      >
        {loading ? (
          <div style={{ padding: '3rem', textAlign: 'center' }}>
            <LoadingState message="Loading interest parameters..." />
          </div>
        ) : rules.length === 0 ? (
          <div style={{ padding: '3rem', textAlign: 'center' }}>
            <div
              style={{
                width: 52,
                height: 52,
                borderRadius: '50%',
                backgroundColor: '#f1f5f9',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#94a3b8',
                marginBottom: '1rem',
              }}
            >
              <Percent size={24} />
            </div>
            <h3 style={{ fontSize: '1rem', fontWeight: 600, color: '#334155', margin: '0 0 0.5rem 0' }}>
              No interest rules found
            </h3>
            <p style={{ fontSize: '0.85rem', color: '#64748b', maxWidth: 450, margin: '0 auto 1.25rem auto' }}>
              Configure interest rules for customer receivables or vendor payables to calculate overdue interest
              automatically based on bill due dates and grace periods.
            </p>
            {canCreate && (
              <button
                type="button"
                onClick={() => {
                  setSelectedRule(null);
                  setIsModalOpen(true);
                }}
                className="btn btn-primary"
                style={{
                  padding: '0.5rem 1rem',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  borderRadius: 6,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  cursor: 'pointer',
                  backgroundColor: '#2563eb',
                  color: '#ffffff',
                  border: 'none',
                }}
              >
                <Plus size={16} />
                Create First Interest Rule
              </button>
            )}
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
              <thead>
                <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569' }}>
                  <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Rule Name & Scope</th>
                  <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Interest Type</th>
                  <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Rate & Period</th>
                  <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Grace Period</th>
                  <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Interest Ledger</th>
                  <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Effective Dates</th>
                  <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Status</th>
                  <th style={{ padding: '0.75rem 1rem', fontWeight: 600, textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {rules.map((rule) => {
                  const isReceivable = rule.interestType === 'receivable';

                  let scopeBadge = (
                    <span
                      style={{
                        fontSize: '0.75rem',
                        padding: '2px 8px',
                        borderRadius: 4,
                        backgroundColor: '#f1f5f9',
                        color: '#475569',
                        fontWeight: 500,
                      }}
                    >
                      Entire Company
                    </span>
                  );
                  if (rule.ledger) {
                    scopeBadge = (
                      <span
                        style={{
                          fontSize: '0.75rem',
                          padding: '2px 8px',
                          borderRadius: 4,
                          backgroundColor: '#eff6ff',
                          color: '#1d4ed8',
                          fontWeight: 500,
                        }}
                      >
                        Ledger: {rule.ledger.name}
                      </span>
                    );
                  } else if (rule.group) {
                    scopeBadge = (
                      <span
                        style={{
                          fontSize: '0.75rem',
                          padding: '2px 8px',
                          borderRadius: 4,
                          backgroundColor: '#faf5ff',
                          color: '#7e22ce',
                          fontWeight: 500,
                        }}
                      >
                        Group: {rule.group.name}
                      </span>
                    );
                  }

                  const periodLabels = {
                    yearly: 'per year (365 days)',
                    monthly: 'per month (30 days)',
                    daily: 'per day',
                    calendar_month: 'calendar month',
                  };

                  return (
                    <tr
                      key={rule._id}
                      style={{
                        borderBottom: '1px solid #f1f5f9',
                        transition: 'background-color 0.15s',
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#f8fafc')}
                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#ffffff')}
                    >
                      <td style={{ padding: '0.85rem 1rem' }}>
                        <div style={{ fontWeight: 600, color: '#0f172a', marginBottom: 2 }}>{rule.name}</div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          {scopeBadge}
                          {rule.description && (
                            <span style={{ fontSize: '0.775rem', color: '#64748b' }}>• {rule.description}</span>
                          )}
                        </div>
                      </td>

                      <td style={{ padding: '0.85rem 1rem' }}>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            fontSize: '0.775rem',
                            padding: '3px 8px',
                            borderRadius: 12,
                            fontWeight: 600,
                            backgroundColor: isReceivable ? '#eff6ff' : '#fef3c7',
                            color: isReceivable ? '#1d4ed8' : '#b45309',
                          }}
                        >
                          {isReceivable ? <ArrowDownLeft size={13} /> : <ArrowUpRight size={13} />}
                          {isReceivable ? 'Receivable' : 'Payable'}
                        </span>
                      </td>

                      <td style={{ padding: '0.85rem 1rem' }}>
                        <div style={{ fontWeight: 600, color: '#0f172a' }}>{rule.rate}%</div>
                        <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                          {periodLabels[rule.ratePeriod] || rule.ratePeriod}
                        </div>
                      </td>

                      <td style={{ padding: '0.85rem 1rem' }}>
                        <div style={{ fontWeight: 600, color: '#334155' }}>
                          {rule.gracePeriod > 0 ? `${rule.gracePeriod} Days` : 'No Grace Period'}
                        </div>
                        {rule.gracePeriod > 0 && (
                          <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                            {rule.gracePeriodTreatment === 'deduct_grace_period'
                              ? 'Deduct grace days'
                              : 'Charge from due date'}
                          </div>
                        )}
                      </td>

                      <td style={{ padding: '0.85rem 1rem' }}>
                        <div style={{ color: '#334155' }}>
                          {rule.interestLedger?.name || (isReceivable ? 'Interest Received' : 'Interest Paid')}
                        </div>
                        <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
                          {rule.interestLedger ? 'Custom ledger' : 'Default ledger'}
                        </div>
                      </td>

                      <td style={{ padding: '0.85rem 1rem', fontSize: '0.8rem', color: '#475569' }}>
                        <div>From: {rule.effectiveFrom ? rule.effectiveFrom.slice(0, 10) : 'Always'}</div>
                        {rule.effectiveTo && <div>To: {rule.effectiveTo.slice(0, 10)}</div>}
                      </td>

                      <td style={{ padding: '0.85rem 1rem' }}>
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(rule)}
                          disabled={!canUpdate}
                          style={{
                            border: 'none',
                            background: 'transparent',
                            cursor: canUpdate ? 'pointer' : 'default',
                            padding: 0,
                          }}
                          title={canUpdate ? 'Click to toggle status' : undefined}
                        >
                          <span
                            style={{
                              display: 'inline-block',
                              fontSize: '0.75rem',
                              padding: '2px 8px',
                              borderRadius: 12,
                              fontWeight: 600,
                              backgroundColor: rule.status === 'active' ? '#ecfdf5' : '#f1f5f9',
                              color: rule.status === 'active' ? '#047857' : '#64748b',
                            }}
                          >
                            {rule.status === 'active' ? 'Active' : 'Inactive'}
                          </span>
                        </button>
                      </td>

                      <td style={{ padding: '0.85rem 1rem', textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          {canUpdate && (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedRule(rule);
                                setIsModalOpen(true);
                              }}
                              style={{
                                border: 'none',
                                background: 'transparent',
                                padding: 6,
                                borderRadius: 4,
                                color: '#475569',
                                cursor: 'pointer',
                              }}
                              title="Edit rule"
                            >
                              <Edit2 size={15} />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => setRuleToDelete(rule)}
                              style={{
                                border: 'none',
                                background: 'transparent',
                                padding: 6,
                                borderRadius: 4,
                                color: '#ef4444',
                                cursor: 'pointer',
                              }}
                              title="Delete rule"
                            >
                              <Trash2 size={15} />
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
      </div>

      {/* Interest Rule Form Modal */}
      {isModalOpen && (
        <InterestRuleModal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          companyId={selectedCompany?._id}
          selectedCompany={selectedCompany}
          initialRule={selectedRule}
          onSuccess={(savedRule) => {
            setIsModalOpen(false);
            setSuccessMessage(`Interest rule "${savedRule.name}" saved successfully.`);
            fetchRules();
          }}
        />
      )}

      {/* Delete Confirmation Modal */}
      {ruleToDelete && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '1rem',
          }}
        >
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: 8,
              padding: '1.5rem',
              maxWidth: 440,
              width: '100%',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: '1rem' }}>
              <div
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: '50%',
                  backgroundColor: '#fee2e2',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#dc2626',
                  flexShrink: 0,
                }}
              >
                <AlertTriangle size={20} />
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: '#0f172a' }}>
                  Delete Interest Rule
                </h3>
                <p style={{ margin: 0, fontSize: '0.8rem', color: '#64748b' }}>
                  Are you sure you want to delete rule "{ruleToDelete.name}"?
                </p>
              </div>
            </div>

            {deleteError && (
              <div
                style={{
                  padding: '0.5rem 0.75rem',
                  backgroundColor: '#fee2e2',
                  color: '#b91c1c',
                  fontSize: '0.8rem',
                  borderRadius: 6,
                  marginBottom: '1rem',
                }}
              >
                {deleteError}
              </div>
            )}

            <p style={{ fontSize: '0.85rem', color: '#475569', marginBottom: '1.5rem' }}>
              Deleting this rule will prevent any future interest calculations from using this rate. Existing posted
              vouchers will not be affected.
            </p>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
              <button
                type="button"
                onClick={() => setRuleToDelete(null)}
                className="btn btn-secondary"
                disabled={deleteLoading}
                style={{
                  padding: '0.45rem 0.95rem',
                  fontSize: '0.825rem',
                  borderRadius: 6,
                  border: '1px solid #cbd5e1',
                  backgroundColor: '#ffffff',
                  color: '#334155',
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="btn btn-danger"
                disabled={deleteLoading}
                style={{
                  padding: '0.45rem 0.95rem',
                  fontSize: '0.825rem',
                  borderRadius: 6,
                  border: 'none',
                  backgroundColor: '#dc2626',
                  color: '#ffffff',
                  fontWeight: 600,
                  cursor: deleteLoading ? 'not-allowed' : 'pointer',
                }}
              >
                {deleteLoading ? 'Deleting...' : 'Delete Rule'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

