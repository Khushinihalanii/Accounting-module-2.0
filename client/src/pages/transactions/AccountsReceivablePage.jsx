import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useBranch } from '../../context/BranchContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { listBranches } from '../../api/branches.js';
import {
  ArrowDownLeft,
  Plus,
  Search,
  Filter,
  RefreshCw,
  Calendar,
  Building2,
  FileText,
  IndianRupee,
  TrendingDown,
  Clock,
  CheckCircle2,
  AlertCircle,
  Download,
  Receipt,
  Landmark,
  FileMinus2,
  Users,
  Layers,
  ArrowRight,
  ShieldCheck,
} from 'lucide-react';

export default function AccountsReceivablePage() {
  const navigate = useNavigate();
  const { selectedCompany } = useCompany();
  const { selectedBranch: activeBranchContext, isConsolidated } = useBranch();
  const { hasPermission, isSuperAdmin } = useAuth();

  // Navigation tabs within Accounts Receivable
  const [activeTab, setActiveTab] = useState('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedBranch, setSelectedBranch] = useState('ALL');
  const [selectedStatus, setSelectedStatus] = useState('ALL');
  const [dateRange, setDateRange] = useState({ start: '', end: '' });
  const [branches, setBranches] = useState([]);
  const [loading, setLoading] = useState(false);

  // Financial Year string calculation
  const fyString = useMemo(() => {
    if (!selectedCompany?.financialYearFrom) return 'FY: 2026-27';
    const startYear = new Date(selectedCompany.financialYearFrom).getFullYear();
    return `FY: ${startYear}-${(startYear + 1).toString().slice(-2)}`;
  }, [selectedCompany]);

  // Load operational branches for filter dropdown
  const loadBranches = useCallback(async () => {
    if (!selectedCompany?._id) return;
    try {
      const res = await listBranches(selectedCompany._id);
      const branchList = Array.isArray(res) ? res : res?.branches || res?.data || [];
      setBranches(branchList);
    } catch (err) {
      console.warn('Could not load branches for AR filter:', err.message);
    }
  }, [selectedCompany]);

  useEffect(() => {
    loadBranches();
  }, [loadBranches]);

  // Overview metrics (Mock/Initial ready structure for Phase 1)
  const metrics = useMemo(() => [
    {
      title: 'Total Receivables',
      value: '₹0.00',
      subtitle: 'Outstanding customer dues',
      icon: IndianRupee,
      color: '#2563eb',
      bg: '#eff6ff',
      borderColor: '#bfdbfe',
    },
    {
      title: 'Current / Not Due',
      value: '₹0.00',
      subtitle: 'Within agreed credit limit',
      icon: Clock,
      color: '#059669',
      bg: '#ecfdf5',
      borderColor: '#a7f3d0',
    },
    {
      title: 'Overdue Receivables',
      value: '₹0.00',
      subtitle: 'Past payment due dates',
      icon: TrendingDown,
      color: '#dc2626',
      bg: '#fef2f2',
      borderColor: '#fecaca',
    },
    {
      title: 'Collections (MTD)',
      value: '₹0.00',
      subtitle: 'Received in current month',
      icon: CheckCircle2,
      color: '#7c3aed',
      bg: '#f5f3ff',
      borderColor: '#ddd6fe',
    },
  ], []);

  const tabs = [
    { id: 'ALL', label: 'All Invoices & Dues', count: 0 },
    { id: 'PENDING', label: 'Pending Payment', count: 0 },
    { id: 'OVERDUE', label: 'Overdue Dues', count: 0 },
    { id: 'SETTLED', label: 'Settled & Paid', count: 0 },
    { id: 'AGING', label: 'Aging Analysis', count: null },
  ];

  return (
    <div style={{ padding: '1.25rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* 1. Module Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <div
              style={{
                width: '38px',
                height: '38px',
                borderRadius: '8px',
                background: 'linear-gradient(135deg, #2563eb 0%, #1e40af 100%)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#fff',
                boxShadow: '0 4px 6px -1px rgba(37, 99, 235, 0.2)',
              }}
            >
              <ArrowDownLeft size={22} />
            </div>
            <div>
              <h1 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 700, color: '#0f172a', letterSpacing: '-0.01em' }}>
                Accounts Receivable
              </h1>
              <p style={{ margin: '0.15rem 0 0', fontSize: '0.85rem', color: '#64748b' }}>
                Centralized customer invoicing, receivables tracking, aging analysis and collection management
              </p>
            </div>
          </div>
        </div>

        {/* Action Controls */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={loadBranches}
            title="Refresh records"
            style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', padding: '0.55rem 0.85rem', fontSize: '0.85rem' }}
          >
            <RefreshCw size={14} className={loading ? 'spin' : ''} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            className="btn btn-secondary"
            style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', padding: '0.55rem 0.85rem', fontSize: '0.85rem' }}
            title="Export AR summary"
          >
            <Download size={14} />
            <span>Export Statement</span>
          </button>

          <button
            type="button"
            className="btn btn-primary"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem',
              padding: '0.55rem 1rem',
              fontSize: '0.85rem',
              fontWeight: 600,
              background: '#059669',
              borderColor: '#059669',
            }}
            onClick={() => navigate('/transaction/accounts-receivable/cash-receipt')}
            title="Create Cash Receipt Voucher"
          >
            <Receipt size={15} />
            <span>Cash Receipt</span>
          </button>

          <button
            type="button"
            className="btn btn-primary"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem',
              padding: '0.55rem 1rem',
              fontSize: '0.85rem',
              fontWeight: 600,
              background: '#1d4ed8',
              borderColor: '#1d4ed8',
            }}
            onClick={() => navigate('/transaction/accounts-receivable/bank-receipt')}
            title="Create Bank Receipt Voucher (Cheque/NEFT/RTGS)"
          >
            <Landmark size={15} />
            <span>Bank Receipt</span>
          </button>

          <button
            type="button"
            className="btn btn-primary"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem',
              padding: '0.55rem 1rem',
              fontSize: '0.85rem',
              fontWeight: 600,
              background: '#7c3aed',
              borderColor: '#7c3aed',
            }}
            onClick={() => navigate('/transaction/accounts-receivable/credit-note')}
            title="Create Credit Note Voucher (Sales Return / Rebate)"
          >
            <FileMinus2 size={15} />
            <span>Credit Note</span>
          </button>

          <button
            type="button"
            className="btn btn-primary"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem',
              padding: '0.55rem 1rem',
              fontSize: '0.85rem',
              fontWeight: 600,
              background: '#2563eb',
            }}
            onClick={() => alert('New Receivable Invoice creation will be available in Phase 2.')}
          >
            <Plus size={15} />
            <span>New Receivable Invoice</span>
          </button>
        </div>
      </div>

      {/* 2. Top Summary Metrics Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '1rem',
        }}
      >
        {metrics.map((card, idx) => {
          const Icon = card.icon;
          return (
            <div
              key={idx}
              style={{
                backgroundColor: '#ffffff',
                borderRadius: '10px',
                padding: '1.1rem 1.25rem',
                border: `1px solid ${card.borderColor}`,
                boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.4rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.82rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  {card.title}
                </span>
                <div
                  style={{
                    width: '30px',
                    height: '30px',
                    borderRadius: '6px',
                    backgroundColor: card.bg,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: card.color,
                  }}
                >
                  <Icon size={16} />
                </div>
              </div>
              <div style={{ fontSize: '1.45rem', fontWeight: 700, color: '#0f172a', letterSpacing: '-0.02em' }}>
                {card.value}
              </div>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>
                {card.subtitle}
              </span>
            </div>
          );
        })}
      </div>

      {/* 3. Submodule Navigation Tabs */}
      <div
        style={{
          display: 'flex',
          gap: '0.35rem',
          borderBottom: '1px solid #e2e8f0',
          paddingBottom: '0.35rem',
          flexWrap: 'wrap',
        }}
      >
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.45rem',
                padding: '0.5rem 0.9rem',
                fontSize: '0.83rem',
                fontWeight: isActive ? 600 : 500,
                color: isActive ? '#2563eb' : '#64748b',
                background: isActive ? '#eff6ff' : 'transparent',
                border: 'none',
                borderRadius: '6px',
                cursor: 'pointer',
                transition: 'all 0.15s ease',
              }}
            >
              <span>{tab.label}</span>
              {tab.count !== null && (
                <span
                  style={{
                    fontSize: '0.72rem',
                    padding: '0.1rem 0.4rem',
                    borderRadius: '999px',
                    background: isActive ? '#bfdbfe' : '#f1f5f9',
                    color: isActive ? '#1e40af' : '#64748b',
                    fontWeight: 600,
                  }}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* 4. Filter Toolbar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.75rem',
          flexWrap: 'wrap',
          backgroundColor: '#ffffff',
          padding: '0.85rem 1rem',
          borderRadius: '8px',
          border: '1px solid #e2e8f0',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flex: 1, minWidth: '240px' }}>
          <div style={{ position: 'relative', width: '100%', maxWidth: '320px' }}>
            <Search
              size={15}
              style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }}
            />
            <input
              type="text"
              className="form-input"
              placeholder="Search customer, invoice #, gst..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              style={{ paddingLeft: '2.25rem', height: '36px', fontSize: '0.83rem' }}
            />
          </div>

          {branches.length > 0 && (
            <select
              className="form-select"
              value={selectedBranch}
              onChange={(e) => setSelectedBranch(e.target.value)}
              style={{ height: '36px', fontSize: '0.83rem', width: '170px' }}
            >
              <option value="ALL">All Branches</option>
              {branches.map((b) => (
                <option key={b._id} value={b._id}>
                  {b.name} ({b.code})
                </option>
              ))}
            </select>
          )}

          <select
            className="form-select"
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            style={{ height: '36px', fontSize: '0.83rem', width: '150px' }}
          >
            <option value="ALL">All Statuses</option>
            <option value="PENDING">Pending Payment</option>
            <option value="PARTIAL">Partially Paid</option>
            <option value="OVERDUE">Overdue</option>
            <option value="PAID">Settled</option>
          </select>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.8rem', color: '#64748b' }}>
            <Calendar size={14} />
            <input
              type="date"
              className="form-input"
              value={dateRange.start}
              onChange={(e) => setDateRange((prev) => ({ ...prev, start: e.target.value }))}
              style={{ height: '34px', fontSize: '0.8rem', width: '135px' }}
            />
            <span>to</span>
            <input
              type="date"
              className="form-input"
              value={dateRange.end}
              onChange={(e) => setDateRange((prev) => ({ ...prev, end: e.target.value }))}
              style={{ height: '34px', fontSize: '0.8rem', width: '135px' }}
            />
          </div>
        </div>
      </div>

      {/* 5. Phase 1 Architecture Readiness & Empty Data Container */}
      <div
        style={{
          backgroundColor: '#ffffff',
          borderRadius: '10px',
          border: '1px solid #e2e8f0',
          boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)',
          overflow: 'hidden',
        }}
      >
        {/* Table Header Row */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1.2fr 1.8fr 1.2fr 1fr 1fr 1fr 100px',
            padding: '0.75rem 1rem',
            backgroundColor: '#f8fafc',
            borderBottom: '1px solid #e2e8f0',
            fontSize: '0.78rem',
            fontWeight: 600,
            color: '#64748b',
            textTransform: 'uppercase',
            letterSpacing: '0.04em',
          }}
        >
          <div>Invoice Date / #</div>
          <div>Customer / Debtor Ledger</div>
          <div>Branch Location</div>
          <div style={{ textAlign: 'right' }}>Total Amount</div>
          <div style={{ textAlign: 'right' }}>Balance Due</div>
          <div style={{ textAlign: 'center' }}>Payment Status</div>
          <div style={{ textAlign: 'center' }}>Action</div>
        </div>

        {/* Phase 1 Initial Empty State Showcase */}
        <div
          style={{
            padding: '3.5rem 1.5rem',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.9rem',
          }}
        >
          <div
            style={{
              width: '56px',
              height: '56px',
              borderRadius: '50%',
              backgroundColor: '#eff6ff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#2563eb',
            }}
          >
            <Receipt size={28} />
          </div>

          <div>
            <h3 style={{ margin: '0 0 0.35rem', fontSize: '1.05rem', fontWeight: 600, color: '#0f172a' }}>
              Accounts Receivable Module Initialized
            </h3>
            <p style={{ margin: 0, fontSize: '0.85rem', color: '#64748b', maxWidth: '520px', lineHeight: 1.5 }}>
              Phase 1 module foundation is successfully established under <strong>Financial Accounting &gt; Transaction</strong>.
              In Phase 2, customer ledger billing, aging breakdowns, payment collection vouchers, and invoice reconciliation will be connected.
            </p>
          </div>

          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.5rem',
              padding: '0.45rem 0.85rem',
              borderRadius: '6px',
              backgroundColor: '#f8fafc',
              border: '1px solid #e2e8f0',
              fontSize: '0.8rem',
              color: '#475569',
              marginTop: '0.5rem',
            }}
          >
            <ShieldCheck size={15} style={{ color: '#059669' }} />
            <span>Active Enterprise Context: <strong>{selectedCompany?.name || 'Loading Company...'}</strong> ({fyString})</span>
          </div>
        </div>
      </div>
    </div>
  );
}
