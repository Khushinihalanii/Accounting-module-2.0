/**
 * Documented Integration Interface: Hatching Egg Dispatch -> Future Inventory `transferStock()`
 * -----------------------------------------------------------------------------------------------
 * The Inventory module is owned by another team and `transferStock()` is not yet available.
 * Before connecting this hook later, verify the actual Inventory `transferStock()` service
 * implementation and signature with the Inventory team.
 *
 * Current Behavior (No-Op):
 * - Does NOT transfer or deduct stock directly
 * - Does NOT update `StockItem.currentStock` or stock ledgers
 * - Does NOT create `StockMovement` or `InventoryVoucher` transactions
 * - Leaves `inventorySyncStatus: 'pending_integration'` on approved dispatch records
 */

/**
 * @typedef {Object} EggDispatchInventoryPayload
 * @property {string} companyId
 * @property {string|null} sourceBranchId
 * @property {string} destinationBranchId
 * @property {string} dispatchObjectId
 * @property {string} dispatchId
 * @property {string} flockId
 * @property {string|null} shedId
 * @property {Date} dispatchDate
 * @property {string} dispatchDateKey
 * @property {number} quantityDispatched
 * @property {string} challanRef
 * @property {number|null} quantityReceived
 * @property {number|null} transitBreakage
 * @property {string|null} approvedByUserId
 */

/**
 * Future Inventory integration hook triggered when a Hatching Egg Dispatch is approved.
 * To be wired to the approved Inventory `transferStock()` service after signature confirmation.
 *
 * @param {EggDispatchInventoryPayload} payload
 * @returns {Promise<{ synced: boolean, inventorySyncStatus: string, inventoryVoucherId: string|null }>}
 */
export async function notifyInventoryOnDispatchApproval(payload) {
  void payload;
  return {
    synced: false,
    inventorySyncStatus: 'pending_integration',
    inventoryVoucherId: null,
  };
}
