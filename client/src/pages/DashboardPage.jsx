import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  Building2,
  Network,
  GitBranch,
  Users,
  Calendar,
  Clock,
  Coins,
  ArrowUpRight,
  PlusCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useCompany } from '../context/CompanyContext.jsx';
import { companiesApi } from '../api/companies.js';
import { groupsApi } from '../api/groups.js';
import { branchesApi } from '../api/branches.js';
import { usersApi } from '../api/users.js';
import { LoadingState } from '../components/common/Feedback.jsx';
import Badge from '../components/common/Badge.jsx';

export default function DashboardPage() {
  const { user, isSuperAdmin, hasPermission } = useAuth();
  const { companies, selectedCompany, loading: companyLoading } = useCompany();

  const [stats, setStats] = useState({
    companiesCount: 0,
    groupsCount: 0,
    branchesCount: 0,
    usersCount: null,
  });
  const [lastEntryInfo, setLastEntryInfo] = useState({
    date: null,
    displayText: 'Loading...',
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    async function loadDashboardData() {
      try {
        setLoading(true);

        const promises = [
          groupsApi.list().catch(() => ({ groups: [] })),
        ];

        if (isSuperAdmin || hasPermission('users.read')) {
          promises.push(usersApi.list({ limit: 1 }).catch(() => ({ pagination: { total: 0 } })));
        }

        const [groupsRes, usersRes] = await Promise.all(promises);

        let branchesTotal = 0;
        if (selectedCompany) {
          const branchesRes = await branchesApi
            .listByCompany(selectedCompany._id)
            .catch(() => ({ branches: [] }));
          branchesTotal = branchesRes.branches?.length || 0;
        }

        if (active) {
          setStats({
            companiesCount: companies.length,
            groupsCount: groupsRes.groups?.length || 0,
            branchesCount: branchesTotal,
            usersCount: usersRes ? usersRes.pagination?.total : null,
          });
        }
      } catch (err) {
        console.error('Failed to load dashboard data:', err);
      } finally {
        if (active) setLoading(false);
      }
    }

    loadDashboardData();
    return () => {
      active = false;
    };
  }, [companies, selectedCompany, isSuperAdmin, hasPermission]);

  // Load live last-entry-date for the currently selected company
  useEffect(() => {
    let active = true;
    if (!selectedCompany) {
      setLastEntryInfo({ date: null, displayText: 'No company selected' });
      return;
    }

    async function loadLastEntry() {
      try {
        const res = await companiesApi.getLastEntry(selectedCompany._id);
        if (active) {
          setLastEntryInfo({
            date: res.lastEntryDate,
            displayText: res.displayText || 'No entries yet',
            transaction: res.transaction,
          });
        }
      } catch (err) {
        if (active) {
          setLastEntryInfo({ date: null, displayText: 'No entries yet' });
        }
      }
    }

    loadLastEntry();
    return () => {
      active = false;
    };
  }, [selectedCompany]);

  if (companyLoading || loading) {
    return <LoadingState message="Loading ERP Dashboard..." />;
  }

  const fyDisplay = selectedCompany?.financialYearFrom
    ? `${new Date(selectedCompany.financialYearFrom).getFullYear()} - ${
        new Date(selectedCompany.financialYearFrom).getFullYear() + 1
      }`
    : 'Not configured';

  const booksBeginningDisplay = selectedCompany?.booksBeginningFrom
    ? new Date(selectedCompany.booksBeginningFrom).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : 'Not configured';

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Executive Dashboard</h1>
          <p className="page-subtitle">
            Welcome back, {user?.name}. Overview of active business entities and configurations.
          </p>
        </div>
        {hasPermission('companies.create') && (
          <Link to="/companies" className="btn btn-primary">
            <PlusCircle size={16} /> Manage Companies
          </Link>
        )}
      </div>

      {/* Real Statistics Grid */}
      <div className="stat-grid">
        <div className="stat-card">
          <div className="stat-icon" style={{ backgroundColor: '#eff6ff', color: '#2563eb' }}>
            <Building2 size={24} />
          </div>
          <div>
            <div className="stat-value">{stats.companiesCount}</div>
            <div className="stat-label">Accessible Companies</div>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon" style={{ backgroundColor: '#f0fdf4', color: '#16a34a' }}>
            <Network size={24} />
          </div>
          <div>
            <div className="stat-value">{stats.groupsCount}</div>
            <div className="stat-label">Company Groups</div>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon" style={{ backgroundColor: '#faf5ff', color: '#9333ea' }}>
            <GitBranch size={24} />
          </div>
          <div>
            <div className="stat-value">{stats.branchesCount}</div>
            <div className="stat-label">Branches (Active Company)</div>
          </div>
        </div>

        {stats.usersCount !== null && (
          <div className="stat-card">
            <div className="stat-icon" style={{ backgroundColor: '#fff7ed', color: '#ea580c' }}>
              <Users size={24} />
            </div>
            <div>
              <div className="stat-value">{stats.usersCount}</div>
              <div className="stat-label">Active Users</div>
            </div>
          </div>
        )}
      </div>

      {/* Selected Company Profile Banner */}
      {selectedCompany ? (
        <div
          className="card"
          style={{
            marginBottom: '1.75rem',
            background: 'linear-gradient(to right, #ffffff, #f8fafc)',
            borderLeft: '4px solid #2563eb',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <h2 style={{ fontSize: '1.25rem', fontWeight: 700, color: '#0f172a' }}>
                  {selectedCompany.name}
                </h2>
                <Badge status={selectedCompany.status} />
              </div>
              <p style={{ fontSize: '0.875rem', color: '#64748b', marginTop: '0.2rem' }}>
                {selectedCompany.mailingName || selectedCompany.name}
                {selectedCompany.city ? ` • ${selectedCompany.city}, ${selectedCompany.state || selectedCompany.country}` : ''}
              </p>
            </div>

            <Link
              to="/companies"
              className="btn btn-secondary"
              style={{ fontSize: '0.8rem', padding: '0.45rem 0.75rem' }}
            >
              Alter Company Details <ArrowUpRight size={14} />
            </Link>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
              gap: '1.25rem',
              marginTop: '1.5rem',
              paddingTop: '1.25rem',
              borderTop: '1px solid #e2e8f0',
            }}
          >
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#64748b', fontSize: '0.78rem', fontWeight: 600 }}>
                <Calendar size={14} /> FINANCIAL YEAR
              </div>
              <div style={{ fontWeight: 700, fontSize: '0.95rem', marginTop: '0.25rem' }}>
                {fyDisplay}
              </div>
            </div>

            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#64748b', fontSize: '0.78rem', fontWeight: 600 }}>
                <Clock size={14} /> BOOKS BEGINNING FROM
              </div>
              <div style={{ fontWeight: 700, fontSize: '0.95rem', marginTop: '0.25rem' }}>
                {booksBeginningDisplay}
              </div>
            </div>

            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#64748b', fontSize: '0.78rem', fontWeight: 600 }}>
                <Coins size={14} /> CURRENCY
              </div>
              <div style={{ fontWeight: 700, fontSize: '0.95rem', marginTop: '0.25rem' }}>
                {selectedCompany.currencySymbol || '₹'} ({selectedCompany.currencyCode || 'INR'})
              </div>
            </div>

            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#64748b', fontSize: '0.78rem', fontWeight: 600 }}>
                <Clock size={14} /> LAST ENTRY DATE
              </div>
              <div
                style={{
                  fontWeight: 700,
                  fontSize: '0.95rem',
                  marginTop: '0.25rem',
                  color: lastEntryInfo.date ? '#047857' : '#94a3b8',
                }}
              >
                {lastEntryInfo.displayText}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="card" style={{ textAlign: 'center', padding: '2.5rem', marginBottom: '1.75rem' }}>
          <Building2 size={40} color="#94a3b8" style={{ margin: '0 auto 0.75rem' }} />
          <h3 style={{ fontSize: '1.1rem', fontWeight: 600, color: '#0f172a' }}>No Active Company Selected</h3>
          <p style={{ fontSize: '0.85rem', color: '#64748b', margin: '0.5rem auto 1.25rem', maxWidth: '420px' }}>
            Create your first company or select one from the company switcher in the top bar to get started.
          </p>
          <Link to="/companies" className="btn btn-primary">
            Create First Company
          </Link>
        </div>
      )}
    </div>
  );
}
