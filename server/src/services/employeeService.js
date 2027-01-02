import mongoose from 'mongoose';
import Employee from '../models/Employee.js';
import EmployeeFinancialProfile from '../models/EmployeeFinancialProfile.js';
import TdsConfiguration from '../models/TdsConfiguration.js';
import {
  MASTER_CODE_CONFIG,
  previewNextCode,
  allocateNextCode,
  assertCodeImmutable,
  saveWithCodeRetry,
} from './codeGeneratorService.js';
import { BILL_ALLOCATION_METHODS, normalizeBillAllocationMethod } from '../config/billAllocation.js';

function sanitizeEmployeePhotoUrl(rawUrl) {
  if (rawUrl === undefined || rawUrl === null) return '';
  const trimmed = String(rawUrl).trim();
  if (!trimmed) return '';
  if (trimmed.length > 2 * 1024 * 1024) {
    const err = new Error('Employee photo exceeds the maximum allowed size (1.5 MB).');
    err.statusCode = 400;
    throw err;
  }
  if (
    /^https?:\/\//i.test(trimmed) ||
    (trimmed.startsWith('/') && !trimmed.startsWith('//')) ||
    /^data:image\/(?:png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)
  ) {
    return trimmed;
  }
  const err = new Error('Invalid employee photo URL or image format (PNG, JPG, WEBP, or HTTPS URL required).');
  err.statusCode = 400;
  throw err;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MOBILE_REGEX = /^[6-9]\d{9}$/;
const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
const AADHAAR_REGEX = /^\d{12}$/;
const UAN_REGEX = /^\d{12}$/;
const DIN_REGEX = /^\d{8}$/;
const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const INDIAN_PIN_REGEX = /^[1-9][0-9]{5}$/;
const MARITAL_STATUSES = ['Single', 'Married', 'Widowed', 'Divorced', 'Separated', ''];

function createValidationError(message, fieldErrors = null, statusCode = 400, code = 'VALIDATION_ERROR') {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  if (fieldErrors && Object.keys(fieldErrors).length > 0) {
    err.details = { fieldErrors };
  }
  return err;
}

function parseValidDate(val) {
  if (!val) return null;
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? null : d;
}

function isIndiaCountry(country) {
  return String(country || 'India').trim().toLowerCase() === 'india';
}

function trimStr(val) {
  return val === undefined || val === null ? '' : String(val).trim();
}

function parseBooleanFlag(val) {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'string') {
    const low = val.trim().toLowerCase();
    if (low === 'true' || low === 'yes' || low === '1') return true;
    if (low === 'false' || low === 'no' || low === '0') return false;
  }
  return null;
}

/**
 * Previews the next unit-wise or organization-level sequential employee code.
 * Format: {UNITPREFIX}-EMP-001 (or EMP-001 when central/unassigned).
 */
export async function getNextEmployeeCode(companyId, branchId = null) {
  if (!companyId) {
    throw new Error('Company ID is required to preview employee code.');
  }
  const result = await previewNextCode({
    companyId,
    branchId: branchId || null,
    ...MASTER_CODE_CONFIG.Employee,
    model: Employee,
  });
  return result.code;
}

/**
 * Atomically allocates the next unit-wise sequential employee code for a company.
 */
export async function allocateNextEmployeeCode(companyId, branchId = null) {
  if (!companyId) {
    throw new Error('Company ID is required to allocate employee code.');
  }
  const result = await allocateNextCode({
    companyId,
    branchId: branchId || null,
    ...MASTER_CODE_CONFIG.Employee,
    model: Employee,
  });
  return result.code;
}

/**
 * Non-mutating preview of the next company-wise Accounting Code (e.g., ACC-EMP-0001).
 */
export async function getNextEmployeeAccountingCode(companyId) {
  if (!companyId) {
    throw new Error('Company ID is required to preview accounting code.');
  }
  const result = await previewNextCode({
    companyId,
    branchId: null,
    ...MASTER_CODE_CONFIG.EmployeeAccounting,
    model: Employee,
  });
  return result.code;
}

/**
 * Atomically allocates the next company-wise Accounting Code (e.g., ACC-EMP-0001).
 */
export async function allocateNextEmployeeAccountingCode(companyId) {
  if (!companyId) {
    throw new Error('Company ID is required to allocate accounting code.');
  }
  const result = await allocateNextCode({
    companyId,
    branchId: null,
    ...MASTER_CODE_CONFIG.EmployeeAccounting,
    model: Employee,
  });
  return result.code;
}

/**
 * Fetches active TDS sections configured for the company.
 */
export async function getEmployeeTdsSections(companyId) {
  if (!companyId || !mongoose.Types.ObjectId.isValid(companyId)) return [];
  const cId = new mongoose.Types.ObjectId(companyId);
  const rows = await TdsConfiguration.find(
    { company: cId, status: 'active' },
    { tdsNature: 1, ruleName: 1, sectionDescription: 1, tdsPercentage: 1, thresholdAmount: 1 }
  )
    .sort({ tdsNature: 1 })
    .lean();

  return rows.map((r) => ({
    id: String(r._id),
    tdsNature: r.tdsNature,
    ruleName: r.ruleName,
    sectionDescription: r.sectionDescription || '',
    tdsPercentage: Number(r.tdsPercentage || 0),
    thresholdAmount: Number(r.thresholdAmount || 0),
  }));
}

