import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  ShieldCheck,
  GitBranch,
  Building2,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Egg,
  Settings,
  Cpu,
  Thermometer,
  Boxes,
  PackageCheck,
  Filter,
  Wind,
  Layers,
  Eye,
  ArrowRightLeft,
} from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useBranch } from '../../context/BranchContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { hatcheryApi } from '../../api/hatchery.js';
import { LoadingState, ErrorBanner } from '../../components/common/Feedback.jsx';

export default function HatcheryFoundationPage() {
  const { selectedCompany, loading: companyLoading } = useCompany();
  const { selectedBranch, isConsolidated, loadingBranches, hasNoAssignedBranches } = useBranch();
  const { getActiveRoleLabel } = useAuth();

  const [contextData, setContextData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadContext = useCallback(async () => {
    if (!selectedCompany?._id || loadingBranches) {
      setLoading(false);
      return;
    }
    if (hasNoAssignedBranches) {
      setContextData(null);
      setError('No operational Hatchery branch is assigned to your user account.');
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      setError('');
      const res = await hatcheryApi.getContext(selectedCompany._id, {
        branchId: selectedBranch?._id || (isConsolidated ? 'all' : ''),
      });
      setContextData(res);
    } catch (err) {
      setError(err?.message || 'Failed to load Hatchery module access context.');
      setContextData(null);
    } finally {
      setLoading(false);
    }
  }, [selectedCompany?._id, selectedBranch?._id, isConsolidated, loadingBranches, hasNoAssignedBranches]);

  useEffect(() => {
    if (!companyLoading) {
      loadContext();
    }
  }, [companyLoading, loadContext]);

  if (companyLoading || loadingBranches || loading) {
    return <LoadingState message="Verifying Hatchery access and branch authorization..." />;
  }

  const branchInfo = contextData?.branchAccess;
  const accessInfo = contextData?.accessControl;

  return (
    <div style={{ padding: '1.25rem', maxWidth: '1080px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.75rem',
          padding: '1rem 1.25rem',
          backgroundColor: 'var(--bg-card, #ffffff)',
          border: '1px solid var(--border-light, #e2e8f0)',
          borderRadius: '10px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <div
            style={{
              width: '40px',
              height: '40px',
              borderRadius: '10px',
              backgroundColor: 'var(--color-primary-light, #eff6ff)',
              color: 'var(--color-primary, #2563eb)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Egg size={20} />
          </div>
          <div>
            <h1 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 700, color: 'var(--text-main, #0f172a)' }}>
              Hatchery Module — Foundation & Access Control
            </h1>
            <p style={{ margin: '0.15rem 0 0', fontSize: '0.85rem', color: 'var(--text-muted, #64748b)' }}>
              RBAC and branch-scoped tenant isolation active. Operational features will be enabled in subsequent phases.
            </p>
          </div>
        </div>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={loadContext}
          style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}
        >
          <RefreshCw size={14} />
          <span>Refresh Context</span>
        </button>
      </div>

      {error && <ErrorBanner message={error} />}

      {contextData && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1rem' }}>
          <div
            style={{
              padding: '1rem',
              backgroundColor: 'var(--bg-card, #ffffff)',
              border: '1px solid var(--border-light, #e2e8f0)',
              borderRadius: '10px',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.5rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: 600, fontSize: '0.88rem' }}>
              <Building2 size={16} />
              <span>Active Company</span>
            </div>
            <div style={{ fontSize: '1rem', fontWeight: 700 }}>
              {contextData.company?.name || selectedCompany?.name || '—'}
            </div>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted, #64748b)' }}>
              Role Context: {getActiveRoleLabel('accounting')}
            </div>
          </div>

          <div
            style={{
              padding: '1rem',
              backgroundColor: 'var(--bg-card, #ffffff)',
              border: '1px solid var(--border-light, #e2e8f0)',
              borderRadius: '10px',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.5rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: 600, fontSize: '0.88rem' }}>
              <GitBranch size={16} />
              <span>Authorized Branch Scope</span>
            </div>
            <div style={{ fontSize: '1rem', fontWeight: 700 }}>
              {branchInfo?.branch
                ? `${branchInfo.branch.name} (${branchInfo.branch.code})`
                : branchInfo?.isConsolidated
                  ? 'Consolidated (All Branches)'
                  : 'Scoped to Assigned Branch'}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.8rem', color: '#047857' }}>
              {branchInfo?.canAccessAllBranches ? (
                <span>All-branch oversight permitted</span>
              ) : (
                <>
                  <CheckCircle2 size={14} />
                  <span>Restricted to assigned branch ({branchInfo?.authorizedBranchIds?.length || 0})</span>
                </>
              )}
            </div>
          </div>

          <div
            style={{
              padding: '1rem',
              backgroundColor: 'var(--bg-card, #ffffff)',
              border: '1px solid var(--border-light, #e2e8f0)',
              borderRadius: '10px',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.5rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: 600, fontSize: '0.88rem' }}>
              <ShieldCheck size={16} />
              <span>Granted Hatchery Permissions</span>
            </div>
            <div style={{ fontSize: '1rem', fontWeight: 700 }}>
              {accessInfo?.hatcheryPermissions?.length || 0} active permission(s)
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted, #64748b)', lineHeight: 1.4 }}>
              Roles: {(accessInfo?.roles || []).map((r) => r.name).join(', ') || 'None'}
            </div>
          </div>
        </div>
      )}

      {contextData && (
        <div
          style={{
            padding: '1rem 1.25rem',
            backgroundColor: 'var(--bg-card, #ffffff)',
            border: '1px solid var(--border-light, #e2e8f0)',
            borderRadius: '10px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600, marginBottom: '0.65rem' }}>
            <AlertCircle size={16} />
            <span>Active Hatchery RBAC Keys</span>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
            {(accessInfo?.hatcheryPermissions || []).map((perm) => (
              <span
                key={perm}
                style={{
                  fontSize: '0.75rem',
                  padding: '0.2rem 0.55rem',
                  borderRadius: '999px',
                  backgroundColor: 'var(--bg-subtle, #f1f5f9)',
                  border: '1px solid var(--border-light, #e2e8f0)',
                  fontFamily: 'monospace',
                }}
              >
                {perm}
              </span>
            ))}
          </div>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.85rem' }}>
        {[
          { to: '/hatchery/config', title: 'Hatchery Configuration', desc: 'Branch-level unit defaults & capacities', icon: Settings },
          { to: '/hatchery/machines', title: 'Machine Master', desc: 'Setter & Hatcher machines & capacities', icon: Cpu },
          { to: '/hatchery/incubation-settings', title: 'Incubation Settings', desc: 'Temp, humidity, turning & milestone days', icon: Thermometer },
          { to: '/hatchery/test-inventory', title: 'Temp. Inventory Masters', desc: 'Vaccines, fumigants, boxes & godowns', icon: Boxes },
          { to: '/hatchery/egg-inward', title: 'Egg Inward', desc: 'Receive & reconcile breeder or supplier egg lots', icon: PackageCheck },
          { to: '/hatchery/egg-grading', title: 'Egg Grading', desc: 'Grade accepted eggs into settable & reject lots', icon: Filter },
          { to: '/hatchery/fumigation', title: 'Fumigation', desc: 'Log sanitization & chemical applications', icon: Wind },
          { to: '/hatchery/batches', title: 'Incubation Batches', desc: 'Central lifecycle batches & reconciliation', icon: Layers },
          { to: '/hatchery/candling', title: 'Candling Audit', desc: 'Fertility % & candling loss verification', icon: Eye },
          { to: '/hatchery/hatcher-transfer', title: 'Hatcher Transfer', desc: 'Setter to Hatcher transfer & traceability', icon: ArrowRightLeft },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <Link
              key={card.to}
              to={card.to}
              className="card"
              style={{
                padding: '1rem',
                textDecoration: 'none',
                color: 'inherit',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.4rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 700, color: 'var(--color-primary, #2563eb)' }}>
                <Icon size={17} />
                <span>{card.title}</span>
              </div>
              <div style={{ fontSize: '0.82rem', color: 'var(--text-muted, #64748b)' }}>{card.desc}</div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
