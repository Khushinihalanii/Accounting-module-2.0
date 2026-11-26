import mongoose from 'mongoose';
import Voucher from '../models/Voucher.js';

let hasVerifiedIndexes = false;

/**
 * Safely migrates voucher uniqueness index from company-wide to branch-scoped.
 * Checks for existing indexes, removes the legacy company-wide index if present,
 * and ensures the branch-aware unique index is active.
 */
export async function migrateVoucherUniquenessIndex() {
  if (hasVerifiedIndexes) return { success: true, alreadyVerified: true };
  try {
    if (mongoose.connection.readyState !== 1) return { success: false, reason: 'DB not connected' };
    const collection = mongoose.connection.collection('vouchers');
    const indexes = await collection.indexes();

    const legacyIndex = indexes.find((idx) => {
      if (idx.name === 'company_1_voucherType_1_voucherNumber_1') return true;
      if (idx.key && idx.key.company === 1 && idx.key.voucherType === 1 && idx.key.voucherNumber === 1 && !('branch' in idx.key)) {
        return true;
      }
      return false;
    });

    if (legacyIndex) {
      console.log(`[Index Migration] Found legacy company-wide voucher index '${legacyIndex.name}'. Dropping to enable branch-wise numbering...`);
      await collection.dropIndex(legacyIndex.name);
      console.log(`[Index Migration] Successfully dropped '${legacyIndex.name}'.`);
    }

    // Ensure the new branch-aware index exists
    await Voucher.syncIndexes();
    console.log('[Index Migration] Branch-aware voucher uniqueness index verified and synchronized.');
    hasVerifiedIndexes = true;
    return { success: true, migrated: !!legacyIndex };
  } catch (err) {
    console.warn('[Index Migration] Note during voucher index migration:', err.message);
    return { success: false, error: err.message };
  }
}

/**
 * Rollback helper to restore the legacy company-wide unique index if ever required.
 */
export async function rollbackVoucherUniquenessIndex() {
  try {
    if (mongoose.connection.readyState !== 1) return { success: false, reason: 'DB not connected' };
    const collection = mongoose.connection.collection('vouchers');
    const indexes = await collection.indexes();

    const branchIndex = indexes.find((idx) => {
      return idx.key && idx.key.company === 1 && idx.key.branch === 1 && idx.key.voucherType === 1 && idx.key.voucherNumber === 1;
    });

    if (branchIndex) {
      await collection.dropIndex(branchIndex.name);
    }

    await collection.createIndex(
      { company: 1, voucherType: 1, voucherNumber: 1 },
      {
        unique: true,
        collation: { locale: 'en', strength: 2 },
      }
    );
    console.log('[Index Migration] Rolled back to legacy company-wide voucher uniqueness index.');
    return { success: true };
  } catch (err) {
    console.warn('[Index Migration] Error during rollback:', err.message);
    return { success: false, error: err.message };
  }
}
