import React, { useState, useEffect, useCallback } from 'react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import {
  getLinkRegister,
  unlinkVouchers,
} from '../../api/voucherLinks.js';
import { listBranches } from '../../api/branches.js';
import VoucherLinkModal from './VoucherLinkModal.jsx';
import { LoadingState } from '../../components/common/Feedback.jsx';
import {
  Link2,
  Unlink,
  Search,
  Filter,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Plus,
  Scale,
  Boxes,
  Eye,
  Calendar,
  Building2,
} from 'lucide-react';

export default function VoucherLinkRegisterPage() {
  const { selectedCompany } = useCompany();
  const { hasPermission, isSuperAdmin } = useAuth();

  const [links, setLinks] = useState([]);
  const [branches, setBranches] = useState([]);
  const [stats, setStats] = useState({
    totalLinks: 0,
    activeLinks: 0,
    partialLinks: 0,
    reversedLinks: 0,
    autoLinks: 0,
    manualLinks: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('ALL');
  const [selectedLinkType, setSelectedLinkType] = useState('ALL');
  const [selectedBranch, setSelectedBranch] = useState('ALL');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // Modals
  const [isLinkModalOpen, setIsLinkModalOpen] = useState(false);
  const [unlinkModalData, setUnlinkModalData] = useState(null);
  const [unlinkReason, setUnlinkReason] = useState('');
  const [actionLoading, setActionLoading] = useState(false);
  const [selectedDetailLink, setSelectedDetailLink] = useState(null);

  const canManageLinks =
    isSuperAdmin || hasPermission('vouchers.manage') || hasPermission('vouchers.create');

  const fetchRegister = useCallback(async () => {
    if (!selectedCompany?._id) return;
    try {
      setLoading(true);
      setError(null);

      const params = {};
      if (selectedStatus !== 'ALL') params.status = selectedStatus;
      if (selectedLinkType !== 'ALL') params.linkType = selectedLinkType;
      if (selectedBranch !== 'ALL') params.branchId = selectedBranch;
      if (searchTerm) params.search = searchTerm;
      if (startDate) params.startDate = startDate;
      if (endDate) params.endDate = endDate;

      const [res, branchRes] = await Promise.all([
        getLinkRegister(selectedCompany._id, params),
        branches.length === 0 ? listBranches(selectedCompany._id) : Promise.resolve(null),
      ]);

      if (res.success) {
        const linkList = Array.isArray(res.data) ? res.data : (res.data?.links || []);
        setLinks(linkList);
        if (res.meta?.stats) {
          setStats(res.meta.stats);
        } else if (res.data?.summary) {
          setStats(res.data.summary);
        }
      } else {
        setError(res.message || 'Failed to fetch link register');
      }

      if (branchRes?.success) {
        setBranches(branchRes.data || []);
      }
    } catch (err) {
      console.error('Error fetching voucher link register:', err);
      setError(err.message || 'Failed to load voucher link register');
    } finally {
      setLoading(false);
    }
  }, [selectedCompany, selectedStatus, selectedLinkType, selectedBranch, searchTerm, startDate, endDate, branches.length]);

  useEffect(() => {
    fetchRegister();
  }, [fetchRegister]);

  const handleConfirmUnlink = async () => {
    if (!unlinkModalData) return;
    try {
      setActionLoading(true);
      const res = await unlinkVouchers(selectedCompany._id, unlinkModalData._id, unlinkReason);
      if (res.success) {
        alert('Vouchers unlinked successfully.');
        setUnlinkModalData(null);
        setUnlinkReason('');
        fetchRegister();
      } else {
        alert(res.message || 'Failed to unlink vouchers');
      }
    } catch (err) {
      alert(err.message || 'Error unlinking vouchers');
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <div style={{ padding: '1.25rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <div
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '8px',
                background: 'linear-gradient(135deg, #0ea5e9 0%, #0284c7 100%)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#fff',
              }}
            >
              <Link2 size={20} />
            </div>
            <div>
              <h1 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 700, color: '#1e293b' }}>
                Voucher Link Register
              </h1>
              <p style={{ margin: 0, fontSize: '0.85rem', color: '#64748b' }}>
                Centralized audit and reconciliation between Accounting and Inventory Vouchers
              </p>
            </div>
          </div>
        </div>

        {canManageLinks && (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setIsLinkModalOpen(true)}
            style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.82rem' }}
          >
            <Plus size={15} />
            <span>Manual Link Vouchers</span>
          </button>
        )}
      </div>

      {/* Metric Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.85rem' }}>
        <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '0.9rem 1.1rem' }}>
          <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>Total Linked Pairs</div>
          <div style={{ fontSize: '1.45rem', fontWeight: 700, color: '#1e293b', marginTop: '0.2rem' }}>{stats.totalLinks || 0}</div>
          <div style={{ fontSize: '0.78rem', color: '#94a3b8', marginTop: '0.15rem' }}>Total linked transactions</div>
        </div>

        <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '0.9rem 1.1rem' }}>
          <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#047857', textTransform: 'uppercase' }}>Active Linked</div>
          <div style={{ fontSize: '1.45rem', fontWeight: 700, color: '#047857', marginTop: '0.2rem' }}>{stats.activeLinks || 0}</div>
          <div style={{ fontSize: '0.78rem', color: '#94a3b8', marginTop: '0.15rem' }}>Fully matched pairs</div>
        </div>

        <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '0.9rem 1.1rem' }}>
          <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#b45309', textTransform: 'uppercase' }}>Partially Linked</div>
          <div style={{ fontSize: '1.45rem', fontWeight: 700, color: '#b45309', marginTop: '0.2rem' }}>{stats.partialLinks || 0}</div>
          <div style={{ fontSize: '0.78rem', color: '#94a3b8', marginTop: '0.15rem' }}>Variance or partial items</div>
        </div>

        <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '0.9rem 1.1rem' }}>
          <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#0284c7', textTransform: 'uppercase' }}>Automatic Links</div>
          <div style={{ fontSize: '1.45rem', fontWeight: 700, color: '#0284c7', marginTop: '0.2rem' }}>{stats.autoLinks || 0}</div>
          <div style={{ fontSize: '0.78rem', color: '#94a3b8', marginTop: '0.15rem' }}>System-generated links</div>
        </div>

        <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '0.9rem 1.1rem' }}>
          <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#6d28d9', textTransform: 'uppercase' }}>Manual Links</div>
          <div style={{ fontSize: '1.45rem', fontWeight: 700, color: '#6d28d9', marginTop: '0.2rem' }}>{stats.manualLinks || 0}</div>
          <div style={{ fontSize: '0.78rem', color: '#94a3b8', marginTop: '0.15rem' }}>User-linked reconciliations</div>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div
        style={{
          background: '#fff',
          border: '1px solid #e2e8f0',
          borderRadius: '10px',
          padding: '0.85rem 1rem',
          display: 'flex',
          gap: '0.75rem',
          flexWrap: 'wrap',
          alignItems: 'center',
        }}
      >
        <div style={{ flex: 1, minWidth: '220px', position: 'relative' }}>
          <Search size={15} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
          <input
            type="text"
            className="form-control"
            placeholder="Search by voucher #, party..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            style={{ paddingLeft: '32px', fontSize: '0.82rem' }}
          />
        </div>

        <select
          className="form-control"
          style={{ width: '150px', fontSize: '0.82rem' }}
          value={selectedStatus}
          onChange={(e) => setSelectedStatus(e.target.value)}
        >
          <option value="ALL">All Status</option>
          <option value="linked">Linked</option>
          <option value="partially_linked">Partially Linked</option>
          <option value="unlinked">Unlinked</option>
          <option value="reversed">Reversed</option>
        </select>

        <select
          className="form-control"
          style={{ width: '140px', fontSize: '0.82rem' }}
          value={selectedLinkType}
          onChange={(e) => setSelectedLinkType(e.target.value)}
        >
          <option value="ALL">All Link Types</option>
          <option value="AUTO">AUTO</option>
          <option value="MANUAL">MANUAL</option>
        </select>

        <select
          className="form-control"
          style={{ width: '160px', fontSize: '0.82rem' }}
          value={selectedBranch}
          onChange={(e) => setSelectedBranch(e.target.value)}
        >
          <option value="ALL">All Branches</option>
          {branches.map((b) => (
            <option key={b._id} value={b._id}>
              {b.name} ({b.code})
            </option>
          ))}
        </select>

        <input
          type="date"
          className="form-control"
          style={{ width: '135px', fontSize: '0.82rem' }}
          value={startDate}
          onChange={(e) => setStartDate(e.target.value)}
          title="From Date"
        />

        <input
          type="date"
          className="form-control"
          style={{ width: '135px', fontSize: '0.82rem' }}
          value={endDate}
          onChange={(e) => setEndDate(e.target.value)}
          title="To Date"
        />

        {(searchTerm || selectedStatus !== 'ALL' || selectedLinkType !== 'ALL' || selectedBranch !== 'ALL' || startDate || endDate) && (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setSearchTerm('');
              setSelectedStatus('ALL');
              setSelectedLinkType('ALL');
              setSelectedBranch('ALL');
              setStartDate('');
              setEndDate('');
            }}
            style={{ fontSize: '0.8rem', padding: '0.45rem 0.65rem' }}
          >
            Clear Filters
          </button>
        )}
      </div>

      {/* Register Table */}
      {loading ? (
        <LoadingState message="Loading voucher link register..." />
      ) : error ? (
        <div style={{ padding: '2rem', textAlign: 'center', color: '#b91c1c', background: '#fef2f2', borderRadius: '8px' }}>
          <div>{error}</div>
        </div>
      ) : links.length === 0 ? (
        <div style={{ padding: '3.5rem 1.5rem', textAlign: 'center', background: '#fff', border: '1px solid #e2e8f0', borderRadius: '10px' }}>
          <Link2 size={42} style={{ color: '#94a3b8', marginBottom: '0.75rem' }} />
          <h3 style={{ margin: 0, fontSize: '1.1rem', color: '#1e293b' }}>No Linked Vouchers Found</h3>
          <p style={{ margin: '0.35rem 0 1.25rem', fontSize: '0.85rem', color: '#64748b' }}>
            When Purchase or Sales vouchers are created with inventory, or when vouchers are manually linked, their link records will appear here.
          </p>
          {canManageLinks && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setIsLinkModalOpen(true)}
              style={{ fontSize: '0.85rem' }}
            >
              <Plus size={16} style={{ marginRight: '0.35rem' }} />
              Manual Link Vouchers
            </button>
          )}
        </div>
      ) : (
        <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '10px', overflow: 'hidden' }}>
          <div style={{ overflowX: 'auto' }}>
            <table className="table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
              <thead>
                <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left', color: '#475569' }}>
                  <th style={{ padding: '0.75rem 0.85rem' }}>Link Type</th>
                  <th style={{ padding: '0.75rem 0.85rem' }}>Accounting Voucher</th>
                  <th style={{ padding: '0.75rem 0.85rem' }}>Inventory Voucher</th>
                  <th style={{ padding: '0.75rem 0.85rem' }}>Branch</th>
                  <th style={{ padding: '0.75rem 0.85rem' }}>Item Reconciliation</th>
                  <th style={{ padding: '0.75rem 0.85rem', textAlign: 'center' }}>Status</th>
                  <th style={{ padding: '0.75rem 0.85rem' }}>Linked At</th>
                  <th style={{ padding: '0.75rem 0.85rem', textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {links.map((link) => {
                  const acc = link.accountingVoucher;
                  const inv = link.inventoryVoucher;

                  const isAuto = link.linkType === 'AUTO';
                  const isLinked = link.status === 'linked';

                  return (
                    <tr
                      key={link._id}
                      style={{ borderBottom: '1px solid #f1f5f9', transition: 'background 0.15s ease' }}
                      onMouseEnter={(e) => (e.currentTarget.style.background = '#f8fafc')}
                      onMouseLeave={(e) => (e.currentTarget.style.background = '#fff')}
                    >
                      {/* Link Type Badge */}
                      <td style={{ padding: '0.75rem 0.85rem' }}>
                        <span
                          style={{
                            background: isAuto ? '#eff6ff' : '#f5f3ff',
                            color: isAuto ? '#1d4ed8' : '#6d28d9',
                            border: `1px solid ${isAuto ? '#bfdbfe' : '#ddd6fe'}`,
                            borderRadius: '4px',
                            padding: '0.2rem 0.5rem',
                            fontSize: '0.73rem',
                            fontWeight: 700,
                          }}
                        >
                          {link.linkType}
                        </span>
                      </td>

                      {/* Accounting Voucher */}
                      <td style={{ padding: '0.75rem 0.85rem' }}>
                        {acc ? (
                          <div>
                            <div style={{ fontWeight: 600, color: '#1e293b' }}>
                              {acc.voucherNumber}
                            </div>
                            <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                              {acc.voucherType?.name || 'Voucher'} • ₹{(acc.totalAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                            </div>
                          </div>
                        ) : (
                          <span style={{ color: '#94a3b8' }}>-</span>
                        )}
                      </td>

                      {/* Inventory Voucher */}
                      <td style={{ padding: '0.75rem 0.85rem' }}>
                        {inv ? (
                          <div>
                            <div style={{ fontWeight: 600, color: '#1e293b' }}>
                              {inv.voucherNumber}
                            </div>
                            <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                              {inv.voucherType} • ₹{(inv.grandTotal || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                            </div>
                          </div>
                        ) : (
                          <span style={{ color: '#94a3b8' }}>-</span>
                        )}
                      </td>

                      {/* Branch */}
                      <td style={{ padding: '0.75rem 0.85rem', color: '#475569' }}>
                        {link.branch?.name || acc?.branch?.name || inv?.branch?.name || '-'}
                      </td>

                      {/* Item Reconciliation */}
                      <td style={{ padding: '0.75rem 0.85rem' }}>
                        {link.itemMatchSummary?.length > 0 ? (
                          <div>
                            <span style={{ fontWeight: 600, color: '#334155' }}>
                              {link.itemMatchSummary.length} Item(s)
                            </span>
                            <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                              {link.itemMatchSummary.every((i) => i.status === 'exact_match') ? (
                                <span style={{ color: '#047857' }}>Exact Match</span>
                              ) : (
                                <span style={{ color: '#b45309' }}>Variance Present</span>
                              )}
                            </div>
                          </div>
                        ) : (
                          <span style={{ color: '#94a3b8', fontSize: '0.75rem' }}>Integrated Voucher</span>
                        )}
                      </td>

                      {/* Status */}
                      <td style={{ padding: '0.75rem 0.85rem', textAlign: 'center' }}>
                        <span
                          style={{
                            background:
                              link.status === 'linked'
                                ? '#ecfdf5'
                                : link.status === 'partially_linked'
                                ? '#fffbeb'
                                : '#f1f5f9',
                            color:
                              link.status === 'linked'
                                ? '#047857'
                                : link.status === 'partially_linked'
                                ? '#b45309'
                                : '#64748b',
                            borderRadius: '4px',
                            padding: '0.2rem 0.5rem',
                            fontSize: '0.73rem',
                            fontWeight: 600,
                            textTransform: 'capitalize',
                          }}
                        >
                          {link.status}
                        </span>
                      </td>

                      {/* Date */}
                      <td style={{ padding: '0.75rem 0.85rem', color: '#64748b', fontSize: '0.78rem' }}>
                        {link.linkedAt ? new Date(link.linkedAt).toLocaleDateString('en-IN') : '-'}
                      </td>

                      {/* Actions */}
                      <td style={{ padding: '0.75rem 0.85rem', textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={() => setSelectedDetailLink(link)}
                            title="View reconciliation details"
                            style={{ padding: '0.3rem 0.45rem' }}
                          >
                            <Eye size={14} />
                          </button>
                          {isLinked && canManageLinks && (
                            <button
                              type="button"
                              className="btn btn-secondary"
                              onClick={() => setUnlinkModalData(link)}
                              title="Unlink pair"
                              style={{ padding: '0.3rem 0.45rem', color: '#dc2626' }}
                            >
                              <Unlink size={14} />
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
        </div>
      )}

      {/* Manual Link Modal */}
      {isLinkModalOpen && (
        <VoucherLinkModal
          isOpen={isLinkModalOpen}
          onClose={() => setIsLinkModalOpen(false)}
          onSuccess={() => {
            setIsLinkModalOpen(false);
            fetchRegister();
          }}
        />
      )}

      {/* Detail Reconciliation Modal */}
      {selectedDetailLink && (
        <div className="modal-overlay" onClick={() => setSelectedDetailLink(null)}>
          <div
            className="modal-content"
            style={{ maxWidth: '650px' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <div className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Link2 size={18} style={{ color: '#0ea5e9' }} />
                <span>Link Reconciliation Details</span>
              </div>
            </div>
            <div style={{ padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem', background: '#f8fafc', padding: '0.85rem', borderRadius: '6px' }}>
                <div>
                  <div style={{ fontSize: '0.75rem', color: '#64748b' }}>Accounting Voucher</div>
                  <div style={{ fontWeight: 600, color: '#1e293b' }}>
                    {selectedDetailLink.accountingVoucher?.voucherNumber}
                  </div>
                  <div style={{ fontSize: '0.78rem', color: '#475569' }}>
                    Total: ₹{(selectedDetailLink.accountingVoucher?.totalAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '0.75rem', color: '#64748b' }}>Inventory Voucher</div>
                  <div style={{ fontWeight: 600, color: '#1e293b' }}>
                    {selectedDetailLink.inventoryVoucher?.voucherNumber}
                  </div>
                  <div style={{ fontSize: '0.78rem', color: '#475569' }}>
                    Total: ₹{(selectedDetailLink.inventoryVoucher?.grandTotal || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </div>
                </div>
              </div>

              {selectedDetailLink.itemMatchSummary?.length > 0 ? (
                <div>
                  <div style={{ fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.35rem' }}>
                    Item-Level Matching
                  </div>
                  <table className="table" style={{ width: '100%', fontSize: '0.78rem', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr style={{ background: '#f1f5f9', textAlign: 'left', color: '#475569' }}>
                        <th style={{ padding: '0.45rem' }}>Stock Item</th>
                        <th style={{ padding: '0.45rem', textAlign: 'right' }}>Accounting Qty</th>
                        <th style={{ padding: '0.45rem', textAlign: 'right' }}>Inventory Qty</th>
                        <th style={{ padding: '0.45rem', textAlign: 'center' }}>Match Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedDetailLink.itemMatchSummary.map((item, i) => (
                        <tr key={i} style={{ borderBottom: '1px solid #f1f5f9' }}>
                          <td style={{ padding: '0.45rem', fontWeight: 600 }}>{item.itemName || 'Stock Item'}</td>
                          <td style={{ padding: '0.45rem', textAlign: 'right' }}>{item.accountingQty ?? 0}</td>
                          <td style={{ padding: '0.45rem', textAlign: 'right' }}>{item.inventoryQty ?? 0}</td>
                          <td style={{ padding: '0.45rem', textAlign: 'center' }}>
                            <span
                              style={{
                                color: item.status === 'exact_match' ? '#047857' : '#b45309',
                                fontWeight: 600,
                              }}
                            >
                              {item.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
                  Auto-integrated voucher pair: All item movements and ledger postings match atomically.
                </div>
              )}
            </div>
            <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', padding: '0.85rem 1rem' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setSelectedDetailLink(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unlink Reason Confirmation Modal */}
      {unlinkModalData && (
        <div className="modal-overlay" onClick={() => setUnlinkModalData(null)}>
          <div
            className="modal-content"
            style={{ maxWidth: '480px' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <div className="modal-title" style={{ color: '#dc2626', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Unlink size={18} />
                <span>Confirm Unlinking Vouchers</span>
              </div>
            </div>
            <div style={{ padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <p style={{ margin: 0, fontSize: '0.85rem', color: '#475569' }}>
                Are you sure you want to decouple Accounting Voucher{' '}
                <strong>{unlinkModalData.accountingVoucher?.voucherNumber}</strong> from Inventory Voucher{' '}
                <strong>{unlinkModalData.inventoryVoucher?.voucherNumber}</strong>?
                Both vouchers will revert to 'unlinked' status.
              </p>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.3rem' }}>
                  Reason for Unlinking *
                </label>
                <textarea
                  className="form-control"
                  rows={3}
                  placeholder="Enter reason for decoupling vouchers..."
                  value={unlinkReason}
                  onChange={(e) => setUnlinkReason(e.target.value)}
                  style={{ width: '100%', fontSize: '0.82rem' }}
                />
              </div>
            </div>
            <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', padding: '0.85rem 1rem' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setUnlinkModalData(null)}
                disabled={actionLoading}
              >
                Close
              </button>
              <button
                type="button"
                className="btn btn-primary"
                style={{ background: '#dc2626', borderColor: '#dc2626' }}
                onClick={handleConfirmUnlink}
                disabled={actionLoading || !unlinkReason.trim()}
              >
                {actionLoading ? 'Unlinking...' : 'Confirm Decouple'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
