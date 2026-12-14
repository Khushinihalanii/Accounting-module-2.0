import { connectDB, disconnectDB } from '../src/config/db.js';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import Company from '../src/models/Company.js';
import Branch from '../src/models/Branch.js';
import BranchGroup from '../src/models/BranchGroup.js';
import Group from '../src/models/Group.js';
import Ledger from '../src/models/Ledger.js';
import AccountingGroup from '../src/models/AccountingGroup.js';
import Voucher from '../src/models/Voucher.js';
import Transaction from '../src/models/Transaction.js';
import TdsConfiguration from '../src/models/TdsConfiguration.js';
import ManualBillAllocation from '../src/models/ManualBillAllocation.js';
import {
  CANONICAL_SUPER_ADMIN_EMAIL,
  CANONICAL_SUPER_ADMIN_DISPLAY_EMAIL,
} from '../src/services/bootstrapService.js';

/**
 * Safely removes any duplicate or legacy Super Admin accounts while preserving
 * the canonical Admin@fids.local account (and its existing password hash) and
 * reassigning any historical audit/creator references so no dangling IDs remain.
 */
async function cleanupDuplicateSuperAdmins() {
  await connectDB();

  const superAdminRole = await Role.findOne({ key: 'super_admin' });
  if (!superAdminRole) {
    throw new Error('Super Admin role (key: super_admin) was not found.');
  }

  const canonical = await User.findOne({ email: CANONICAL_SUPER_ADMIN_EMAIL }).select('+passwordHash');
  if (!canonical) {
    throw new Error(
      `Canonical Super Admin (${CANONICAL_SUPER_ADMIN_DISPLAY_EMAIL}) does not exist. Run initial setup first.`
    );
  }

  // Ensure canonical user holds active status and super_admin role (without resetting password)
  const hasSuperRole = (canonical.roles || []).some(
    (r) => String(r?._id || r) === superAdminRole._id.toString()
  );
  if (!hasSuperRole || canonical.status !== 'active') {
    if (!hasSuperRole) {
      canonical.roles = [superAdminRole._id];
    }
    canonical.status = 'active';
    await canonical.save({ validateBeforeSave: false });
  }

  const duplicates = await User.find({
    _id: { $ne: canonical._id },
    $or: [{ roles: superAdminRole._id }, { email: 'admin@fits.local' }],
  }).select('_id email name');

  if (duplicates.length === 0) {
    console.log(
      `No duplicate Super Admin accounts found. Canonical account verified: ${CANONICAL_SUPER_ADMIN_DISPLAY_EMAIL}`
    );
    await disconnectDB();
    return;
  }

  const creatorModels = [
    Company,
    Branch,
    BranchGroup,
    Group,
    Role,
    Ledger,
    AccountingGroup,
    Voucher,
    Transaction,
    TdsConfiguration,
    ManualBillAllocation,
  ];

  for (const dup of duplicates) {
    console.log(`Reassigning creator references from duplicate Super Admin '${dup.email}' (${dup._id}) -> ${canonical._id}...`);
    for (const Model of creatorModels) {
      await Model.updateMany({ createdBy: dup._id }, { $set: { createdBy: canonical._id } });
      await Model.updateMany({ updatedBy: dup._id }, { $set: { updatedBy: canonical._id } });
    }
    await User.deleteOne({ _id: dup._id });
    console.log(`Removed duplicate Super Admin user '${dup.email}' (${dup._id}).`);
  }

  const remainingCount = await User.countDocuments({ roles: superAdminRole._id });
  console.log(
    `Cleanup complete. Active Super Admin count: ${remainingCount} (Canonical: ${CANONICAL_SUPER_ADMIN_DISPLAY_EMAIL}).`
  );
  await disconnectDB();
}

cleanupDuplicateSuperAdmins().catch(async (err) => {
  console.error('Duplicate Super Admin cleanup failed:', err.message);
  await disconnectDB();
  process.exit(1);
});
