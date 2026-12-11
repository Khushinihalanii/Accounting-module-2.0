import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import Modal from '../../components/common/Modal.jsx';
import { useCompany } from '../../context/CompanyContext.jsx';
import { employeeFinancialProfilesApi } from '../../api/employeeFinancialProfiles.js';
import { employeesApi } from '../../api/employees.js';
import { listLedgers } from '../../api/ledgers.js';
import { listBranches } from '../../api/branches.js';
import { costCentresApi } from '../../api/costCentres.js';
import { useSyncNotification } from '../../context/NotificationContext.jsx';
import {
  CreditCard,
  UserCheck,
  Building,
  DollarSign,
  Landmark,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Info,
  Lock,
  ChevronRight,
  ChevronLeft,
  Check,
  Eye,
  EyeOff,
  Briefcase,
  Layers,
  Wallet,
} from 'lucide-react';

const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;

const STEPS = [
  { id: 1, label: 'Employee', icon: UserCheck, subtitle: 'Selection & Status' },
  { id: 2, label: 'Salary Structure', icon: DollarSign, subtitle: 'CTC & Net Pay' },
  { id: 3, label: 'Bank & Payment', icon: Landmark, subtitle: 'Disbursement Details' },
  { id: 4, label: 'Accounting Config', icon: CreditCard, subtitle: 'Ledgers & Review' },
];

const SALARY_TYPES = ['Monthly', 'Annual'];
const PAYMENT_MODES = ['Bank Transfer', 'NEFT / RTGS', 'Cheque', 'UPI', 'Cash'];
const PAYMENT_TERMS_OPTIONS = ['Monthly 1st', 'Monthly 5th', 'Monthly 7th', 'Monthly 10th', 'Monthly Last Day', 'Immediate'];

