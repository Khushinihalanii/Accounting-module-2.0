import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import Modal from '../../components/common/Modal.jsx';
import {
  CreditCard,
  UserCheck,
  Building,
  DollarSign,
  Landmark,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Eye,
  EyeOff,
  ExternalLink,
  Wallet,
  Calendar,
  Lock,
} from 'lucide-react';

export default function EmployeeFinancialProfileDisplayModal({ isOpen, onClose, profile }) {
  const [unmaskAccount, setUnmaskAccount] = useState(false);

  if (!profile) return null;

  const formatDate = (val) => {
    if (!val) return '—';
    try {
      return new Date(val).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
    } catch {
      return String(val);
    }
  };

  const emp = profile.employeeId || {};

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Financial Profile: ${profile.profileCode} (${emp.fullName || 'Employee'})`}
      maxWidth="860px"
      style={{
        display: 'flex',
        flexDirection: 'column',
        maxHeight: 'min(88vh, calc(100vh - 2rem))',
      }}
    >
      <div
        className="modal-body"
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          padding: '1.25rem 1.5rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '1.25rem',
        }}
      >
        {/* Top Header Card */}
        <div
          style={{
            backgroundColor: '#f8fafc',
            border: '1px solid #e2e8f0',
            borderRadius: 8,
            padding: '1.25rem',
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '1rem',
          }}
        >
          <div style={{ display: 'flex', gap: '1rem', alignItems: 'flex-start' }}>
            <div
              style={{
                width: 48,
                height: 48,
                borderRadius: 8,
                backgroundColor: '#eff6ff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#2563eb',
                flexShrink: 0,
              }}
            >
              <CreditCard size={26} />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <h3 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 700, color: '#1e293b' }}>
                  {emp.fullName || 'Employee'}
                </h3>
                <span
                  style={{
                    backgroundColor: '#e2e8f0',
                    color: '#334155',
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    padding: '2px 8px',
                    borderRadius: 4,
                    fontFamily: 'monospace',
                  }}
                >
                  {profile.profileCode}
                </span>
                {emp.employeeCode && (
                  <span
                    style={{
                      backgroundColor: '#f1f5f9',
                      color: '#475569',
                      fontSize: '0.72rem',
                      fontWeight: 600,
                      padding: '2px 8px',
                      borderRadius: 4,
                      fontFamily: 'monospace',
                    }}
                  >
                    {emp.employeeCode}
                  </span>
                )}
                <span
                  style={{
                    backgroundColor: profile.status === 'Active' ? '#ecfdf5' : '#fef2f2',
                    color: profile.status === 'Active' ? '#059669' : '#dc2626',
                    border: `1px solid ${profile.status === 'Active' ? '#a7f3d0' : '#fecaca'}`,
                    fontSize: '0.72rem',
                    fontWeight: 600,
                    padding: '2px 8px',
                    borderRadius: 12,
                  }}
                >
                  {profile.status}
                </span>
              </div>
              <div style={{ display: 'flex', gap: '1rem', marginTop: '0.35rem', color: '#64748b', fontSize: '0.85rem', flexWrap: 'wrap' }}>
                <span><strong>Department:</strong> {emp.department || '—'}</span>
                <span><strong>Designation:</strong> {emp.designation || 'Staff'}</span>
                {emp.pan && <span><strong>PAN:</strong> {emp.pan}</span>}
              </div>
            </div>
          </div>

          <div style={{ textAlign: 'right' }}>
            <span style={{ fontSize: '0.72rem', color: '#64748b', textTransform: 'uppercase', fontWeight: 600 }}>Net Take-Home Pay</span>
            <div style={{ fontSize: '1.4rem', fontWeight: 800, color: '#059669' }}>
              ₹{Number(profile.netSalary || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
            <span style={{ fontSize: '0.72rem', color: '#64748b' }}>per {profile.salaryType || 'Month'}</span>
          </div>
        </div>

        {/* 2-Column Grid */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '1rem' }}>
          {/* Card 1: Salary Structure & CTC */}
          <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem', backgroundColor: '#fff' }}>
            <h4 style={{ margin: '0 0 0.75rem', fontSize: '0.9rem', color: '#334155', display: 'flex', alignItems: 'center', gap: '0.5rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.5rem' }}>
              <DollarSign size={16} color="#10b981" /> Salary Structure & Deductions
            </h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', fontSize: '0.85rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Annual CTC:</span>
                <span style={{ fontWeight: 600, color: '#1e293b' }}>
                  ₹{Number(profile.ctc || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Basic Salary:</span>
                <span style={{ color: '#1e293b' }}>₹{Number(profile.basicSalary || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>HRA:</span>
                <span style={{ color: '#1e293b' }}>₹{Number(profile.hra || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
              </div>
              {profile.da > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#64748b' }}>Dearness Allowance (DA):</span>
                  <span style={{ color: '#1e293b' }}>₹{Number(profile.da || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                </div>
              )}
              {profile.otherAllowances > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#64748b' }}>Other Allowances:</span>
                  <span style={{ color: '#1e293b' }}>₹{Number(profile.otherAllowances || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px dashed #e2e8f0', paddingTop: '0.35rem' }}>
                <span style={{ color: '#334155', fontWeight: 600 }}>Gross Salary:</span>
                <span style={{ fontWeight: 700, color: '#0f172a' }}>₹{Number(profile.grossSalary || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#dc2626' }}>Total Deductions (PF/PT/TDS):</span>
                <span style={{ fontWeight: 600, color: '#dc2626' }}>- ₹{Number(profile.totalDeductions || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid #cbd5e1', paddingTop: '0.35rem' }}>
                <span style={{ color: '#059669', fontWeight: 700 }}>Net Take-Home Pay:</span>
                <span style={{ fontWeight: 800, color: '#059669', fontSize: '0.95rem' }}>
                  ₹{Number(profile.netSalary || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '0.25rem', fontSize: '0.75rem', color: '#94a3b8' }}>
                <span>Effective Period:</span>
                <span>{formatDate(profile.effectiveFrom)} {profile.effectiveTo ? `to ${formatDate(profile.effectiveTo)}` : '(Active onwards)'}</span>
              </div>
            </div>
          </div>

          {/* Card 2: Bank & Payment Information */}
          <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem', backgroundColor: '#fff' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.5rem', marginBottom: '0.75rem' }}>
              <h4 style={{ margin: 0, fontSize: '0.9rem', color: '#334155', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Landmark size={16} color="#2563eb" /> Bank Details for Salary Credit
              </h4>
              <button
                type="button"
                onClick={() => setUnmaskAccount(!unmaskAccount)}
                title="Toggle sensitive bank account view"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.25rem',
                  fontSize: '0.72rem',
                  padding: '2px 8px',
                  borderRadius: 4,
                  border: '1px solid #cbd5e1',
                  backgroundColor: '#f8fafc',
                  color: '#475569',
                  cursor: 'pointer',
                }}
              >
                {unmaskAccount ? <><EyeOff size={12} /> Mask</> : <><Eye size={12} /> Reveal</>}
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', fontSize: '0.85rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Bank Name:</span>
                <span style={{ fontWeight: 600, color: '#1e293b' }}>{profile.bankName || '—'}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Account Holder:</span>
                <span style={{ color: '#1e293b' }}>{profile.accountHolderName || '—'}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Account Number:</span>
                <span style={{ fontFamily: 'monospace', fontWeight: 600, color: '#1e293b' }}>
                  {unmaskAccount
                    ? profile.accountNumber || '—'
                    : profile.maskedAccountNumber || (profile.accountNumber ? `•••• •••• ${profile.accountNumber.slice(-4)}` : '—')}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>IFSC Code:</span>
                <span style={{ fontFamily: 'monospace', fontWeight: 600, color: '#1e293b' }}>
                  {profile.ifscCode || '—'}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Branch / Location:</span>
                <span style={{ color: '#1e293b' }}>{profile.bankBranch || '—'}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Payment Mode:</span>
                <span
                  style={{
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    padding: '2px 8px',
                    borderRadius: 4,
                    backgroundColor: '#eff6ff',
                    color: '#2563eb',
                  }}
                >
                  {profile.paymentMode || 'Bank Transfer'}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Card 3: Accounting & Ledger Mapping */}
        <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem', backgroundColor: '#fff' }}>
          <h4 style={{ margin: '0 0 0.75rem', fontSize: '0.9rem', color: '#334155', display: 'flex', alignItems: 'center', gap: '0.5rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.5rem' }}>
            <CreditCard size={16} color="#0891b2" /> Accounting Ledgers & Branch Mapping
          </h4>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.75rem', fontSize: '0.85rem' }}>
            <div style={{ backgroundColor: '#f8fafc', padding: '0.75rem', borderRadius: 6 }}>
              <span style={{ color: '#64748b', fontSize: '0.72rem', display: 'block' }}>Salary Payable Ledger:</span>
              <span style={{ fontWeight: 600, color: '#1e293b' }}>
                {profile.salaryPayableLedgerId?.name || (typeof profile.salaryPayableLedgerId === 'string' ? profile.salaryPayableLedgerId : 'Salary Payable (Default)')}
              </span>
            </div>

            <div style={{ backgroundColor: '#f8fafc', padding: '0.75rem', borderRadius: 6 }}>
              <span style={{ color: '#64748b', fontSize: '0.72rem', display: 'block' }}>Staff Advance Ledger:</span>
              <span style={{ fontWeight: 600, color: '#1e293b' }}>
                {profile.staffAdvanceLedgerId?.name || 'Staff Advances (Default)'}
              </span>
            </div>

            <div style={{ backgroundColor: '#f8fafc', padding: '0.75rem', borderRadius: 6 }}>
              <span style={{ color: '#64748b', fontSize: '0.72rem', display: 'block' }}>Staff Loan Ledger:</span>
              <span style={{ color: '#1e293b' }}>
                {profile.staffLoanLedgerId?.name || 'None / Not Applicable'}
              </span>
            </div>

            <div style={{ backgroundColor: '#f8fafc', padding: '0.75rem', borderRadius: 6 }}>
              <span style={{ color: '#64748b', fontSize: '0.72rem', display: 'block' }}>Reimbursement Ledger:</span>
              <span style={{ color: '#1e293b' }}>
                {profile.reimbursementPayableLedgerId?.name || 'None / Corporate Expense'}
              </span>
            </div>

            <div style={{ backgroundColor: '#f8fafc', padding: '0.75rem', borderRadius: 6 }}>
              <span style={{ color: '#64748b', fontSize: '0.72rem', display: 'block' }}>Branch:</span>
              <span style={{ fontWeight: 600, color: '#1e293b' }}>
                {profile.branchId?.name ? `${profile.branchId.name} (${profile.branchId.code})` : 'All Branches / Head Office'}
              </span>
            </div>

            <div style={{ backgroundColor: '#f8fafc', padding: '0.75rem', borderRadius: 6 }}>
              <span style={{ color: '#64748b', fontSize: '0.72rem', display: 'block' }}>Cost Centre:</span>
              <span style={{ fontWeight: 600, color: '#1e293b' }}>
                {profile.costCentreId?.name || 'General Corporate'}
              </span>
            </div>
          </div>
        </div>

        {/* Audit Footer */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: '0.75rem',
            color: '#94a3b8',
            borderTop: '1px solid #f1f5f9',
            paddingTop: '0.75rem',
            flexWrap: 'wrap',
            gap: '0.5rem',
          }}
        >
          <div>
            Created By: <strong>{profile.createdBy?.name || 'System Administrator'}</strong> on {formatDate(profile.createdAt)}
          </div>
          <div>
            Last Updated: {formatDate(profile.updatedAt)}
          </div>
        </div>
      </div>

      <div
        className="modal-footer"
        style={{
          padding: '0.75rem 1.5rem',
          borderTop: '1px solid #e2e8f0',
          display: 'flex',
          justifyContent: 'flex-end',
          backgroundColor: '#fff',
        }}
      >
        <button
          type="button"
          onClick={onClose}
          style={{
            padding: '0.5rem 1.25rem',
            borderRadius: 6,
            border: '1px solid #cbd5e1',
            backgroundColor: '#f8fafc',
            color: '#475569',
            fontSize: '0.85rem',
            fontWeight: 500,
            cursor: 'pointer',
          }}
        >
          Close
        </button>
      </div>
    </Modal>
  );
}
