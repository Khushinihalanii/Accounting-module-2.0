export const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
export const TAN_REGEX = /^[A-Z]{4}[0-9]{5}[A-Z]{1}$/;
export const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
export const PIN_CODE_REGEX = /^\d{6}$/;
export const MOBILE_REGEX = /^\d{10}$/;
export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const MAX_LOGO_BYTES = 1.5 * 1024 * 1024; // 1.5 MB
const ALLOWED_DATA_IMAGE_MIME = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=\r\n]+)$/i;
const ALLOWED_IMAGE_URL = /^(https?:\/\/|\/uploads\/)/i;

/**
 * Normalizes a nullable date input to Date or null, returning invalid flag on bad strings.
 */
export function parseOptionalDate(value) {
  if (value === undefined || value === null || value === '') {
    return { valid: true, value: null };
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return { valid: false, value: null };
  }
  return { valid: true, value: parsed };
}

/**
 * Validates logo input (empty, HTTPS/upload URL, or PNG/JPEG/WEBP base64 data URI within size limit).
 */
export function validateLogoInput(logoValue) {
  if (logoValue === undefined || logoValue === null) {
    return { valid: true, value: '' };
  }
  const trimmed = String(logoValue).trim();
  if (!trimmed) {
    return { valid: true, value: '' };
  }
  if (ALLOWED_IMAGE_URL.test(trimmed)) {
    return { valid: true, value: trimmed };
  }
  const match = ALLOWED_DATA_IMAGE_MIME.exec(trimmed);
  if (!match) {
    return {
      valid: false,
      message: 'Logo must be a valid PNG, JPG/JPEG, or WEBP image.',
    };
  }
  const base64Body = match[2].replace(/\s+/g, '');
  const decodedBytes = Math.floor((base64Body.length * 3) / 4);
  if (decodedBytes > MAX_LOGO_BYTES) {
    return {
      valid: false,
      message: 'Logo file size must not exceed 1.5 MB.',
    };
  }
  return { valid: true, value: trimmed };
}

/**
 * Returns deterministic fallback FPO Code for legacy Company documents without modifying DB.
 */
export function resolveFpoCode(company) {
  if (!company) return '';
  if (company.fpoCode && String(company.fpoCode).trim()) {
    return String(company.fpoCode).trim().toUpperCase();
  }
  if (company._id) {
    return `FPO-${String(company._id).slice(-4).toUpperCase()}`;
  }
  return '';
}

/**
 * Builds the read-only FPO profile shown on a branch from an FPO Master record.
 * Fields that are empty in the FPO Master stay empty.
 */
export function extractFpoMasterSnapshot(fpo) {
  if (!fpo) return null;
  const gstin = (fpo.gstin || '').trim().toUpperCase();
  return {
    fpoSource: 'fpo_master',
    fpoStatus: fpo.status || 'active',
    fpoId: fpo._id,
    fpoCode: (fpo.fpoCode || '').trim().toUpperCase(),
    fpoName: (fpo.fpoName || '').trim(),
    registeredUnder: (fpo.registeredUnder || '').trim(),
    dateOfIncorporation: fpo.dateOfIncorporation || null,
    cinNumber: (fpo.cinOrRegNo || '').trim().toUpperCase(),
    pan: (fpo.pan || '').trim().toUpperCase(),
    tanNumber: (fpo.tan || '').trim().toUpperCase(),
    gstRegistrationType: gstin ? 'Regular' : 'Unregistered',
    gstin,
    pfRegistrationCode: (fpo.pfRegistrationCode || '').trim(),
    esicRegistrationCode: (fpo.esicRegistrationCode || '').trim(),
    // FPO Master keeps one Professional Tax No. (the organization's); it has no employer number.
    ptOrganizationNo: (fpo.professionalTaxNo || '').trim(),
    ptEmployerNo: '',
    registeredAddress: (fpo.registeredAddress || '').trim(),
    fpoLogo: (fpo.logo?.url || '').trim(),
  };
}

/**
 * Builds the same profile from a Company document, for branches saved before the FPO Master link.
 */
export function extractFpoProfileSnapshot(company) {
  if (!company) return null;
  return {
    fpoSource: 'company',
    fpoStatus: 'active',
    fpoId: company._id,
    fpoCode: resolveFpoCode(company),
    fpoName: (company.name || '').trim(),
    registeredUnder: (company.registeredUnder || '').trim(),
    dateOfIncorporation: company.dateOfIncorporation || null,
    cinNumber: (company.cinNumber || '').trim().toUpperCase(),
    pan: (company.pan || '').trim().toUpperCase(),
    tanNumber: (company.tanNumber || '').trim().toUpperCase(),
    gstRegistrationType: (company.gstRegistrationType || 'Unregistered').trim(),
    gstin: (company.gstin || '').trim().toUpperCase(),
    pfRegistrationCode: (company.pfRegistrationCode || '').trim(),
    esicRegistrationCode: (company.esicRegistrationCode || '').trim(),
    ptOrganizationNo: (company.ptOrganizationNo || '').trim(),
    ptEmployerNo: (company.ptEmployerNo || '').trim(),
    registeredAddress: (company.address || '').trim(),
    fpoLogo: (company.logo || '').trim(),
  };
}

/**
 * Decorates a serialized Branch object with its linked FPO profile and effective inherited/overridden logo.
 */
export function enrichBranchResponse(branchObj, fpo = null) {
  if (!branchObj) return branchObj;
  const fpoLogo = fpo?.fpoLogo || '';
  const useFpoLogo = branchObj.useFpoLogo !== false && !branchObj.logo;
  const effectiveLogo = useFpoLogo ? fpoLogo : (branchObj.logo || fpoLogo || '');

  return {
    ...branchObj,
    fpoId: fpo?.fpoId || branchObj.fpoId || branchObj.company,
    fpoSource: fpo?.fpoSource || '',
    fpoStatus: fpo?.fpoStatus || '',
    fpoGstin: fpo?.gstin || '',
    fpoCode: branchObj.fpoCode || fpo?.fpoCode || '',
    fpoName: branchObj.fpoName || fpo?.fpoName || '',
    registeredUnder: branchObj.registeredUnder || fpo?.registeredUnder || '',
    dateOfIncorporation: branchObj.dateOfIncorporation || fpo?.dateOfIncorporation || null,
    cinNumber: branchObj.cinNumber || fpo?.cinNumber || '',
    pan: branchObj.pan || fpo?.pan || '',
    tanNumber: branchObj.tanNumber || fpo?.tanNumber || '',
    pfRegistrationCode: branchObj.pfRegistrationCode || fpo?.pfRegistrationCode || '',
    esicRegistrationCode: branchObj.esicRegistrationCode || fpo?.esicRegistrationCode || '',
    ptOrganizationNo: branchObj.ptOrganizationNo || fpo?.ptOrganizationNo || '',
    ptEmployerNo: branchObj.ptEmployerNo || fpo?.ptEmployerNo || '',
    registeredAddress: branchObj.registeredAddress || fpo?.registeredAddress || '',
    officeAddress: branchObj.officeAddress || branchObj.address || '',
    address: branchObj.address || branchObj.officeAddress || '',
    district: branchObj.district || branchObj.city || '',
    city: branchObj.city || branchObj.district || '',
    mobile: branchObj.mobile || branchObj.phone || '',
    phone: branchObj.phone || branchObj.mobile || '',
    hasSeparateGstin: Boolean(branchObj.hasSeparateGstin),
    useFpoLogo,
    fpoLogo,
    effectiveLogo,
  };
}