/**
 * Public IFSC lookup via Razorpay IFSC API with strict validation and safe manual-fallback errors.
 */
export async function lookupBankByIfsc(rawIfsc) {
  const ifsc = trimStr(rawIfsc).toUpperCase();
  if (!IFSC_REGEX.test(ifsc)) {
    throw createValidationError(
      'Invalid IFSC code format. Expected 11 characters (e.g., SBIN0001234).',
      { bankIfscCode: 'Invalid IFSC code format.' },
      400,
      'INVALID_IFSC'
    );
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);

  try {
    const response = await fetch(`https://ifsc.razorpay.com/${encodeURIComponent(ifsc)}`, {
      method: 'GET',
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });

    if (response.status === 404) {
      throw createValidationError(
        `IFSC code "${ifsc}" was not found. You can enter Bank Name and Branch manually.`,
        { bankIfscCode: 'IFSC code not found.' },
        404,
        'IFSC_NOT_FOUND'
      );
    }

    if (!response.ok) {
      throw createValidationError(
        'IFSC lookup service is temporarily unavailable. Please enter Bank Name and Branch manually.',
        null,
        503,
        'IFSC_LOOKUP_UNAVAILABLE'
      );
    }

    const data = await response.json();
    return {
      ifsc: data?.IFSC || ifsc,
      bankName: data?.BANK || '',
      bankBranch: data?.BRANCH || '',
      city: data?.CITY || '',
      state: data?.STATE || '',
      district: data?.DISTRICT || '',
    };
  } catch (err) {
    if (err?.code === 'IFSC_NOT_FOUND' || err?.code === 'INVALID_IFSC' || err?.code === 'IFSC_LOOKUP_UNAVAILABLE') {
      throw err;
    }
    throw createValidationError(
      'IFSC lookup service timed out or is unreachable. Please enter Bank Name and Branch manually.',
      null,
      503,
      'IFSC_LOOKUP_UNAVAILABLE'
    );
  } finally {
    clearTimeout(timer);
  }
}

