import React, { useState, useEffect, useMemo } from 'react';
import Modal from '../../components/common/Modal.jsx';
import SearchableSelect from '../../components/common/SearchableSelect.jsx';
import { employeesApi } from '../../api/employees.js';
import { listLedgers } from '../../api/ledgers.js';
import { listBranches } from '../../api/branches.js';
import { costCentresApi } from '../../api/costCentres.js';
import { GST_STATE_MAP } from '../../utils/gstUtils.js';
import {
  UserCheck,
  Building,
  Phone,
  Mail,
  MapPin,
  FileText,
  CreditCard,
  Landmark,
  AlertCircle,
  CheckCircle2,
  RefreshCw,
  Info,
  Lock,
  ChevronRight,
  ChevronLeft,
  Check,
  Edit3,
  ShieldCheck,
  Calendar,
  Briefcase,
  Users,
  Eye,
  EyeOff,
} from 'lucide-react';

const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MOBILE_REGEX = /^[6-9]\d{9}$/;
const UAN_REGEX = /^\d{12}$/;

const INDIAN_STATE_NAMES = GST_STATE_MAP.map((st) => st.name).sort();

const DEPARTMENTS = [
  'Accounts & Finance',
  'Administration',
  'Customer Support',
  'Human Resources',
  'Information Technology',
  'Logistics & Supply Chain',
  'Management & Executive',
  'Marketing & Communications',
  'Operations',
  'Procurement',
  'Quality Assurance',
  'Sales & Business Development',
  'Warehouse & Inventory',
  'Other',
];

const EMPLOYMENT_TYPES = ['Full-time', 'Part-time', 'Contract', 'Intern'];
const EMPLOYMENT_STATUSES = ['Active', 'Probation', 'Suspended', 'Resigned', 'Terminated'];
const WORK_LOCATIONS = ['Office', 'Remote', 'Hybrid', 'Site / Field'];
const GENDERS = ['Male', 'Female', 'Non-Binary', 'Prefer not to say', 'Other'];

const STEPS = [
  { id: 1, label: 'Basic Info', icon: UserCheck, subtitle: 'Identity & Code' },
  { id: 2, label: 'Employment', icon: Briefcase, subtitle: 'Role & Department' },
  { id: 3, label: 'Address & Contact', icon: MapPin, subtitle: 'Location & Emergency' },
  { id: 4, label: 'Statutory & ID', icon: ShieldCheck, subtitle: 'PAN, UAN & PF' },
  { id: 5, label: 'Financial Config', icon: Landmark, subtitle: 'Ledgers & Profile' },
];

