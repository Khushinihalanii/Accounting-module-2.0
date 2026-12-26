import User from '../../src/models/User.js';
import { ensureCompanyAdminRole } from '../../src/services/bootstrapService.js';
import { generateToken } from '../../src/utils/token.js';

/** Creates a Company Admin assigned to all the given companies and returns a signed-in token. */
export async function createCompanyAdminToken(companies) {
  const role = await ensureCompanyAdminRole(companies[0]._id, companies[0].name || '');
  const user = await User.create({
    name: 'Test Company Admin',
    email: `company.admin.${companies[0]._id}@test.local`,
    passwordHash: 'Password@123',
    roles: [role._id],
    assignedCompanies: companies.map((company) => company._id),
    allBranchesAccess: true,
    status: 'active',
  });
  await user.populate('roles');
  return generateToken(user);
}
