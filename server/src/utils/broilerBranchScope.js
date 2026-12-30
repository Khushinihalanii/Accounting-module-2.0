import BroilerMember from '../models/BroilerMember.js';
import { resolveAuthorizedBranchReadFilter, validateAndAuthorizeBranch } from './branchAccess.js';

/**
 * Branch condition for a Broiler list, from the project's own branch rules.
 * `undefined` means the user may read every branch. A request without a user is allowed nothing.
 */
export async function readableBranchFilter(req, companyId, rawBranchId = '') {
  const { mongoFilter } = await resolveAuthorizedBranchReadFilter(req, companyId, rawBranchId);
  return mongoFilter;
}

/**
 * Member condition for records that follow a Member (sheds, agreements). A Member can be transferred to
 * another branch after the record was saved, so the Member's current branch decides, not the saved one.
 */
export async function readableMemberFilter(req, companyId, rawBranchId = '') {
  const branchId = await readableBranchFilter(req, companyId, rawBranchId);
  if (branchId === undefined) return null;
  return { $in: await BroilerMember.distinct('_id', { companyId, branchId }) };
}

/** Checks a branch chosen by the user for a new or moved record. */
export function authorizeNewBranch(req, companyId, branchId, { requireActive = true } = {}) {
  return validateAndAuthorizeBranch(req, companyId, branchId, { requireActive, actionLabel: 'use' });
}
