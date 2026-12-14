/**
 * Documented Integration Interface: Breeder Vaccination / Medicine -> Future Inventory FEFO Module
 * -----------------------------------------------------------------------------------------------
 * The Inventory module is owned by another team and is not implemented here.
 * This interface defines the clean contract invoked when a Vaccination / Medicine Log
 * record is approved so the Inventory team can later wire FEFO lot allocation and
 * medical stock-issue transactions without modifying Breeder Operations business logic.
 *
 * Current Behavior (No-Op):
 * - Does NOT perform FEFO stock allocation
 * - Does NOT deduct stock lots or update `StockItem.currentStock`
 * - Does NOT create `StockMovement` or `InventoryVoucher` transactions
 * - Leaves `stockBatchLotId` optional/unallocated if not provided
 * - Leaves `inventorySyncStatus: 'pending_integration'` on the approved operational record
 */

/**
 * @typedef {Object} VaccinationApprovalInventoryPayload
 * @property {string} companyId
 * @property {string|null} branchId
 * @property {string} vaccinationLogObjectId
 * @property {string} vaccLogId
 * @property {string} flockId
 * @property {string|null} shedId
 * @property {string} medicineItemId
 * @property {string|null} stockBatchLotId
 * @property {Date} administeredDate
 * @property {string} administeredDateKey
 * @property {number} doseQuantity
 * @property {string} unit
 * @property {string|null} approvedByUserId
 */

/**
 * Future Inventory FEFO integration hook triggered after a Vaccination / Medicine Log is approved.
 *
 * @param {VaccinationApprovalInventoryPayload} payload
 * @returns {Promise<{ synced: boolean, inventorySyncStatus: string, inventoryVoucherId: string|null, allocatedLotId: string|null }>}
 */
export async function notifyInventoryOnVaccinationApproval(payload) {
  void payload;
  return {
    synced: false,
    inventorySyncStatus: 'pending_integration',
    inventoryVoucherId: null,
    allocatedLotId: payload?.stockBatchLotId || null,
  };
}