function normalizeIncomingPayload(data = {}, existing = null) {
  const familyRaw = data.familyDetails || {};
  const nomineeRaw = data.nomineeDetails || {};
  const existingFamily = existing?.familyDetails || {};
  const existingNominee = existing?.nomineeDetails || {};

  const fullName = data.fullName !== undefined ? trimStr(data.fullName) : trimStr(existing?.fullName);
  const bankAccountNameRaw =
    data.bankAccountName !== undefined ? trimStr(data.bankAccountName) : trimStr(existing?.bankAccountName);

  const tdsParsed =
    data.tdsApplicable !== undefined
      ? parseBooleanFlag(data.tdsApplicable)
      : existing
      ? Boolean(existing.tdsApplicable)
      : null;

  const permanentAddress =
    data.permanentAddress !== undefined
      ? trimStr(data.permanentAddress)
      : trimStr(existing?.permanentAddress || existing?.address);

  const district =
    data.district !== undefined
      ? trimStr(data.district)
      : trimStr(existing?.district || existing?.city);

  return {
    accountType: data.accountType !== undefined ? trimStr(data.accountType) || 'Employee' : existing?.accountType || 'Employee',
    employeeSubType: data.employeeSubType !== undefined ? trimStr(data.employeeSubType) : trimStr(existing?.employeeSubType),
    fullName,
    fatherOrSpouseName:
      data.fatherOrSpouseName !== undefined ? trimStr(data.fatherOrSpouseName) : trimStr(existing?.fatherOrSpouseName),
    officialEmail:
      data.officialEmail !== undefined ? trimStr(data.officialEmail).toLowerCase() : trimStr(existing?.officialEmail).toLowerCase(),
    personalEmail:
      data.personalEmail !== undefined ? trimStr(data.personalEmail).toLowerCase() : trimStr(existing?.personalEmail).toLowerCase(),
    mobile: data.mobile !== undefined ? trimStr(data.mobile) : trimStr(existing?.mobile),
    gender: data.gender !== undefined ? trimStr(data.gender) : trimStr(existing?.gender),
    dateOfBirth: data.dateOfBirth !== undefined ? parseValidDate(data.dateOfBirth) : existing?.dateOfBirth || null,
    maritalStatus:
      data.maritalStatus !== undefined ? trimStr(data.maritalStatus) : trimStr(existing?.maritalStatus),
    marriageAnniversary:
      data.marriageAnniversary !== undefined
        ? parseValidDate(data.marriageAnniversary)
        : existing?.marriageAnniversary || null,
    familyDetails: {
      child1Name:
        familyRaw.child1Name !== undefined ? trimStr(familyRaw.child1Name) : trimStr(existingFamily.child1Name),
      child2Name:
        familyRaw.child2Name !== undefined ? trimStr(familyRaw.child2Name) : trimStr(existingFamily.child2Name),
      motherName:
        familyRaw.motherName !== undefined ? trimStr(familyRaw.motherName) : trimStr(existingFamily.motherName),
      fatherName:
        familyRaw.fatherName !== undefined ? trimStr(familyRaw.fatherName) : trimStr(existingFamily.fatherName),
      familyContactNumber:
        familyRaw.familyContactNumber !== undefined
          ? trimStr(familyRaw.familyContactNumber)
          : trimStr(existingFamily.familyContactNumber),
    },
    department: data.department !== undefined ? trimStr(data.department) || 'General' : existing?.department || 'General',
    designation: data.designation !== undefined ? trimStr(data.designation) : trimStr(existing?.designation),
    joiningDate: data.joiningDate !== undefined ? parseValidDate(data.joiningDate) : existing?.joiningDate || null,
    dateOfAppointment:
      data.dateOfAppointment !== undefined
        ? (data.dateOfAppointment ? new Date(data.dateOfAppointment) : null)
        : existing?.dateOfAppointment || null,
    dateOfLeaving:
      data.dateOfLeaving !== undefined ? parseValidDate(data.dateOfLeaving) : existing?.dateOfLeaving || null,
    dateOfTransfer:
      data.dateOfTransfer !== undefined ? parseValidDate(data.dateOfTransfer) : existing?.dateOfTransfer || null,
    dateOfRejoining:
      data.dateOfRejoining !== undefined ? parseValidDate(data.dateOfRejoining) : existing?.dateOfRejoining || null,
    employmentType:
      data.employmentType !== undefined ? trimStr(data.employmentType) || 'Full-time' : existing?.employmentType || 'Full-time',
    employmentStatus:
      data.employmentStatus !== undefined ? trimStr(data.employmentStatus) || 'Active' : existing?.employmentStatus || 'Active',
    workLocation: data.workLocation !== undefined ? trimStr(data.workLocation) : trimStr(existing?.workLocation),
    permanentAddress,
    communicationAddress:
      data.communicationAddress !== undefined
        ? trimStr(data.communicationAddress)
        : trimStr(existing?.communicationAddress || permanentAddress),
    country: data.country !== undefined ? trimStr(data.country) : trimStr(existing?.country || 'India'),
    state: data.state !== undefined ? trimStr(data.state) : trimStr(existing?.state),
    district,
    pincode: data.pincode !== undefined ? trimStr(data.pincode) : trimStr(existing?.pincode),
    emergencyContactName:
      data.emergencyContactName !== undefined ? trimStr(data.emergencyContactName) : trimStr(existing?.emergencyContactName),
    emergencyContactNumber:
      data.emergencyContactNumber !== undefined ? trimStr(data.emergencyContactNumber) : trimStr(existing?.emergencyContactNumber),
    pan: data.pan !== undefined ? trimStr(data.pan).toUpperCase() : trimStr(existing?.pan).toUpperCase(),
    aadhaarNumber:
      data.aadhaarNumber !== undefined ? trimStr(data.aadhaarNumber) : trimStr(existing?.aadhaarNumber),
    uan: data.uan !== undefined ? trimStr(data.uan) : trimStr(existing?.uan),
    pfNumber: data.pfNumber !== undefined ? trimStr(data.pfNumber).toUpperCase() : trimStr(existing?.pfNumber).toUpperCase(),
    esicNumber:
      data.esicNumber !== undefined ? trimStr(data.esicNumber).toUpperCase() : trimStr(existing?.esicNumber).toUpperCase(),
    dinNumber:
      data.dinNumber !== undefined ? trimStr(data.dinNumber).toUpperCase() : trimStr(existing?.dinNumber).toUpperCase(),
    bankName: data.bankName !== undefined ? trimStr(data.bankName) : trimStr(existing?.bankName),
    bankAccountName: bankAccountNameRaw || fullName,
    bankAccountNumber:
      data.bankAccountNumber !== undefined ? trimStr(data.bankAccountNumber) : trimStr(existing?.bankAccountNumber),
    bankIfscCode:
      data.bankIfscCode !== undefined ? trimStr(data.bankIfscCode).toUpperCase() : trimStr(existing?.bankIfscCode).toUpperCase(),
    bankBranch: data.bankBranch !== undefined ? trimStr(data.bankBranch) : trimStr(existing?.bankBranch),
    nomineeDetails: {
      name: nomineeRaw.name !== undefined ? trimStr(nomineeRaw.name) : trimStr(existingNominee.name),
      relationship:
        nomineeRaw.relationship !== undefined ? trimStr(nomineeRaw.relationship) : trimStr(existingNominee.relationship),
      aadhaarNumber:
        nomineeRaw.aadhaarNumber !== undefined ? trimStr(nomineeRaw.aadhaarNumber) : trimStr(existingNominee.aadhaarNumber),
      mobile: nomineeRaw.mobile !== undefined ? trimStr(nomineeRaw.mobile) : trimStr(existingNominee.mobile),
      bankAccountName:
        nomineeRaw.bankAccountName !== undefined
          ? trimStr(nomineeRaw.bankAccountName)
          : trimStr(existingNominee.bankAccountName),
      bankAccountNumber:
        nomineeRaw.bankAccountNumber !== undefined
          ? trimStr(nomineeRaw.bankAccountNumber)
          : trimStr(existingNominee.bankAccountNumber),
      bankIfscCode:
        nomineeRaw.bankIfscCode !== undefined
          ? trimStr(nomineeRaw.bankIfscCode).toUpperCase()
          : trimStr(existingNominee.bankIfscCode).toUpperCase(),
      bankBranch:
        nomineeRaw.bankBranch !== undefined ? trimStr(nomineeRaw.bankBranch) : trimStr(existingNominee.bankBranch),
    },
    personalAccidentalPolicy:
      data.personalAccidentalPolicy !== undefined
        ? trimStr(data.personalAccidentalPolicy)
        : trimStr(existing?.personalAccidentalPolicy),
    familyMedicalInsurancePolicy:
      data.familyMedicalInsurancePolicy !== undefined
        ? trimStr(data.familyMedicalInsurancePolicy)
        : trimStr(existing?.familyMedicalInsurancePolicy),
    tdsApplicable: tdsParsed,
    tdsSection: data.tdsSection !== undefined ? trimStr(data.tdsSection) : trimStr(existing?.tdsSection),
    billAllocationMethod:
      data.billAllocationMethod !== undefined
        ? normalizeBillAllocationMethod(data.billAllocationMethod)
        : normalizeBillAllocationMethod(existing?.billAllocationMethod),
  };
}

