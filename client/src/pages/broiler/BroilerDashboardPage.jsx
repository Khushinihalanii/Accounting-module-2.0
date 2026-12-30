import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Users, Layers, Home, UserCheck, FileText, ArrowRight } from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import broilerApi from '../../api/broiler.js';

export default function BroilerDashboardPage() {
  const { selectedCompany } = useCompany();
  const companyId = selectedCompany?._id;
  const [counts, setCounts] = useState({ members: 0, shgs: 0, sheds: 0, supervisors: 0, agreements: 0, pendingAgreements: 0 });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!companyId) return;
    let active = true;
    setLoading(true);
    setError('');
    Promise.all([
      broilerApi.listMembers(companyId),
      broilerApi.listShgs(companyId),
      broilerApi.listMemberSheds(companyId),
      broilerApi.listSupervisorMappings(companyId),
      broilerApi.listAgreements(companyId),
    ])
      .then(([m, s, sh, sup, ag]) => {
        if (!active) return;
        const agItems = ag?.items || [];
        setCounts({
          members: m?.total || 0,
          shgs: s?.total || 0,
          sheds: sh?.total || 0,
          supervisors: sup?.total || 0,
          agreements: agItems.length,
          pendingAgreements: agItems.filter((a) => a.approvalStatus === 'Pending').length,
        });
      })
      .catch((err) => {
        if (active) setError(err?.message || 'Unable to load Commercial Broiler summary.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [companyId]);

  const cards = [
    { label: 'Members / Didi', value: counts.members, to: '/commercial-broiler/masters/members', icon: Users, color: '#2563eb' },
    { label: 'SHGs', value: counts.shgs, to: '/commercial-broiler/masters/shg', icon: Layers, color: '#0d9488' },
    { label: 'Member Sheds', value: counts.sheds, to: '/commercial-broiler/masters/sheds', icon: Home, color: '#7c3aed' },
    { label: 'Supervisor Mappings', value: counts.supervisors, to: '/commercial-broiler/masters/supervisor-mapping', icon: UserCheck, color: '#ea580c' },
    { label: 'Agreements', value: counts.agreements, to: '/commercial-broiler/masters/agreements', icon: FileText, color: '#16a34a', note: counts.pendingAgreements ? `${counts.pendingAgreements} pending approval` : '' },
  ];

  return (
    <div style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: '18px' }}>
      <div>
        <h2 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 700, color: '#0f172a' }}>Commercial Broiler Dashboard</h2>
        <p style={{ margin: '3px 0 0', fontSize: '0.84rem', color: '#64748b' }}>
          Live master counts for the active company. Operational KPIs (DOC Receipt, FCR, Lifting &amp; GC/RC) will appear automatically as Phases 2–5 go live.
        </p>
      </div>

      {error && (
        <div style={{ padding: '10px 12px', borderRadius: '8px', background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', fontSize: '0.82rem' }}>{error}</div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '14px' }}>
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <Link
              key={c.label}
              to={c.to}
              style={{
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: '10px',
                padding: '16px',
                textDecoration: 'none',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>{c.label}</span>
                <Icon size={18} color={c.color} />
              </div>
              <div style={{ fontSize: '1.75rem', fontWeight: 700, color: '#0f172a' }}>{loading ? '…' : c.value}</div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.76rem', color: c.color, fontWeight: 600 }}>
                <span>{c.note || 'Open master'}</span>
                <ArrowRight size={13} />
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
