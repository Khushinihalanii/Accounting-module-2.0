import { connectDB, disconnectDB } from '../src/config/db.js';
import { ensureDefaultRoles } from '../src/services/bootstrapService.js';
import { HATCHERY_ALL_PERMISSIONS } from '../src/config/modulesRegistry.js';
import Company from '../src/models/Company.js';
import Branch from '../src/models/Branch.js';
import Role from '../src/models/Role.js';
import User from '../src/models/User.js';
import AuditLog from '../src/models/AuditLog.js';

const TARGET_COMPANY_NAME = 'MP Agro & Poultry Feeds Pvt. Ltd.';
const TEST_USER_EMAIL = 'hatchery.anuppur@mpwpcl.local';
const TEST_USER_PASSWORD = process.env.HATCHERY_TEST_PASSWORD || 'Hatchery@123';

async function setupHatcheryFoundation() {
  await connectDB();

  // 1. Sync system roles (Super Admin + active Company Admin roles) with updated Hatchery registry
  await ensureDefaultRoles();

  // 2. Locate target company
  const company =
    (await Company.findOne({ name: TARGET_COMPANY_NAME, status: 'active' })) ||
    (await Company.findOne({ status: 'active' }).sort({ createdAt: 1 }));

  if (!company) {
    throw new Error('No active company found in database.');
  }

  // 3. Verify existing Anuppur & Jamani branches (do NOT create duplicates)
  const branches = await Branch.find({ company: company._id, status: 'active' })
    .select('_id name code status isPrimary')
    .sort({ name: 1 })
    .lean();

  const anuppurBranch = branches.find((b) => /anuppur/i.test(b.name) || /^ANU/i.test(b.code));
  const jamaniBranch = branches.find((b) => /jamani/i.test(b.name) || /^JAM/i.test(b.code));

  if (!anuppurBranch) {
    throw new Error(
      `Expected existing Anuppur branch under "${company.name}", but none was found.`
    );
  }

  // 4. Create or update company-scoped "Hatchery Manager" custom role with Hatchery permissions only
  const compSuffix = company._id.toString().slice(-6).toLowerCase();
  const roleKey = `c_${compSuffix}_hatchery_manager`;

  let hatcheryRole = await Role.findOne({
    company: company._id,
    $or: [{ key: roleKey }, { code: 'HATCHERY_MANAGER' }, { name: 'Hatchery Manager' }],
  });

  if (!hatcheryRole) {
    hatcheryRole = await Role.create({
      name: 'Hatchery Manager',
      key: roleKey,
      code: 'HATCHERY_MANAGER',
      department: 'Hatchery Operations',
      description:
        'Operational head for assigned Hatchery branch(es) with full Hatchery module permissions and no unrelated ERP/accounting permissions.',
      permissions: [...HATCHERY_ALL_PERMISSIONS],
      schemaVersion: 2,
      isSystem: false,
      status: 'active',
      company: company._id,
    });

    await AuditLog.create({
      action: 'ROLE_CREATED',
      targetType: 'Role',
      targetId: hatcheryRole._id,
      targetName: hatcheryRole.name,
      company: company._id,
      newValues: {
        name: hatcheryRole.name,
        key: hatcheryRole.key,
        code: hatcheryRole.code,
        permissionsCount: hatcheryRole.permissions.length,
      },
      reason: 'Hatchery foundation RBAC setup',
    });
  } else {
    hatcheryRole.name = 'Hatchery Manager';
    hatcheryRole.code = 'HATCHERY_MANAGER';
    hatcheryRole.department = 'Hatchery Operations';
    hatcheryRole.permissions = [...HATCHERY_ALL_PERMISSIONS];
    hatcheryRole.schemaVersion = 2;
    hatcheryRole.status = 'active';
    await hatcheryRole.save();
  }

  // 5. Create or configure test user assigned strictly to Anuppur Hatchery Branch
  let testUser = await User.findOne({ email: TEST_USER_EMAIL }).select('+passwordHash');

  if (!testUser) {
    testUser = new User({
      name: 'Anuppur Hatchery Manager',
      email: TEST_USER_EMAIL,
      passwordHash: TEST_USER_PASSWORD,
      employeeCode: 'HAT-MGR-001',
      department: 'Hatchery Operations',
      dataAccessScope: 'own_branch',
      roles: [hatcheryRole._id],
      assignedCompanies: [company._id],
      assignedBranches: [anuppurBranch._id],
      defaultBranch: anuppurBranch._id,
      allBranchesAccess: false,
      mustChangePassword: false,
      status: 'active',
    });
    await testUser.save();

    await AuditLog.create({
      action: 'USER_CREATED',
      targetType: 'User',
      targetId: testUser._id,
      targetName: testUser.name,
      company: company._id,
      newValues: {
        email: testUser.email,
        roles: [hatcheryRole._id],
        assignedBranches: [anuppurBranch._id],
        allBranchesAccess: false,
        dataAccessScope: 'own_branch',
      },
      reason: 'Hatchery foundation test user setup',
    });
  } else {
    testUser.name = 'Anuppur Hatchery Manager';
    testUser.employeeCode = 'HAT-MGR-001';
    testUser.department = 'Hatchery Operations';
    testUser.dataAccessScope = 'own_branch';
    testUser.roles = [hatcheryRole._id];
    testUser.assignedCompanies = [company._id];
    testUser.assignedBranches = [anuppurBranch._id];
    testUser.defaultBranch = anuppurBranch._id;
    testUser.allBranchesAccess = false;
    testUser.mustChangePassword = false;
    testUser.status = 'active';
    testUser.passwordHash = TEST_USER_PASSWORD;
    await testUser.save();
  }

  console.log(
    JSON.stringify(
      {
        company: { _id: company._id, name: company.name },
        verifiedExistingBranches: {
          anuppur: anuppurBranch,
          jamani: jamaniBranch || null,
        },
        hatcheryManagerRole: {
          _id: hatcheryRole._id,
          name: hatcheryRole.name,
          key: hatcheryRole.key,
          code: hatcheryRole.code,
          permissionsCount: hatcheryRole.permissions.length,
        },
        testUser: {
          _id: testUser._id,
          name: testUser.name,
          email: testUser.email,
          assignedBranches: testUser.assignedBranches,
          defaultBranch: testUser.defaultBranch,
          allBranchesAccess: testUser.allBranchesAccess,
          dataAccessScope: testUser.dataAccessScope,
        },
      },
      null,
      2
    )
  );
}

setupHatcheryFoundation()
  .then(() => disconnectDB())
  .catch(async (err) => {
    console.error('[Hatchery Setup Error]', err);
    await disconnectDB().catch(() => {});
    process.exit(1);
  });