async function validateEmployeeFields(companyId, fields) {
  const errors = {};

  // Mandatory basic fields
  if (!fields.accountType) errors.accountType = 'Account Type is required.';
  if (!fields.employeeSubType) errors.employeeSubType = 'Employee Sub Type is required.';
  if (!fields.fullName) errors.fullName = 'Employee Name is required.';
  if (!fields.fatherOrSpouseName) errors.fatherOrSpouseName = "Father's Name / Spouse Name is required.";
  if (!fields.dateOfBirth) errors.dateOfBirth = 'Date of Birth is required.';
  if (!fields.joiningDate) errors.joiningDate = 'Date of Joining is required.';
  // Optional: no rule in the project says when it applies, so only a wrong date is refused
  if (fields.dateOfAppointment && Number.isNaN(fields.dateOfAppointment.getTime())) {
    errors.dateOfAppointment = 'Enter a valid Date of Appointment.';
  }
  if (!fields.designation) errors.designation = 'Designation is required.';
  if (!fields.workLocation) errors.workLocation = 'Work Location is required.';

  // Chronological date rules
  if (fields.joiningDate && fields.dateOfLeaving && fields.dateOfLeaving < fields.joiningDate) {
    errors.dateOfLeaving = 'Date of Leaving cannot be earlier than Date of Joining.';
  }
  if (fields.dateOfRejoining) {
    if (!fields.dateOfLeaving) {
      errors.dateOfRejoining = 'Date of Leaving is required before specifying Date of Re-joining.';
    } else if (fields.dateOfRejoining < fields.dateOfLeaving) {
      errors.dateOfRejoining = 'Date of Re-joining must be on or after Date of Leaving.';
    }
  }

  // Identification
  if (!fields.pan) {
    errors.pan = 'PAN is required.';
  } else if (!PAN_REGEX.test(fields.pan)) {
    errors.pan = 'PAN must be in standard Indian 10-character format (e.g. ABCDE1234F).';
  }

  if (!fields.aadhaarNumber) {
    errors.aadhaarNumber = 'Aadhaar Number is required.';
  } else if (!AADHAAR_REGEX.test(fields.aadhaarNumber)) {
    errors.aadhaarNumber = 'Aadhaar Number must be a valid 12-digit numeric value.';
  }

  if (fields.uan && !UAN_REGEX.test(fields.uan)) {
    errors.uan = 'UAN must be a valid 12-digit numeric identifier.';
  }

  if (fields.dinNumber && !DIN_REGEX.test(fields.dinNumber)) {
    errors.dinNumber = 'DIN Number must be a valid 8-digit numeric identifier.';
  }

  // Address & Contact
  if (!fields.permanentAddress) errors.permanentAddress = 'Permanent Address is required.';
  if (!fields.communicationAddress) errors.communicationAddress = 'Communication Address is required.';
  if (!fields.country) errors.country = 'Country is required.';
  if (!fields.state) errors.state = 'State is required.';
  if (!fields.district) errors.district = 'District is required.';

  if (!fields.pincode) {
    errors.pincode = 'PIN Code is required.';
  } else if (isIndiaCountry(fields.country) && !INDIAN_PIN_REGEX.test(fields.pincode)) {
    errors.pincode = 'PIN Code must be a valid 6-digit Indian PIN code.';
  }

  if (!fields.mobile) {
    errors.mobile = 'Mobile Number is required.';
  } else if (!MOBILE_REGEX.test(fields.mobile)) {
    errors.mobile = 'Mobile Number must be a valid 10-digit Indian phone number starting with 6-9.';
  }

  if (fields.officialEmail && !EMAIL_REGEX.test(fields.officialEmail)) {
    errors.officialEmail = 'Invalid official email address format.';
  }
  if (fields.personalEmail && !EMAIL_REGEX.test(fields.personalEmail)) {
    errors.personalEmail = 'Invalid personal email address format.';
  }
  if (fields.emergencyContactNumber && !MOBILE_REGEX.test(fields.emergencyContactNumber)) {
    errors.emergencyContactNumber = 'Emergency Contact Number must be a valid 10-digit Indian phone number.';
  }

  // Marital & Family conditional rules
  if (fields.maritalStatus && !MARITAL_STATUSES.includes(fields.maritalStatus)) {
    errors.maritalStatus = 'Invalid Marital Status.';
  }
  if (fields.maritalStatus === 'Married' && !fields.marriageAnniversary) {
    errors.marriageAnniversary = 'Marriage Anniversary is required when Marital Status is Married.';
  }
  if (fields.familyDetails?.familyContactNumber && !MOBILE_REGEX.test(fields.familyDetails.familyContactNumber)) {
    errors['familyDetails.familyContactNumber'] = 'Family Contact Number must be a valid 10-digit Indian phone number.';
  }

  // Bank details
  if (!fields.bankAccountNumber) {
    errors.bankAccountNumber = 'Bank Account Number is required.';
  }
  if (!fields.bankIfscCode) {
    errors.bankIfscCode = 'Bank IFSC Code is required.';
  } else if (!IFSC_REGEX.test(fields.bankIfscCode)) {
    errors.bankIfscCode = 'Bank IFSC Code must follow the 11-character format (e.g., SBIN0001234).';
  }

  // Nominee details
  if (!fields.nomineeDetails?.name) {
    errors['nomineeDetails.name'] = 'Nominee Name is required.';
  }
  if (!fields.nomineeDetails?.relationship) {
    errors['nomineeDetails.relationship'] = 'Nominee Relationship is required.';
  }
  if (!fields.nomineeDetails?.aadhaarNumber) {
    errors['nomineeDetails.aadhaarNumber'] = 'Nominee Aadhaar ID is required.';
  } else if (!AADHAAR_REGEX.test(fields.nomineeDetails.aadhaarNumber)) {
    errors['nomineeDetails.aadhaarNumber'] = 'Nominee Aadhaar ID must be a valid 12-digit numeric value.';
  }
  if (fields.nomineeDetails?.mobile && !MOBILE_REGEX.test(fields.nomineeDetails.mobile)) {
    errors['nomineeDetails.mobile'] = 'Nominee Phone Number must be a valid 10-digit Indian phone number starting with 6-9.';
  }
  if (fields.nomineeDetails?.bankIfscCode && !IFSC_REGEX.test(fields.nomineeDetails.bankIfscCode)) {
    errors['nomineeDetails.bankIfscCode'] = 'Nominee Bank IFSC Code must follow the 11-character format.';
  }

  // Accounting Configuration
  if (fields.tdsApplicable === null || typeof fields.tdsApplicable !== 'boolean') {
    errors.tdsApplicable = 'TDS Applicable (Yes/No) is required.';
  } else if (fields.tdsApplicable) {
    if (!fields.tdsSection) {
      errors.tdsSection = 'TDS Under Section is required when TDS Applicable is Yes.';
    } else {
      const tdsConfig = await TdsConfiguration.findOne({
        company: new mongoose.Types.ObjectId(companyId),
        tdsNature: fields.tdsSection,
        status: 'active',
      }).lean();
      if (!tdsConfig) {
        errors.tdsSection = `Selected TDS Section "${fields.tdsSection}" is not an active TDS Configuration for this company.`;
      }
    }
  }

  if (!fields.billAllocationMethod) {
    errors.billAllocationMethod = 'Bill Allocation Method is required.';
  } else if (!BILL_ALLOCATION_METHODS.includes(fields.billAllocationMethod)) {
    errors.billAllocationMethod = `Bill Allocation Method must be one of: ${BILL_ALLOCATION_METHODS.join(', ')}.`;
  }

  if (Object.keys(errors).length > 0) {
    throw createValidationError(Object.values(errors)[0], errors, 400, 'VALIDATION_ERROR');
  }
}

