import { normalizeIndianState } from './gstUtils.js';

/** Branch form fields that come from the selected FPO. Spreading this clears the previous FPO. */
export const EMPTY_FPO_FIELDS = {
  fpoCode: '',
  fpoName: '',
  registeredUnder: '',
  dateOfIncorporation: '',
  cinNumber: '',
  pan: '',
  tanNumber: '',
  fpoGstin: '',
  pfRegistrationCode: '',
  esicRegistrationCode: '',
  ptOrganizationNo: '',
  ptEmployerNo: '',
  registeredAddress: '',
  fpoLogo: '',
};

export function formatDateInput(value) {
  if (!value) return '';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().split('T')[0];
}

/** Maps an FPO Master record (GET /fpos/:id) to the branch form. Missing values stay empty. */
export function mapFpoToBranchFields(fpo) {
  return {
    ...EMPTY_FPO_FIELDS,
    fpoCode: fpo?.fpoCode || '',
    fpoName: fpo?.fpoName || '',
    registeredUnder: fpo?.registeredUnder || '',
    dateOfIncorporation: formatDateInput(fpo?.dateOfIncorporation),
    cinNumber: fpo?.cinOrRegNo || '',
    pan: fpo?.pan || '',
    tanNumber: fpo?.tan || '',
    fpoGstin: fpo?.gstin || '',
    pfRegistrationCode: fpo?.pfRegistrationCode || '',
    esicRegistrationCode: fpo?.esicRegistrationCode || '',
    // FPO Master keeps one Professional Tax No. (the organization's); it has no employer number.
    ptOrganizationNo: fpo?.professionalTaxNo || '',
    registeredAddress: fpo?.registeredAddress || '',
    fpoLogo: fpo?.logo?.url || '',
  };
}

/** Reads the same fields from a saved branch. */
export function mapBranchToFpoFields(branch) {
  return {
    ...EMPTY_FPO_FIELDS,
    fpoCode: branch?.fpoCode || '',
    fpoName: branch?.fpoName || '',
    registeredUnder: branch?.registeredUnder || '',
    dateOfIncorporation: formatDateInput(branch?.dateOfIncorporation),
    cinNumber: branch?.cinNumber || '',
    pan: branch?.pan || '',
    tanNumber: branch?.tanNumber || '',
    fpoGstin: branch?.fpoGstin || '',
    pfRegistrationCode: branch?.pfRegistrationCode || '',
    esicRegistrationCode: branch?.esicRegistrationCode || '',
    ptOrganizationNo: branch?.ptOrganizationNo || '',
    ptEmployerNo: branch?.ptEmployerNo || '',
    registeredAddress: branch?.registeredAddress || '',
    fpoLogo: branch?.fpoLogo || '',
  };
}

/** Puts FPO fields on the form. A separate state GSTIN typed for the branch is kept. */
export function applyFpoFields(form, fpoFields) {
  const next = { ...form, ...fpoFields };
  if (!form.hasSeparateGstin) {
    const gstin = fpoFields.fpoGstin;
    next.gstin = gstin;
    next.gstRegistrationType = gstin ? 'Regular' : 'Unregistered';
    next.stateCode = gstin
      ? gstin.slice(0, 2)
      : (form.country === 'India' && normalizeIndianState(form.state).code) || '';
    next.gstRegistrationDate = '';
  }
  return next;
}

export function formatFpoOption(fpo) {
  return `${fpo.fpoCode} — ${fpo.fpoName}`;
}
