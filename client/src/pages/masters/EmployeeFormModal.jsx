import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import Modal from '../../components/common/Modal.jsx';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useBranch } from '../../context/BranchContext.jsx';
import { employeesApi } from '../../api/employees.js';
import { listLedgers } from '../../api/ledgers.js';
import { listBranches } from '../../api/branches.js';
import { costCentresApi } from '../../api/costCentres.js';
import { getCountryOptions, getStateOptions, getDistrictOptions } from '../../utils/geoMaster.js';
import { useSyncNotification } from '../../context/NotificationContext.jsx';
import EmployeeFamilyDetailsModal from './EmployeeFamilyDetailsModal.jsx';
import {
  UserCheck,
  Briefcase,
  ShieldCheck,
  MapPin,
  Users,
  Landmark,
  FileText,
  Lock,
  RefreshCw,
  AlertCircle,
  Eye,
  EyeOff,
  Search,
  Heart,
  Shield,
} from 'lucide-react';

const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
const AADHAAR_REGEX = /^\d{12}$/;
const UAN_REGEX = /^\d{12}$/;
const DIN_REGEX = /^\d{8}$/;
const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MOBILE_REGEX = /^[6-9]\d{9}$/;
const INDIAN_PIN_REGEX = /^[1-9][0-9]{5}$/;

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
const MARITAL_STATUSES = ['Single', 'Married', 'Widowed', 'Divorced', 'Separated'];
const NOMINEE_RELATIONSHIPS = ['Spouse', 'Father', 'Mother', 'Son', 'Daughter', 'Brother', 'Sister', 'Other'];
const BILL_ALLOCATION_METHODS = ['New Ref', 'Agst Ref', 'Advance', 'On Account'];
const EMPLOYEE_SUB_TYPES = ['Employee'];

function toDateInput(val) {
  if (!val) return '';
  try {
    return new Date(val).toISOString().slice(0, 10);
  } catch {
    return '';
  }
}

function computeYearsWorkedPreview(joiningDate, dateOfLeaving, dateOfRejoining) {
  if (!joiningDate) return '0.00';
  const join = new Date(joiningDate);
  if (Number.isNaN(join.getTime())) return '0.00';

  const leave = dateOfLeaving ? new Date(dateOfLeaving) : null;
  const rejoin = dateOfRejoining ? new Date(dateOfRejoining) : null;
  const now = new Date();
  const msPerYear = 365.25 * 24 * 60 * 60 * 1000;

  let totalMs = 0;
  if (rejoin && !Number.isNaN(rejoin.getTime())) {
    if (leave && !Number.isNaN(leave.getTime()) && leave > join && rejoin >= leave) {
      totalMs += leave.getTime() - join.getTime();
    }
    if (now > rejoin) {
      totalMs += now.getTime() - rejoin.getTime();
    }
  } else {
    const end = leave && !Number.isNaN(leave.getTime()) ? leave : now;
    if (end > join) totalMs = end.getTime() - join.getTime();
  }
  return (totalMs / msPerYear).toFixed(2);
}

const STEP_ITEMS = [
  { id: 1, title: 'Basic & Employment', subtitle: 'Codes, dates & role' },
  { id: 2, title: 'ID & Address', subtitle: 'PAN, Aadhaar & contact' },
  { id: 3, title: 'Personal & Family', subtitle: 'Marital & family popup' },
  { id: 4, title: 'Bank & Nominee', subtitle: 'IFSC & nominee details' },
  { id: 5, title: 'Insurance & TDS', subtitle: 'Policies & accounting' },
];

const EMPTY_FORM = {
  accountType: 'Employee',
  employeeSubType: 'Employee',
  employeeCode: '',
  accountingCode: '',
  fullName: '',
  fatherOrSpouseName: '',
  gender: '',
  dateOfBirth: '',
  photoUrl: '',
  branchId: '',
  department: 'Accounts & Finance',
  designation: '',
  reportingManagerId: '',
  joiningDate: '',
  dateOfAppointment: '',
  dateOfLeaving: '',
  dateOfTransfer: '',
  dateOfRejoining: '',
  employmentType: 'Full-time',
  employmentStatus: 'Active',
  workLocation: 'Office',
  pan: '',
  aadhaarNumber: '',
  uan: '',
  pfNumber: '',
  esicNumber: '',
  dinNumber: '',
  permanentAddress: '',
  communicationAddress: '',
  country: 'India',
  state: '',
  district: '',
  pincode: '',
  mobile: '',
  officialEmail: '',
  personalEmail: '',
  emergencyContactName: '',
  emergencyContactNumber: '',
  maritalStatus: '',
  marriageAnniversary: '',
  familyDetails: {
    child1Name: '',
    child2Name: '',
    motherName: '',
    fatherName: '',
    familyContactNumber: '',
  },
  bankAccountName: '',
  bankAccountNumber: '',
  bankIfscCode: '',
  bankName: '',
  bankBranch: '',
  nomineeDetails: {
    name: '',
    relationship: '',
    aadhaarNumber: '',
    bankAccountName: '',
    bankAccountNumber: '',
    bankIfscCode: '',
    bankBranch: '',
  },
  personalAccidentalPolicy: '',
  familyMedicalInsurancePolicy: '',
  tdsApplicable: 'No',
  tdsSection: '',
  billAllocationMethod: '',
  salaryPayableLedgerId: '',
  costCentreId: '',
  financialProfileStatus: 'Pending',
};

function SectionHeader({ icon: Icon, title, subtitle }) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '0.5rem',
        paddingBottom: '0.5rem',
        borderBottom: '1px solid #e2e8f0',
        marginBottom: '0.85rem',
      }}
    >
      <div
        style={{
          width: 26,
          height: 26,
          borderRadius: 6,
          backgroundColor: '#eff6ff',
          color: '#2563eb',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}
      >
        <Icon size={14} />
      </div>
      <div>
        <div style={{ fontSize: '0.9rem', fontWeight: 700, color: '#0f172a' }}>{title}</div>
        {subtitle && <div style={{ fontSize: '0.73rem', color: '#64748b' }}>{subtitle}</div>}
      </div>
    </div>
  );
}

function FieldError({ message }) {
  if (!message) return null;
  return <div style={{ color: '#dc2626', fontSize: '0.73rem', marginTop: '0.2rem' }}>{message}</div>;
}