async function assertNoDuplicateIdentityFields(companyId, fields, excludeId = null) {
  const cId = new mongoose.Types.ObjectId(companyId);
  const checks = [
    { field: 'pan', value: fields.pan, label: 'PAN' },
    { field: 'aadhaarNumber', value: fields.aadhaarNumber, label: 'Aadhaar Number' },
    { field: 'uan', value: fields.uan, label: 'UAN' },
    { field: 'officialEmail', value: fields.officialEmail, label: 'Official Email' },
    { field: 'mobile', value: fields.mobile, label: 'Mobile Number' },
  ];

  for (const chk of checks) {
    if (!chk.value) continue;
    const query = { companyId: cId, [chk.field]: chk.value };
    if (excludeId) query._id = { $ne: new mongoose.Types.ObjectId(excludeId) };
    const exists = await Employee.exists(query);
    if (exists) {
      throw createValidationError(
        `An employee with this ${chk.label} already exists in this company.`,
        { [chk.field]: `${chk.label} is already registered for another employee.` },
        409,
        'DUPLICATE_EMPLOYEE_FIELD'
      );
    }
  }
}

function mapMongoDuplicateError(err) {
  const pattern = err?.keyPattern || {};
  if (pattern.pan) return createValidationError('An employee with this PAN already exists in this company.', { pan: 'Duplicate PAN.' }, 409, 'DUPLICATE_EMPLOYEE_FIELD');
  if (pattern.aadhaarNumber) return createValidationError('An employee with this Aadhaar Number already exists in this company.', { aadhaarNumber: 'Duplicate Aadhaar Number.' }, 409, 'DUPLICATE_EMPLOYEE_FIELD');
  if (pattern.uan) return createValidationError('An employee with this UAN already exists in this company.', { uan: 'Duplicate UAN.' }, 409, 'DUPLICATE_EMPLOYEE_FIELD');
  if (pattern.officialEmail) return createValidationError('An employee with this Official Email already exists in this company.', { officialEmail: 'Duplicate Official Email.' }, 409, 'DUPLICATE_EMPLOYEE_FIELD');
  if (pattern.mobile) return createValidationError('An employee with this Mobile Number already exists in this company.', { mobile: 'Duplicate Mobile Number.' }, 409, 'DUPLICATE_EMPLOYEE_FIELD');
  if (pattern.accountingCode) return createValidationError('Duplicate Accounting Code detected. Please retry.', null, 409, 'DUPLICATE_ACCOUNTING_CODE');
  return err;
}

