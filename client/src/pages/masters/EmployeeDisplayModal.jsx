import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import Modal from '../../components/common/Modal.jsx';
import { billAllocationLabel } from '../../utils/billAllocation.js';
import { safeImageSrc } from '../../utils/urlSanitizer.js';
import {
  Briefcase,
  Phone,
  MapPin,
  CreditCard,
  Landmark,
  ShieldCheck,
  Users,
  Eye,
  EyeOff,
  ExternalLink,
  Shield,
  FileText,
} from 'lucide-react';

function maskTail(val, visible = 4) {
  if (!val) return '—';
  const s = String(val);
  if (s.length <= visible) return s;
  return `••••••••${s.slice(-visible)}`;
}

function Row({ label, value, mono = false }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.75rem', fontSize: '0.83rem' }}>
      <span style={{ color: '#64748b' }}>{label}:</span>
      <span style={{ fontWeight: 500, color: '#0f172a', textAlign: 'right', fontFamily: mono ? 'monospace' : 'inherit' }}>
        {value !== null && value !== undefined && value !== '' ? value : '—'}
      </span>
    </div>
  );
}

export default function EmployeeDisplayModal({ isOpen, onClose, employee }) {
  const [unmaskSensitive, setUnmaskSensitive] = useState(false);

  if (!employee) return null;

  const formatDate = (val) => {
    if (!val) return '—';
    try {
      return new Date(val).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    } catch {
      return String(val);
    }
  };

  const nominee = employee.nomineeDetails || {};
  const family = employee.familyDetails || {};

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Employee Profile: ${employee.fullName} (${employee.employeeCode})`}
      maxWidth="920px"
      style={{ display: 'flex', flexDirection: 'column', maxHeight: 'min(90vh, calc(100vh - 2rem))' }}
    >
      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '1.25rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
        {/* Header Card */}
        <div
          style={{
            backgroundColor: '#f8fafc',
            border: '1px solid #e2e8f0',
            borderRadius: 8,
            padding: '1rem 1.2rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.9rem',
          }}
        >
          <div style={{ display: 'flex', gap: '0.9rem', alignItems: 'center' }}>
            <div
              style={{
                width: 48,
                height: 48,
                borderRadius: '50%',
                backgroundColor: '#eff6ff',
                color: '#2563eb',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 700,
                fontSize: '1.05rem',
                overflow: 'hidden',
                flexShrink: 0,
              }}
            >
              {safeImageSrc(employee.photoUrl) ? (
                <img src={safeImageSrc(employee.photoUrl)} alt={employee.fullName} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              ) : (
                String(employee.fullName || 'EM').slice(0, 2).toUpperCase()
              )}
            </div>
            <div>
              <div style={{ fontSize: '1.1rem', fontWeight: 700, color: '#0f172a' }}>{employee.fullName}</div>
              <div style={{ display: 'flex', gap: '0.75rem', fontSize: '0.78rem', color: '#64748b', flexWrap: 'wrap', marginTop: '0.2rem' }}>
                <span>ID: <strong style={{ fontFamily: 'monospace' }}>{employee.employeeCode}</strong></span>
                <span>A/C Code: <strong style={{ fontFamily: 'monospace' }}>{employee.accountingCode || '—'}</strong></span>
                <span>Status: <strong>{employee.employmentStatus || 'Active'}</strong></span>
                <span>Tenure: <strong>{employee.yearsWorked ?? 0} yrs</strong></span>
              </div>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-secondary"
            style={{ fontSize: '0.76rem', padding: '0.32rem 0.65rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
            onClick={() => setUnmaskSensitive((v) => !v)}
          >
            {unmaskSensitive ? <><EyeOff size={13} /> Mask Sensitive IDs</> : <><Eye size={13} /> Reveal Sensitive IDs</>}
          </button>
        </div>

        {/* Grid Sections */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))', gap: '1rem' }}>
          {/* Basic & Employment */}
          <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
            <h4 style={{ margin: '0 0 0.35rem', fontSize: '0.88rem', display: 'flex', alignItems: 'center', gap: '0.4rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.4rem' }}>
              <Briefcase size={15} color="#2563eb" /> Basic & Employment Details
            </h4>
            <Row label="Account Type" value={employee.accountType || 'Employee'} />
            <Row label="Employee Sub Type" value={employee.employeeSubType || 'Employee'} />
            <Row label="Father's / Spouse Name" value={employee.fatherOrSpouseName} />
            <Row label="Date of Birth" value={formatDate(employee.dateOfBirth)} />
            <Row label="Designation" value={employee.designation} />
            <Row label="Department" value={employee.department} />
            <Row label="Work Location" value={employee.workLocation} />
            <Row label="Date of Joining" value={formatDate(employee.joiningDate)} />
            <Row label="Date of Appointment" value={formatDate(employee.dateOfAppointment)} />
            <Row label="Date of Leaving" value={formatDate(employee.dateOfLeaving)} />
            <Row label="Date of Transfer" value={formatDate(employee.dateOfTransfer)} />
            <Row label="Date of Re-joining" value={formatDate(employee.dateOfRejoining)} />
            <Row label="Years Worked" value={`${employee.yearsWorked ?? 0} yrs`} />
          </div>

          {/* Identification */}
          <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
            <h4 style={{ margin: '0 0 0.35rem', fontSize: '0.88rem', display: 'flex', alignItems: 'center', gap: '0.4rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.4rem' }}>
              <ShieldCheck size={15} color="#2563eb" /> Identification
            </h4>
            <Row label="PAN" value={unmaskSensitive ? employee.pan : employee.maskedPan || maskTail(employee.pan, 2)} mono />
            <Row label="Aadhaar Number" value={unmaskSensitive ? employee.aadhaarNumber : employee.maskedAadhaar || maskTail(employee.aadhaarNumber)} mono />
            <Row label="UAN" value={unmaskSensitive ? employee.uan : employee.maskedUan || maskTail(employee.uan)} mono />
            <Row label="PF Number" value={unmaskSensitive ? employee.pfNumber : employee.maskedPfNumber || maskTail(employee.pfNumber)} mono />
            <Row label="ESIC Number" value={unmaskSensitive ? employee.esicNumber : employee.maskedEsicNumber || maskTail(employee.esicNumber)} mono />
            <Row label="DIN Number" value={employee.dinNumber} mono />
          </div>

          {/* Address & Contact */}
          <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
            <h4 style={{ margin: '0 0 0.35rem', fontSize: '0.88rem', display: 'flex', alignItems: 'center', gap: '0.4rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.4rem' }}>
              <MapPin size={15} color="#2563eb" /> Address & Contact
            </h4>
            <Row label="Permanent Address" value={employee.permanentAddress || employee.address} />
            <Row label="Communication Address" value={employee.communicationAddress || employee.address} />
            <Row label="Country" value={employee.country || 'India'} />
            <Row label="State" value={typeof employee.state === 'object' ? employee.state?.name : employee.state} />
            <Row label="District" value={employee.district || employee.city} />
            <Row label="PIN Code" value={employee.pincode} mono />
            <Row label="Mobile Number" value={employee.mobile} />
            <Row label="Official Email" value={employee.officialEmail} />
            <Row label="Personal Email" value={employee.personalEmail} />
          </div>

          {/* Personal & Family */}
          <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
            <h4 style={{ margin: '0 0 0.35rem', fontSize: '0.88rem', display: 'flex', alignItems: 'center', gap: '0.4rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.4rem' }}>
              <Users size={15} color="#2563eb" /> Personal & Family Details
            </h4>
            <Row label="Marital Status" value={employee.maritalStatus} />
            {employee.maritalStatus === 'Married' && (
              <Row label="Marriage Anniversary" value={formatDate(employee.marriageAnniversary)} />
            )}
            <Row label="Child 1 Name" value={family.child1Name} />
            <Row label="Child 2 Name" value={family.child2Name} />
            <Row label="Mother's Name" value={family.motherName} />
            <Row label="Father's Name" value={family.fatherName} />
            <Row label="Family Contact" value={family.familyContactNumber} />
          </div>

          {/* Bank Details */}
          <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
            <h4 style={{ margin: '0 0 0.35rem', fontSize: '0.88rem', display: 'flex', alignItems: 'center', gap: '0.4rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.4rem' }}>
              <Landmark size={15} color="#2563eb" /> Bank Details
            </h4>
            <Row label="Account Name" value={employee.bankAccountName} />
            <Row label="Account Number" value={unmaskSensitive ? employee.bankAccountNumber : employee.maskedBankAccountNumber || maskTail(employee.bankAccountNumber)} mono />
            <Row label="IFSC Code" value={employee.bankIfscCode} mono />
            <Row label="Bank Name" value={employee.bankName} />
            <Row label="Branch" value={employee.bankBranch} />
          </div>

          {/* Nominee Details */}
          <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
            <h4 style={{ margin: '0 0 0.35rem', fontSize: '0.88rem', display: 'flex', alignItems: 'center', gap: '0.4rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.4rem' }}>
              <Phone size={15} color="#2563eb" /> Nominee Details
            </h4>
            <Row label="Nominee Name" value={nominee.name} />
            <Row label="Relationship" value={nominee.relationship} />
            <Row label="Nominee Phone Number" value={nominee.mobile} mono />
            <Row label="Nominee Aadhaar" value={unmaskSensitive ? nominee.aadhaarNumber : employee.maskedNomineeAadhaar || maskTail(nominee.aadhaarNumber)} mono />
            <Row label="Nominee Bank A/C Name" value={nominee.bankAccountName} />
            <Row label="Nominee Bank A/C No." value={unmaskSensitive ? nominee.bankAccountNumber : employee.maskedNomineeBankAccountNumber || maskTail(nominee.bankAccountNumber)} mono />
            <Row label="Nominee IFSC" value={nominee.bankIfscCode} mono />
            <Row label="Nominee Branch" value={nominee.bankBranch} />
          </div>
        </div>

        {/* Insurance & Accounting Config */}
        <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.45rem', marginBottom: '0.7rem' }}>
            <h4 style={{ margin: 0, fontSize: '0.88rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <FileText size={15} color="#2563eb" /> Insurance & Accounting Configuration
            </h4>
            <Link
              to={`/master-management/employee-financial-profile?employeeId=${employee._id}`}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.75rem', fontWeight: 600, color: '#2563eb', textDecoration: 'none' }}
            >
              <CreditCard size={13} /> Financial Profile <ExternalLink size={11} />
            </Link>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.6rem 1.25rem' }}>
            <Row label="Personal Accidental Policy" value={employee.personalAccidentalPolicy} />
            <Row label="Family Medical Policy" value={employee.familyMedicalInsurancePolicy} />
            <Row label="TDS Applicable" value={employee.tdsApplicable ? 'Yes' : 'No'} />
            <Row label="TDS Under Section" value={employee.tdsApplicable ? employee.tdsSection : 'N/A'} />
            <Row label="Bill Allocation Method" value={billAllocationLabel(employee.billAllocationMethod)} />
            <Row label="Salary Payable Ledger" value={employee.salaryPayableLedgerId?.name} />
            <Row label="Cost Centre" value={employee.costCentreId?.name} />
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '0.8rem 1.5rem', borderTop: '1px solid #e2e8f0', backgroundColor: '#fff' }}>
        <button type="button" className="btn btn-secondary" onClick={onClose}>Close</button>
      </div>
    </Modal>
  );
}