export default function EmployeeFormModal({
  isOpen,
  onClose,
  companyId,
  selectedCompany,
  initialEmployee = null,
  employee = null,
  onSuccess,
}) {
  const { selectedCompany: contextCompany } = useCompany() || {};
  const { selectedBranch: activeBranchContext, canAccessAllBranches = true } = useBranch() || {};
  const activeEmployee = initialEmployee || employee;
  const isEditing = Boolean(activeEmployee?._id);
  const resolvedCompany = selectedCompany || contextCompany || null;
  const effectiveCompanyId =
    companyId ||
    resolvedCompany?._id ||
    (typeof window !== 'undefined' ? localStorage.getItem('fids_active_company_id') : '') ||
    '';

  const [currentStep, setCurrentStep] = useState(1);
  const [formData, setFormData] = useState(EMPTY_FORM);
  const [sameAsPermanent, setSameAsPermanent] = useState(false);
  const [bankNameTouched, setBankNameTouched] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Sensitive visibility toggles
  const [showPan, setShowPan] = useState(false);
  const [showAadhaar, setShowAadhaar] = useState(false);
  const [showBankAcct, setShowBankAcct] = useState(false);
  const [showNomineeAadhaar, setShowNomineeAadhaar] = useState(false);
  const [showNomineeBankAcct, setShowNomineeBankAcct] = useState(false);

  // IFSC lookup states
  const [ifscLoading, setIfscLoading] = useState(false);
  const [ifscMessage, setIfscMessage] = useState({ type: '', text: '' });

  // Family details modal state
  const [familyModalOpen, setFamilyModalOpen] = useState(false);

  // Reference dropdowns
  const [branches, setBranches] = useState([]);
  const [ledgers, setLedgers] = useState([]);
  const [costCentres, setCostCentres] = useState([]);
  const [managers, setManagers] = useState([]);
  const [tdsSections, setTdsSections] = useState([]);
  const [loadingCodes, setLoadingCodes] = useState(false);
  const codeSeqRef = useRef(0);

  useSyncNotification(submitError || null, 'error', 'Employee Validation');

  const countryOptions = useMemo(() => getCountryOptions(), []);
  const stateOptions = useMemo(() => getStateOptions(formData.country || 'India'), [formData.country]);
  const districtOptions = useMemo(
    () => getDistrictOptions(formData.country || 'India', formData.state),
    [formData.country, formData.state]
  );

  const yearsWorkedPreview = useMemo(
    () => computeYearsWorkedPreview(formData.joiningDate, formData.dateOfLeaving, formData.dateOfRejoining),
    [formData.joiningDate, formData.dateOfLeaving, formData.dateOfRejoining]
  );

  const familySummaryCount = useMemo(() => {
    const f = formData.familyDetails || {};
    return [f.child1Name, f.child2Name, f.motherName, f.fatherName, f.familyContactNumber].filter(Boolean).length;
  }, [formData.familyDetails]);

  const fetchPreviewCodes = useCallback(
    async (targetBranchId = null) => {
      if (!effectiveCompanyId || isEditing) return;
      const seq = ++codeSeqRef.current;
      setLoadingCodes(true);
      try {
        const [empRes, accRes] = await Promise.allSettled([
          employeesApi.getNextCode(effectiveCompanyId, targetBranchId || null),
          employeesApi.getNextAccountingCode(effectiveCompanyId),
        ]);
        if (seq !== codeSeqRef.current) return;
        const nextEmp = empRes.status === 'fulfilled' ? empRes.value?.nextCode || empRes.value?.data?.nextCode || '' : '';
        const nextAcc =
          accRes.status === 'fulfilled'
            ? accRes.value?.nextAccountingCode || accRes.value?.data?.nextAccountingCode || ''
            : '';
        setFormData((prev) => ({
          ...prev,
          employeeCode: nextEmp || prev.employeeCode,
          accountingCode: nextAcc || prev.accountingCode,
        }));
      } finally {
        if (seq === codeSeqRef.current) setLoadingCodes(false);
      }
    },
    [effectiveCompanyId, isEditing]
  );

  useEffect(() => {
    if (!isOpen || !effectiveCompanyId) return;
    let active = true;

    async function loadLookups() {
      const [branchRes, ledgerRes, ccRes, mgrRes, tdsRes] = await Promise.allSettled([
        listBranches(effectiveCompanyId),
        listLedgers(effectiveCompanyId),
        costCentresApi.list(effectiveCompanyId),
        employeesApi.getManagers(effectiveCompanyId, activeEmployee?._id),
        employeesApi.getTdsSections(effectiveCompanyId),
      ]);
      if (!active) return;

      if (branchRes.status === 'fulfilled') {
        const v = branchRes.value;
        setBranches(Array.isArray(v) ? v : v?.branches || v?.data?.branches || v?.data || []);
      }
      if (ledgerRes.status === 'fulfilled') {
        const v = ledgerRes.value;
        setLedgers(Array.isArray(v) ? v : v?.ledgers || v?.data?.ledgers || v?.data || []);
      }
      if (ccRes.status === 'fulfilled') {
        const v = ccRes.value;
        setCostCentres(Array.isArray(v) ? v : v?.centres || v?.data?.centres || v?.data || []);
      }
      if (mgrRes.status === 'fulfilled') {
        const v = mgrRes.value;
        setManagers(Array.isArray(v) ? v : v?.data || []);
      }
      if (tdsRes.status === 'fulfilled') {
        const v = tdsRes.value;
        setTdsSections(Array.isArray(v?.sections) ? v.sections : Array.isArray(v?.data?.sections) ? v.data.sections : []);
      }
    }

    loadLookups();
    setFieldErrors({});
    setSubmitError('');
    setCurrentStep(1);
    setIfscMessage({ type: '', text: '' });
    setSameAsPermanent(false);

    if (activeEmployee) {
      setBankNameTouched(Boolean(activeEmployee.bankAccountName));
      setFormData({
        accountType: activeEmployee.accountType || 'Employee',
        employeeSubType: activeEmployee.employeeSubType || 'Employee',
        employeeCode: activeEmployee.employeeCode || '',
        accountingCode: activeEmployee.accountingCode || '',
        fullName: activeEmployee.fullName || '',
        fatherOrSpouseName: activeEmployee.fatherOrSpouseName || '',
        gender: activeEmployee.gender || '',
        dateOfBirth: toDateInput(activeEmployee.dateOfBirth),
        photoUrl: activeEmployee.photoUrl || '',
        branchId:
          typeof activeEmployee.branchId === 'object'
            ? activeEmployee.branchId?._id || ''
            : activeEmployee.branchId || '',
        department: activeEmployee.department || 'Accounts & Finance',
        designation: activeEmployee.designation || '',
        reportingManagerId:
          typeof activeEmployee.reportingManagerId === 'object'
            ? activeEmployee.reportingManagerId?._id || ''
            : activeEmployee.reportingManagerId || '',
        joiningDate: toDateInput(activeEmployee.joiningDate),
        dateOfAppointment: toDateInput(activeEmployee.dateOfAppointment),
        dateOfLeaving: toDateInput(activeEmployee.dateOfLeaving),
        dateOfTransfer: toDateInput(activeEmployee.dateOfTransfer),
        dateOfRejoining: toDateInput(activeEmployee.dateOfRejoining),
        employmentType: activeEmployee.employmentType || 'Full-time',
        employmentStatus: activeEmployee.employmentStatus || 'Active',
        workLocation: activeEmployee.workLocation || 'Office',
        pan: activeEmployee.pan || '',
        aadhaarNumber: activeEmployee.aadhaarNumber || '',
        uan: activeEmployee.uan || '',
        pfNumber: activeEmployee.pfNumber || '',
        esicNumber: activeEmployee.esicNumber || '',
        dinNumber: activeEmployee.dinNumber || '',
        permanentAddress: activeEmployee.permanentAddress || activeEmployee.address || '',
        communicationAddress: activeEmployee.communicationAddress || activeEmployee.address || '',
        country: activeEmployee.country || 'India',
        state: typeof activeEmployee.state === 'object' ? activeEmployee.state?.name || '' : activeEmployee.state || '',
        district: activeEmployee.district || activeEmployee.city || '',
        pincode: activeEmployee.pincode || '',
        mobile: activeEmployee.mobile || '',
        officialEmail: activeEmployee.officialEmail || '',
        personalEmail: activeEmployee.personalEmail || '',
        emergencyContactName: activeEmployee.emergencyContactName || '',
        emergencyContactNumber: activeEmployee.emergencyContactNumber || '',
        maritalStatus: activeEmployee.maritalStatus || '',
        marriageAnniversary: toDateInput(activeEmployee.marriageAnniversary),
        familyDetails: {
          child1Name: activeEmployee.familyDetails?.child1Name || '',
          child2Name: activeEmployee.familyDetails?.child2Name || '',
          motherName: activeEmployee.familyDetails?.motherName || '',
          fatherName: activeEmployee.familyDetails?.fatherName || '',
          familyContactNumber: activeEmployee.familyDetails?.familyContactNumber || '',
        },
        bankAccountName: activeEmployee.bankAccountName || activeEmployee.fullName || '',
        bankAccountNumber: activeEmployee.bankAccountNumber || '',
        bankIfscCode: activeEmployee.bankIfscCode || '',
        bankName: activeEmployee.bankName || '',
        bankBranch: activeEmployee.bankBranch || '',
        nomineeDetails: {
          name: activeEmployee.nomineeDetails?.name || '',
          relationship: activeEmployee.nomineeDetails?.relationship || '',
          aadhaarNumber: activeEmployee.nomineeDetails?.aadhaarNumber || '',
          bankAccountName: activeEmployee.nomineeDetails?.bankAccountName || '',
          bankAccountNumber: activeEmployee.nomineeDetails?.bankAccountNumber || '',
          bankIfscCode: activeEmployee.nomineeDetails?.bankIfscCode || '',
          bankBranch: activeEmployee.nomineeDetails?.bankBranch || '',
        },
        personalAccidentalPolicy: activeEmployee.personalAccidentalPolicy || '',
        familyMedicalInsurancePolicy: activeEmployee.familyMedicalInsurancePolicy || '',
        tdsApplicable: activeEmployee.tdsApplicable ? 'Yes' : 'No',
        tdsSection: activeEmployee.tdsSection || '',
        billAllocationMethod: activeEmployee.billAllocationMethod || '',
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
      const defaultBranch = !canAccessAllBranches && activeBranchContext?._id ? activeBranchContext._id : '';
      setBankNameTouched(false);
      setFormData({
        ...EMPTY_FORM,
        joiningDate: new Date().toISOString().slice(0, 10),
        dateOfAppointment: new Date().toISOString().slice(0, 10),
        branchId: defaultBranch,
      });
      fetchPreviewCodes(defaultBranch);
    }

    return () => {
      active = false;
    };
  }, [isOpen, effectiveCompanyId, activeEmployee, canAccessAllBranches, activeBranchContext?._id, fetchPreviewCodes]);

  const clearError = (key) => {
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const setField = (key, value) => {
    setFormData((prev) => {
      const next = { ...prev, [key]: value };
      if (key === 'fullName' && !bankNameTouched) {
        next.bankAccountName = value;
      }
      if (key === 'permanentAddress' && sameAsPermanent) {
        next.communicationAddress = value;
      }
      if (key === 'maritalStatus' && value !== 'Married') {
        next.marriageAnniversary = '';
      }
      if (key === 'tdsApplicable' && value !== 'Yes') {
        next.tdsSection = '';
      }
      return next;
    });
    clearError(key);
    setSubmitError('');
    if (key === 'branchId' && !isEditing) {
      fetchPreviewCodes(value || null);
    }
  };

  const setNomineeField = (key, value) => {
    setFormData((prev) => ({
      ...prev,
      nomineeDetails: { ...prev.nomineeDetails, [key]: value },
    }));
    clearError(`nomineeDetails.${key}`);
    setSubmitError('');
  };

  const handleLookupIfsc = async () => {
    const code = String(formData.bankIfscCode || '').trim().toUpperCase();
    if (!IFSC_REGEX.test(code)) {
      setIfscMessage({ type: 'error', text: 'Enter a valid 11-character IFSC code (e.g., SBIN0001234).' });
      return;
    }
    setIfscLoading(true);
    setIfscMessage({ type: '', text: '' });
    try {
      const res = await employeesApi.lookupIfsc(effectiveCompanyId, code);
      const data = res?.data || res;
      setFormData((prev) => ({
        ...prev,
        bankIfscCode: data?.ifsc || code,
        bankName: data?.bankName || prev.bankName,
        bankBranch: data?.bankBranch || prev.bankBranch,
      }));
      clearError('bankIfscCode');
      setIfscMessage({
        type: 'success',
        text: `Verified: ${data?.bankName || 'Bank'} — ${data?.bankBranch || 'Branch'}`,
      });
    } catch (err) {
      setIfscMessage({
        type: 'warning',
        text: err?.message || 'IFSC lookup unavailable. You can enter Bank Name and Branch manually.',
      });
    } finally {
      setIfscLoading(false);
    }
  };

  const validateStepOnly = (step) => {
    const e = {};
    if (step === 1) {
      if (!formData.accountType.trim()) e.accountType = 'Account Type is required.';
      if (!formData.employeeSubType.trim()) e.employeeSubType = 'Employee Sub Type is required.';
      if (!formData.fullName.trim()) e.fullName = 'Employee Name is required.';
      if (!formData.fatherOrSpouseName.trim()) e.fatherOrSpouseName = "Father's Name / Spouse Name is required.";
      if (!formData.dateOfBirth) e.dateOfBirth = 'Date of Birth is required.';
      if (!formData.joiningDate) e.joiningDate = 'Date of Joining is required.';
      if (!formData.dateOfAppointment) e.dateOfAppointment = 'Date of Appointment is required.';
      if (!formData.designation.trim()) e.designation = 'Designation is required.';
      if (!formData.workLocation.trim()) e.workLocation = 'Work Location is required.';
      if (formData.joiningDate && formData.dateOfLeaving && formData.dateOfLeaving < formData.joiningDate) {
        e.dateOfLeaving = 'Date of Leaving cannot precede Date of Joining.';
      }
      if (formData.dateOfRejoining) {
        if (!formData.dateOfLeaving) e.dateOfRejoining = 'Enter Date of Leaving before Date of Re-joining.';
        else if (formData.dateOfRejoining < formData.dateOfLeaving) e.dateOfRejoining = 'Date of Re-joining must be on or after Date of Leaving.';
      }
    }
    if (step === 2) {
      if (!formData.pan.trim()) e.pan = 'PAN is required.';
      else if (!PAN_REGEX.test(formData.pan.trim().toUpperCase())) e.pan = 'PAN format must be ABCDE1234F.';
      if (!formData.aadhaarNumber.trim()) e.aadhaarNumber = 'Aadhaar Number is required.';
      else if (!AADHAAR_REGEX.test(formData.aadhaarNumber.trim())) e.aadhaarNumber = 'Aadhaar must be 12 numeric digits.';
      if (formData.uan && !UAN_REGEX.test(formData.uan.trim())) e.uan = 'UAN must be 12 numeric digits.';
      if (formData.dinNumber && !DIN_REGEX.test(formData.dinNumber.trim())) e.dinNumber = 'DIN must be 8 numeric digits.';
      if (!formData.permanentAddress.trim()) e.permanentAddress = 'Permanent Address is required.';
      if (!formData.communicationAddress.trim()) e.communicationAddress = 'Communication Address is required.';
      if (!formData.country.trim()) e.country = 'Country is required.';
      if (!formData.state.trim()) e.state = 'State is required.';
      if (!formData.district.trim()) e.district = 'District is required.';
      const isIndia = formData.country.trim().toLowerCase() === 'india';
      if (!formData.pincode.trim()) e.pincode = 'PIN Code is required.';
      else if (isIndia && !INDIAN_PIN_REGEX.test(formData.pincode.trim())) e.pincode = 'PIN Code must be 6 digits.';
      if (!formData.mobile.trim()) e.mobile = 'Mobile Number is required.';
      else if (!MOBILE_REGEX.test(formData.mobile.trim())) e.mobile = 'Enter a valid 10-digit Indian mobile number.';
      if (formData.officialEmail && !EMAIL_REGEX.test(formData.officialEmail.trim())) e.officialEmail = 'Invalid email format.';
      if (formData.personalEmail && !EMAIL_REGEX.test(formData.personalEmail.trim())) e.personalEmail = 'Invalid email format.';
    }
    if (step === 3) {
      if (formData.maritalStatus === 'Married' && !formData.marriageAnniversary) {
        e.marriageAnniversary = 'Marriage Anniversary is required when Married.';
      }
    }
    if (step === 4) {
      if (!formData.bankAccountNumber.trim()) e.bankAccountNumber = 'Bank Account Number is required.';
      if (!formData.bankIfscCode.trim()) e.bankIfscCode = 'Bank IFSC Code is required.';
      else if (!IFSC_REGEX.test(formData.bankIfscCode.trim().toUpperCase())) e.bankIfscCode = 'Invalid IFSC code format.';
      if (!formData.nomineeDetails.name.trim()) e['nomineeDetails.name'] = 'Nominee Name is required.';
      if (!formData.nomineeDetails.relationship.trim()) e['nomineeDetails.relationship'] = 'Relationship is required.';
      if (!formData.nomineeDetails.aadhaarNumber.trim()) e['nomineeDetails.aadhaarNumber'] = 'Nominee Aadhaar ID is required.';
      else if (!AADHAAR_REGEX.test(formData.nomineeDetails.aadhaarNumber.trim())) e['nomineeDetails.aadhaarNumber'] = 'Nominee Aadhaar must be 12 numeric digits.';
      if (formData.nomineeDetails.bankIfscCode && !IFSC_REGEX.test(formData.nomineeDetails.bankIfscCode.trim().toUpperCase())) {
        e['nomineeDetails.bankIfscCode'] = 'Invalid Nominee IFSC code format.';
      }
    }
    setFieldErrors((prev) => ({ ...prev, ...e }));
    if (Object.keys(e).length > 0) {
      setSubmitError(Object.values(e)[0]);
      return false;
    }
    setSubmitError('');
    return true;
  };

  const handleNextStep = () => {
    if (validateStepOnly(currentStep)) {
      setCurrentStep((s) => Math.min(STEP_ITEMS.length, s + 1));
    }
  };

  const handlePrevStep = () => {
    setSubmitError('');
    setCurrentStep((s) => Math.max(1, s - 1));
  };

  const validateClient = () => {
    const e = {};
    if (!formData.accountType.trim()) e.accountType = 'Account Type is required.';
    if (!formData.employeeSubType.trim()) e.employeeSubType = 'Employee Sub Type is required.';
    if (!formData.fullName.trim()) e.fullName = 'Employee Name is required.';
    if (!formData.fatherOrSpouseName.trim()) e.fatherOrSpouseName = "Father's Name / Spouse Name is required.";
    if (!formData.dateOfBirth) e.dateOfBirth = 'Date of Birth is required.';
    if (!formData.joiningDate) e.joiningDate = 'Date of Joining is required.';
    if (!formData.dateOfAppointment) e.dateOfAppointment = 'Date of Appointment is required.';
    if (!formData.designation.trim()) e.designation = 'Designation is required.';
    if (!formData.workLocation.trim()) e.workLocation = 'Work Location is required.';

    if (formData.joiningDate && formData.dateOfLeaving && formData.dateOfLeaving < formData.joiningDate) {
      e.dateOfLeaving = 'Date of Leaving cannot precede Date of Joining.';
    }
    if (formData.dateOfRejoining) {
      if (!formData.dateOfLeaving) {
        e.dateOfRejoining = 'Enter Date of Leaving before Date of Re-joining.';
      } else if (formData.dateOfRejoining < formData.dateOfLeaving) {
        e.dateOfRejoining = 'Date of Re-joining must be on or after Date of Leaving.';
      }
    }

    if (!formData.pan.trim()) e.pan = 'PAN is required.';
    else if (!PAN_REGEX.test(formData.pan.trim().toUpperCase())) e.pan = 'PAN format must be ABCDE1234F.';

    if (!formData.aadhaarNumber.trim()) e.aadhaarNumber = 'Aadhaar Number is required.';
    else if (!AADHAAR_REGEX.test(formData.aadhaarNumber.trim())) e.aadhaarNumber = 'Aadhaar must be 12 numeric digits.';

    if (formData.uan && !UAN_REGEX.test(formData.uan.trim())) e.uan = 'UAN must be 12 numeric digits.';
    if (formData.dinNumber && !DIN_REGEX.test(formData.dinNumber.trim())) e.dinNumber = 'DIN must be 8 numeric digits.';

    if (!formData.permanentAddress.trim()) e.permanentAddress = 'Permanent Address is required.';
    if (!formData.communicationAddress.trim()) e.communicationAddress = 'Communication Address is required.';
    if (!formData.country.trim()) e.country = 'Country is required.';
    if (!formData.state.trim()) e.state = 'State is required.';
    if (!formData.district.trim()) e.district = 'District is required.';

    const isIndia = formData.country.trim().toLowerCase() === 'india';
    if (!formData.pincode.trim()) e.pincode = 'PIN Code is required.';
    else if (isIndia && !INDIAN_PIN_REGEX.test(formData.pincode.trim())) e.pincode = 'PIN Code must be 6 digits.';

    if (!formData.mobile.trim()) e.mobile = 'Mobile Number is required.';
    else if (!MOBILE_REGEX.test(formData.mobile.trim())) e.mobile = 'Enter a valid 10-digit Indian mobile number.';

    if (formData.officialEmail && !EMAIL_REGEX.test(formData.officialEmail.trim())) e.officialEmail = 'Invalid email format.';
    if (formData.personalEmail && !EMAIL_REGEX.test(formData.personalEmail.trim())) e.personalEmail = 'Invalid email format.';
    if (formData.emergencyContactNumber && !MOBILE_REGEX.test(formData.emergencyContactNumber.trim())) {
      e.emergencyContactNumber = 'Enter a valid 10-digit mobile number.';
    }

    if (formData.maritalStatus === 'Married' && !formData.marriageAnniversary) {
      e.marriageAnniversary = 'Marriage Anniversary is required when Married.';
    }

    if (!formData.bankAccountNumber.trim()) e.bankAccountNumber = 'Bank Account Number is required.';
    if (!formData.bankIfscCode.trim()) e.bankIfscCode = 'Bank IFSC Code is required.';
    else if (!IFSC_REGEX.test(formData.bankIfscCode.trim().toUpperCase())) e.bankIfscCode = 'Invalid IFSC code format.';

    if (!formData.nomineeDetails.name.trim()) e['nomineeDetails.name'] = 'Nominee Name is required.';
    if (!formData.nomineeDetails.relationship.trim()) e['nomineeDetails.relationship'] = 'Relationship is required.';
    if (!formData.nomineeDetails.aadhaarNumber.trim()) {
      e['nomineeDetails.aadhaarNumber'] = 'Nominee Aadhaar ID is required.';
    } else if (!AADHAAR_REGEX.test(formData.nomineeDetails.aadhaarNumber.trim())) {
      e['nomineeDetails.aadhaarNumber'] = 'Nominee Aadhaar must be 12 numeric digits.';
    }
    if (formData.nomineeDetails.bankIfscCode && !IFSC_REGEX.test(formData.nomineeDetails.bankIfscCode.trim().toUpperCase())) {
      e['nomineeDetails.bankIfscCode'] = 'Invalid Nominee IFSC code format.';
    }

    if (formData.tdsApplicable === 'Yes' && !formData.tdsSection) {
      e.tdsSection = 'Select a TDS Section when TDS Applicable is Yes.';
    }
    if (!formData.billAllocationMethod) {
      e.billAllocationMethod = 'Bill Allocation Method is required.';
    }

    setFieldErrors(e);
    if (Object.keys(e).length > 0) {
      setSubmitError(Object.values(e)[0]);
      return false;
    }
    return true;
  };

  const handleSubmit = async (e) => {
    e?.preventDefault();
    if (submitting) return;
    if (!effectiveCompanyId) {
      setSubmitError('Please select an active company first.');
      return;
    }
    if (!validateClient()) return;

    setSubmitting(true);
    setSubmitError('');

    try {
      const payload = {
        ...formData,
        pan: formData.pan.trim().toUpperCase(),
        pfNumber: formData.pfNumber.trim().toUpperCase(),
        esicNumber: formData.esicNumber.trim().toUpperCase(),
        dinNumber: formData.dinNumber.trim().toUpperCase(),
        bankIfscCode: formData.bankIfscCode.trim().toUpperCase(),
        tdsApplicable: formData.tdsApplicable === 'Yes',
        tdsSection: formData.tdsApplicable === 'Yes' ? formData.tdsSection : '',
        dateOfLeaving: formData.dateOfLeaving || null,
        dateOfTransfer: formData.dateOfTransfer || null,
        dateOfRejoining: formData.dateOfRejoining || null,
        marriageAnniversary: formData.maritalStatus === 'Married' ? formData.marriageAnniversary : null,
        branchId: formData.branchId || null,
        reportingManagerId: formData.reportingManagerId || null,
        salaryPayableLedgerId: formData.salaryPayableLedgerId || null,
        costCentreId: formData.costCentreId || null,
        nomineeDetails: {
          ...formData.nomineeDetails,
          bankIfscCode: formData.nomineeDetails.bankIfscCode.trim().toUpperCase(),
        },
      };

      const res = isEditing
        ? await employeesApi.update(effectiveCompanyId, activeEmployee._id, payload)
        : await employeesApi.create(effectiveCompanyId, payload);

      const saved = res?.data || res?.employee || res;
      onSuccess?.(saved);
      onClose();
    } catch (err) {
      const fe = err?.details?.fieldErrors;
      if (fe && typeof fe === 'object') setFieldErrors(fe);
      setSubmitError(err?.message || 'Failed to save employee record.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={() => !submitting && onClose()}
        title={
          isEditing
            ? `Edit Employee: ${activeEmployee?.fullName} (${activeEmployee?.employeeCode})`
            : 'Add New Employee'
        }
        maxWidth="960px"
        style={{ display: 'flex', flexDirection: 'column', maxHeight: 'min(92vh, calc(100vh - 2rem))' }}
      >
        <form onSubmit={handleSubmit} noValidate style={{ display: 'flex', flexDirection: 'column', minHeight: 0, flex: 1 }}>
          {/* Stepper Bar */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.35rem',
              padding: '0.8rem 1.25rem',
              borderBottom: '1px solid #e2e8f0',
              backgroundColor: '#f8fafc',
              overflowX: 'auto',
              flexShrink: 0,
            }}
          >
            {STEP_ITEMS.map((st, idx) => {
              const isCurrent = currentStep === st.id;
              const isDone = currentStep > st.id;
              return (
                <React.Fragment key={st.id}>
                  <button
                    type="button"
                    onClick={() => {
                      if (st.id <= currentStep || validateStepOnly(currentStep)) {
                        setCurrentStep(st.id);
                      }
                    }}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.45rem',
                      padding: '0.35rem 0.6rem',
                      borderRadius: '8px',
                      border: isCurrent ? '1px solid #bfdbfe' : '1px solid transparent',
                      backgroundColor: isCurrent ? '#eff6ff' : 'transparent',
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                      flexShrink: 0,
                    }}
                  >
                    <span
                      style={{
                        width: 24,
                        height: 24,
                        borderRadius: '50%',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '0.74rem',
                        fontWeight: 700,
                        backgroundColor: isCurrent ? '#2563eb' : isDone ? '#dbeafe' : '#e2e8f0',
                        color: isCurrent ? '#fff' : isDone ? '#1d4ed8' : '#475569',
                      }}
                    >
                      {isDone ? '✓' : st.id}
                    </span>
                    <span style={{ textAlign: 'left' }}>
                      <span style={{ display: 'block', fontSize: '0.76rem', fontWeight: isCurrent ? 700 : 600, color: isCurrent ? '#1d4ed8' : '#334155' }}>
                        {st.title}
                      </span>
                      <span style={{ display: 'block', fontSize: '0.65rem', color: '#64748b' }}>
                        {st.subtitle}
                      </span>
                    </span>
                  </button>
                  {idx < STEP_ITEMS.length - 1 && (
                    <span style={{ flex: 1, minWidth: 10, height: 2, backgroundColor: isDone ? '#60a5fa' : '#e2e8f0' }} />
                  )}
                </React.Fragment>
              );
            })}
          </div>

          <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '1.25rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '1.35rem' }}>
            {submitError && (
              <div
                style={{
                  padding: '0.7rem 0.95rem',
                  backgroundColor: '#fef2f2',
                  border: '1px solid #fecaca',
                  borderRadius: 6,
                  color: '#b91c1c',
                  fontSize: '0.83rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                }}
              >
                <AlertCircle size={16} />
                <span>{submitError}</span>
              </div>
            )}

            {/* 1. Basic Employee Details */}
            {currentStep === 1 && (
            <section>
              <SectionHeader icon={UserCheck} title="1. Basic Employee Details" subtitle="Identity & auto-generated codes" />
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.85rem' }}>
                <div>
                  <label className="form-label">Account Type <Lock size={11} /></label>
                  <input type="text" className="form-input" value={formData.accountType} readOnly disabled style={{ backgroundColor: '#f1f5f9' }} />
                </div>
                <div>
                  <label className="form-label">Employee Sub Type <span style={{ color: '#dc2626' }}>*</span></label>
                  <select className="form-input" value={formData.employeeSubType} onChange={(e) => setField('employeeSubType', e.target.value)}>
                    {EMPLOYEE_SUB_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                  <FieldError message={fieldErrors.employeeSubType} />
                </div>
                <div>
                  <label className="form-label">Employee ID <Lock size={11} /></label>
                  <div style={{ display: 'flex', gap: '0.35rem' }}>
                    <input
                      type="text"
                      className="form-input"
                      value={loadingCodes && !isEditing ? 'Generating...' : formData.employeeCode}
                      readOnly
                      disabled
                      style={{ flex: 1, backgroundColor: '#f1f5f9', fontFamily: 'monospace', fontWeight: 600 }}
                    />
                    {!isEditing && (
                      <button type="button" className="btn btn-secondary" style={{ padding: '0 0.55rem' }} onClick={() => fetchPreviewCodes(formData.branchId)} title="Refresh codes">
                        <RefreshCw size={13} />
                      </button>
                    )}
                  </div>
                </div>
                <div>
                  <label className="form-label">Accounting Code <Lock size={11} /></label>
                  <input
                    type="text"
                    className="form-input"
                    value={loadingCodes && !isEditing ? 'Generating...' : formData.accountingCode || 'Auto-generated'}
                    readOnly
                    disabled
                    style={{ backgroundColor: '#f1f5f9', fontFamily: 'monospace', fontWeight: 600 }}
                  />
                </div>
                <div>
                  <label className="form-label">Employee Name <span style={{ color: '#dc2626' }}>*</span></label>
                  <input type="text" className="form-input" value={formData.fullName} onChange={(e) => setField('fullName', e.target.value)} placeholder="Full name" />
                  <FieldError message={fieldErrors.fullName} />
                </div>
                <div>
                  <label className="form-label">Father&apos;s Name / Spouse Name <span style={{ color: '#dc2626' }}>*</span></label>
                  <input type="text" className="form-input" value={formData.fatherOrSpouseName} onChange={(e) => setField('fatherOrSpouseName', e.target.value)} placeholder="Father's or Spouse Name" />
                  <FieldError message={fieldErrors.fatherOrSpouseName} />
                </div>
                <div>
                  <label className="form-label">Date of Birth <span style={{ color: '#dc2626' }}>*</span></label>
                  <input type="date" className="form-input" value={formData.dateOfBirth} onChange={(e) => setField('dateOfBirth', e.target.value)} />
                  <FieldError message={fieldErrors.dateOfBirth} />
                </div>
                <div>
                  <label className="form-label">Gender</label>
                  <select className="form-input" value={formData.gender} onChange={(e) => setField('gender', e.target.value)}>
                    <option value="">Select</option>
                    {GENDERS.map((g) => <option key={g} value={g}>{g}</option>)}
                  </select>
                </div>
              </div>
            </section>
            )}

            {/* 2. Employment Details */}
            {currentStep === 1 && (
            <section>
              <SectionHeader icon={Briefcase} title="2. Employment Details" subtitle="Dates, role, location & auto-calculated tenure" />
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.85rem' }}>
                <div>
                  <label className="form-label">Operating Branch</label>
                  <select className="form-input" value={formData.branchId} onChange={(e) => setField('branchId', e.target.value)}>
                    <option value="">All Branches / Head Office</option>
                    {branches.map((b) => <option key={b._id} value={b._id}>{b.name} ({b.code})</option>)}
                  </select>
                </div>
                <div>
                  <label className="form-label">Department</label>
                  <select className="form-input" value={formData.department} onChange={(e) => setField('department', e.target.value)}>
                    {DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
                  </select>
                </div>
                <div>
                  <label className="form-label">Designation <span style={{ color: '#dc2626' }}>*</span></label>
                  <input type="text" className="form-input" value={formData.designation} onChange={(e) => setField('designation', e.target.value)} placeholder="e.g. Accountant" />
                  <FieldError message={fieldErrors.designation} />
                </div>
                <div>
                  <label className="form-label">Work Location <span style={{ color: '#dc2626' }}>*</span></label>
                  <select className="form-input" value={formData.workLocation} onChange={(e) => setField('workLocation', e.target.value)}>
                    {WORK_LOCATIONS.map((w) => <option key={w} value={w}>{w}</option>)}
                  </select>
                  <FieldError message={fieldErrors.workLocation} />
                </div>
                <div>
                  <label className="form-label">Date of Joining <span style={{ color: '#dc2626' }}>*</span></label>
                  <input type="date" className="form-input" value={formData.joiningDate} onChange={(e) => setField('joiningDate', e.target.value)} />
                  <FieldError message={fieldErrors.joiningDate} />
                </div>
                <div>
                  <label className="form-label">Date of Appointment <span style={{ color: '#dc2626' }}>*</span></label>
                  <input type="date" className="form-input" value={formData.dateOfAppointment} onChange={(e) => setField('dateOfAppointment', e.target.value)} />
                  <FieldError message={fieldErrors.dateOfAppointment} />
                </div>
                <div>
                  <label className="form-label">Date of Leaving</label>
                  <input type="date" className="form-input" value={formData.dateOfLeaving} onChange={(e) => setField('dateOfLeaving', e.target.value)} />
                  <FieldError message={fieldErrors.dateOfLeaving} />
                </div>
                <div>
                  <label className="form-label">Date of Transfer</label>
                  <input type="date" className="form-input" value={formData.dateOfTransfer} onChange={(e) => setField('dateOfTransfer', e.target.value)} />
                </div>
                <div>
                  <label className="form-label">Date of Re-joining</label>
                  <input type="date" className="form-input" value={formData.dateOfRejoining} onChange={(e) => setField('dateOfRejoining', e.target.value)} />
                  <FieldError message={fieldErrors.dateOfRejoining} />
                </div>
                <div>
                  <label className="form-label">Number of Years Worked <Lock size={11} /></label>
                  <input type="text" className="form-input" value={`${yearsWorkedPreview} yrs`} readOnly disabled style={{ backgroundColor: '#f1f5f9', fontWeight: 600 }} />
                </div>
                <div>
                  <label className="form-label">Employment Type</label>
                  <select className="form-input" value={formData.employmentType} onChange={(e) => setField('employmentType', e.target.value)}>
                    {EMPLOYMENT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className="form-label">Employment Status</label>
                  <select className="form-input" value={formData.employmentStatus} onChange={(e) => setField('employmentStatus', e.target.value)}>
                    {EMPLOYMENT_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div>
                  <label className="form-label">Reporting Manager</label>
                  <select className="form-input" value={formData.reportingManagerId} onChange={(e) => setField('reportingManagerId', e.target.value)}>
                    <option value="">None / Direct Executive</option>
                    {managers.map((m) => <option key={m._id} value={m._id}>{m.fullName} ({m.employeeCode})</option>)}
                  </select>
                </div>
              </div>
            </section>
            )}

            {/* 3. Employee Identification */}
            {currentStep === 2 && (
            <section>
              <SectionHeader icon={ShieldCheck} title="3. Employee Identification" subtitle="Statutory IDs with masking controls" />
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.85rem' }}>
                <div>
                  <label className="form-label">PAN <span style={{ color: '#dc2626' }}>*</span></label>
                  <div style={{ display: 'flex', gap: '0.3rem' }}>
                    <input type={showPan ? 'text' : 'password'} className="form-input" value={formData.pan} onChange={(e) => setField('pan', e.target.value.toUpperCase().slice(0, 10))} placeholder="ABCDE1234F" style={{ fontFamily: 'monospace', flex: 1 }} />
                    <button type="button" className="btn btn-secondary" style={{ padding: '0 0.5rem' }} onClick={() => setShowPan((v) => !v)} title="Toggle PAN visibility">
                      {showPan ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  </div>
                  <FieldError message={fieldErrors.pan} />
                </div>
                <div>
                  <label className="form-label">Aadhaar Number <span style={{ color: '#dc2626' }}>*</span></label>
                  <div style={{ display: 'flex', gap: '0.3rem' }}>
                    <input type={showAadhaar ? 'text' : 'password'} inputMode="numeric" className="form-input" value={formData.aadhaarNumber} onChange={(e) => setField('aadhaarNumber', e.target.value.replace(/\D/g, '').slice(0, 12))} placeholder="12-digit Aadhaar" style={{ fontFamily: 'monospace', flex: 1 }} />
                    <button type="button" className="btn btn-secondary" style={{ padding: '0 0.5rem' }} onClick={() => setShowAadhaar((v) => !v)} title="Toggle Aadhaar visibility">
                      {showAadhaar ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  </div>
                  <FieldError message={fieldErrors.aadhaarNumber} />
                </div>
                <div>
                  <label className="form-label">UAN</label>
                  <input type="text" inputMode="numeric" className="form-input" value={formData.uan} onChange={(e) => setField('uan', e.target.value.replace(/\D/g, '').slice(0, 12))} placeholder="12-digit UAN" style={{ fontFamily: 'monospace' }} />
                  <FieldError message={fieldErrors.uan} />
                </div>
                <div>
                  <label className="form-label">PF Number</label>
                  <input type="text" className="form-input" value={formData.pfNumber} onChange={(e) => setField('pfNumber', e.target.value.toUpperCase())} placeholder="Optional" style={{ fontFamily: 'monospace' }} />
                </div>
                <div>
                  <label className="form-label">ESIC Number</label>
                  <input type="text" className="form-input" value={formData.esicNumber} onChange={(e) => setField('esicNumber', e.target.value.toUpperCase())} placeholder="Optional" style={{ fontFamily: 'monospace' }} />
                </div>
                <div>
                  <label className="form-label">DIN Number</label>
                  <input type="text" inputMode="numeric" className="form-input" value={formData.dinNumber} onChange={(e) => setField('dinNumber', e.target.value.replace(/\D/g, '').slice(0, 8))} placeholder="8-digit DIN (optional)" style={{ fontFamily: 'monospace' }} />
                  <FieldError message={fieldErrors.dinNumber} />
                </div>
              </div>
            </section>
            )}

            {/* 4. Address & Contact Details */}
            {currentStep === 2 && (
            <section>
              <SectionHeader icon={MapPin} title="4. Address & Contact Details" subtitle="Permanent, communication & contact channels" />
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem', marginBottom: '0.85rem' }}>
                <div>
                  <label className="form-label">Permanent Address <span style={{ color: '#dc2626' }}>*</span></label>
                  <textarea rows={2} className="form-input" value={formData.permanentAddress} onChange={(e) => setField('permanentAddress', e.target.value)} placeholder="Permanent residential address" />
                  <FieldError message={fieldErrors.permanentAddress} />
                </div>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <label className="form-label" style={{ marginBottom: '0.2rem' }}>Communication Address <span style={{ color: '#dc2626' }}>*</span></label>
                    <label style={{ fontSize: '0.73rem', color: '#475569', display: 'inline-flex', alignItems: 'center', gap: '0.3rem', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={sameAsPermanent}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setSameAsPermanent(checked);
                          if (checked) setField('communicationAddress', formData.permanentAddress);
                        }}
                      />
                      Same as permanent
                    </label>
                  </div>
                  <textarea rows={2} className="form-input" value={formData.communicationAddress} onChange={(e) => { setSameAsPermanent(false); setField('communicationAddress', e.target.value); }} placeholder="Current communication address" />
                  <FieldError message={fieldErrors.communicationAddress} />
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))', gap: '0.85rem' }}>
                <div>
                  <label className="form-label">Country <span style={{ color: '#dc2626' }}>*</span></label>
                  <select className="form-input" value={formData.country} onChange={(e) => { setField('country', e.target.value); setField('state', ''); setField('district', ''); }}>
                    <option value="">Select Country</option>
                    {countryOptions.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                  <FieldError message={fieldErrors.country} />
                </div>
                <div>
                  <label className="form-label">State <span style={{ color: '#dc2626' }}>*</span></label>
                  <select className="form-input" value={formData.state} onChange={(e) => { setField('state', e.target.value); setField('district', ''); }}>
                    <option value="">Select State</option>
                    {stateOptions.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                  <FieldError message={fieldErrors.state} />
                </div>
                <div>
                  <label className="form-label">District <span style={{ color: '#dc2626' }}>*</span></label>
                  <input type="text" list="emp-district-list" className="form-input" value={formData.district} onChange={(e) => setField('district', e.target.value)} placeholder="Select or enter District" />
                  <datalist id="emp-district-list">
                    {districtOptions.map((d) => <option key={d} value={d} />)}
                  </datalist>
                  <FieldError message={fieldErrors.district} />
                </div>
                <div>
                  <label className="form-label">PIN Code <span style={{ color: '#dc2626' }}>*</span></label>
                  <input type="text" inputMode="numeric" className="form-input" value={formData.pincode} onChange={(e) => setField('pincode', formData.country.toLowerCase() === 'india' ? e.target.value.replace(/\D/g, '').slice(0, 6) : e.target.value.slice(0, 12))} placeholder="6-digit PIN" />
                  <FieldError message={fieldErrors.pincode} />
                </div>
                <div>
                  <label className="form-label">Mobile Number <span style={{ color: '#dc2626' }}>*</span></label>
                  <input type="text" inputMode="numeric" className="form-input" value={formData.mobile} onChange={(e) => setField('mobile', e.target.value.replace(/\D/g, '').slice(0, 10))} placeholder="10-digit mobile" />
                  <FieldError message={fieldErrors.mobile} />
                </div>
                <div>
                  <label className="form-label">Official Email</label>
                  <input type="email" className="form-input" value={formData.officialEmail} onChange={(e) => setField('officialEmail', e.target.value)} placeholder="Optional" />
                  <FieldError message={fieldErrors.officialEmail} />
                </div>
                <div>
                  <label className="form-label">Personal Email</label>
                  <input type="email" className="form-input" value={formData.personalEmail} onChange={(e) => setField('personalEmail', e.target.value)} placeholder="Optional" />
                  <FieldError message={fieldErrors.personalEmail} />
                </div>
              </div>
            </section>
            )}

            {/* 5. Personal & Family Details */}
            {currentStep === 3 && (
            <section>
              <SectionHeader icon={Users} title="5. Personal & Family Details" subtitle="Marital status & optional family details modal" />
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.85rem', alignItems: 'end' }}>
                <div>
                  <label className="form-label">Marital Status</label>
                  <select className="form-input" value={formData.maritalStatus} onChange={(e) => setField('maritalStatus', e.target.value)}>
                    <option value="">Select</option>
                    {MARITAL_STATUSES.map((m) => <option key={m} value={m}>{m}</option>)}
                  </select>
                </div>
                {formData.maritalStatus === 'Married' && (
                  <div>
                    <label className="form-label">Marriage Anniversary <span style={{ color: '#dc2626' }}>*</span></label>
                    <input type="date" className="form-input" value={formData.marriageAnniversary} onChange={(e) => setField('marriageAnniversary', e.target.value)} />
                    <FieldError message={fieldErrors.marriageAnniversary} />
                  </div>
                )}
                <div>
                  <button type="button" className="btn btn-secondary" onClick={() => setFamilyModalOpen(true)} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                    <Heart size={14} />
                    <span>{familySummaryCount > 0 ? `Family Details (${familySummaryCount} saved)` : 'Add / Edit Family Details'}</span>
                  </button>
                </div>
              </div>
            </section>
            )}

            {/* 6. Bank Details */}
            {currentStep === 4 && (
            <section>
              <SectionHeader icon={Landmark} title="6. Bank Details" subtitle="IFSC lookup with automatic Bank Name & Branch fill (manual fallback enabled)" />
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.85rem' }}>
                <div>
                  <label className="form-label">Bank Account Name</label>
                  <input type="text" className="form-input" value={formData.bankAccountName} onChange={(e) => { setBankNameTouched(true); setField('bankAccountName', e.target.value); }} placeholder="Auto-filled from Employee Name" />
                </div>
                <div>
                  <label className="form-label">Bank Account Number <span style={{ color: '#dc2626' }}>*</span></label>
                  <div style={{ display: 'flex', gap: '0.3rem' }}>
                    <input type={showBankAcct ? 'text' : 'password'} className="form-input" value={formData.bankAccountNumber} onChange={(e) => setField('bankAccountNumber', e.target.value.replace(/\s+/g, ''))} placeholder="Account number" style={{ fontFamily: 'monospace', flex: 1 }} />
                    <button type="button" className="btn btn-secondary" style={{ padding: '0 0.5rem' }} onClick={() => setShowBankAcct((v) => !v)} title="Toggle Account visibility">
                      {showBankAcct ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  </div>
                  <FieldError message={fieldErrors.bankAccountNumber} />
                </div>
                <div>
                  <label className="form-label">Bank IFSC Code <span style={{ color: '#dc2626' }}>*</span></label>
                  <div style={{ display: 'flex', gap: '0.3rem' }}>
                    <input type="text" className="form-input" value={formData.bankIfscCode} onChange={(e) => { setField('bankIfscCode', e.target.value.toUpperCase().slice(0, 11)); setIfscMessage({ type: '', text: '' }); }} placeholder="SBIN0001234" style={{ fontFamily: 'monospace', flex: 1 }} />
                    <button type="button" className="btn btn-secondary" onClick={handleLookupIfsc} disabled={ifscLoading} title="Lookup Bank & Branch" style={{ padding: '0 0.55rem' }}>
                      <Search size={14} />
                    </button>
                  </div>
                  <FieldError message={fieldErrors.bankIfscCode} />
                  {ifscMessage.text && (
                    <div style={{ fontSize: '0.72rem', marginTop: '0.2rem', color: ifscMessage.type === 'success' ? '#16a34a' : ifscMessage.type === 'error' ? '#dc2626' : '#b45309' }}>
                      {ifscMessage.text}
                    </div>
                  )}
                </div>
                <div>
                  <label className="form-label">Bank Name</label>
                  <input type="text" className="form-input" value={formData.bankName} onChange={(e) => setField('bankName', e.target.value)} placeholder="Auto-filled or manual" />
                </div>
                <div>
                  <label className="form-label">Bank Branch</label>
                  <input type="text" className="form-input" value={formData.bankBranch} onChange={(e) => setField('bankBranch', e.target.value)} placeholder="Auto-filled or manual" />
                </div>
              </div>
            </section>
            )}

            {/* 7. Nominee Details */}
            {currentStep === 4 && (
            <section>
              <SectionHeader icon={Users} title="7. Nominee Details" subtitle="Primary nominee identity and optional nominee bank details" />
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.85rem' }}>
                <div>
                  <label className="form-label">Nominee Name <span style={{ color: '#dc2626' }}>*</span></label>
                  <input type="text" className="form-input" value={formData.nomineeDetails.name} onChange={(e) => setNomineeField('name', e.target.value)} placeholder="Nominee full name" />
                  <FieldError message={fieldErrors['nomineeDetails.name']} />
                </div>
                <div>
                  <label className="form-label">Relationship with Employee <span style={{ color: '#dc2626' }}>*</span></label>
                  <select className="form-input" value={formData.nomineeDetails.relationship} onChange={(e) => setNomineeField('relationship', e.target.value)}>
                    <option value="">Select Relationship</option>
                    {NOMINEE_RELATIONSHIPS.map((r) => <option key={r} value={r}>{r}</option>)}
                  </select>
                  <FieldError message={fieldErrors['nomineeDetails.relationship']} />
                </div>
                <div>
                  <label className="form-label">Nominee Aadhaar ID <span style={{ color: '#dc2626' }}>*</span></label>
                  <div style={{ display: 'flex', gap: '0.3rem' }}>
                    <input type={showNomineeAadhaar ? 'text' : 'password'} inputMode="numeric" className="form-input" value={formData.nomineeDetails.aadhaarNumber} onChange={(e) => setNomineeField('aadhaarNumber', e.target.value.replace(/\D/g, '').slice(0, 12))} placeholder="12-digit Aadhaar" style={{ fontFamily: 'monospace', flex: 1 }} />
                    <button type="button" className="btn btn-secondary" style={{ padding: '0 0.5rem' }} onClick={() => setShowNomineeAadhaar((v) => !v)} title="Toggle Nominee Aadhaar visibility">
                      {showNomineeAadhaar ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  </div>
                  <FieldError message={fieldErrors['nomineeDetails.aadhaarNumber']} />
                </div>
                <div>
                  <label className="form-label">Nominee Bank Account Name</label>
                  <input type="text" className="form-input" value={formData.nomineeDetails.bankAccountName} onChange={(e) => setNomineeField('bankAccountName', e.target.value)} placeholder="Optional" />
                </div>
                <div>
                  <label className="form-label">Nominee Bank Account Number</label>
                  <div style={{ display: 'flex', gap: '0.3rem' }}>
                    <input type={showNomineeBankAcct ? 'text' : 'password'} className="form-input" value={formData.nomineeDetails.bankAccountNumber} onChange={(e) => setNomineeField('bankAccountNumber', e.target.value.replace(/\s+/g, ''))} placeholder="Optional" style={{ fontFamily: 'monospace', flex: 1 }} />
                    <button type="button" className="btn btn-secondary" style={{ padding: '0 0.5rem' }} onClick={() => setShowNomineeBankAcct((v) => !v)} title="Toggle Nominee Bank Account visibility">
                      {showNomineeBankAcct ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="form-label">Nominee Bank IFSC Code</label>
                  <input type="text" className="form-input" value={formData.nomineeDetails.bankIfscCode} onChange={(e) => setNomineeField('bankIfscCode', e.target.value.toUpperCase().slice(0, 11))} placeholder="Optional" style={{ fontFamily: 'monospace' }} />
                  <FieldError message={fieldErrors['nomineeDetails.bankIfscCode']} />
                </div>
                <div>
                  <label className="form-label">Nominee Branch</label>
                  <input type="text" className="form-input" value={formData.nomineeDetails.bankBranch} onChange={(e) => setNomineeField('bankBranch', e.target.value)} placeholder="Optional" />
                </div>
              </div>
            </section>
            )}

            {/* 8. Additional Insurance Details */}
            {currentStep === 5 && (
            <section>
              <SectionHeader icon={Shield} title="8. Additional Insurance Details" subtitle="Optional accidental and family medical insurance policies" />
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem' }}>
                <div>
                  <label className="form-label">Personal Accidental Policy</label>
                  <input type="text" className="form-input" value={formData.personalAccidentalPolicy} onChange={(e) => setField('personalAccidentalPolicy', e.target.value)} placeholder="Policy number / details (optional)" />
                </div>
                <div>
                  <label className="form-label">Family Medical Insurance Policy</label>
                  <input type="text" className="form-input" value={formData.familyMedicalInsurancePolicy} onChange={(e) => setField('familyMedicalInsurancePolicy', e.target.value)} placeholder="Policy number / details (optional)" />
                </div>
              </div>
            </section>
            )}

            {/* 9. Accounting & TDS Configuration */}
            {currentStep === 5 && (
            <section>
              <SectionHeader icon={FileText} title="9. Accounting & TDS Configuration" subtitle="TDS applicability, Bill Allocation Method & existing ledger mappings" />
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.85rem' }}>
                <div>
                  <label className="form-label">TDS Applicable <span style={{ color: '#dc2626' }}>*</span></label>
                  <select className="form-input" value={formData.tdsApplicable} onChange={(e) => setField('tdsApplicable', e.target.value)}>
                    <option value="No">No</option>
                    <option value="Yes">Yes</option>
                  </select>
                  <FieldError message={fieldErrors.tdsApplicable} />
                </div>
                {formData.tdsApplicable === 'Yes' && (
                  <div>
                    <label className="form-label">TDS Under Section <span style={{ color: '#dc2626' }}>*</span></label>
                    <select className="form-input" value={formData.tdsSection} onChange={(e) => setField('tdsSection', e.target.value)}>
                      <option value="">Select TDS Section</option>
                      {tdsSections.map((s) => (
                        <option key={s.id} value={s.tdsNature}>
                          {s.tdsNature} — {s.ruleName} ({s.tdsPercentage}%)
                        </option>
                      ))}
                    </select>
                    <FieldError message={fieldErrors.tdsSection} />
                  </div>
                )}
                <div>
                  <label className="form-label">Bill Allocation Method <span style={{ color: '#dc2626' }}>*</span></label>
                  <select className="form-input" value={formData.billAllocationMethod} onChange={(e) => setField('billAllocationMethod', e.target.value)}>
                    <option value="">Select Method</option>
                    {BILL_ALLOCATION_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
                  </select>
                  <FieldError message={fieldErrors.billAllocationMethod} />
                </div>
                <div>
                  <label className="form-label">Salary Payable Ledger</label>
                  <select className="form-input" value={formData.salaryPayableLedgerId} onChange={(e) => setField('salaryPayableLedgerId', e.target.value)}>
                    <option value="">Default / Unassigned</option>
                    {ledgers.map((l) => <option key={l._id} value={l._id}>{l.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="form-label">Cost Centre</label>
                  <select className="form-input" value={formData.costCentreId} onChange={(e) => setField('costCentreId', e.target.value)}>
                    <option value="">Corporate General</option>
                    {costCentres.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
                  </select>
                </div>
              </div>
            </section>
            )}
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '0.65rem',
              padding: '0.85rem 1.5rem',
              borderTop: '1px solid #e2e8f0',
              backgroundColor: '#f8fafc',
            }}
          >
            <span style={{ fontSize: '0.78rem', color: '#64748b', fontWeight: 500 }}>
              Step {currentStep} of {STEP_ITEMS.length}
            </span>
            <div style={{ display: 'inline-flex', gap: '0.55rem' }}>
              <button type="button" className="btn btn-secondary" disabled={submitting} onClick={onClose}>
                Cancel
              </button>
              {currentStep > 1 && (
                <button type="button" className="btn btn-secondary" disabled={submitting} onClick={handlePrevStep}>
                  Back
                </button>
              )}
              {currentStep < STEP_ITEMS.length ? (
                <button type="button" className="btn btn-primary" onClick={handleNextStep}>
                  Next
                </button>
              ) : (
                <button type="submit" className="btn btn-primary" disabled={submitting}>
                  {submitting ? 'Saving...' : isEditing ? 'Update Employee' : 'Save Employee'}
                </button>
              )}
            </div>
          </div>
        </form>
      </Modal>

      <EmployeeFamilyDetailsModal
        isOpen={familyModalOpen}
        onClose={() => setFamilyModalOpen(false)}
        initialValue={formData.familyDetails}
        onSave={(savedFamily) => setFormData((prev) => ({ ...prev, familyDetails: savedFamily }))}
      />
    </>
  );
}
