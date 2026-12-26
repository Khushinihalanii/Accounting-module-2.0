import Fpo from '../models/Fpo.js';
import Company from '../models/Company.js';
import { FpoServiceError } from './fpoService.js';
import { extractFpoMasterSnapshot, extractFpoProfileSnapshot } from '../utils/branchProfileUtils.js';

const OBJECT_ID_REGEX = /^[a-f\d]{24}$/i;
const COMPANY_PROFILE_FIELDS =
  'name fpoCode registeredUnder dateOfIncorporation cinNumber pan tanNumber gstRegistrationType gstin pfRegistrationCode esicRegistrationCode ptOrganizationNo ptEmployerNo address logo';

/**
 * Finds the FPO Master record a branch is about to be linked to.
 * It must exist, be active, and be usable by the branch's company
 * (its own FPO, or a central FPO that belongs to no company).
 */
export async function findSelectableFpo({ fpoId, fpoCode, companyId }) {
  const cleanId = String(fpoId || '').trim();
  const cleanCode = String(fpoCode || '').trim().toUpperCase();

  let fpo = null;
  if (cleanId) {
    if (!OBJECT_ID_REGEX.test(cleanId)) {
      throw new FpoServiceError('Invalid FPO ID.', 'VALIDATION_ERROR', 400);
    }
    fpo = await Fpo.findById(cleanId).lean();
  } else if (cleanCode) {
    fpo = await Fpo.findOne({ fpoCode: cleanCode }).lean();
  }

  if (!fpo) {
    throw new FpoServiceError('Selected FPO was not found in FPO Master.', 'NOT_FOUND', 404);
  }
  if (fpo.company && String(fpo.company) !== String(companyId)) {
    throw new FpoServiceError('Selected FPO belongs to a different company.', 'FORBIDDEN', 403);
  }
  if (fpo.status !== 'active') {
    throw new FpoServiceError(
      `FPO "${fpo.fpoName}" (${fpo.fpoCode}) is inactive and cannot be selected.`,
      'FPO_INACTIVE',
      400
    );
  }
  return fpo;
}

/** The record a branch points to. Branches saved before the FPO Master link hold their company's id here. */
export function getLinkedFpoId(branch) {
  return String(branch?.fpoId?._id || branch?.fpoId || branch?.company?._id || branch?.company || '');
}

/**
 * Loads the linked FPO profile of each branch and returns a lookup function.
 * Older branches keep their original reference to the company profile.
 */
export async function loadLinkedFpoSnapshots(branches) {
  const ids = [...new Set(branches.map(getLinkedFpoId).filter(Boolean))];
  const snapshots = new Map();
  if (ids.length > 0) {
    const fpos = await Fpo.find({ _id: { $in: ids } }).lean();
    for (const fpo of fpos) snapshots.set(String(fpo._id), extractFpoMasterSnapshot(fpo));

    const remaining = ids.filter((id) => !snapshots.has(id));
    if (remaining.length > 0) {
      const companies = await Company.find({ _id: { $in: remaining } }).select(COMPANY_PROFILE_FIELDS).lean();
      for (const company of companies) snapshots.set(String(company._id), extractFpoProfileSnapshot(company));
    }
  }
  return (branch) => snapshots.get(getLinkedFpoId(branch)) || null;
}