export default function EmployeeFinancialProfileFormModal({
  isOpen,
  onClose,
  companyId,
  selectedCompany,
  initialProfile = null,
  profile = null,
  preselectedEmployeeId = null,
  onSuccess,
}) {
  const { selectedCompany: contextCompany } = useCompany() || {};
  const activeProfile = initialProfile || profile;
  const isEditing = Boolean(activeProfile?._id);
  const effectiveCompanyId =
    companyId ||
    selectedCompany?._id ||
    contextCompany?._id ||
    (typeof window !== 'undefined' ? localStorage.getItem('fids_active_company_id') : '') ||
    '';

  // Stepper State
  const [currentStep, setCurrentStep] = useState(1);
  const [stepError, setStepError] = useState(null);

  useSyncNotification(stepError, 'error', 'Financial Profile Validation');

  // Form State
  const [formData, setFormData] = useState({
    profileCode: '',
    employeeId: '',
    salaryType: 'Monthly',
    ctc: '',
    basicSalary: '',
    hra: '',
    da: '',
    otherAllowances: '',
    pfDeduction: '',
    professionalTax: '',
    tdsDeduction: '',
    otherDeductions: '',
    effectiveFrom: new Date().toISOString().slice(0, 10),
    effectiveTo: '',
    bankName: '',
    accountHolderName: '',
    accountNumber: '',
    ifscCode: '',
    bankBranch: '',
    paymentMode: 'Bank Transfer',
    salaryPayableLedgerId: '',
    staffAdvanceLedgerId: '',
    staffLoanLedgerId: '',
    reimbursementPayableLedgerId: '',
    branchId: '',
    costCentreId: '',
    paymentTerms: 'Monthly 1st',
    status: 'Active',
    remarks: '',
  });

  const [showAccountNo, setShowAccountNo] = useState(false);
  const [employees, setEmployees] = useState([]);
  const [branches, setBranches] = useState([]);
  const [ledgers, setLedgers] = useState([]);
  const [costCentres, setCostCentres] = useState([]);
  const [loadingCode, setLoadingCode] = useState(false);
  const [codeError, setCodeError] = useState('');
  const [selectedEmpDetail, setSelectedEmpDetail] = useState(null);
  const [duplicateProfileWarning, setDuplicateProfileWarning] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const codeRequestSeqRef = useRef(0);

  // Derived selected employee object for metadata display (prefers freshly fetched Employee Master detail)
  const selectedEmpObj = useMemo(() => {
    const fromList = employees.find((e) => String(e._id) === String(formData.employeeId)) || null;
    if (selectedEmpDetail && String(selectedEmpDetail._id) === String(formData.employeeId)) {
      return selectedEmpDetail;
    }
    return fromList;
  }, [employees, selectedEmpDetail, formData.employeeId]);

  // Dynamic Salary Calculations
  const calcGross = useMemo(() => {
    const basic = Math.max(0, Number(formData.basicSalary) || 0);
    const h = Math.max(0, Number(formData.hra) || 0);
    const d = Math.max(0, Number(formData.da) || 0);
    const other = Math.max(0, Number(formData.otherAllowances) || 0);
    return basic + h + d + other;
  }, [formData.basicSalary, formData.hra, formData.da, formData.otherAllowances]);

  const calcTotalDeductions = useMemo(() => {
    const pf = Math.max(0, Number(formData.pfDeduction) || 0);
    const pt = Math.max(0, Number(formData.professionalTax) || 0);
    const tds = Math.max(0, Number(formData.tdsDeduction) || 0);
    const other = Math.max(0, Number(formData.otherDeductions) || 0);
    return pf + pt + tds + other;
  }, [formData.pfDeduction, formData.professionalTax, formData.tdsDeduction, formData.otherDeductions]);

  const calcNet = useMemo(() => {
    return Math.max(0, calcGross - calcTotalDeductions);
  }, [calcGross, calcTotalDeductions]);

  // Fetch next profile code from backend
  const fetchNextCode = useCallback(async () => {
    if (isEditing) return;
    if (!effectiveCompanyId) {
      setCodeError('Company selection is required to generate a Profile Code.');
      return;
    }
    const reqSeq = ++codeRequestSeqRef.current;
    setLoadingCode(true);
    setCodeError('');
    try {
      const res = await employeeFinancialProfilesApi.getNextCode(effectiveCompanyId);
      if (reqSeq !== codeRequestSeqRef.current) return;
      const nextCode = res?.nextCode || res?.data?.nextCode || '';
      if (nextCode) {
        setFormData((prev) => ({ ...prev, profileCode: nextCode }));
      } else {
        setCodeError('Unable to generate Profile Code. Please retry.');
      }
    } catch (err) {
      if (reqSeq === codeRequestSeqRef.current) {
        setCodeError(err?.message || 'Failed to generate Profile Code.');
      }
    } finally {
      if (reqSeq === codeRequestSeqRef.current) {
        setLoadingCode(false);
      }
    }
  }, [effectiveCompanyId, isEditing]);

  // Load dropdown options
  useEffect(() => {
    if (!isOpen || !effectiveCompanyId) return;

    let mounted = true;

    async function loadOptions() {
      try {
        const [empRes, branchRes, ledgerRes, ccRes] = await Promise.allSettled([
          employeesApi.list(effectiveCompanyId, { limit: 150 }),
          listBranches(effectiveCompanyId),
          listLedgers(effectiveCompanyId),
          costCentresApi.list(effectiveCompanyId),
        ]);

        if (!mounted) return;

        if (empRes.status === 'fulfilled') {
          const val = empRes.value;
          const empList = Array.isArray(val) ? val : val?.employees || val?.data?.employees || val?.data || [];
          setEmployees(Array.isArray(empList) ? empList : []);
        }
        if (branchRes.status === 'fulfilled') {
          const val = branchRes.value;
          const bList = Array.isArray(val) ? val : val?.branches || val?.data?.branches || val?.data || [];
          setBranches(Array.isArray(bList) ? bList : []);
        }
        if (ledgerRes.status === 'fulfilled') {
          const val = ledgerRes.value;
          const lList = Array.isArray(val) ? val : val?.ledgers || val?.data?.ledgers || val?.data || [];
          setLedgers(Array.isArray(lList) ? lList : []);
        }
        if (ccRes.status === 'fulfilled') {
          const val = ccRes.value;
          const ccList = Array.isArray(val) ? val : val?.centres || val?.data?.centres || val?.data || [];
          setCostCentres(Array.isArray(ccList) ? ccList : []);
        }
      } catch (err) {
        console.error('Error loading options:', err);
      }
    }

    loadOptions();

    // Populate data
    if (activeProfile) {
      const empIdVal =
        typeof activeProfile.employeeId === 'object'
          ? activeProfile.employeeId?._id || ''
          : activeProfile.employeeId || '';

      setFormData({
        profileCode: activeProfile.profileCode || '',
        employeeId: empIdVal,
        salaryType: activeProfile.salaryType || 'Monthly',
        ctc: activeProfile.ctc ?? '',
        basicSalary: activeProfile.basicSalary ?? '',
        hra: activeProfile.hra ?? '',
        da: activeProfile.da ?? '',
        otherAllowances: activeProfile.otherAllowances ?? '',
        pfDeduction: activeProfile.pfDeduction ?? '',
        professionalTax: activeProfile.professionalTax ?? '',
        tdsDeduction: activeProfile.tdsDeduction ?? '',
        otherDeductions: activeProfile.otherDeductions ?? '',
        effectiveFrom: activeProfile.effectiveFrom
          ? new Date(activeProfile.effectiveFrom).toISOString().slice(0, 10)
          : new Date().toISOString().slice(0, 10),
        effectiveTo: activeProfile.effectiveTo
          ? new Date(activeProfile.effectiveTo).toISOString().slice(0, 10)
          : '',
        bankName: activeProfile.bankName || '',
        accountHolderName: activeProfile.accountHolderName || '',
        accountNumber: activeProfile.accountNumber || '',
        ifscCode: activeProfile.ifscCode || '',
        bankBranch: activeProfile.bankBranch || '',
        paymentMode: activeProfile.paymentMode || 'Bank Transfer',
        salaryPayableLedgerId:
          typeof activeProfile.salaryPayableLedgerId === 'object'
            ? activeProfile.salaryPayableLedgerId?._id || ''
            : activeProfile.salaryPayableLedgerId || '',
        staffAdvanceLedgerId:
          typeof activeProfile.staffAdvanceLedgerId === 'object'
            ? activeProfile.staffAdvanceLedgerId?._id || ''
            : activeProfile.staffAdvanceLedgerId || '',
        staffLoanLedgerId:
          typeof activeProfile.staffLoanLedgerId === 'object'
            ? activeProfile.staffLoanLedgerId?._id || ''
            : activeProfile.staffLoanLedgerId || '',
        reimbursementPayableLedgerId:
          typeof activeProfile.reimbursementPayableLedgerId === 'object'
            ? activeProfile.reimbursementPayableLedgerId?._id || ''
            : activeProfile.reimbursementPayableLedgerId || '',
        branchId:
          typeof activeProfile.branchId === 'object'
            ? activeProfile.branchId?._id || ''
            : activeProfile.branchId || '',
        costCentreId:
          typeof activeProfile.costCentreId === 'object'
            ? activeProfile.costCentreId?._id || ''
            : activeProfile.costCentreId || '',
        paymentTerms: activeProfile.paymentTerms || 'Monthly 1st',
        status: activeProfile.status || 'Active',
        remarks: activeProfile.remarks || '',
      });
    } else {
      setFormData({
        profileCode: '',
        employeeId: preselectedEmployeeId || '',
        salaryType: 'Monthly',
        ctc: '',
        basicSalary: '',
        hra: '',
        da: '',
        otherAllowances: '',
        pfDeduction: '',
        professionalTax: '',
        tdsDeduction: '',
        otherDeductions: '',
        effectiveFrom: new Date().toISOString().slice(0, 10),
        effectiveTo: '',
        bankName: '',
        accountHolderName: '',
        accountNumber: '',
        ifscCode: '',
        bankBranch: '',
        paymentMode: 'Bank Transfer',
        salaryPayableLedgerId: '',
        staffAdvanceLedgerId: '',
        staffLoanLedgerId: '',
        reimbursementPayableLedgerId: '',
        branchId: '',
        costCentreId: '',
        paymentTerms: 'Monthly 1st',
        status: 'Active',
        remarks: '',
      });
      fetchNextCode();
    }

    setCurrentStep(1);
    setStepError(null);
    setSelectedEmpDetail(null);
    setDuplicateProfileWarning('');

    return () => {
      mounted = false;
    };
  }, [isOpen, effectiveCompanyId, activeProfile, preselectedEmployeeId, fetchNextCode]);

  // Automatically fetch Employee Master details & check duplicate active profiles when employee is selected
  const handleEmployeeChange = async (empId) => {
    const empFromList = employees.find((e) => String(e._id) === String(empId));
    setFormData((prev) => ({
      ...prev,
      employeeId: empId,
      accountHolderName: empFromList ? empFromList.fullName : prev.accountHolderName,
      branchId: empFromList?.branchId
        ? typeof empFromList.branchId === 'object'
          ? empFromList.branchId._id
          : empFromList.branchId
        : prev.branchId,
      salaryPayableLedgerId: empFromList?.salaryPayableLedgerId
        ? typeof empFromList.salaryPayableLedgerId === 'object'
          ? empFromList.salaryPayableLedgerId._id
          : empFromList.salaryPayableLedgerId
        : prev.salaryPayableLedgerId,
      costCentreId: empFromList?.costCentreId
        ? typeof empFromList.costCentreId === 'object'
          ? empFromList.costCentreId._id
          : empFromList.costCentreId
        : prev.costCentreId,
    }));
    setSelectedEmpDetail(null);
    setDuplicateProfileWarning('');
    setStepError(null);

    if (!empId || !effectiveCompanyId) return;

    try {
      const [detailRes, existingProfRes] = await Promise.allSettled([
        employeesApi.get(effectiveCompanyId, empId),
        !isEditing
          ? employeeFinancialProfilesApi.list(effectiveCompanyId, { employeeId: empId, status: 'Active', limit: 5 })
          : Promise.resolve(null),
      ]);

      if (detailRes.status === 'fulfilled' && detailRes.value) {
        const emp = detailRes.value?.employee || detailRes.value?.data || detailRes.value;
        if (emp?._id) {
          setSelectedEmpDetail(emp);
          setFormData((prev) => {
            if (String(prev.employeeId) !== String(empId)) return prev;
            return {
              ...prev,
              accountHolderName: prev.accountHolderName || emp.fullName || '',
              branchId: prev.branchId || (typeof emp.branchId === 'object' ? emp.branchId?._id : emp.branchId) || '',
              salaryPayableLedgerId:
                prev.salaryPayableLedgerId ||
                (typeof emp.salaryPayableLedgerId === 'object' ? emp.salaryPayableLedgerId?._id : emp.salaryPayableLedgerId) ||
                '',
              costCentreId:
                prev.costCentreId ||
                (typeof emp.costCentreId === 'object' ? emp.costCentreId?._id : emp.costCentreId) ||
                '',
            };
          });
        }
      }

      if (!isEditing && existingProfRes.status === 'fulfilled' && existingProfRes.value) {
        const val = existingProfRes.value;
        const activeList = Array.isArray(val) ? val : val?.profiles || val?.data?.profiles || val?.data || [];
        const existingActive = activeList.find((p) => p.status === 'Active');
        if (existingActive) {
          setDuplicateProfileWarning(
            `This employee already has an active financial profile (${existingActive.profileCode}). Deactivate or edit the existing profile before creating a new Active profile.`
          );
        }
      }
    } catch {
      // Fall back cleanly to employee list metadata
    }
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    setStepError(null);
  };

  // Step Validations
  const validateStep = (step) => {
    if (step === 1) {
      if (!formData.employeeId) {
        setStepError('Please select an employee.');
        return false;
      }
    }

    if (step === 2) {
      if (!formData.basicSalary || Number(formData.basicSalary) < 0) {
        setStepError('Basic Salary cannot be empty or negative.');
        return false;
      }
      if (calcNet < 0) {
        setStepError('Net Salary cannot be negative. Deductions exceed Gross Salary.');
        return false;
      }
      if (!formData.effectiveFrom) {
        setStepError('Effective From date is required.');
        return false;
      }
    }

    if (step === 3) {
      if (formData.ifscCode && !IFSC_REGEX.test(formData.ifscCode.trim().toUpperCase())) {
        setStepError('IFSC Code must follow standard format (e.g. HDFC0001234, 11 alphanumeric characters with 5th character 0).');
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

  // Submit Handler
  const handleSubmit = async (e) => {
    if (e) e.preventDefault();
    if (!effectiveCompanyId) {
      setStepError('Please select an active company before saving a financial profile.');
      return;
    }
    if (!validateStep(1) || !validateStep(2) || !validateStep(3)) return;

    setSubmitting(true);
    setStepError(null);

    try {
      const payload = {
        employeeId: formData.employeeId,
        salaryType: formData.salaryType,
        ctc: Number(formData.ctc) || (formData.salaryType === 'Annual' ? calcGross : calcGross * 12),
        basicSalary: Number(formData.basicSalary) || 0,
        hra: Number(formData.hra) || 0,
        da: Number(formData.da) || 0,
        otherAllowances: Number(formData.otherAllowances) || 0,
        pfDeduction: Number(formData.pfDeduction) || 0,
        professionalTax: Number(formData.professionalTax) || 0,
        tdsDeduction: Number(formData.tdsDeduction) || 0,
        otherDeductions: Number(formData.otherDeductions) || 0,
        effectiveFrom: formData.effectiveFrom,
        effectiveTo: formData.effectiveTo || null,
        bankName: formData.bankName.trim(),
        accountHolderName: formData.accountHolderName.trim() || (selectedEmpObj ? selectedEmpObj.fullName : ''),
        accountNumber: formData.accountNumber.trim(),
        ifscCode: formData.ifscCode.trim().toUpperCase(),
        bankBranch: formData.bankBranch.trim(),
        paymentMode: formData.paymentMode,
        salaryPayableLedgerId: formData.salaryPayableLedgerId || null,
        staffAdvanceLedgerId: formData.staffAdvanceLedgerId || null,
        staffLoanLedgerId: formData.staffLoanLedgerId || null,
        reimbursementPayableLedgerId: formData.reimbursementPayableLedgerId || null,
        branchId: formData.branchId || null,
        costCentreId: formData.costCentreId || null,
        paymentTerms: formData.paymentTerms,
        status: formData.status,
        remarks: formData.remarks.trim(),
      };

      let res;
      if (isEditing) {
        res = await employeeFinancialProfilesApi.update(effectiveCompanyId, activeProfile._id, payload);
      } else {
        res = await employeeFinancialProfilesApi.create(effectiveCompanyId, payload);
      }

      const savedProfile = res?.data || res?.profile || res;
      onSuccess?.(savedProfile);
      onClose();
    } catch (err) {
      setStepError(err?.message || 'Network error saving financial profile.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? `Edit Financial Profile: ${formData.profileCode}` : 'Create Employee Financial Profile'}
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
                  <div>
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

        {/* STEP 1: Employee Selection */}
        {currentStep === 1 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <h4 style={{ margin: 0, fontSize: '0.95rem', color: '#1e293b', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <UserCheck size={18} color="#7c3aed" /> Select Employee & Profile Identifier
            </h4>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
              {/* Profile Code (Auto-generated & Locked) */}
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
                  Profile Code <Lock size={12} style={{ display: 'inline', color: '#64748b' }} />
                </label>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <input
                    type="text"
                    value={loadingCode ? 'Generating code...' : formData.profileCode}
                    placeholder={loadingCode ? 'Generating code...' : 'Auto-generated'}
                    readOnly
                    disabled
                    aria-busy={loadingCode}
                    style={{
                      flex: 1,
                      padding: '0.45rem 0.75rem',
                      borderRadius: 6,
                      border: codeError ? '1px solid #fca5a5' : '1px solid #cbd5e1',
                      backgroundColor: '#f1f5f9',
                      color: loadingCode ? '#64748b' : '#0f172a',
                      fontFamily: 'monospace',
                      fontWeight: 600,
                      cursor: 'not-allowed',
                    }}
                  />
                  {!isEditing && (
                    <button
                      type="button"
                      onClick={fetchNextCode}
                      disabled={loadingCode || !effectiveCompanyId}
                      title="Refresh next sequential code"
                      aria-label="Refresh next sequential profile code"
                      style={{
                        padding: '0.45rem 0.65rem',
                        borderRadius: 6,
                        border: '1px solid #cbd5e1',
                        backgroundColor: '#fff',
                        cursor: loadingCode ? 'wait' : 'pointer',
                      }}
                    >
                      <RefreshCw size={14} className={loadingCode ? 'spin' : ''} />
                    </button>
                  )}
                </div>
                {codeError ? (
                  <span style={{ fontSize: '0.72rem', color: '#dc2626', display: 'block', marginTop: '0.2rem' }}>
                    {codeError}
                  </span>
                ) : (
                  <span style={{ fontSize: '0.72rem', color: '#64748b' }}>
                    {loadingCode
                      ? 'Fetching next sequential company profile code...'
                      : 'Auto-sequenced permanent financial profile identifier.'}
                  </span>
                )}
              </div>

              {/* Employee Selection */}
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
                  Select Employee <span style={{ color: '#ef4444' }}>*</span>
                </label>
                <select
                  name="employeeId"
                  value={formData.employeeId}
                  onChange={(e) => handleEmployeeChange(e.target.value)}
                  disabled={isEditing}
                  style={{
                    width: '100%',
                    padding: '0.45rem 0.75rem',
                    borderRadius: 6,
                    border: '1px solid #cbd5e1',
                    backgroundColor: isEditing ? '#f1f5f9' : '#fff',
                    fontSize: '0.85rem',
                    fontWeight: 500,
                  }}
                >
                  <option value="">-- Choose Employee --</option>
                  {employees.map((emp) => (
                    <option key={emp._id} value={emp._id}>
                      {emp.fullName} ({emp.employeeCode}) — {emp.department}
                    </option>
                  ))}
                </select>
                <span style={{ fontSize: '0.72rem', color: '#64748b' }}>
                  Loads personnel details from Employee Master.
                </span>
              </div>

              {/* Profile Status */}
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
                  Profile Status
                </label>
                <select
                  name="status"
                  value={formData.status}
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
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </div>
            </div>

            {/* Duplicate active profile warning */}
            {duplicateProfileWarning && (
              <div
                role="alert"
                style={{
                  padding: '0.7rem 0.95rem',
                  borderRadius: 6,
                  backgroundColor: '#fffbeb',
                  border: '1px solid #fde68a',
                  color: '#92400e',
                  fontSize: '0.8rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                }}
              >
                <AlertCircle size={16} style={{ flexShrink: 0 }} />
                <span>{duplicateProfileWarning}</span>
              </div>
            )}

            {/* Auto-populated Employee Details Card */}
            {selectedEmpObj && (
              <div
                style={{
                  backgroundColor: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: 8,
                  padding: '1rem',
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                  gap: '0.75rem',
                  fontSize: '0.8rem',
                }}
              >
                <div>
                  <span style={{ color: '#64748b', display: 'block', fontSize: '0.72rem' }}>Department:</span>
                  <strong style={{ color: '#1e293b' }}>{selectedEmpObj.department || '—'}</strong>
                </div>
                <div>
                  <span style={{ color: '#64748b', display: 'block', fontSize: '0.72rem' }}>Designation:</span>
                  <strong style={{ color: '#1e293b' }}>{selectedEmpObj.designation || 'Staff'}</strong>
                </div>
                <div>
                  <span style={{ color: '#64748b', display: 'block', fontSize: '0.72rem' }}>Mobile / Email:</span>
                  <span style={{ color: '#1e293b' }}>{selectedEmpObj.mobile || '—'}</span>
                </div>
                <div>
                  <span style={{ color: '#64748b', display: 'block', fontSize: '0.72rem' }}>PAN:</span>
                  <span style={{ fontFamily: 'monospace', fontWeight: 600, color: '#1e293b' }}>
                    {selectedEmpObj.maskedPan || selectedEmpObj.pan || '—'}
                  </span>
                </div>
              </div>
            )}
          </div>
        )}

        {/* STEP 2: Salary Structure */}
        {currentStep === 2 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h4 style={{ margin: 0, fontSize: '0.95rem', color: '#1e293b', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <DollarSign size={18} color="#10b981" /> Salary Structure & Deductions
              </h4>
              <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                <label style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: 500 }}>Cycle:</label>
                <select
                  name="salaryType"
                  value={formData.salaryType}
                  onChange={handleChange}
                  style={{
                    padding: '0.35rem 0.65rem',
                    borderRadius: 6,
                    border: '1px solid #cbd5e1',
                    fontSize: '0.8rem',
                    backgroundColor: '#fff',
                  }}
                >
                  {SALARY_TYPES.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Earnings Section */}
            <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem', backgroundColor: '#fff' }}>
              <h5 style={{ margin: '0 0 0.75rem', fontSize: '0.85rem', color: '#059669', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <Wallet size={16} /> Earnings & Allowances ({formData.salaryType})
              </h5>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.75rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: '#334155', marginBottom: '0.2rem' }}>
                    Basic Salary <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    name="basicSalary"
                    placeholder="0.00"
                    value={formData.basicSalary}
                    onChange={handleChange}
                    style={{ width: '100%', padding: '0.45rem 0.75rem', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: '0.85rem' }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: '#334155', marginBottom: '0.2rem' }}>
                    House Rent Allowance (HRA)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    name="hra"
                    placeholder="0.00"
                    value={formData.hra}
                    onChange={handleChange}
                    style={{ width: '100%', padding: '0.45rem 0.75rem', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: '0.85rem' }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: '#334155', marginBottom: '0.2rem' }}>
                    Dearness Allowance (DA)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    name="da"
                    placeholder="0.00"
                    value={formData.da}
                    onChange={handleChange}
                    style={{ width: '100%', padding: '0.45rem 0.75rem', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: '0.85rem' }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: '#334155', marginBottom: '0.2rem' }}>
                    Other Allowances / Special Pay
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    name="otherAllowances"
                    placeholder="0.00"
                    value={formData.otherAllowances}
                    onChange={handleChange}
                    style={{ width: '100%', padding: '0.45rem 0.75rem', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: '0.85rem' }}
                  />
                </div>
              </div>
            </div>

            {/* Deductions Section */}
            <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem', backgroundColor: '#fff' }}>
              <h5 style={{ margin: '0 0 0.75rem', fontSize: '0.85rem', color: '#dc2626', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <ShieldCheck size={16} /> Statutory & Standard Deductions ({formData.salaryType})
              </h5>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.75rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: '#334155', marginBottom: '0.2rem' }}>
                    Provident Fund (PF)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    name="pfDeduction"
                    placeholder="0.00"
                    value={formData.pfDeduction}
                    onChange={handleChange}
                    style={{ width: '100%', padding: '0.45rem 0.75rem', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: '0.85rem' }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: '#334155', marginBottom: '0.2rem' }}>
                    Professional Tax (PT)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    name="professionalTax"
                    placeholder="0.00"
                    value={formData.professionalTax}
                    onChange={handleChange}
                    style={{ width: '100%', padding: '0.45rem 0.75rem', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: '0.85rem' }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: '#334155', marginBottom: '0.2rem' }}>
                    TDS Deduction (Sec 192)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    name="tdsDeduction"
                    placeholder="0.00"
                    value={formData.tdsDeduction}
                    onChange={handleChange}
                    style={{ width: '100%', padding: '0.45rem 0.75rem', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: '0.85rem' }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: '#334155', marginBottom: '0.2rem' }}>
                    Other Deductions / Loan EMI
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    name="otherDeductions"
                    placeholder="0.00"
                    value={formData.otherDeductions}
                    onChange={handleChange}
                    style={{ width: '100%', padding: '0.45rem 0.75rem', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: '0.85rem' }}
                  />
                </div>
              </div>
            </div>

            {/* Live Calculation KPI Summary */}
            <div
              style={{
                backgroundColor: '#f8fafc',
                border: '1px solid #cbd5e1',
                borderRadius: 8,
                padding: '0.9rem',
                display: 'grid',
                gridTemplateColumns: 'repeat(3, 1fr)',
                gap: '1rem',
                textAlign: 'center',
              }}
            >
              <div>
                <span style={{ fontSize: '0.72rem', color: '#64748b', textTransform: 'uppercase', fontWeight: 600 }}>Gross Salary</span>
                <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#0f172a' }}>
                  ₹{calcGross.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </div>
              </div>

              <div>
                <span style={{ fontSize: '0.72rem', color: '#dc2626', textTransform: 'uppercase', fontWeight: 600 }}>Total Deductions</span>
                <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#dc2626' }}>
                  - ₹{calcTotalDeductions.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </div>
              </div>

              <div>
                <span style={{ fontSize: '0.72rem', color: '#059669', textTransform: 'uppercase', fontWeight: 600 }}>Net Take-Home Pay</span>
                <div style={{ fontSize: '1.3rem', fontWeight: 800, color: '#059669' }}>
                  ₹{calcNet.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </div>
              </div>
            </div>

            {/* Effective Dates & Annual CTC */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.75rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: '#334155', marginBottom: '0.2rem' }}>
                  Annual Cost to Company (CTC)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  name="ctc"
                  placeholder={String(formData.salaryType === 'Annual' ? calcGross : calcGross * 12)}
                  value={formData.ctc}
                  onChange={handleChange}
                  style={{ width: '100%', padding: '0.45rem 0.75rem', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: '0.85rem' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: '#334155', marginBottom: '0.2rem' }}>
                  Effective From <span style={{ color: '#ef4444' }}>*</span>
                </label>
                <input
                  type="date"
                  name="effectiveFrom"
                  value={formData.effectiveFrom}
                  onChange={handleChange}
                  required
                  style={{ width: '100%', padding: '0.45rem 0.75rem', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: '0.85rem' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: '#334155', marginBottom: '0.2rem' }}>
                  Effective To (Optional)
                </label>
                <input
                  type="date"
                  name="effectiveTo"
                  value={formData.effectiveTo}
                  onChange={handleChange}
                  style={{ width: '100%', padding: '0.45rem 0.75rem', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: '0.85rem' }}
                />
              </div>
            </div>
          </div>
        )}

        {/* STEP 3: Bank & Payment Information */}
        {currentStep === 3 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <h4 style={{ margin: 0, fontSize: '0.95rem', color: '#1e293b', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <Landmark size={18} color="#2563eb" /> Bank Details for Salary Credit
            </h4>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
                  Bank Name
                </label>
                <input
                  type="text"
                  name="bankName"
                  placeholder="e.g. HDFC Bank / State Bank of India"
                  value={formData.bankName}
                  onChange={handleChange}
                  style={{ width: '100%', padding: '0.45rem 0.75rem', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: '0.85rem' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
                  Account Holder Name
                </label>
                <input
                  type="text"
                  name="accountHolderName"
                  placeholder="Employee name as per bank records"
                  value={formData.accountHolderName}
                  onChange={handleChange}
                  style={{ width: '100%', padding: '0.45rem 0.75rem', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: '0.85rem' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
                  Bank Account Number
                </label>
                <div style={{ position: 'relative' }}>
                  <input
                    type={showAccountNo ? 'text' : 'password'}
                    name="accountNumber"
                    placeholder="Enter full account number"
                    value={formData.accountNumber}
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
                    onClick={() => setShowAccountNo(!showAccountNo)}
                    style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}
                  >
                    {showAccountNo ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
                <span style={{ fontSize: '0.72rem', color: '#64748b' }}>
                  Masked automatically in staff directory and listing views.
                </span>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
                  IFSC Code
                </label>
                <input
                  type="text"
                  name="ifscCode"
                  maxLength={11}
                  placeholder="e.g. HDFC0001234"
                  value={formData.ifscCode}
                  onChange={(e) => setFormData((prev) => ({ ...prev, ifscCode: e.target.value.toUpperCase() }))}
                  style={{ width: '100%', padding: '0.45rem 0.75rem', borderRadius: 6, border: '1px solid #cbd5e1', fontFamily: 'monospace', fontSize: '0.85rem' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
                  Branch Name / Location
                </label>
                <input
                  type="text"
                  name="bankBranch"
                  placeholder="e.g. Fort Branch, Mumbai"
                  value={formData.bankBranch}
                  onChange={handleChange}
                  style={{ width: '100%', padding: '0.45rem 0.75rem', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: '0.85rem' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
                  Payment Mode
                </label>
                <select
                  name="paymentMode"
                  value={formData.paymentMode}
                  onChange={handleChange}
                  style={{ width: '100%', padding: '0.45rem 0.75rem', borderRadius: 6, border: '1px solid #cbd5e1', backgroundColor: '#fff', fontSize: '0.85rem' }}
                >
                  {PAYMENT_MODES.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        )}

        {/* STEP 4: Accounting Configuration & Review */}
        {currentStep === 4 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <h4 style={{ margin: 0, fontSize: '0.95rem', color: '#1e293b', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <CreditCard size={18} color="#0891b2" /> Accounting Ledgers & Branch Mapping
            </h4>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
                  Salary Payable Ledger
                </label>
                <select
                  name="salaryPayableLedgerId"
                  value={formData.salaryPayableLedgerId}
                  onChange={handleChange}
                  style={{ width: '100%', padding: '0.45rem 0.75rem', borderRadius: 6, border: '1px solid #cbd5e1', backgroundColor: '#fff', fontSize: '0.85rem' }}
                >
                  <option value="">Select Salary Payable Ledger</option>
                  {ledgers.map((l) => (
                    <option key={l._id} value={l._id}>
                      {l.name} ({l.code || 'Ledger'})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
                  Staff Advance Ledger
                </label>
                <select
                  name="staffAdvanceLedgerId"
                  value={formData.staffAdvanceLedgerId}
                  onChange={handleChange}
                  style={{ width: '100%', padding: '0.45rem 0.75rem', borderRadius: 6, border: '1px solid #cbd5e1', backgroundColor: '#fff', fontSize: '0.85rem' }}
                >
                  <option value="">None / Default Staff Advance</option>
                  {ledgers.map((l) => (
                    <option key={l._id} value={l._id}>
                      {l.name} ({l.code || 'Ledger'})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
                  Staff Loan / Recovery Ledger
                </label>
                <select
                  name="staffLoanLedgerId"
                  value={formData.staffLoanLedgerId}
                  onChange={handleChange}
                  style={{ width: '100%', padding: '0.45rem 0.75rem', borderRadius: 6, border: '1px solid #cbd5e1', backgroundColor: '#fff', fontSize: '0.85rem' }}
                >
                  <option value="">None / Not Applicable</option>
                  {ledgers.map((l) => (
                    <option key={l._id} value={l._id}>
                      {l.name} ({l.code || 'Ledger'})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
                  Reimbursement Payable Ledger
                </label>
                <select
                  name="reimbursementPayableLedgerId"
                  value={formData.reimbursementPayableLedgerId}
                  onChange={handleChange}
                  style={{ width: '100%', padding: '0.45rem 0.75rem', borderRadius: 6, border: '1px solid #cbd5e1', backgroundColor: '#fff', fontSize: '0.85rem' }}
                >
                  <option value="">None / Corporate Expense</option>
                  {ledgers.map((l) => (
                    <option key={l._id} value={l._id}>
                      {l.name} ({l.code || 'Ledger'})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
                  Branch Mapping
                </label>
                <select
                  name="branchId"
                  value={formData.branchId}
                  onChange={handleChange}
                  style={{ width: '100%', padding: '0.45rem 0.75rem', borderRadius: 6, border: '1px solid #cbd5e1', backgroundColor: '#fff', fontSize: '0.85rem' }}
                >
                  <option value="">All Branches / Corporate HQ</option>
                  {branches.map((b) => (
                    <option key={b._id} value={b._id}>{b.name} ({b.code})</option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
                  Cost Centre Mapping
                </label>
                <select
                  name="costCentreId"
                  value={formData.costCentreId}
                  onChange={handleChange}
                  style={{ width: '100%', padding: '0.45rem 0.75rem', borderRadius: 6, border: '1px solid #cbd5e1', backgroundColor: '#fff', fontSize: '0.85rem' }}
                >
                  <option value="">None / General Corporate</option>
                  {costCentres.map((cc) => (
                    <option key={cc._id} value={cc._id}>{cc.name} ({cc.code})</option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
                  Payment Terms
                </label>
                <select
                  name="paymentTerms"
                  value={formData.paymentTerms}
                  onChange={handleChange}
                  style={{ width: '100%', padding: '0.45rem 0.75rem', borderRadius: 6, border: '1px solid #cbd5e1', backgroundColor: '#fff', fontSize: '0.85rem' }}
                >
                  {PAYMENT_TERMS_OPTIONS.map((pt) => (
                    <option key={pt} value={pt}>{pt}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Summary Review Card */}
            <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem', backgroundColor: '#f8fafc' }}>
              <h5 style={{ margin: '0 0 0.75rem', fontSize: '0.85rem', color: '#334155', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span>Summary Review Before Saving</span>
                <span style={{ fontSize: '0.75rem', color: '#7c3aed', fontWeight: 600 }}>Review All Steps</span>
              </h5>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem', fontSize: '0.8rem' }}>
                <div>
                  <span style={{ color: '#64748b', display: 'block' }}>Profile Code:</span>
                  <strong style={{ fontFamily: 'monospace', color: '#7c3aed' }}>{formData.profileCode || '—'}</strong>
                </div>
                <div>
                  <span style={{ color: '#64748b', display: 'block' }}>Employee:</span>
                  <strong style={{ color: '#1e293b' }}>
                    {selectedEmpObj ? `${selectedEmpObj.fullName} (${selectedEmpObj.employeeCode})` : '—'}
                  </strong>
                </div>
                <div>
                  <span style={{ color: '#64748b', display: 'block' }}>Gross Pay:</span>
                  <strong style={{ color: '#0f172a' }}>₹{calcGross.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong>
                </div>
                <div>
                  <span style={{ color: '#64748b', display: 'block' }}>Net Take-Home:</span>
                  <strong style={{ color: '#059669', fontSize: '0.9rem' }}>₹{calcNet.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong>
                </div>
                <div>
                  <span style={{ color: '#64748b', display: 'block' }}>Bank:</span>
                  <span style={{ color: '#1e293b' }}>{formData.bankName ? `${formData.bankName} (${formData.ifscCode || 'No IFSC'})` : 'Cash / Not Set'}</span>
                </div>
                <div>
                  <span style={{ color: '#64748b', display: 'block' }}>Account No:</span>
                  <span style={{ fontFamily: 'monospace', color: '#1e293b' }}>
                    {formData.accountNumber ? `•••• •••• ${formData.accountNumber.slice(-4)}` : '—'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Footer Controls */}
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
              {submitting ? 'Saving...' : isEditing ? 'Update Financial Profile' : 'Confirm & Save Financial Profile'}
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
