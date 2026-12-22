import User from '../models/User.js';
import { isRoleDocCompanyAdmin } from './tenantScope.js';

/**
 * Ensures at most one active Company Admin exists per company across user/role assignment endpoints.
 */
export async function findDuplicateCompanyAdminConflict({
  roleDocs = [],
  resolvedCompanies = [],
  excludeUserId = null,
  excludeUserIds = null,
}) {
  const compAdminRoles = (roleDocs || []).filter((r) => isRoleDocCompanyAdmin(r) && r.company);
  const excludedIds = excludeUserIds
    ? excludeUserIds
    : excludeUserId
      ? [excludeUserId]
      : [];

  for (const caRole of compAdminRoles) {
    const compId = caRole.company.toString();
    if (resolvedCompanies.length > 0 && !resolvedCompanies.includes(compId)) continue;
    const conflict = await User.findOne({
      ...(excludedIds.length > 0 ? { _id: { $nin: excludedIds } } : {}),
      roles: caRole._id,
      assignedCompanies: caRole.company,
      status: 'active',
    })
      .select('email name')
      .lean();
    if (conflict) {
      return `Company already has an active Company Admin (${conflict.email}). Duplicate Company Admin assignments are not allowed.`;
    }
  }
  return null;
}