/**
 * Creates a new Employee record with auto-generated unit-scoped employeeCode and company-wise accountingCode.
 */
export async function createEmployee(companyId, data, userId = null) {
  if (!companyId) throw new Error('Company ID is required.');
  const cId = new mongoose.Types.ObjectId(companyId);

  const fields = normalizeIncomingPayload(data, null);
  await validateEmployeeFields(cId, fields);
  await assertNoDuplicateIdentityFields(cId, fields, null);

  const resolvedBranchId = data.branchId || data.branch || null;

  try {
    const saved = await saveWithCodeRetry(
      async (assignedCode) => {
        const accountingCode = await allocateNextEmployeeAccountingCode(cId);
        const employee = new Employee({
          companyId: cId,
          branchId: resolvedBranchId,
          employeeCode: assignedCode,
          accountingCode,
          accountType: fields.accountType,
          employeeSubType: fields.employeeSubType,
          fullName: fields.fullName,
          fatherOrSpouseName: fields.fatherOrSpouseName,
          officialEmail: fields.officialEmail,
          personalEmail: fields.personalEmail,
          mobile: fields.mobile,
          photoUrl: sanitizeEmployeePhotoUrl(data.photoUrl),
          gender: fields.gender,
          dateOfBirth: fields.dateOfBirth,
          maritalStatus: fields.maritalStatus,
          marriageAnniversary: fields.maritalStatus === 'Married' ? fields.marriageAnniversary : null,
          familyDetails: fields.familyDetails,
          department: fields.department,
          designation: fields.designation,
          reportingManagerId: data.reportingManagerId || null,
          joiningDate: fields.joiningDate,
          dateOfAppointment: fields.dateOfAppointment,
          dateOfLeaving: fields.dateOfLeaving,
          dateOfTransfer: fields.dateOfTransfer,
          dateOfRejoining: fields.dateOfRejoining,
          employmentType: fields.employmentType,
          employmentStatus: fields.employmentStatus,
          workLocation: fields.workLocation,
          address: fields.permanentAddress,
          permanentAddress: fields.permanentAddress,
          communicationAddress: fields.communicationAddress,
          country: fields.country,
          city: fields.district,
          district: fields.district,
          state: fields.state,
          pincode: fields.pincode,
          emergencyContactName: fields.emergencyContactName,
          emergencyContactNumber: fields.emergencyContactNumber,
          pan: fields.pan,
          aadhaarNumber: fields.aadhaarNumber,
          uan: fields.uan,
          pfNumber: fields.pfNumber,
          esicNumber: fields.esicNumber,
          dinNumber: fields.dinNumber,
          bankName: fields.bankName,
          bankAccountName: fields.bankAccountName,
          bankAccountNumber: fields.bankAccountNumber,
          bankIfscCode: fields.bankIfscCode,
          bankBranch: fields.bankBranch,
          nomineeDetails: fields.nomineeDetails,
          personalAccidentalPolicy: fields.personalAccidentalPolicy,
          familyMedicalInsurancePolicy: fields.familyMedicalInsurancePolicy,
          tdsApplicable: fields.tdsApplicable,
          tdsSection: fields.tdsApplicable ? fields.tdsSection : '',
          billAllocationMethod: fields.billAllocationMethod,
          salaryPayableLedgerId: data.salaryPayableLedgerId || null,
          costCentreId: data.costCentreId || null,
          financialProfileStatus: data.financialProfileStatus || 'Pending',
          createdBy: userId || null,
          updatedBy: userId || null,
        });
        return employee.save();
      },
      () =>
        allocateNextCode({
          companyId: cId,
          branchId: resolvedBranchId,
          ...MASTER_CODE_CONFIG.Employee,
          model: Employee,
        })
    );
    return getEmployeeById(companyId, saved._id);
  } catch (err) {
    if (err?.code === 11000) throw mapMongoDuplicateError(err);
    throw err;
  }
}

/**
 * Retrieves a single Employee by ID with populated references and virtuals (including yearsWorked).
 */
export async function getEmployeeById(companyId, id) {
  if (!companyId || !id) return null;

  const employee = await Employee.findOne({
    _id: id,
    companyId: new mongoose.Types.ObjectId(companyId),
  })
    .populate('branchId', 'name code city isPrimary')
    .populate('costCentreId', 'name code')
    .populate('salaryPayableLedgerId', 'name code category')
    .populate('reportingManagerId', 'fullName employeeCode designation department')
    .populate('createdBy', 'name email')
    .populate('updatedBy', 'name email');

  if (!employee) {
    const err = new Error('Employee not found.');
    err.statusCode = 404;
    throw err;
  }

  return employee;
}

/**
 * Lists Employees with search, status, department, branch, employmentType filters, and pagination.
 */
