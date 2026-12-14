/**
 * Documented Integration Interface: Breeder Feed -> Future Inventory Module
 * ------------------------------------------------------------------------
 * The Inventory module is owned by another team and is not implemented here.
 * This interface defines the clean contract invoked when a Shed Daily Feed Detail
 * record is approved so the Inventory team can wire stock-issue / ledger posting
 * later without altering Breeder Operations business logic.
 *
 * Current Behavior (No-Op):
 * - Does NOT deduct stock
 * - Does NOT update StockItem.currentStock
 * - Does NOT create StockMovement or InventoryVoucher records
 * - Leaves `inventorySyncStatus: 'pending_integration'` on the approved operational record
 */

/**
 * @typedef {Object} FeedApprovalInventoryPayload
 * @property {string} companyId
 * @property {string|null} branchId
 * @property {string} feedDetailId
 * @property {string} feedEntryNumber
 * @property {string} dailyLogId
 * @property {Date} logDate
 * @property {string} logDateKey
 * @property {string} shedId
 * @property {string} flockId
 * @property {string} feedItemId
 * @property {string} godownId
 * @property {number} quantity
 * @property {string} unit
 * @property {string|null} approvedByUserId
 */

/**
 * Future Inventory integration hook triggered after a Feed Detail entry is approved.
 *
 * @param {FeedApprovalInventoryPayload} payload
 * @returns {Promise<{ synced: boolean, inventorySyncStatus: string, inventoryVoucherId: string|null }>}
 */
export async function notifyInventoryOnFeedApproval(payload) {
  void payload;
  return {
    synced: false,
    inventorySyncStatus: 'pending_integration',
    inventoryVoucherId: null,
  };
}
