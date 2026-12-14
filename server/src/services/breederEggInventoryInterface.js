/**
 * Documented Integration Interface: Breeder Daily Egg Grading -> Future Inventory Module
 * ------------------------------------------------------------------------------------
 * The Inventory module is owned by another team and is not implemented here.
 * This interface defines the clean contract invoked when a Daily Egg Grading record
 * is approved so the Inventory team can wire eligible egg production / stock-in
 * transactions later without modifying Breeder Operations business logic.
 *
 * Current Behavior (No-Op):
 * - Does NOT create egg StockItem records
 * - Does NOT update StockItem.currentStock
 * - Does NOT create StockMovement or InventoryVoucher transactions
 * - Does NOT post accounting journal entries or production valuations
 * - Leaves `inventorySyncStatus: 'pending_integration'` on the approved grading record
 */

/**
 * @typedef {Object} EggGradingApprovalInventoryPayload
 * @property {string} companyId
 * @property {string|null} branchId
 * @property {string} eggGradingObjectId
 * @property {string} eggGradingId
 * @property {string} dailyLogId
 * @property {Date} logDate
 * @property {string} logDateKey
 * @property {string} shedId
 * @property {string} flockId
 * @property {number} hatchingEggs
 * @property {number} commercialTableEggs
 * @property {number} crackedEggs
 * @property {number} wasteEggs
 * @property {number} totalEggs
 * @property {string|null} approvedByUserId
 */

/**
 * Future Inventory integration hook triggered after a Daily Egg Grading entry is approved.
 *
 * @param {EggGradingApprovalInventoryPayload} payload
 * @returns {Promise<{ synced: boolean, inventorySyncStatus: string, inventoryVoucherId: string|null }>}
 */
export async function notifyInventoryOnEggGradingApproval(payload) {
  void payload;
  return {
    synced: false,
    inventorySyncStatus: 'pending_integration',
    inventoryVoucherId: null,
  };
}