export async function listEmployees(companyId, query = {}) {
  if (!companyId) throw new Error('Company ID is required.');
  const cId = new mongoose.Types.ObjectId(companyId);

  const filter = { companyId: cId };

  if (query.status && query.status !== 'All') filter.employmentStatus = query.status;
  if (query.department && query.department !== 'All') filter.department = query.department;

  const branchQuery = query.branchId || query.branch;
  if (branchQuery && branchQuery !== 'All' && branchQuery !== 'all') {
    filter.branchId = new mongoose.Types.ObjectId(branchQuery);
  }

  if (query.employmentType && query.employmentType !== 'All') {
    filter.employmentType = query.employmentType;
  }

  if (query.search && query.search.trim()) {
    const term = query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(term, 'i');
    filter.$or = [
      { fullName: regex },
      { employeeCode: regex },
      { accountingCode: regex },
      { officialEmail: regex },
      { personalEmail: regex },
      { mobile: regex },
      { department: regex },
      { designation: regex },
      { pan: regex },
    ];
  }

  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 50));
  const skip = (page - 1) * limit;

  const sortField = query.sortField || 'createdAt';
  const sortOrder = query.sortOrder === 'asc' ? 1 : -1;
  const sort = { [sortField]: sortOrder, _id: sortOrder };

  const [employees, total, statsAgg] = await Promise.all([
    Employee.find(filter)
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .populate('branchId', 'name code city')
      .populate('costCentreId', 'name code')
      .populate('salaryPayableLedgerId', 'name code')
      .populate('reportingManagerId', 'fullName employeeCode')
      .then((docs) => docs.map((d) => d.toJSON())),
    Employee.countDocuments(filter),
    Employee.aggregate([
      { $match: { companyId: cId } },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          active: { $sum: { $cond: [{ $eq: ['$employmentStatus', 'Active'] }, 1, 0] } },
          probation: { $sum: { $cond: [{ $eq: ['$employmentStatus', 'Probation'] }, 1, 0] } },
          inactive: {
            $sum: {
              $cond: [{ $in: ['$employmentStatus', ['Suspended', 'Resigned', 'Terminated']] }, 1, 0],
            },
          },
        },
      },
    ]),
  ]);

  const distinctDepartments = await Employee.distinct('department', { companyId: cId });
  const stats = statsAgg[0] || { total: 0, active: 0, probation: 0, inactive: 0 };

  return {
    employees,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit) || 1,
    stats,
    departments: distinctDepartments.filter(Boolean),
  };
}

/**
 * Updates an Employee record. Enforces permanent employeeCode and accountingCode immutability.
 */
export async function updateEmployee(companyId, id, updateData, userId = null) {
  if (!companyId || !id) throw new Error('Company ID and Employee ID are required.');
  const cId = new mongoose.Types.ObjectId(companyId);

  const employee = await Employee.findOne({ _id: id, companyId: cId });
  if (!employee) {
    const err = new Error('Employee not found.');
    err.statusCode = 404;
    throw err;
  }

  // IMMUTABILITY CHECKS: Employee Code & Accounting Code can never be changed after creation
  const incomingCode = updateData.employeeCode !== undefined ? updateData.employeeCode : updateData.code;
  if (incomingCode !== undefined) {
    assertCodeImmutable(employee.employeeCode, incomingCode, 'Employee Code');
  }
  if (updateData.accountingCode !== undefined && employee.accountingCode) {
    assertCodeImmutable(employee.accountingCode, updateData.accountingCode, 'Accounting Code');
  }

  const fields = normalizeIncomingPayload(updateData, employee);
  await validateEmployeeFields(cId, fields);
  await assertNoDuplicateIdentityFields(cId, fields, employee._id);

  if (updateData.reportingManagerId !== undefined) {
    if (updateData.reportingManagerId && String(updateData.reportingManagerId) === String(employee._id)) {
      throw createValidationError('An employee cannot be their own reporting manager.');
    }
    employee.reportingManagerId = updateData.reportingManagerId || null;
  }

  // Assign immutable accountingCode if upgrading a legacy employee that didn't have one
  if (!employee.accountingCode) {
    employee.accountingCode = await allocateNextEmployeeAccountingCode(cId);
  }

  if (updateData.branchId !== undefined) employee.branchId = updateData.branchId || null;
  else if (updateData.branch !== undefined) employee.branchId = updateData.branch || null;
  if (updateData.photoUrl !== undefined) employee.photoUrl = sanitizeEmployeePhotoUrl(updateData.photoUrl);

  employee.accountType = fields.accountType;
  employee.employeeSubType = fields.employeeSubType;
  employee.fullName = fields.fullName;
  employee.fatherOrSpouseName = fields.fatherOrSpouseName;
  employee.officialEmail = fields.officialEmail;
  employee.personalEmail = fields.personalEmail;
  employee.mobile = fields.mobile;
  employee.gender = fields.gender;
  employee.dateOfBirth = fields.dateOfBirth;
  employee.maritalStatus = fields.maritalStatus;
  employee.marriageAnniversary = fields.maritalStatus === 'Married' ? fields.marriageAnniversary : null;
  employee.familyDetails = fields.familyDetails;
  employee.department = fields.department;
  employee.designation = fields.designation;
  employee.joiningDate = fields.joiningDate;
  employee.dateOfAppointment = fields.dateOfAppointment;
  employee.dateOfLeaving = fields.dateOfLeaving;
  employee.dateOfTransfer = fields.dateOfTransfer;
  employee.dateOfRejoining = fields.dateOfRejoining;
  employee.employmentType = fields.employmentType;
  employee.employmentStatus = fields.employmentStatus;
  employee.workLocation = fields.workLocation;
  employee.address = fields.permanentAddress;
  employee.permanentAddress = fields.permanentAddress;
  employee.communicationAddress = fields.communicationAddress;
  employee.country = fields.country;
  employee.city = fields.district;
  employee.district = fields.district;
  employee.state = fields.state;
  employee.pincode = fields.pincode;
  employee.emergencyContactName = fields.emergencyContactName;
  employee.emergencyContactNumber = fields.emergencyContactNumber;
  employee.pan = fields.pan;
  employee.aadhaarNumber = fields.aadhaarNumber;
  employee.uan = fields.uan;
  employee.pfNumber = fields.pfNumber;
  employee.esicNumber = fields.esicNumber;
  employee.dinNumber = fields.dinNumber;
  employee.bankName = fields.bankName;
  employee.bankAccountName = fields.bankAccountName;
  employee.bankAccountNumber = fields.bankAccountNumber;
  employee.bankIfscCode = fields.bankIfscCode;
  employee.bankBranch = fields.bankBranch;
  employee.nomineeDetails = fields.nomineeDetails;
  employee.personalAccidentalPolicy = fields.personalAccidentalPolicy;
  employee.familyMedicalInsurancePolicy = fields.familyMedicalInsurancePolicy;
  employee.tdsApplicable = fields.tdsApplicable;
  employee.tdsSection = fields.tdsApplicable ? fields.tdsSection : '';
  employee.billAllocationMethod = fields.billAllocationMethod;

  if (updateData.salaryPayableLedgerId !== undefined) employee.salaryPayableLedgerId = updateData.salaryPayableLedgerId || null;
  if (updateData.costCentreId !== undefined) employee.costCentreId = updateData.costCentreId || null;
  if (updateData.financialProfileStatus !== undefined) employee.financialProfileStatus = updateData.financialProfileStatus || 'Pending';

  employee.updatedBy = userId || null;

  try {
    await employee.save();
  } catch (err) {
    if (err?.code === 11000) throw mapMongoDuplicateError(err);
    throw err;
  }

  return getEmployeeById(companyId, employee._id);
}

