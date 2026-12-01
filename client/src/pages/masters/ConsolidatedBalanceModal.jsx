import React, { useState, useEffect } from 'react';
import Modal from '../../components/common/Modal.jsx';
import { customersApi } from '../../api/customers.js';
import {
  Building2,
  Users,
  IndianRupee,
  RefreshCw,
  AlertCircle,
  FileText,
  MapPin,
  ExternalLink,
  ChevronRight,
  ShieldAlert,
} from 'lucide-react';

export default function ConsolidatedBalanceModal({
  isOpen,
  onClose,
  companyId,
  mainBuyer,
}) {
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  const fetchBalance = async () => {
    if (!companyId || !mainBuyer?._id) return;
    setLoading(true);
    setError(null);
    try {
      const res = await customersApi.getConsolidatedBalance(companyId, mainBuyer._id);
      setData(res.data || res);
    } catch (err) {
      setError(err.message || 'Failed to load consolidated balance.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && mainBuyer?._id) {
      fetchBalance();
    } else {
      setData(null);
      setError(null);
    }
  }, [isOpen, mainBuyer?._id]);

  if (!isOpen) return null;

  const totals = data?.totals || {
    totalOutstanding: 0,
    totalUnadjustedAdvances: 0,
    netConsolidatedOutstanding: 0,
    totalOpenBills: 0,
    subBuyerCount: 0,
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Consolidated Balance — ${mainBuyer.customerName}`}
      subtitle={`Main Buyer Code: ${mainBuyer.customerCode} | Group Level Receivables & Sub-Buyer Balances`}
      size="xl"
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', padding: '0.5rem 0' }}>
        {/* Header Details */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            backgroundColor: '#f8fafc',
            border: '1px solid #e2e8f0',
            borderRadius: 8,
            padding: '1rem 1.25rem',
            flexWrap: 'wrap',
            gap: '1rem',
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span
                style={{
                  fontFamily: 'monospace',
                  fontWeight: 700,
                  fontSize: '0.85rem',
                  backgroundColor: '#dbeafe',
                  color: '#1e40af',
                  padding: '2px 8px',
                  borderRadius: 4,
                }}
              >
                {mainBuyer.customerCode}
              </span>
              <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, color: '#0f172a' }}>
                {mainBuyer.customerName}
              </h3>
              <span
                style={{
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  backgroundColor: '#e0e7ff',
                  color: '#4338ca',
                  padding: '2px 8px',
                  borderRadius: 9999,
                }}
              >
                Main Buyer
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, fontSize: '0.8rem', color: '#64748b', marginTop: 6 }}>
              {mainBuyer.territory && (
                <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <MapPin size={14} color="#64748b" /> Territory: <strong>{mainBuyer.territory}</strong>
                </span>
              )}
              {mainBuyer.gstin && (
                <span>
                  GSTIN: <strong style={{ fontFamily: 'monospace' }}>{mainBuyer.gstin}</strong>
                </span>
              )}
              {mainBuyer.pan && (
                <span>
                  PAN: <strong style={{ fontFamily: 'monospace' }}>{mainBuyer.pan}</strong>
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={fetchBalance}
            disabled={loading}
            style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.8rem', padding: '0.4rem 0.8rem' }}
          >
            <RefreshCw size={14} className={loading ? 'spin' : ''} />
            <span>Refresh Balances</span>
          </button>
        </div>

        {/* Error Alert */}
        {error && (
          <div
            style={{
              padding: '0.75rem 1rem',
              backgroundColor: '#fef2f2',
              border: '1px solid #fecaca',
              borderRadius: 8,
              color: '#b91c1c',
              fontSize: '0.85rem',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <AlertCircle size={18} />
            <span>{error}</span>
          </div>
        )}

        {/* KPI Cards */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.85rem' }}>
          {/* Net Consolidated Outstanding */}
          <div
            style={{
              backgroundColor: '#eff6ff',
              border: '1px solid #bfdbfe',
              borderRadius: 8,
              padding: '0.85rem 1rem',
            }}
          >
            <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#1e40af', textTransform: 'uppercase' }}>
              Net Consolidated Due
            </div>
            <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#1d4ed8', marginTop: 4 }}>
              ₹{Number(totals.netConsolidatedOutstanding || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
            <div style={{ fontSize: '0.72rem', color: '#60a5fa', marginTop: 2 }}>
              Main Buyer + All Sub-Buyers Net
            </div>
          </div>

          {/* Gross Outstanding */}
          <div
            style={{
              backgroundColor: '#fef2f2',
              border: '1px solid #fecaca',
              borderRadius: 8,
              padding: '0.85rem 1rem',
            }}
          >
            <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#991b1b', textTransform: 'uppercase' }}>
              Total Gross Bills Due
            </div>
            <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#dc2626', marginTop: 4 }}>
              ₹{Number(totals.totalOutstanding || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
            <div style={{ fontSize: '0.72rem', color: '#f87171', marginTop: 2 }}>
              Across {totals.totalOpenBills || 0} open bills
            </div>
          </div>

          {/* Unadjusted Advances */}
          <div
            style={{
              backgroundColor: '#f0fdf4',
              border: '1px solid #bbf7d0',
              borderRadius: 8,
              padding: '0.85rem 1rem',
            }}
          >
            <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#166534', textTransform: 'uppercase' }}>
              Unadjusted Advances
            </div>
            <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#15803d', marginTop: 4 }}>
              ₹{Number(totals.totalUnadjustedAdvances || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
            <div style={{ fontSize: '0.72rem', color: '#4ade80', marginTop: 2 }}>
              Available advance credit
            </div>
          </div>

          {/* Sub-Buyers Count */}
          <div
            style={{
              backgroundColor: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: 8,
              padding: '0.85rem 1rem',
            }}
          >
            <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase' }}>
              Mapped Sub-Buyers
            </div>
            <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#0f172a', marginTop: 4 }}>
              {totals.subBuyerCount || 0}
            </div>
            <div style={{ fontSize: '0.72rem', color: '#94a3b8', marginTop: 2 }}>
              Units, plants & retail counters
            </div>
          </div>
        </div>

        {/* Main Buyer Direct Balance */}
        {data?.mainBuyer && (
          <div
            style={{
              backgroundColor: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: 8,
              padding: '0.85rem 1.15rem',
            }}
          >
            <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#334155', marginBottom: 8 }}>
              Main Buyer Direct Account Balance (Excluding Sub-Buyers):
            </div>
            <div style={{ display: 'flex', gap: '2rem', flexWrap: 'wrap', fontSize: '0.82rem' }}>
              <div>
                <span style={{ color: '#64748b' }}>Direct Open Bills: </span>
                <strong style={{ color: '#0f172a' }}>{data.mainBuyer.openBillsCount || 0}</strong>
              </div>
              <div>
                <span style={{ color: '#64748b' }}>Direct Outstanding: </span>
                <strong style={{ color: '#dc2626' }}>
                  ₹{Number(data.mainBuyer.totalOutstanding || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </strong>
              </div>
              <div>
                <span style={{ color: '#64748b' }}>Direct Advances: </span>
                <strong style={{ color: '#15803d' }}>
                  ₹{Number(data.mainBuyer.unadjustedAdvances || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </strong>
              </div>
              <div>
                <span style={{ color: '#64748b' }}>Direct Net Due: </span>
                <strong style={{ color: '#1d4ed8' }}>
                  ₹{Number(data.mainBuyer.netOutstanding || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </strong>
              </div>
            </div>
          </div>
        )}

        {/* Sub-Buyers Breakdown Table */}
        <div
          style={{
            backgroundColor: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: 8,
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              padding: '0.75rem 1rem',
              backgroundColor: '#f8fafc',
              borderBottom: '1px solid #e2e8f0',
              fontWeight: 700,
              fontSize: '0.85rem',
              color: '#334155',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <span>Sub-Buyers Balance Breakdown ({data?.subBuyers?.length || 0})</span>
            <span style={{ fontSize: '0.75rem', fontWeight: 500, color: '#64748b' }}>
              Real-time balance calculated via open bill vouchers
            </span>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table className="erp-table" style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.8rem' }}>
              <thead>
                <tr style={{ backgroundColor: '#f1f5f9', borderBottom: '1px solid #e2e8f0', color: '#475569' }}>
                  <th style={{ padding: '0.65rem 0.85rem', fontWeight: 700 }}>Sub-Buyer Code</th>
                  <th style={{ padding: '0.65rem 0.85rem', fontWeight: 700 }}>Sub-Buyer Name</th>
                  <th style={{ padding: '0.65rem 0.85rem', fontWeight: 700 }}>Classification</th>
                  <th style={{ padding: '0.65rem 0.85rem', fontWeight: 700 }}>Territory / Station</th>
                  <th style={{ padding: '0.65rem 0.85rem', fontWeight: 700, textAlign: 'center' }}>Open Bills</th>
                  <th style={{ padding: '0.65rem 0.85rem', fontWeight: 700, textAlign: 'right' }}>Gross Due (₹)</th>
                  <th style={{ padding: '0.65rem 0.85rem', fontWeight: 700, textAlign: 'right' }}>Advance (₹)</th>
                  <th style={{ padding: '0.65rem 0.85rem', fontWeight: 700, textAlign: 'right' }}>Net Due (₹)</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={8} style={{ textAlign: 'center', padding: '2rem 1rem', color: '#64748b' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                        <div className="spinner" style={{ width: 22, height: 22 }} />
                        <span>Aggregating sub-buyer accounts and ledger balances...</span>
                      </div>
                    </td>
                  </tr>
                ) : !data?.subBuyers || data.subBuyers.length === 0 ? (
                  <tr>
                    <td colSpan={8} style={{ textAlign: 'center', padding: '2rem 1rem', color: '#64748b' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                        <Users size={28} color="#cbd5e1" />
                        <div style={{ fontWeight: 600, color: '#334155' }}>No Sub-Buyers Mapped Yet</div>
                        <div style={{ fontSize: '0.75rem' }}>
                          Edit customer accounts and map their &apos;Parent / Main Buyer&apos; to this buyer to group them.
                        </div>
                      </div>
                    </td>
                  </tr>
                ) : (
                  data.subBuyers.map((sb) => (
                    <tr key={sb._id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: '0.65rem 0.85rem' }}>
                        <span
                          style={{
                            fontFamily: 'monospace',
                            fontWeight: 700,
                            backgroundColor: '#f1f5f9',
                            color: '#1e293b',
                            padding: '2px 6px',
                            borderRadius: 4,
                            fontSize: '0.75rem',
                          }}
                        >
                          {sb.customerCode}
                        </span>
                      </td>
                      <td style={{ padding: '0.65rem 0.85rem', fontWeight: 600, color: '#0f172a' }}>
                        {sb.customerName}
                      </td>
                      <td style={{ padding: '0.65rem 0.85rem' }}>
                        <span
                          style={{
                            fontSize: '0.72rem',
                            fontWeight: 600,
                            backgroundColor: '#fef3c7',
                            color: '#92400e',
                            padding: '2px 6px',
                            borderRadius: 4,
                          }}
                        >
                          {sb.subBuyerType || 'Sub-Buyer'}
                        </span>
                      </td>
                      <td style={{ padding: '0.65rem 0.85rem', color: '#64748b' }}>
                        {sb.territory || '-'}
                      </td>
                      <td style={{ padding: '0.65rem 0.85rem', textAlign: 'center', fontWeight: 600 }}>
                        {sb.openBillsCount || 0}
                      </td>
                      <td style={{ padding: '0.65rem 0.85rem', textAlign: 'right', fontWeight: 600, color: '#dc2626' }}>
                        ₹{Number(sb.totalOutstanding || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                      <td style={{ padding: '0.65rem 0.85rem', textAlign: 'right', fontWeight: 600, color: '#15803d' }}>
                        ₹{Number(sb.unadjustedAdvances || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                      <td style={{ padding: '0.65rem 0.85rem', textAlign: 'right', fontWeight: 700, color: '#1d4ed8' }}>
                        ₹{Number(sb.netOutstanding || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Modal Footer */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: '0.5rem' }}>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </Modal>
  );
}