export default function EmployeeFormModal({
  isOpen,
  onClose,
  companyId,
  selectedCompany,
  initialEmployee = null,
  employee = null,
  onSuccess,
}) {
  const activeEmployee = initialEmployee || employee;
  const isEditing = Boolean(activeEmployee?._id);
  const effectiveCompanyId = companyId || selectedCompany?._id;

  // Stepper State
  const [currentStep, setCurrentStep] = useState(1);
  const [stepError, setStepError] = useState(null);

  // Form Data State
  const [formData, setFormData] = useState({
    employeeCode: '',
    fullName: '',
    officialEmail: '',
    mobile: '',
    photoUrl: '',
    gender: '',
    dateOfBirth: '',
    department: 'Accounts & Finance',
    designation: '',
    reportingManagerId: '',
    joiningDate: new Date().toISOString().slice(0, 10),
    employmentType: 'Full-time',
    employmentStatus: 'Active',
    workLocation: 'Office',
    branchId: '',
    address: '',
    city: '',
    state: '',
    pincode: '',
    emergencyContactName: '',
    emergencyContactNumber: '',
    pan: '',
    uan: '',
    pfNumber: '',
    salaryPayableLedgerId: '',
    costCentreId: '',
    financialProfileStatus: 'Pending',
  });

  // Sensitive Field Masking Toggles in UI
  const [showPan, setShowPan] = useState(false);
  const [showUan, setShowUan] = useState(false);
  const [showPf, setShowPf] = useState(false);

  // Dropdown Options
  const [branches, setBranches] = useState([]);
  const [ledgers, setLedgers] = useState([]);
  const [costCentres, setCostCentres] = useState([]);
  const [managers, setManagers] = useState([]);
  const [loadingCode, setLoadingCode] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Fetch Next Code for new employee (unit-wise when branchId is selected)
  const fetchNextCode = async (targetBranchId = formData.branchId) => {
    if (!effectiveCompanyId || isEditing) return;
    setLoadingCode(true);
    try {
      const res = await employeesApi.getNextCode(effectiveCompanyId, targetBranchId || null);
      if (res?.success && res?.data?.nextCode) {
        setFormData((prev) => ({ ...prev, employeeCode: res.data.nextCode }));
      }
    } catch (err) {
      console.warn('Could not auto-fetch employee code:', err);
    } finally {
      setLoadingCode(false);
    }
  };

  // Load Dropdowns
  useEffect(() => {
    if (!isOpen || !effectiveCompanyId) return;

    let mounted = true;

    async function loadOptions() {
      try {
        const [branchRes, ledgerRes, ccRes, mgrRes] = await Promise.allSettled([
          listBranches(effectiveCompanyId),
          listLedgers(effectiveCompanyId),
          costCentresApi.list(effectiveCompanyId),
          employeesApi.getManagers(effectiveCompanyId, activeEmployee?._id),
        ]);

        if (!mounted) return;

        if (branchRes.status === 'fulfilled' && branchRes.value?.success) {
          const bData = branchRes.value.data;
          setBranches(Array.isArray(bData) ? bData : (bData?.branches || []));
        }
        if (ledgerRes.status === 'fulfilled' && ledgerRes.value?.success) {
          setLedgers(ledgerRes.value.data || []);
        }
        if (ccRes.status === 'fulfilled' && ccRes.value?.success) {
          setCostCentres(ccRes.value.data || []);
        }
        if (mgrRes.status === 'fulfilled' && mgrRes.value?.success) {
          setManagers(mgrRes.value.data || []);
        }
      } catch (err) {
        console.error('Error loading employee form options:', err);
      }
    }

    loadOptions();

    // Populate data if editing or reset if adding
    if (activeEmployee) {
      setFormData({
        employeeCode: activeEmployee.employeeCode || '',
        fullName: activeEmployee.fullName || '',
        officialEmail: activeEmployee.officialEmail || '',
        mobile: activeEmployee.mobile || '',
        photoUrl: activeEmployee.photoUrl || '',
        gender: activeEmployee.gender || '',
        dateOfBirth: activeEmployee.dateOfBirth
          ? new Date(activeEmployee.dateOfBirth).toISOString().slice(0, 10)
          : '',
        department: activeEmployee.department || 'Accounts & Finance',
        designation: activeEmployee.designation || '',
        reportingManagerId:
          typeof activeEmployee.reportingManagerId === 'object'
            ? activeEmployee.reportingManagerId?._id || ''
            : activeEmployee.reportingManagerId || '',
        joiningDate: activeEmployee.joiningDate
          ? new Date(activeEmployee.joiningDate).toISOString().slice(0, 10)
          : new Date().toISOString().slice(0, 10),
        employmentType: activeEmployee.employmentType || 'Full-time',
        employmentStatus: activeEmployee.employmentStatus || 'Active',
        workLocation: activeEmployee.workLocation || 'Office',
        branchId:
          typeof activeEmployee.branchId === 'object'
            ? activeEmployee.branchId?._id || ''
            : activeEmployee.branchId || '',
        address: activeEmployee.address || '',
        city: activeEmployee.city || '',
        state: typeof activeEmployee.state === 'object' ? activeEmployee.state?.name || '' : activeEmployee.state || '',
        pincode: activeEmployee.pincode || '',
        emergencyContactName: activeEmployee.emergencyContactName || '',
        emergencyContactNumber: activeEmployee.emergencyContactNumber || '',
        pan: activeEmployee.pan || '',
        uan: activeEmployee.uan || '',
        pfNumber: activeEmployee.pfNumber || '',
        salaryPayableLedgerId:
          typeof activeEmployee.salaryPayableLedgerId === 'object'
            ? activeEmployee.salaryPayableLedgerId?._id || ''
            : activeEmployee.salaryPayableLedgerId || '',
        costCentreId:
          typeof activeEmployee.costCentreId === 'object'
            ? activeEmployee.costCentreId?._id || ''
            : activeEmployee.costCentreId || '',
        financialProfileStatus: activeEmployee.financialProfileStatus || 'Pending',
      });
    } else {
      setFormData({
        employeeCode: '',
        fullName: '',
        officialEmail: '',
        mobile: '',
        photoUrl: '',
        gender: '',
        dateOfBirth: '',
        department: 'Accounts & Finance',
        designation: '',
        reportingManagerId: '',
        joiningDate: new Date().toISOString().slice(0, 10),
        employmentType: 'Full-time',
        employmentStatus: 'Active',
        workLocation: 'Office',
        branchId: '',
        address: '',
        city: '',
        state: '',
        pincode: '',
        emergencyContactName: '',
        emergencyContactNumber: '',
        pan: '',
        uan: '',
        pfNumber: '',
        salaryPayableLedgerId: '',
        costCentreId: '',
        financialProfileStatus: 'Pending',
      });
      fetchNextCode('');
    }

    setCurrentStep(1);
    setStepError(null);

    return () => {
      mounted = false;
    };
  }, [isOpen, effectiveCompanyId, activeEmployee]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (name === 'branchId' && !isEditing) {
      fetchNextCode(value);
    }
    setStepError(null);
    if (name === 'branchId' && !isEditing) {
      fetchNextCode(value || null);
    }
  };

  // Step Validations
  const validateStep = (step) => {
    if (step === 1) {
      if (!formData.fullName.trim()) {
        setStepError('Employee Full Name is required.');
        return false;
      }
      if (formData.officialEmail && !EMAIL_REGEX.test(formData.officialEmail.trim())) {
        setStepError('Please enter a valid official email address.');
        return false;
      }
      if (formData.mobile && !MOBILE_REGEX.test(formData.mobile.trim())) {
        setStepError('Mobile number must be a valid 10-digit Indian phone number starting with 6-9.');
        return false;
      }
    }

    if (step === 2) {
      if (!formData.department.trim()) {
        setStepError('Department is required.');
        return false;
      }
      if (!formData.designation.trim()) {
        setStepError('Designation is required.');
        return false;
      }
      if (!formData.joiningDate) {
        setStepError('Date of Joining is required.');
        return false;
      }
    }

    if (step === 3) {
      if (formData.pincode && formData.pincode.trim().length !== 6) {
        setStepError('PIN Code must be exactly 6 digits.');
        return false;
      }
      if (formData.emergencyContactNumber && !MOBILE_REGEX.test(formData.emergencyContactNumber.trim())) {
        setStepError('Emergency Contact Number must be a valid 10-digit Indian phone number.');
        return false;
      }
    }

    if (step === 4) {
      if (formData.pan && !PAN_REGEX.test(formData.pan.trim().toUpperCase())) {
        setStepError('PAN must be in standard Indian format (e.g. ABCDE1234F).');
        return false;
      }
      if (formData.uan && !UAN_REGEX.test(formData.uan.trim())) {
        setStepError('UAN must be a valid 12-digit numeric identifier.');
        return false;
      }
    }

    setStepError(null);
    return true;
  };

  const handleNext = () => {
    if (validateStep(currentStep)) {
      setCurrentStep((prev) => Math.min(STEPS.length, prev + 1));
    }
  };

  const handleBack = () => {
    setStepError(null);
    setCurrentStep((prev) => Math.max(1, prev - 1));
  };

  // Form Submit
  const handleSubmit = async (e) => {
    if (e) e.preventDefault();
    if (!validateStep(1) || !validateStep(2) || !validateStep(3) || !validateStep(4)) {
      return;
    }

    setSubmitting(true);
    setStepError(null);

    try {
      const payload = {
        fullName: formData.fullName.trim(),
        officialEmail: formData.officialEmail.trim(),
        mobile: formData.mobile.trim(),
        photoUrl: formData.photoUrl.trim(),
        gender: formData.gender,
        dateOfBirth: formData.dateOfBirth || null,
        department: formData.department.trim(),
        designation: formData.designation.trim(),
        reportingManagerId: formData.reportingManagerId || null,
        joiningDate: formData.joiningDate || new Date(),
        employmentType: formData.employmentType,
        employmentStatus: formData.employmentStatus,
        workLocation: formData.workLocation,
        branchId: formData.branchId || null,
        address: formData.address.trim(),
        city: formData.city.trim(),
        state: typeof formData.state === 'object' ? (formData.state?.name || '').trim() : formData.state.trim(),
        pincode: formData.pincode.trim(),
        emergencyContactName: formData.emergencyContactName.trim(),
        emergencyContactNumber: formData.emergencyContactNumber.trim(),
        pan: formData.pan.trim().toUpperCase(),
        uan: formData.uan.trim(),
        pfNumber: formData.pfNumber.trim().toUpperCase(),
        salaryPayableLedgerId: formData.salaryPayableLedgerId || null,
        costCentreId: formData.costCentreId || null,
        financialProfileStatus: formData.financialProfileStatus,
      };

      let res;
      if (isEditing) {
        res = await employeesApi.update(effectiveCompanyId, activeEmployee._id, payload);
      } else {
        res = await employeesApi.create(effectiveCompanyId, payload);
      }

      if (res?.success) {
        onSuccess?.(res.data);
        onClose();
      } else {
        setStepError(res?.error?.message || 'Failed to save employee.');
      }
    } catch (err) {
      setStepError(err?.message || 'Network error saving employee.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? `Edit Employee: ${activeEmployee?.fullName} (${activeEmployee?.employeeCode})` : 'Add New Employee'}
      maxWidth="840px"
      style={{
        display: 'flex',
        flexDirection: 'column',
        maxHeight: 'min(92vh, calc(100vh - 2rem))',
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
        {/* Stepper Progress Bar */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid #e2e8f0', paddingBottom: '1rem' }}>
          {STEPS.map((s, idx) => {
            const Icon = s.icon;
            const isCompleted = currentStep > s.id;
            const isCurrent = currentStep === s.id;

            return (
              <React.Fragment key={s.id}>
                <button
                  type="button"
                  onClick={() => {
                    if (s.id < currentStep || validateStep(currentStep)) {
                      setCurrentStep(s.id);
                    }
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    textAlign: 'left',
                    padding: '0.25rem 0.5rem',
                    borderRadius: 6,
                    backgroundColor: isCurrent ? '#f5f3ff' : 'transparent',
                  }}
                >
                  <div
                    style={{
                      width: 32,
                      height: 32,
                      borderRadius: '50%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '0.8rem',
                      fontWeight: 600,
                      backgroundColor: isCompleted ? '#10b981' : isCurrent ? '#7c3aed' : '#f1f5f9',
                      color: isCompleted || isCurrent ? '#fff' : '#64748b',
                    }}
                  >
                    {isCompleted ? <Check size={16} /> : s.id}
                  </div>
                  <div style={{ display: 'none', md: 'block' }}>
                    <div style={{ fontSize: '0.8rem', fontWeight: isCurrent ? 700 : 500, color: isCurrent ? '#7c3aed' : '#334155' }}>
                      {s.label}
                    </div>
                    <div style={{ fontSize: '0.68rem', color: '#94a3b8' }}>{s.subtitle}</div>
                  </div>
                </button>
                {idx < STEPS.length - 1 && (
                  <div style={{ flex: 1, height: 2, backgroundColor: currentStep > idx + 1 ? '#10b981' : '#e2e8f0', margin: '0 0.5rem' }} />
                )}
              </React.Fragment>
            );
          })}
        </div>

        {/* Step Error Alert */}
        {stepError && (
          <div
            style={{
              padding: '0.75rem 1rem',
              backgroundColor: '#fef2f2',
              border: '1px solid #fecaca',
              borderRadius: 6,
              color: '#b91c1c',
              fontSize: '0.85rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            <AlertCircle size={18} flexShrink={0} />
            <span>{stepError}</span>
          </div>
        )}

        {/* STEP 1: Basic Information */}
        {currentStep === 1 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <h4 style={{ margin: 0, fontSize: '0.95rem', color: '#1e293b', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <UserCheck size={18} color="#7c3aed" /> Basic Identity & Personal Details
            </h4>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
              {/* Employee Code (Auto-generated & Locked) */}
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
                  Employee Code <Lock size={12} style={{ display: 'inline', color: '#64748b' }} />
                </label>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <input
                    type="text"
                    value={formData.employeeCode}
                    readOnly
                    disabled
                    style={{
                      flex: 1,
                      padding: '0.45rem 0.75rem',
                      borderRadius: 6,
                      border: '1px solid #cbd5e1',
                      backgroundColor: '#f1f5f9',
                      color: '#475569',
                      fontFamily: 'monospace',
                      fontWeight: 600,
                      cursor: 'not-allowed',
                    }}
                  />
                  {!isEditing && (
                    <button
                      type="button"
                      onClick={() => fetchNextCode(formData.branchId)}
                      disabled={loadingCode}
                      title="Refresh next sequential code"
                      style={{
                        padding: '0.45rem 0.65rem',
                        borderRadius: 6,
                        border: '1px solid #cbd5e1',
                        backgroundColor: '#fff',
                        cursor: 'pointer',
                      }}
                    >
                      <RefreshCw size={14} className={loadingCode ? 'spinner' : ''} />
                    </button>
                  )}
                </div>
                <span style={{ fontSize: '0.72rem', color: '#64748b' }}>
                  Auto-sequenced permanently locked identifier.
                </span>
              </div>

              {/* Full Name */}
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
                  Employee Full Name <span style={{ color: '#ef4444' }}>*</span>
                </label>
                <input
                  type="text"
                  name="fullName"
                  placeholder="e.g. Rahul Sharma"
                  value={formData.fullName}
                  onChange={handleChange}
                  required
                  style={{
                    width: '100%',
                    padding: '0.45rem 0.75rem',
                    borderRadius: 6,
                    border: '1px solid #cbd5e1',
                    fontSize: '0.85rem',
                  }}
                />
              </div>

              {/* Official Email */}
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
                  Official Email
                </label>
                <input
                  type="email"
                  name="officialEmail"
                  placeholder="rahul.sharma@company.com"
                  value={formData.officialEmail}
                  onChange={handleChange}
                  style={{
                    width: '100%',
                    padding: '0.45rem 0.75rem',
                    borderRadius: 6,
                    border: '1px solid #cbd5e1',
                    fontSize: '0.85rem',
                  }}
                />
              </div>

              {/* Mobile Number */}
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
                  Mobile Number
                </label>
                <input
                  type="text"
                  name="mobile"
                  placeholder="10-digit mobile number"
                  maxLength={10}
                  value={formData.mobile}
                  onChange={handleChange}
                  style={{
                    width: '100%',
                    padding: '0.45rem 0.75rem',
                    borderRadius: 6,
                    border: '1px solid #cbd5e1',
                    fontSize: '0.85rem',
                  }}
                />
              </div>

              {/* Gender */}
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
                  Gender
                </label>
                <select
                  name="gender"
                  value={formData.gender}
                  onChange={handleChange}
                  style={{
                    width: '100%',
                    padding: '0.45rem 0.75rem',
                    borderRadius: 6,
                    border: '1px solid #cbd5e1',
                    backgroundColor: '#fff',
                    fontSize: '0.85rem',
                  }}
                >
                  <option value="">Select Gender (Optional)</option>
                  {GENDERS.map((g) => (
                    <option key={g} value={g}>{g}</option>
                  ))}
                </select>
              </div>

              {/* Date of Birth */}
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
                  Date of Birth
                </label>
                <input
                  type="date"
                  name="dateOfBirth"
                  value={formData.dateOfBirth}
                  onChange={handleChange}
                  style={{
                    width: '100%',
                    padding: '0.45rem 0.75rem',
                    borderRadius: 6,
                    border: '1px solid #cbd5e1',
                    fontSize: '0.85rem',
                  }}
                />
              </div>

              {/* Photo URL */}
              <div style={{ gridColumn: '1 / -1' }}>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
                  Profile Photo URL (Optional)
                </label>
                <input
                  type="url"
                  name="photoUrl"
                  placeholder="https://example.com/photos/employee.jpg"
                  value={formData.photoUrl}
                  onChange={handleChange}
                  style={{
                    width: '100%',
                    padding: '0.45rem 0.75rem',
                    borderRadius: 6,
                    border: '1px solid #cbd5e1',
                    fontSize: '0.85rem',
                  }}
                />
              </div>
            </div>
          </div>
        )}

        {/* STEP 2: Employment Details */}
        {currentStep === 2 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <h4 style={{ margin: 0, fontSize: '0.95rem', color: '#1e293b', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <Briefcase size={18} color="#2563eb" /> Employment & Organizational Placement
            </h4>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
              {/* Department */}
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
                  Department <span style={{ color: '#ef4444' }}>*</span>
                </label>
                <input
                  list="departments-list"
                  name="department"
                  placeholder="Select or enter department"
                  value={formData.department}
                  onChange={handleChange}
                  required
                  style={{
                    width: '100%',
                    padding: '0.45rem 0.75rem',
                    borderRadius: 6,
                    border: '1px solid #cbd5e1',
                    fontSize: '0.85rem',
                  }}
                />
                <datalist id="departments-list">
                  {DEPARTMENTS.map((dept) => (
                    <option key={dept} value={dept} />
                  ))}
                </datalist>
              </div>

              {/* Designation */}
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
                  Designation <span style={{ color: '#ef4444' }}>*</span>
                </label>
                <input
                  type="text"
                  name="designation"
                  placeholder="e.g. Senior Accountant / Analyst"
                  value={formData.designation}
                  onChange={handleChange}
                  required
                  style={{
                    width: '100%',
                    padding: '0.45rem 0.75rem',
                    borderRadius: 6,
                    border: '1px solid #cbd5e1',
                    fontSize: '0.85rem',
                  }}
                />
              </div>

              {/* Date of Joining */}
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
                  Date of Joining <span style={{ color: '#ef4444' }}>*</span>
                </label>
                <input
                  type="date"
                  name="joiningDate"
                  value={formData.joiningDate}
                  onChange={handleChange}
                  required
                  style={{
                    width: '100%',
                    padding: '0.45rem 0.75rem',
                    borderRadius: 6,
                    border: '1px solid #cbd5e1',
                    fontSize: '0.85rem',
                  }}
                />
              </div>

              {/* Employment Type */}
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
                  Employment Type
                </label>
                <select
                  name="employmentType"
                  value={formData.employmentType}
                  onChange={handleChange}
                  style={{
                    width: '100%',
                    padding: '0.45rem 0.75rem',
                    borderRadius: 6,
                    border: '1px solid #cbd5e1',
                    backgroundColor: '#fff',
                    fontSize: '0.85rem',
                  }}
                >
                  {EMPLOYMENT_TYPES.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>

              {/* Employment Status */}
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
                  Employment Status
                </label>
                <select
                  name="employmentStatus"
                  value={formData.employmentStatus}
                  onChange={handleChange}
                  style={{
                    width: '100%',
                    padding: '0.45rem 0.75rem',
                    borderRadius: 6,
                    border: '1px solid #cbd5e1',
                    backgroundColor: '#fff',
                    fontSize: '0.85rem',
                  }}
                >
                  {EMPLOYMENT_STATUSES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>

              {/* Work Location */}
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
                  Work Location
                </label>
                <select
                  name="workLocation"
                  value={formData.workLocation}
                  onChange={handleChange}
                  style={{
                    width: '100%',
                    padding: '0.45rem 0.75rem',
                    borderRadius: 6,
                    border: '1px solid #cbd5e1',
                    backgroundColor: '#fff',
                    fontSize: '0.85rem',
                  }}
                >
                  {WORK_LOCATIONS.map((loc) => (
                    <option key={loc} value={loc}>{loc}</option>
                  ))}
                </select>
              </div>

              {/* Operating Branch */}
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
                  Branch
                </label>
                <select
                  name="branchId"
                  value={formData.branchId}
                  onChange={handleChange}
                  style={{
                    width: '100%',
                    padding: '0.45rem 0.75rem',
                    borderRadius: 6,
                    border: '1px solid #cbd5e1',
                    backgroundColor: '#fff',
                    fontSize: '0.85rem',
                  }}
                >
                  <option value="">All Branches / Head Office</option>
                  {branches.map((b) => (
                    <option key={b._id} value={b._id}>
                      {b.name} ({b.code})
                    </option>
                  ))}
                </select>
              </div>

              {/* Reporting Manager */}
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
                  Reporting Manager
                </label>
                <select
                  name="reportingManagerId"
                  value={formData.reportingManagerId}
                  onChange={handleChange}
                  style={{
                    width: '100%',
                    padding: '0.45rem 0.75rem',
                    borderRadius: 6,
                    border: '1px solid #cbd5e1',
                    backgroundColor: '#fff',
                    fontSize: '0.85rem',
                  }}
                >
                  <option value="">None / Direct Executive</option>
                  {managers.map((m) => (
                    <option key={m._id} value={m._id}>
                      {m.fullName} ({m.employeeCode}) — {m.designation || m.department}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        )}

        {/* STEP 3: Address & Personal Details */}
        {currentStep === 3 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <h4 style={{ margin: 0, fontSize: '0.95rem', color: '#1e293b', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <MapPin size={18} color="#059669" /> Address & Emergency Contact
            </h4>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
              <div style={{ gridColumn: '1 / -1' }}>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
                  Residential Address
                </label>
                <textarea
                  name="address"
                  rows={2}
                  placeholder="Street, building, apartment number"
                  value={formData.address}
                  onChange={handleChange}
                  style={{
                    width: '100%',
                    padding: '0.45rem 0.75rem',
                    borderRadius: 6,
                    border: '1px solid #cbd5e1',
                    fontSize: '0.85rem',
                  }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
                  City
                </label>
                <input
                  type="text"
                  name="city"
                  placeholder="e.g. Mumbai"
                  value={formData.city}
                  onChange={handleChange}
                  style={{
                    width: '100%',
                    padding: '0.45rem 0.75rem',
                    borderRadius: 6,
                    border: '1px solid #cbd5e1',
                    fontSize: '0.85rem',
                  }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
                  State
                </label>
                <select
                  name="state"
                  value={typeof formData.state === 'object' ? formData.state?.name || '' : formData.state}
                  onChange={handleChange}
                  style={{
                    width: '100%',
                    padding: '0.45rem 0.75rem',
                    borderRadius: 6,
                    border: '1px solid #cbd5e1',
                    backgroundColor: '#fff',
                    fontSize: '0.85rem',
                  }}
                >
                  <option value="">Select State</option>
                  {GST_STATE_MAP.map((st) => (
                    <option key={st.code} value={st.name}>
                      {st.name} ({st.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
                  PIN Code
                </label>
                <input
                  type="text"
                  name="pincode"
                  placeholder="6-digit PIN"
                  maxLength={6}
                  value={formData.pincode}
                  onChange={handleChange}
                  style={{
                    width: '100%',
                    padding: '0.45rem 0.75rem',
                    borderRadius: 6,
                    border: '1px solid #cbd5e1',
                    fontSize: '0.85rem',
                  }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
                  Emergency Contact Name
                </label>
                <input
                  type="text"
                  name="emergencyContactName"
                  placeholder="e.g. Sunita Sharma (Spouse / Parent)"
                  value={formData.emergencyContactName}
                  onChange={handleChange}
                  style={{
                    width: '100%',
                    padding: '0.45rem 0.75rem',
                    borderRadius: 6,
                    border: '1px solid #cbd5e1',
                    fontSize: '0.85rem',
                  }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
                  Emergency Contact Phone
                </label>
                <input
                  type="text"
                  name="emergencyContactNumber"
                  placeholder="10-digit phone number"
                  maxLength={10}
                  value={formData.emergencyContactNumber}
                  onChange={handleChange}
                  style={{
                    width: '100%',
                    padding: '0.45rem 0.75rem',
                    borderRadius: 6,
                    border: '1px solid #cbd5e1',
                    fontSize: '0.85rem',
                  }}
                />
              </div>
            </div>
          </div>
        )}

        {/* STEP 4: Statutory & Identification Details */}
        {currentStep === 4 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <h4 style={{ margin: 0, fontSize: '0.95rem', color: '#1e293b', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <ShieldCheck size={18} color="#ea580c" /> Statutory Identification & Compliance
            </h4>

            <div
              style={{
                backgroundColor: '#eff6ff',
                border: '1px solid #bfdbfe',
                borderRadius: 6,
                padding: '0.75rem',
                fontSize: '0.8rem',
                color: '#1e40af',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
              }}
            >
              <Info size={16} flexShrink={0} />
              <span>
                Statutory identifiers are securely stored and masked in general staff listings. These details are used for salary processing, Form 16, and EPF compliance.
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
              {/* PAN */}
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
                  Permanent Account Number (PAN)
                </label>
                <div style={{ position: 'relative' }}>
                  <input
                    type={showPan ? 'text' : 'password'}
                    name="pan"
                    placeholder="ABCDE1234F"
                    maxLength={10}
                    value={formData.pan}
                    onChange={(e) =>
                      setFormData((prev) => ({ ...prev, pan: e.target.value.toUpperCase() }))
                    }
                    style={{
                      width: '100%',
                      padding: '0.45rem 2.2rem 0.45rem 0.75rem',
                      borderRadius: 6,
                      border: '1px solid #cbd5e1',
                      fontFamily: 'monospace',
                      fontSize: '0.85rem',
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPan(!showPan)}
                    style={{
                      position: 'absolute',
                      right: 8,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      color: '#64748b',
                    }}
                  >
                    {showPan ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
                <span style={{ fontSize: '0.72rem', color: '#64748b' }}>
                  10-character alphanumeric PAN for TDS Section 192 compliance.
                </span>
              </div>

              {/* UAN */}
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
                  Universal Account Number (UAN)
                </label>
                <div style={{ position: 'relative' }}>
                  <input
                    type={showUan ? 'text' : 'password'}
                    name="uan"
                    placeholder="12-digit EPF UAN"
                    maxLength={12}
                    value={formData.uan}
                    onChange={handleChange}
                    style={{
                      width: '100%',
                      padding: '0.45rem 2.2rem 0.45rem 0.75rem',
                      borderRadius: 6,
                      border: '1px solid #cbd5e1',
                      fontFamily: 'monospace',
                      fontSize: '0.85rem',
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowUan(!showUan)}
                    style={{
                      position: 'absolute',
                      right: 8,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      color: '#64748b',
                    }}
                  >
                    {showUan ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
                <span style={{ fontSize: '0.72rem', color: '#64748b' }}>
                  12-digit Provident Fund Universal Account Number.
                </span>
              </div>

              {/* PF Account Number */}
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
                  PF Account Number
                </label>
                <div style={{ position: 'relative' }}>
                  <input
                    type={showPf ? 'text' : 'password'}
                    name="pfNumber"
                    placeholder="e.g. MH/BAN/0012345/000/0001234"
                    value={formData.pfNumber}
                    onChange={(e) =>
                      setFormData((prev) => ({ ...prev, pfNumber: e.target.value.toUpperCase() }))
                    }
                    style={{
                      width: '100%',
                      padding: '0.45rem 2.2rem 0.45rem 0.75rem',
                      borderRadius: 6,
                      border: '1px solid #cbd5e1',
                      fontFamily: 'monospace',
                      fontSize: '0.85rem',
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPf(!showPf)}
                    style={{
                      position: 'absolute',
                      right: 8,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      color: '#64748b',
                    }}
                  >
                    {showPf ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
                <span style={{ fontSize: '0.72rem', color: '#64748b' }}>
                  Regional Provident Fund Office member ID.
                </span>
              </div>
            </div>
          </div>
        )}

        {/* STEP 5: Financial Configuration & Review */}
        {currentStep === 5 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <h4 style={{ margin: 0, fontSize: '0.95rem', color: '#1e293b', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <Landmark size={18} color="#0891b2" /> Accounting Mapping & Financial Profile
            </h4>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
              {/* Salary Payable Ledger */}
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
                  Salary Payable Ledger
                </label>
                <select
                  name="salaryPayableLedgerId"
                  value={formData.salaryPayableLedgerId}
                  onChange={handleChange}
                  style={{
                    width: '100%',
                    padding: '0.45rem 0.75rem',
                    borderRadius: 6,
                    border: '1px solid #cbd5e1',
                    backgroundColor: '#fff',
                    fontSize: '0.85rem',
                  }}
                >
                  <option value="">Select Ledger (Default: Salary Payable)</option>
                  {ledgers.map((l) => (
                    <option key={l._id} value={l._id}>
                      {l.name} ({l.code || 'Ledger'})
                    </option>
                  ))}
                </select>
                <span style={{ fontSize: '0.72rem', color: '#64748b' }}>
                  Control ledger for salary accruals and disbursements.
                </span>
              </div>

              {/* Cost Centre Mapping */}
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
                  Cost Centre Mapping
                </label>
                <select
                  name="costCentreId"
                  value={formData.costCentreId}
                  onChange={handleChange}
                  style={{
                    width: '100%',
                    padding: '0.45rem 0.75rem',
                    borderRadius: 6,
                    border: '1px solid #cbd5e1',
                    backgroundColor: '#fff',
                    fontSize: '0.85rem',
                  }}
                >
                  <option value="">None / Corporate General</option>
                  {costCentres.map((cc) => (
                    <option key={cc._id} value={cc._id}>
                      {cc.name} ({cc.code})
                    </option>
                  ))}
                </select>
                <span style={{ fontSize: '0.72rem', color: '#64748b' }}>
                  Cost allocation unit for staff payroll expenses.
                </span>
              </div>

              {/* Financial Profile Status */}
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
                  Financial Profile Status
                </label>
                <select
                  name="financialProfileStatus"
                  value={formData.financialProfileStatus}
                  onChange={handleChange}
                  style={{
                    width: '100%',
                    padding: '0.45rem 0.75rem',
                    borderRadius: 6,
                    border: '1px solid #cbd5e1',
                    backgroundColor: '#fff',
                    fontSize: '0.85rem',
                  }}
                >
                  <option value="Pending">Pending Setup</option>
                  <option value="Configured">Configured</option>
                  <option value="Not Applicable">Not Applicable</option>
                </select>
                <span style={{ fontSize: '0.72rem', color: '#64748b' }}>
                  Bank account & CTC structure handled in Financial Profile.
                </span>
              </div>
            </div>

            {/* Grouped Review Summary */}
            <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem', backgroundColor: '#f8fafc' }}>
              <h5 style={{ margin: '0 0 0.75rem', fontSize: '0.85rem', color: '#334155', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span>Summary Review Before Saving</span>
                <span style={{ fontSize: '0.75rem', color: '#7c3aed', fontWeight: 600 }}>Review All Steps</span>
              </h5>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.75rem', fontSize: '0.8rem' }}>
                <div>
                  <span style={{ color: '#64748b', display: 'block' }}>Name:</span>
                  <strong style={{ color: '#1e293b' }}>{formData.fullName || '—'}</strong>
                </div>
                <div>
                  <span style={{ color: '#64748b', display: 'block' }}>Code:</span>
                  <strong style={{ fontFamily: 'monospace', color: '#7c3aed' }}>{formData.employeeCode || '—'}</strong>
                </div>
                <div>
                  <span style={{ color: '#64748b', display: 'block' }}>Role:</span>
                  <strong style={{ color: '#1e293b' }}>{formData.designation || 'Staff'} ({formData.department})</strong>
                </div>
                <div>
                  <span style={{ color: '#64748b', display: 'block' }}>Joining:</span>
                  <strong style={{ color: '#1e293b' }}>{formData.joiningDate || '—'}</strong>
                </div>
                <div>
                  <span style={{ color: '#64748b', display: 'block' }}>Status:</span>
                  <span
                    style={{
                      padding: '1px 6px',
                      borderRadius: 4,
                      fontSize: '0.72rem',
                      fontWeight: 600,
                      backgroundColor: formData.employmentStatus === 'Active' ? '#ecfdf5' : '#fef2f2',
                      color: formData.employmentStatus === 'Active' ? '#059669' : '#dc2626',
                    }}
                  >
                    {formData.employmentStatus}
                  </span>
                </div>
                <div>
                  <span style={{ color: '#64748b', display: 'block' }}>Mobile / Email:</span>
                  <strong style={{ color: '#1e293b' }}>{formData.mobile || '—'} | {formData.officialEmail || '—'}</strong>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Modal Footer Controls */}
      <div
        className="modal-footer"
        style={{
          padding: '0.75rem 1.5rem',
          borderTop: '1px solid #e2e8f0',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          backgroundColor: '#fff',
        }}
      >
        <button
          type="button"
          onClick={currentStep === 1 ? onClose : handleBack}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.35rem',
            padding: '0.5rem 1rem',
            borderRadius: 6,
            border: '1px solid #cbd5e1',
            backgroundColor: '#f8fafc',
            color: '#475569',
            fontSize: '0.85rem',
            fontWeight: 500,
            cursor: 'pointer',
          }}
        >
          {currentStep === 1 ? 'Cancel' : <><ChevronLeft size={16} /> Back</>}
        </button>

        <div style={{ display: 'flex', gap: '0.5rem' }}>
          {currentStep < STEPS.length ? (
            <button
              type="button"
              onClick={handleNext}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.35rem',
                padding: '0.5rem 1.25rem',
                borderRadius: 6,
                border: 'none',
                backgroundColor: '#7c3aed',
                color: '#fff',
                fontSize: '0.85rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Next <ChevronRight size={16} />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSubmit}
              disabled={submitting}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.35rem',
                padding: '0.5rem 1.5rem',
                borderRadius: 6,
                border: 'none',
                backgroundColor: '#10b981',
                color: '#fff',
                fontSize: '0.85rem',
                fontWeight: 600,
                cursor: submitting ? 'not-allowed' : 'pointer',
                boxShadow: '0 1px 3px rgba(16, 185, 129, 0.3)',
              }}
            >
              {submitting ? 'Saving...' : isEditing ? 'Update Employee' : 'Confirm & Create Employee'}
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