/**
 * Toggles or updates employee employment status.
 */
export async function toggleEmployeeStatus(companyId, id, newStatus = null, userId = null) {
  if (!companyId || !id) throw new Error('Company ID and Employee ID are required.');

  const employee = await Employee.findOne({
    _id: id,
    companyId: new mongoose.Types.ObjectId(companyId),
  });

  if (!employee) {
    const err = new Error('Employee not found.');
    err.statusCode = 404;
    throw err;
  }

  if (newStatus) {
    const validStatuses = ['Active', 'Probation', 'Suspended', 'Resigned', 'Terminated'];
    if (!validStatuses.includes(newStatus)) {
      const err = new Error(`Invalid status: ${newStatus}. Allowed: ${validStatuses.join(', ')}`);
      err.statusCode = 400;
      throw err;
    }
    employee.employmentStatus = newStatus;
  } else {
    employee.employmentStatus = employee.employmentStatus === 'Active' ? 'Suspended' : 'Active';
  }

  employee.updatedBy = userId || null;
  await employee.save();

  return getEmployeeById(companyId, employee._id);
}

/**
 * Safely deletes an employee if not referenced by subordinates or linked EmployeeFinancialProfile records.
 */
export async function deleteEmployee(companyId, id) {
  if (!companyId || !id) throw new Error('Company ID and Employee ID are required.');
  const cId = new mongoose.Types.ObjectId(companyId);

  const employee = await Employee.findOne({ _id: id, companyId: cId });
  if (!employee) {
    const err = new Error('Employee not found.');
    err.statusCode = 404;
    throw err;
  }

  const [subordinatesCount, financialProfilesCount] = await Promise.all([
    Employee.countDocuments({ companyId: cId, reportingManagerId: employee._id }),
    EmployeeFinancialProfile.countDocuments({ companyId: cId, employeeId: employee._id }),
  ]);

  if (financialProfilesCount > 0) {
    throw createValidationError(
      `Cannot delete employee "${employee.fullName}" because ${financialProfilesCount} linked Employee Financial Profile record(s) exist. Please deactivate/remove the linked financial profile(s) first or mark the employee Resigned/Terminated.`,
      null,
      409,
      'EMPLOYEE_HAS_FINANCIAL_PROFILE'
    );
  }

  if (subordinatesCount > 0) {
    throw createValidationError(
      `Cannot delete employee "${employee.fullName}" because ${subordinatesCount} other employee(s) report to them. Reassign reporting manager first or set status to Resigned/Terminated.`,
      null,
      409,
      'EMPLOYEE_HAS_SUBORDINATES'
    );
  }

  await Employee.deleteOne({ _id: id, companyId: cId });
  return { success: true, message: `Employee "${employee.fullName}" (${employee.employeeCode}) was permanently deleted.` };
}

/**
 * Returns active employees for reporting manager dropdown selection.
 */
export async function getReportingManagerOptions(companyId, excludeId = null) {
  if (!companyId) return [];
  const cId = new mongoose.Types.ObjectId(companyId);

  const filter = {
    companyId: cId,
    employmentStatus: { $in: ['Active', 'Probation'] },
  };

  if (excludeId) {
    filter._id = { $ne: new mongoose.Types.ObjectId(excludeId) };
  }

  return Employee.find(filter, {
    fullName: 1,
    employeeCode: 1,
    designation: 1,
    department: 1,
  })
    .sort({ fullName: 1 })
    .lean();
}
