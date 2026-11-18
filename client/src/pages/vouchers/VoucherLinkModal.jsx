import React, { useState, useEffect } from 'react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { getUnlinkedCandidates, manualLinkVouchers } from '../../api/voucherLinks.js';
import Modal from '../../components/common/Modal.jsx';
import {
  Link2,
  AlertCircle,
  CheckCircle2,
  ArrowRight,
  Scale,
  Boxes,
  Layers,
  Sparkles,
} from 'lucide-react';

export default function VoucherLinkModal({
  isOpen,
  onClose,
  initialAccountingVoucherId = null,
  initialInventoryVoucherId = null,
  onSuccess,
}) {
  const { selectedCompany } = useCompany();

  const [loading, setLoading] = useState(false);
  const [fetching, setFetching] = useState(true);
  const [error, setError] = useState(null);

  // Unlinked candidate lists
  const [accountingCandidates, setAccountingCandidates] = useState([]);
  const [inventoryCandidates, setInventoryCandidates] = useState([]);

  // Selected for linking
  const [selectedAccountingId, setSelectedAccountingId] = useState(initialAccountingVoucherId || '');
  const [selectedInventoryId, setSelectedInventoryId] = useState(initialInventoryVoucherId || '');

  // Load unlinked candidates
  useEffect(() => {
    if (!isOpen || !selectedCompany?._id) return;

    let isMounted = true;
    async function loadCandidates() {
      try {
        setFetching(true);
        setError(null);

        const params = {};
        if (selectedAccountingId) params.accountingVoucherId = selectedAccountingId;
        if (selectedInventoryId) params.inventoryVoucherId = selectedInventoryId;

        const res = await getUnlinkedCandidates(selectedCompany._id, params);
        if (!isMounted) return;

        if (res.success && res.data) {
          setAccountingCandidates(res.data.accountingCandidates || []);
          setInventoryCandidates(res.data.inventoryCandidates || []);

          if (!selectedAccountingId && res.data.accountingCandidates?.length > 0) {
            setSelectedAccountingId(res.data.accountingCandidates[0]._id);
          }
          if (!selectedInventoryId && res.data.inventoryCandidates?.length > 0) {
            setSelectedInventoryId(res.data.inventoryCandidates[0]._id);
          }
        } else {
          setError(res.message || 'Failed to fetch candidate vouchers');
        }
      } catch (err) {
        console.error('Error fetching link candidates:', err);
        if (isMounted) setError(err.message || 'Error loading unlinked vouchers');
      } finally {
        if (isMounted) setFetching(false);
      }
    }

    loadCandidates();
    return () => {
      isMounted = false;
    };
  }, [isOpen, selectedCompany]);

  const selectedAccountingVoucher = accountingCandidates.find(
    (v) => v._id === selectedAccountingId
  );
  const selectedInventoryVoucher = inventoryCandidates.find(
    (v) => v._id === selectedInventoryId
  );

  const handleLink = async () => {
    if (!selectedAccountingId || !selectedInventoryId) {
      alert('Please select both an Accounting Voucher and an Inventory Voucher to link');
      return;
    }

    try {
      setLoading(true);
      setError(null);

      const res = await manualLinkVouchers(selectedCompany._id, {
        accountingVoucherId: selectedAccountingId,
        inventoryVoucherId: selectedInventoryId,
      });

      if (res.success) {
        alert('Vouchers manually linked successfully!');
        if (onSuccess) onSuccess(res.data);
      } else {
        setError(res.message || 'Failed to link vouchers');
      }
    } catch (err) {
      console.error('Error in manual linking:', err);
      setError(err.message || 'Error linking vouchers');
    } finally {
      setLoading(false);
    }
  };

  const amountDiff =
    selectedAccountingVoucher && selectedInventoryVoucher
      ? Math.abs(
          (selectedAccountingVoucher.totalAmount || 0) -
            (selectedInventoryVoucher.grandTotal || 0)
        )
      : 0;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
          <Link2 size={20} style={{ color: '#0ea5e9' }} />
          <span>Manual Voucher Linking & Reconciliation</span>
        </div>
      }
      maxWidth="880px"
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', padding: '0.5rem 0' }}>
        {error && (
          <div
            style={{
              padding: '0.75rem 1rem',
              background: '#fef2f2',
              color: '#b91c1c',
              border: '1px solid #fecaca',
              borderRadius: '6px',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              fontSize: '0.82rem',
            }}
          >
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}

        <div style={{ fontSize: '0.83rem', color: '#64748b', lineHeight: 1.5 }}>
          Select an unlinked <strong>Accounting Voucher</strong> (Sales or Purchase) and its corresponding{' '}
          <strong>Inventory Voucher</strong> (Stock Issue or Stock Receipt). Both vouchers will be linked
          together for complete financial and stock audit reconciliation without creating duplicate entries.
        </div>

        {/* Two-column Selection */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.25rem' }}>
          {/* Column 1: Accounting Voucher */}
          <div
            style={{
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: '8px',
              padding: '1rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.75rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', color: '#1e293b', fontWeight: 600, fontSize: '0.85rem' }}>
              <Scale size={16} style={{ color: '#4f46e5' }} />
              <span>1. Select Accounting Voucher</span>
            </div>

            {accountingCandidates.length === 0 ? (
              <div style={{ padding: '1rem', textAlign: 'center', color: '#94a3b8', fontSize: '0.8rem' }}>
                No unlinked Sales or Purchase accounting vouchers found.
              </div>
            ) : (
              <select
                className="form-control"
                value={selectedAccountingId}
                onChange={(e) => setSelectedAccountingId(e.target.value)}
                style={{ fontSize: '0.82rem' }}
                disabled={loading}
              >
                {accountingCandidates.map((av) => (
                  <option key={av._id} value={av._id}>
                    {av.voucherNumber} ({av.voucherType?.name || 'Voucher'}) — ₹{(av.totalAmount || 0).toLocaleString('en-IN')}
                  </option>
                ))}
              </select>
            )}

            {selectedAccountingVoucher && (
              <div style={{ background: '#fff', border: '1px solid #cbd5e1', borderRadius: '6px', padding: '0.75rem', fontSize: '0.78rem', display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#64748b' }}>Voucher #:</span>
                  <span style={{ fontWeight: 600, color: '#1e293b' }}>{selectedAccountingVoucher.voucherNumber}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#64748b' }}>Type:</span>
                  <span style={{ fontWeight: 600 }}>{selectedAccountingVoucher.voucherType?.name || 'Sales/Purchase'}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#64748b' }}>Date:</span>
                  <span>{new Date(selectedAccountingVoucher.date).toLocaleDateString('en-IN')}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid #f1f5f9', paddingTop: '0.25rem' }}>
                  <span style={{ color: '#64748b' }}>Total Value:</span>
                  <span style={{ fontWeight: 700, color: '#4f46e5' }}>
                    ₹{(selectedAccountingVoucher.totalAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Column 2: Inventory Voucher */}
          <div
            style={{
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: '8px',
              padding: '1rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.75rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', color: '#1e293b', fontWeight: 600, fontSize: '0.85rem' }}>
              <Boxes size={16} style={{ color: '#0ea5e9' }} />
              <span>2. Select Inventory Voucher</span>
            </div>

            {inventoryCandidates.length === 0 ? (
              <div style={{ padding: '1rem', textAlign: 'center', color: '#94a3b8', fontSize: '0.8rem' }}>
                No unlinked Stock Receipt or Stock Issue vouchers found.
              </div>
            ) : (
              <select
                className="form-control"
                value={selectedInventoryId}
                onChange={(e) => setSelectedInventoryId(e.target.value)}
                style={{ fontSize: '0.82rem' }}
                disabled={loading}
              >
                {inventoryCandidates.map((iv) => (
                  <option key={iv._id} value={iv._id}>
                    {iv.voucherNumber} ({iv.voucherType}) — ₹{(iv.grandTotal || 0).toLocaleString('en-IN')}
                  </option>
                ))}
              </select>
            )}

            {selectedInventoryVoucher && (
              <div style={{ background: '#fff', border: '1px solid #cbd5e1', borderRadius: '6px', padding: '0.75rem', fontSize: '0.78rem', display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#64748b' }}>Voucher #:</span>
                  <span style={{ fontWeight: 600, color: '#1e293b' }}>{selectedInventoryVoucher.voucherNumber}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#64748b' }}>Type:</span>
                  <span style={{ fontWeight: 600 }}>{selectedInventoryVoucher.voucherType}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#64748b' }}>Date:</span>
                  <span>{new Date(selectedInventoryVoucher.date).toLocaleDateString('en-IN')}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#64748b' }}>Items Count:</span>
                  <span style={{ fontWeight: 600 }}>{selectedInventoryVoucher.items?.length || 0}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid #f1f5f9', paddingTop: '0.25rem' }}>
                  <span style={{ color: '#64748b' }}>Grand Total:</span>
                  <span style={{ fontWeight: 700, color: '#0ea5e9' }}>
                    ₹{(selectedInventoryVoucher.grandTotal || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Reconciliation Check Banner */}
        {selectedAccountingVoucher && selectedInventoryVoucher && (
          <div
            style={{
              padding: '0.85rem 1.1rem',
              borderRadius: '8px',
              border: `1px solid ${amountDiff <= 1 ? '#a7f3d0' : '#fde68a'}`,
              background: amountDiff <= 1 ? '#ecfdf5' : '#fffbeb',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: '0.82rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              {amountDiff <= 1 ? (
                <CheckCircle2 size={18} style={{ color: '#047857' }} />
              ) : (
                <AlertCircle size={18} style={{ color: '#b45309' }} />
              )}
              <div>
                <div style={{ fontWeight: 600, color: amountDiff <= 1 ? '#047857' : '#b45309' }}>
                  {amountDiff <= 1
                    ? 'Total Values Match Perfectly'
                    : `Value Difference Detected: ₹${amountDiff.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`}
                </div>
                <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                  Accounting ₹{(selectedAccountingVoucher.totalAmount || 0).toLocaleString('en-IN')} vs Inventory ₹{(selectedInventoryVoucher.grandTotal || 0).toLocaleString('en-IN')}
                </div>
              </div>
            </div>

            <span
              style={{
                fontSize: '0.75rem',
                fontWeight: 600,
                padding: '0.25rem 0.5rem',
                borderRadius: '4px',
                background: '#fff',
                border: '1px solid #cbd5e1',
                color: '#334155',
              }}
            >
              {amountDiff <= 1 ? 'Exact Match' : 'Partial / Variance Match'}
            </span>
          </div>
        )}

        {/* Modal Actions */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'flex-end',
            gap: '0.65rem',
            borderTop: '1px solid #e2e8f0',
            paddingTop: '0.85rem',
            marginTop: '0.5rem',
          }}
        >
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onClose}
            disabled={loading}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleLink}
            disabled={
              loading ||
              !selectedAccountingId ||
              !selectedInventoryId ||
              accountingCandidates.length === 0 ||
              inventoryCandidates.length === 0
            }
            style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}
          >
            <Link2 size={15} />
            <span>{loading ? 'Linking...' : 'Confirm Manual Link'}</span>
          </button>
        </div>
      </div>
    </Modal>
  );
}
