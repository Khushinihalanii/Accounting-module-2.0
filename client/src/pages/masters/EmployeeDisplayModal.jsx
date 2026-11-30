import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import Modal from '../../components/common/Modal.jsx';
import {
  UserCheck,
  Building,
  Phone,
  Mail,
  MapPin,
  FileText,
  CreditCard,
  Landmark,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Briefcase,
  Users,
  Calendar,
  Lock,
  Eye,
  EyeOff,
  ExternalLink,
  AlertCircle,
} from 'lucide-react';

export default function EmployeeDisplayModal({ isOpen, onClose, employee }) {
  const [unmaskSensitive, setUnmaskSensitive] = useState(false);

  if (!employee) return null;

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

  const getStatusColor = (status) => {
    switch (status) {
      case 'Active':
        return { bg: '#ecfdf5', text: '#059669', border: '#a7f3d0' };
      case 'Probation':
        return { bg: '#eff6ff', text: '#2563eb', border: '#bfdbfe' };
      case 'Suspended':
        return { bg: '#fff7ed', text: '#ea580c', border: '#fed7aa' };
      case 'Resigned':
      case 'Terminated':
        return { bg: '#fef2f2', text: '#dc2626', border: '#fecaca' };
      default:
        return { bg: '#f1f5f9', text: '#475569', border: '#cbd5e1' };
    }
  };

  const statusStyle = getStatusColor(employee.employmentStatus);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Employee Profile: ${employee.fullName} (${employee.employeeCode})`}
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
                width: 52,
                height: 52,
                borderRadius: '50%',
                backgroundColor: '#f5f3ff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#7c3aed',
                fontSize: '1.2rem',
                fontWeight: 700,
                flexShrink: 0,
                border: '2px solid #ddd6fe',
              }}
            >
              {employee.photoUrl ? (
                <img
                  src={employee.photoUrl}
                  alt={employee.fullName}
                  style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover' }}
                />
              ) : (
                employee.fullName.slice(0, 2).toUpperCase()
              )}
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <h3 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 700, color: '#1e293b' }}>
                  {employee.fullName}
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
                  {employee.employeeCode}
                </span>
                <span
                  style={{
                    backgroundColor: statusStyle.bg,
                    color: statusStyle.text,
                    border: `1px solid ${statusStyle.border}`,
                    fontSize: '0.72rem',
                    fontWeight: 600,
                    padding: '2px 8px',
                    borderRadius: 12,
                  }}
                >
                  {employee.employmentStatus}
                </span>
              </div>
              <div style={{ display: 'flex', gap: '1rem', marginTop: '0.35rem', color: '#64748b', fontSize: '0.85rem', flexWrap: 'wrap' }}>
                <span><strong>Designation:</strong> {employee.designation || 'Staff'}</span>
                <span><strong>Department:</strong> {employee.department}</span>
                <span><strong>Joined:</strong> {formatDate(employee.joiningDate)}</span>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '0.35rem' }}>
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
              {employee.employmentType || 'Full-time'}
            </span>
            <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
              Location: <strong>{employee.workLocation || 'Office'}</strong>
            </span>
          </div>
        </div>

        {/* 2-Column Grid */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '1rem' }}>
          {/* Card 1: Employment & Organizational Details */}
          <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem', backgroundColor: '#fff' }}>
            <h4 style={{ margin: '0 0 0.75rem', fontSize: '0.9rem', color: '#334155', display: 'flex', alignItems: 'center', gap: '0.5rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.5rem' }}>
              <Briefcase size={16} color="#2563eb" /> Employment & Organization
            </h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', fontSize: '0.85rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Department:</span>
                <span style={{ fontWeight: 600, color: '#1e293b' }}>{employee.department || '—'}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Designation:</span>
                <span style={{ fontWeight: 600, color: '#1e293b' }}>{employee.designation || '—'}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Operating Branch:</span>
                <span style={{ color: '#1e293b' }}>
                  {employee.branchId?.name ? `${employee.branchId.name} (${employee.branchId.code})` : 'All Branches / Head Office'}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Reporting Manager:</span>
                <span style={{ color: '#1e293b', fontWeight: 500 }}>
                  {employee.reportingManagerId?.fullName
                    ? `${employee.reportingManagerId.fullName} (${employee.reportingManagerId.employeeCode})`
                    : 'None / Direct Executive'}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Work Location:</span>
                <span style={{ color: '#1e293b' }}>{employee.workLocation || 'Office'}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Joining Date:</span>
                <span style={{ color: '#1e293b' }}>{formatDate(employee.joiningDate)}</span>
              </div>
            </div>
          </div>

          {/* Card 2: Contact & Personal Details */}
          <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem', backgroundColor: '#fff' }}>
            <h4 style={{ margin: '0 0 0.75rem', fontSize: '0.9rem', color: '#334155', display: 'flex', alignItems: 'center', gap: '0.5rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.5rem' }}>
              <Phone size={16} color="#059669" /> Contact & Personal Details
            </h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', fontSize: '0.85rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Official Email:</span>
                <span style={{ fontWeight: 600, color: '#1e293b' }}>{employee.officialEmail || '—'}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Mobile Number:</span>
                <span style={{ fontWeight: 600, color: '#1e293b' }}>{employee.mobile || '—'}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Gender:</span>
                <span style={{ color: '#1e293b' }}>{employee.gender || '—'}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Date of Birth:</span>
                <span style={{ color: '#1e293b' }}>{formatDate(employee.dateOfBirth)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Emergency Contact:</span>
                <span style={{ color: '#1e293b' }}>
                  {employee.emergencyContactName ? `${employee.emergencyContactName} (${employee.emergencyContactNumber || 'No phone'})` : '—'}
                </span>
              </div>
            </div>
          </div>

          {/* Card 3: Address & Location */}
          <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem', backgroundColor: '#fff' }}>
            <h4 style={{ margin: '0 0 0.75rem', fontSize: '0.9rem', color: '#334155', display: 'flex', alignItems: 'center', gap: '0.5rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.5rem' }}>
              <MapPin size={16} color="#ea580c" /> Residential Address
            </h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', fontSize: '0.85rem' }}>
              <div>
                <span style={{ color: '#64748b', display: 'block', fontSize: '0.75rem' }}>Street Address:</span>
                <span style={{ color: '#1e293b', fontWeight: 500 }}>{employee.address || '—'}</span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', marginTop: '0.25rem' }}>
                <div>
                  <span style={{ color: '#64748b', fontSize: '0.75rem', display: 'block' }}>City:</span>
                  <span style={{ color: '#1e293b', fontWeight: 500 }}>{employee.city || '—'}</span>
                </div>
                <div>
                  <span style={{ color: '#64748b', fontSize: '0.75rem', display: 'block' }}>PIN Code:</span>
                  <span style={{ color: '#1e293b', fontWeight: 500 }}>{employee.pincode || '—'}</span>
                </div>
              </div>
              <div>
                <span style={{ color: '#64748b', fontSize: '0.75rem', display: 'block' }}>State:</span>
                <span style={{ color: '#1e293b', fontWeight: 500 }}>
                  {typeof employee.state === 'object' ? employee.state?.name || employee.state?.code || '—' : employee.state || '—'}
                </span>
              </div>
            </div>
          </div>

          {/* Card 4: Statutory Compliance & Identifiers (Masked with Toggle) */}
          <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem', backgroundColor: '#fff' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.5rem', marginBottom: '0.75rem' }}>
              <h4 style={{ margin: 0, fontSize: '0.9rem', color: '#334155', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <ShieldCheck size={16} color="#7c3aed" /> Statutory Identifiers
              </h4>
              <button
                type="button"
                onClick={() => setUnmaskSensitive(!unmaskSensitive)}
                title="Toggle sensitive details view"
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
                {unmaskSensitive ? <><EyeOff size={12} /> Mask Values</> : <><Eye size={12} /> Reveal Values</>}
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', fontSize: '0.85rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>PAN:</span>
                <span style={{ fontFamily: 'monospace', fontWeight: 600, color: '#1e293b' }}>
                  {unmaskSensitive ? employee.pan || '—' : employee.maskedPan || (employee.pan ? `${employee.pan.slice(0, 2)}••••••${employee.pan.slice(8)}` : '—')}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>EPF UAN:</span>
                <span style={{ fontFamily: 'monospace', color: '#1e293b' }}>
                  {unmaskSensitive ? employee.uan || '—' : employee.maskedUan || (employee.uan ? `••••••••${employee.uan.slice(-4)}` : '—')}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>PF Account No:</span>
                <span style={{ fontFamily: 'monospace', color: '#1e293b' }}>
                  {unmaskSensitive ? employee.pfNumber || '—' : employee.maskedPfNumber || (employee.pfNumber ? `••••••${employee.pfNumber.slice(-4)}` : '—')}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Card 5: Accounting & Financial Profile Link */}
        <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem', backgroundColor: '#fff' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.5rem', marginBottom: '0.75rem' }}>
            <h4 style={{ margin: 0, fontSize: '0.9rem', color: '#334155', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Landmark size={16} color="#0891b2" /> Accounting Mapping & Financial Profile
            </h4>
            <Link
              to={`/master-management/employee-financial-profile?employeeId=${employee._id}`}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                fontSize: '0.75rem',
                fontWeight: 600,
                color: '#7c3aed',
                textDecoration: 'none',
                backgroundColor: '#f5f3ff',
                padding: '3px 8px',
                borderRadius: 4,
                border: '1px solid #ddd6fe',
              }}
            >
              <CreditCard size={13} /> Open Financial Profile <ExternalLink size={11} />
            </Link>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.75rem', fontSize: '0.85rem' }}>
            <div style={{ backgroundColor: '#f8fafc', padding: '0.75rem', borderRadius: 6 }}>
              <span style={{ color: '#64748b', fontSize: '0.75rem', display: 'block' }}>Salary Payable Ledger:</span>
              <span style={{ fontWeight: 600, color: '#1e293b' }}>
                {employee.salaryPayableLedgerId?.name || (typeof employee.salaryPayableLedgerId === 'string' ? employee.salaryPayableLedgerId : 'Salary Payable (Default)')}
              </span>
            </div>

            <div style={{ backgroundColor: '#f8fafc', padding: '0.75rem', borderRadius: 6 }}>
              <span style={{ color: '#64748b', fontSize: '0.75rem', display: 'block' }}>Cost Centre Mapping:</span>
              <span style={{ fontWeight: 600, color: '#1e293b' }}>
                {employee.costCentreId?.name || 'Corporate General'}
              </span>
            </div>

            <div style={{ backgroundColor: '#f8fafc', padding: '0.75rem', borderRadius: 6 }}>
              <span style={{ color: '#64748b', fontSize: '0.75rem', display: 'block' }}>Financial Profile Status:</span>
              <span
                style={{
                  display: 'inline-block',
                  marginTop: 2,
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  padding: '2px 8px',
                  borderRadius: 4,
                  backgroundColor: employee.financialProfileStatus === 'Configured' ? '#ecfdf5' : '#fff7ed',
                  color: employee.financialProfileStatus === 'Configured' ? '#059669' : '#ea580c',
                }}
              >
                {employee.financialProfileStatus || 'Pending'}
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
            Created By: <strong>{employee.createdBy?.name || 'System Administrator'}</strong> on {formatDate(employee.createdAt)}
          </div>
          <div>
            Last Updated: {formatDate(employee.updatedAt)}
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
