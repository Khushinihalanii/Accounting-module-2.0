# Breeder & Hatchery Inventory Integration Mapping (Readiness Blueprint)

> **Status:** Readiness & Mapping Specification (Live stock posting remains **disabled** in Breeder & Hatchery operational screens; all existing operational hooks remain no-ops until cutover).

---

## 1. Target Inventory Services & Primitives

| Target Method | Status in Codebase | Purpose |
| :--- | :--- | :--- |
| `approveGoodsReceipt` (`postGRN`) | **Implemented** (`server/src/services/goodsReceiptService.js`) | Posts inward supplier GRN receipts into `StockMovement`, `StockItem.currentStock`, and `StockBatchLot` (`sourceType: 'GRN'`). |
| `consumeStockFEFO` | **Implemented** (`server/src/services/stockConsumptionService.js`) | Deducts active `StockBatchLot`s using FEFO (`expiryRequired: true`) or FIFO, posts a `'Stock Issue'` `InventoryVoucher`, and records `out` `StockMovement`s via `stockBalanceService`. |
| `produceStock` | **Implemented** (`server/src/services/stockProductionService.js`) | Consumes input `StockBatchLot`s (FEFO/FIFO), allocates `totalInputCost + additionalWipCost` across primary outputs, tracks `processLossQty` & `yieldPercentage`, posts `'Stock Receipt'` `InventoryVoucher`, and creates finished `'PRODUCTION'` `StockBatchLot`s. |
| `transferStock` | **Pending Implementation** | Warehouse-to-warehouse / branch-to-branch stock transfer with in-transit & transit-loss reconciliation (mapped from `InventoryVoucher` `'Stock Transfer'`). |
| `dispatchSale` | **Pending Implementation** | Sales/indent dispatch deduction + GST/AR voucher linkage (`ReceivableInvoice` / `HatcheryDocDispatch`). |

### Warehouse Configuration Sources
- **Breeder (`BreederUnitConfig.warehouses`):**
  - `rawMaterial` (Feed mill raw materials)
  - `finishedFeed` (Finished feed store / default fallback when `BreederShedFeedDetail.godown` is migrated)
  - `medicalStore` (Medicines & vaccines store)
  - `eggStorage` (Graded hatching & commercial eggs store)
- **Hatchery (`HatcheryConfig.warehouses`, scoped per company + branch):**
  - `eggColdRoom` (Accepted & graded hatching eggs)
  - `vaccineStore` (Hatchery vaccines & fumigation chemicals, or dedicated chemical store)
  - `packingStore` (DOC packing boxes & consumables)
  - `docHoldingRoom` (Pulled-out / packed Day-Old Chicks)

### Operational Batch & Cost Centre Attribution
- **Breeder:** `BreederFlock.operationalBatch` (`OperationalBatch`) and `BreederFlock.costCentre` (or `BreederShed.costCentre` when shed-level allocation is preferred).
- **Hatchery:** `HatcheryIncubationBatch.operationalBatch` (`OperationalBatch`) and `HatcheryIncubationBatch.costCentre`.

---

## 2. Breeder Events -> Inventory Service Mapping

### 2.1 Feed / Medicine Receipt (Purchase GRN)
- **Trigger:** Goods Receipt Note approval (`POST /api/companies/:companyId/inventory-vouchers/goods-receipts/:id/approve`)
- **Target Service:** `approveGoodsReceipt` (`postGRN`) in `server/src/services/goodsReceiptService.js`
- **Notes:** Feed and medicines/vaccines enter `StockBatchLot` via the standard Purchasing GRN flow. Items with `StockItem.expiryRequired = true` (e.g., vaccines/medicines) require `expiryDate` on GRN approval.

| Existing Operational / GRN Field | Inventory Payload Field | Notes / Transformation |
| :--- | :--- | :--- |
| `company` | `companyId` | Company ObjectId |
| `branch` | `branch` | Breeder branch from `BreederUnitConfig.branch` |
| `destinationWarehouse` | `items[].warehouse` | `BreederUnitConfig.warehouses.finishedFeed` / `rawMaterial` / `medicalStore` |
| `items[].stockItem` | `items[].stockItem` | Production `StockItem` ObjectId |
| `items[].receivedQuantity - rejectedQuantity` | `items[].quantity` | Accepted quantity becomes `StockBatchLot.initialQty` |
| `items[].lotNumber` | `lotNumber` | Auto-generated (`GRN-XXXX-01`) if omitted |
| `items[].manufactureDate`, `items[].expiryDate` | `manufactureDate`, `expiryDate` | Enforced when `StockItem.expiryRequired === true` |
| `sourceRefId` | `sourceRefId` | Optional external GRN idempotency key (e.g. `BREEDER:GRN:<receiptId>`) |

---

### 2.2 Breeder Daily Feed Consumption (`BreederShedFeedDetail`)
- **Trigger:** `approveFeedDetail()` -> `notifyInventoryOnFeedApproval()` (`server/src/services/breederFeedInventoryInterface.js`)
- **Guard:** Skip if `doc.isTestRecord === true` or `doc.feedItemSource === 'test_master'` or `doc.godownSource === 'test_master'`.
- **Target Service:** `consumeStockFEFO` (`POST /api/companies/:companyId/inventory-vouchers/consume`)

| Existing Operational Field (`BreederShedFeedDetail`) | Inventory Payload Field (`consumeStockFEFO`) | Notes / Transformation |
| :--- | :--- | :--- |
| `branch` | `branchId` | Breeder branch ObjectId |
| `godown` (fallback `BreederUnitConfig.warehouses.finishedFeed`) | `warehouseId` | Must reference production `Warehouse` |
| `logDate` | `transactionDate` | Feed consumption date |
| `'BreederFeed'` | `sourceModule` | Fixed module identifier |
| `_id` | `sourceDocId` | `BreederShedFeedDetail._id` |
| `BREEDER:FEED:<companyId>:<_id>` | `sourceRefId` | Deterministic idempotency key (alt: `BREEDER:FEED:<feedEntryNumber>`) |
| `flock.operationalBatch` | `operationalBatchId` | Resolved from `BreederFlock.operationalBatch` |
| `flock.costCentre` (or `shed.costCentre`) | `costCentreId` | Resolved from `BreederFlock` / `BreederShed` |
| `feedItem` | `items[0].stockItem` | Production `StockItem` ObjectId |
| `quantity` | `items[0].quantity` | Positive quantity |
| `unit` | `items[0].uom` | Mapped to `StockItem.uom` symbol (e.g. `Kg` -> `KGS` / unit conversion if `Bags`/`Tons`) |
| `remarks` / `feedEntryNumber` | `narration` | e.g. `Feed Entry ${feedEntryNumber} (${feedingShift})` |

---

### 2.3 Breeder Vaccination / Medicine Consumption (`BreederVaccinationLog`)
- **Trigger:** `approveVaccinationLog()` -> `notifyInventoryOnVaccinationApproval()` (`server/src/services/breederVaccinationInventoryInterface.js`)
- **Guard:** Skip if `doc.isTestRecord === true` or `doc.medicineItemSource === 'test_master'`.
- **Target Service:** `consumeStockFEFO` (FEFO enforced when `StockItem.expiryRequired = true`)

| Existing Operational Field (`BreederVaccinationLog`) | Inventory Payload Field (`consumeStockFEFO`) | Notes / Transformation |
| :--- | :--- | :--- |
| `branch` | `branchId` | Breeder branch ObjectId |
| `BreederUnitConfig.warehouses.medicalStore` | `warehouseId` | `BreederVaccinationLog` has no warehouse field; read from `BreederUnitConfig.warehouses.medicalStore` |
| `administeredDate` | `transactionDate` | Actual administration date (used for expired-lot cutoff `expiryDate < transactionDate`) |
| `'BreederVaccination'` | `sourceModule` | Fixed module identifier |
| `_id` | `sourceDocId` | `BreederVaccinationLog._id` |
| `BREEDER:VACC:<companyId>:<_id>` | `sourceRefId` | Deterministic idempotency key |
| `flock.operationalBatch` | `operationalBatchId` | Resolved from `BreederFlock.operationalBatch` |
| `flock.costCentre` (or `shed.costCentre`) | `costCentreId` | Resolved from `BreederFlock` / `BreederShed` |
| `medicineItem` | `items[0].stockItem` | Production `StockItem` ObjectId (`expiryRequired: true`) |
| `doseQuantity` | `items[0].quantity` | Consumed quantity (must match or convert to `StockItem.uom`) |
| `unit` | `items[0].uom` | Validated against `StockItem.uom` |
| `stockBatchLotId` | *(informational / optional hint)* | Currently nullable String; FEFO allocates from `StockBatchLot` automatically |
| `remarks` / `vaccLogId` | `narration` | e.g. `Vaccination ${vaccLogId}` |

---

### 2.4 Breeder Daily Egg Production (`BreederEggGrading`)
- **Trigger:** `approveEggGrading()` -> `notifyInventoryOnEggGradingApproval()` (`server/src/services/breederEggInventoryInterface.js`)
- **Target Service:** `produceStock` (`POST /api/companies/:companyId/inventory-vouchers/produce`)
- **Notes:** Records graded egg outputs (`hatchingEggs`, `commercialTableEggs`, and optional `crackedEggs` as by-product) into `BreederUnitConfig.warehouses.eggStorage` with `wasteEggs` recorded in `processLossQty`. Feed/medicine WIP accumulated on the flock/cost centre can be passed via `additionalWipCost` (or `0` until WIP absorption is enabled).

| Existing Operational Field (`BreederEggGrading`) | Inventory Payload Field (`produceStock`) | Notes / Transformation |
| :--- | :--- | :--- |
| `branch` | `branchId` | Breeder branch ObjectId |
| `BreederUnitConfig.warehouses.eggStorage` | `sourceWarehouseId`, `targetWarehouseId` | Same `eggStorage` warehouse |
| `logDate` | `transactionDate` | Grading / production date |
| `'BreederEggGrading'` | `sourceModule` | Fixed module identifier |
| `_id` | `sourceDocId` | `BreederEggGrading._id` |
| `BREEDER:EGG_PROD:<companyId>:<_id>` | `sourceRefId` | Deterministic idempotency key |
| `flock.operationalBatch` | `operationalBatchId` | Resolved from `BreederFlock.operationalBatch` |
| `flock.costCentre` | `costCentreId` | Resolved from `BreederFlock.costCentre` |
| `[]` (no direct raw-material lot consumed at grading) | `inputs` | Empty array `[]`; cost enters via `additionalWipCost` if allocated |
| `wasteEggs` | `processLossQty` | Broken/unusable waste eggs |
| `hatchingEggs` (> 0) | `outputs[0]` (`isByProduct: false`) | Mapped to Hatching Egg `StockItem` (`uom: 'NOS'` / `'PCS'`), `lotNumber: ${eggGradingId}-HE`, `manufactureDate: logDate`, `expiryDate` if `expiryRequired` |
| `commercialTableEggs` (> 0) | `outputs[1]` (`isByProduct: true` or primary) | Mapped to Commercial Table Egg `StockItem` |
| `crackedEggs` (> 0) | `outputs[2]` (`isByProduct: true`) | Optional by-product `StockItem` |

---

### 2.5 Breeder Hatching Egg Dispatch (`BreederEggDispatch`)
- **Trigger:** `approveDispatch()` -> `notifyInventoryOnDispatchApproval()` (`server/src/services/breederDispatchInventoryInterface.js`)
- **Target Service:** `transferStock` *(pending implementation; bridges to `InventoryVoucher` `'Stock Transfer'`)*

| Existing Operational Field (`BreederEggDispatch`) | Inventory Payload Field (`transferStock`) | Notes / Transformation |
| :--- | :--- | :--- |
| `branch` | `sourceBranchId` | Breeder unit branch |
| `BreederUnitConfig.warehouses.eggStorage` | `sourceWarehouseId` | Source egg cold room / storage |
| `destinationBranch` | `destinationBranchId` | Receiving Hatchery branch |
| `HatcheryConfig(destinationBranch).warehouses.eggColdRoom` | `destinationWarehouseId` | Resolved from destination branch `HatcheryConfig` |
| `dispatchDate` | `transactionDate` | Dispatch date |
| `'BreederEggDispatch'` | `sourceModule` | Fixed module identifier |
| `_id` | `sourceDocId` | `BreederEggDispatch._id` |
| `BREEDER:EGG_DISPATCH:<companyId>:<_id>` | `sourceRefId` | Deterministic idempotency key |
| `flock.operationalBatch` | `operationalBatchId` | Source flock batch |
| Hatching Egg `StockItem` | `items[0].stockItem` | Production Hatching Egg `StockItem` |
| `quantityDispatched` | `items[0].quantity` | Dispatched egg count |
| `challanRef` / `dispatchId` | `referenceNumber` | Dispatch challan/QR reference |

---

## 3. Hatchery Events -> Inventory Service Mapping

### 3.1 Hatchery Egg Inward (`HatcheryEggInward`)
- **Trigger:** `approveEggInward()` (`server/src/services/hatcheryEggInwardService.js`)
- **Target Service:**
  - When `sourceType === 'breeder_farm'`: Reconciles incoming `transferStock` (`breederDispatch`), receiving `acceptedEggs` into `eggColdRoom` and booking `transitBrokenEggs + otherRejectedEggs` to transit loss / rejection.
  - When `sourceType === 'external_supplier'`: Calls `approveGoodsReceipt` (`postGRN`) to create an inward `StockBatchLot` (`sourceType: 'GRN'`) in `HatcheryConfig.warehouses.eggColdRoom`.

| Existing Operational Field (`HatcheryEggInward`) | Inventory Payload Field (`postGRN` / `transferStock`) | Notes / Transformation |
| :--- | :--- | :--- |
| `branch` | `branchId` | Hatchery branch |
| `HatcheryConfig.warehouses.eggColdRoom` | `warehouseId` / `destinationWarehouse` | Hatchery Egg Cold Room warehouse |
| `inwardDate` | `transactionDate` / `date` | Inward receipt date |
| `HATCHERY:INWARD:<companyId>:<_id>` | `sourceRefId` | Deterministic idempotency key |
| `supplierVendor` (when `external_supplier`) | `supplier` | External vendor master |
| `breederDispatch` (when `breeder_farm`) | `sourceTransferId` / `sourceDocId` | Linked `BreederEggDispatch` |
| Hatching Egg `StockItem` (by `breed`) | `items[0].stockItem` | Production Hatching Egg `StockItem` |
| `eggsReceived` | `receivedQuantity` | Gross received |
| `transitBrokenEggs + otherRejectedEggs` | `rejectedQuantity` | Rejected / transit broken |
| `acceptedEggs` | `quantity` (`initialQty`) | Net accepted eggs entering cold room lot |

---

### 3.2 Hatchery Egg Fumigation (`HatcheryFumigation`)
- **Trigger:** `createFumigation()` (`server/src/services/hatcheryGradingFumigationService.js`)
- **Target Service:** `consumeStockFEFO`
- **Current Test-Master Dependency:** `chemicalItem` currently references `HatcheryTestInventoryMaster` (`optionType: 'fumigant_item'`).

| Existing Operational Field (`HatcheryFumigation`) | Inventory Payload Field (`consumeStockFEFO`) | Notes / Transformation |
| :--- | :--- | :--- |
| `branch` | `branchId` | Hatchery branch |
| `HatcheryConfig.warehouses.vaccineStore` (or chemical godown) | `warehouseId` | Resolved from `HatcheryConfig` / test master `futureWarehouseRef` |
| `fumigationDate` | `transactionDate` | Fumigation treatment date |
| `'HatcheryFumigation'` | `sourceModule` | Fixed module identifier |
| `_id` | `sourceDocId` | `HatcheryFumigation._id` |
| `HATCHERY:FUMIGATION:<companyId>:<_id>` | `sourceRefId` | Deterministic idempotency key |
| `null` (or batch if linked via grading) | `operationalBatchId` | Optional |
| `chemicalItem.futureStockItemRef` | `items[0].stockItem` | Mapped production `StockItem` |
| `quantity` | `items[0].quantity` | Positive chemical quantity |
| `unit` | `items[0].uom` | Validated against `StockItem.uom` |
| `fumigationNumber` | `narration` | e.g. `Fumigation ${fumigationNumber}` |

---

### 3.3 Hatchery Egg Setting / Incubation (`HatcheryIncubationBatch` / `HatcherySetterLoading`)
- **Trigger:** `createIncubationBatch()` / `createSetterLoading()` (`server/src/services/hatcheryIncubationService.js`)
- **Target Service:** `consumeStockFEFO` (or `transferStock` from `eggColdRoom` to setter/WIP virtual warehouse)
- **Notes:** `HatcheryIncubationBatch.sources[]` consumes `eggsUsed` from `HatcheryEggGrading` (graded settable eggs stored in `eggColdRoom`).

| Existing Operational Field (`HatcheryIncubationBatch`) | Inventory Payload Field (`consumeStockFEFO`) | Notes / Transformation |
| :--- | :--- | :--- |
| `branch` | `branchId` | Hatchery branch |
| `HatcheryConfig.warehouses.eggColdRoom` | `warehouseId` | Egg cold room where graded hatching eggs are held |
| `settingDate` | `transactionDate` | Setting date |
| `'HatcheryIncubationSetting'` | `sourceModule` | Fixed module identifier |
| `_id` | `sourceDocId` | `HatcheryIncubationBatch._id` |
| `HATCHERY:SETTING:<companyId>:<_id>` | `sourceRefId` | Deterministic idempotency key |
| `operationalBatch` | `operationalBatchId` | `HatcheryIncubationBatch.operationalBatch` |
| `costCentre` | `costCentreId` | `HatcheryIncubationBatch.costCentre` |
| Hatching Egg `StockItem` | `items[0].stockItem` | Production Hatching Egg `StockItem` |
| `totalEggsSet` | `items[0].quantity` | Settable eggs issued to incubation batch |
| `'NOS'` | `items[0].uom` | Egg count UOM |

---

### 3.4 Hatchery Vaccine & Packing Material Issue (`HatcheryVaccinationPacking`)
- **Trigger:** `createVaccinationPacking()` (`server/src/services/hatcheryIncubationService.js`)
- **Target Service:** `consumeStockFEFO` (up to two calls or multi-warehouse split: vaccine from `vaccineStore` using FEFO, packing boxes from `packingStore` using FIFO)
- **Current Test-Master Dependency:** `vaccineItem` (`optionType: 'vaccine_item'`) and `packingBoxItem` (`optionType: 'packing_box_item'`) reference `HatcheryTestInventoryMaster`.

| Existing Operational Field (`HatcheryVaccinationPacking`) | Inventory Payload Field (`consumeStockFEFO`) | Notes / Transformation |
| :--- | :--- | :--- |
| `branch` | `branchId` | Hatchery branch |
| `HatcheryConfig.warehouses.vaccineStore` | `warehouseId` (vaccine call) | Vaccine store warehouse |
| `HatcheryConfig.warehouses.packingStore` | `warehouseId` (packing call) | Packing material store warehouse |
| `vaccinationDate` | `transactionDate` | Vaccination/packing date |
| `'HatcheryVaccinationPacking'` | `sourceModule` | Fixed module identifier |
| `_id` | `sourceDocId` | `HatcheryVaccinationPacking._id` |
| `HATCHERY:VACC_ISSUE:<companyId>:<_id>` | `sourceRefId` (vaccine) | Deterministic idempotency key for vaccine deduction |
| `HATCHERY:PACK_ISSUE:<companyId>:<_id>` | `sourceRefId` (packing) | Deterministic idempotency key for packing box deduction |
| `batch.operationalBatch` | `operationalBatchId` | From linked `HatcheryIncubationBatch` |
| `batch.costCentre` | `costCentreId` | From linked `HatcheryIncubationBatch` |
| `vaccineItem.futureStockItemRef` | `items[0].stockItem` | Vaccine `StockItem` (`vaccineQty > 0`) |
| `vaccineQty` / `vaccineUnit` | `items[0].quantity`, `items[0].uom` | Vaccine quantity & UOM |
| `packingBoxItem.futureStockItemRef` | `items[0].stockItem` | Packing box `StockItem` (`boxesPacked > 0`) |
| `boxesPacked` / `'NOS'` | `items[0].quantity`, `items[0].uom` | Box count |

---

### 3.5 Hatchery DOC Production (`HatcheryPullout`)
- **Trigger:** `createPullout()` (`server/src/services/hatcheryIncubationService.js`)
- **Target Service:** `produceStock`
- **Notes:** Records Grade-A saleable Day-Old Chicks (`gradeASaleableDOCs`) as primary output lot (`sourceType: 'PRODUCTION'`) in `HatcheryConfig.warehouses.docHoldingRoom`, consuming the incubation batch's eggs (or absorbing incubation/vaccine/packing WIP via `additionalWipCost`), and recording unhatched/waste losses in `processLossQty`.

| Existing Operational Field (`HatcheryPullout`) | Inventory Payload Field (`produceStock`) | Notes / Transformation |
| :--- | :--- | :--- |
| `branch` | `branchId` | Hatchery branch |
| `HatcheryConfig.warehouses.eggColdRoom` | `sourceWarehouseId` | Source egg warehouse (or `docHoldingRoom` if eggs were already issued at setting) |
| `HatcheryConfig.warehouses.docHoldingRoom` | `targetWarehouseId` | Finished DOC holding room |
| `pulloutDate` | `transactionDate` | Pullout / hatch date |
| `'HatcheryPullout'` | `sourceModule` | Fixed module identifier |
| `_id` | `sourceDocId` | `HatcheryPullout._id` |
| `HATCHERY:DOC_PROD:<companyId>:<_id>` | `sourceRefId` | Deterministic idempotency key |
| `batch.operationalBatch` | `operationalBatchId` | From linked `HatcheryIncubationBatch` |
| `batch.costCentre` | `costCentreId` | From linked `HatcheryIncubationBatch` |
| Hatching Egg `StockItem` (if consumed at pullout) | `inputs` | Optional if issued at setting (`[]` + `additionalWipCost` if issued at setting) |
| `weakChicks + deformedChicks + unhatchedEggs + rottenOrOtherWaste` | `processLossQty` | Non-saleable hatch loss count |
| Grade-A DOC `StockItem` | `outputs[0].stockItem` | Primary DOC `StockItem` (`isByProduct: false`) |
| `gradeASaleableDOCs` | `outputs[0].quantity` | Saleable DOC count |
| `'NOS'` | `outputs[0].uom` | Chick count UOM |
| `${batch.batchNumber}-DOC` | `outputs[0].lotNumber` | Deterministic batch-linked DOC lot number |

---

### 3.6 Hatchery DOC Dispatch (`HatcheryDocDispatch`)
- **Trigger:** `createDocDispatch()` (`server/src/services/hatcheryIncubationService.js`)
- **Target Service:** `dispatchSale` *(pending implementation; paired with GST Receivable Invoice / Delivery Challan)*
- **Notes:** `HatcheryDocDispatch` currently tracks `availablePackedBeforeDispatch`, `dispatchQuantity`, `remainingPackedAfterDispatch`, and reserves `inventorySyncStatus`, `gstInvoiceStatus`, `ewayBillStatus`, `accountingSyncStatus`.

| Existing Operational Field (`HatcheryDocDispatch`) | Inventory Payload Field (`dispatchSale`) | Notes / Transformation |
| :--- | :--- | :--- |
| `branch` | `branchId` | Hatchery branch |
| `HatcheryConfig.warehouses.docHoldingRoom` | `warehouseId` | DOC holding room |
| `dispatchDate` | `transactionDate` | Dispatch date |
| `'HatcheryDocDispatch'` | `sourceModule` | Fixed module identifier |
| `_id` | `sourceDocId` | `HatcheryDocDispatch._id` |
| `HATCHERY:DOC_DISPATCH:<companyId>:<_id>` | `sourceRefId` | Deterministic idempotency key (`clientRequestId` already enforces UI retry idempotency) |
| `batch.operationalBatch` | `operationalBatchId` | From linked `HatcheryIncubationBatch` |
| `batch.costCentre` | `costCentreId` | From linked `HatcheryIncubationBatch` |
| Grade-A DOC `StockItem` | `items[0].stockItem` | Primary DOC `StockItem` |
| `dispatchQuantity` | `items[0].quantity` | Dispatched chick count (including buffer chicks packed) |
| `dispatchType`, `customer` / `vendor` / `fpo` | `partyType`, `partyId` | Determines indent transfer vs commercial sale |

---

## 4. Temporary / Test Masters Inventory & Migration Plan

### 4.1 All Locations Using Temporary / Test Masters

#### A. Breeder (`BreederTestInventoryMaster`)
- **Model:** `server/src/models/BreederTestInventoryMaster.js` (`collection: 'breeder_test_inventory_masters'`)
  - `optionType`: `'feed_item' | 'godown' | 'medicine_item'`
  - Currently lacks `futureStockItemRef` / `futureWarehouseRef` mapping fields (unlike `HatcheryTestInventoryMaster`).
- **Service:** `server/src/services/breederTestMasterService.js`
  - `ensureTestInventoryMastersForCompany` seeds `TEST-FEED-01..03`, `TEST-GDN-01..02`, `TEST-MED-01..03` when `isBreederTestMastersEnabled()` (`BREEDER_ALLOW_TEST_MASTERS !== 'false'`).
  - `hydrateFeedAndGodownRefs` & `hydrateMedicineRefs` merge production `StockItem`/`Warehouse` with `BreederTestInventoryMaster` on read.
- **Operational Models & Services:**
  - `BreederShedFeedDetail` (`feedItemSource: 'inventory' | 'test_master'`, `godownSource: 'inventory' | 'test_master'`, `isTestRecord`) in `server/src/services/breederFeedDetailService.js` (lookup options & approval guard).
  - `BreederVaccinationLog` (`medicineItemSource: 'inventory' | 'test_master'`, `isTestRecord`) in `server/src/services/breederVaccinationService.js` (lookup options & approval guard).
- **Client UI:**
  - `client/src/pages/breeder/BreederFeedDetailPage.jsx` (renders `TEST` badges when `rec.isTestRecord || rec.feedItem?.isTestMaster` and mixes test items in dropdowns when enabled).
  - `client/src/pages/breeder/BreederVaccinationPage.jsx` (renders `TEST` badges when `rec.isTestRecord || rec.medicineItem?.isTestMaster`).

#### B. Hatchery (`HatcheryTestInventoryMaster`)
- **Model:** `server/src/models/HatcheryTestInventoryMaster.js` (`collection: 'hatchery_test_inventory_masters'`)
  - `optionType`: `'vaccine_item' | 'fumigant_item' | 'packing_box_item' | 'godown'`
  - Already includes reserved mapping fields: `futureStockItemRef` (`ref: 'StockItem'`) and `futureWarehouseRef` (`ref: 'Warehouse'`).
- **Services & Controllers & Routes:**
  - `server/src/services/hatcheryMasterService.js` (CRUD + `listTestInventoryMasters` + `getTestInventoryMasterById`).
  - `server/src/controllers/hatcheryMasterController.js` & `server/src/routes/hatchery.js` (`/test-inventory-masters`).
  - `server/src/services/hatcheryGradingFumigationService.js`: `HatcheryFumigation.chemicalItem` strictly references `HatcheryTestInventoryMaster` (`fumigant_item`).
  - `server/src/services/hatcheryIncubationService.js`: `HatcheryVaccinationPacking.vaccineItem` (`vaccine_item`) and `packingBoxItem` (`packing_box_item`) strictly reference `HatcheryTestInventoryMaster`.
- **Client UI:**
  - `client/src/api/hatchery.js` (`listTestInventoryMasters`, etc.).
  - `client/src/pages/hatchery/HatcheryTestInventoryPage.jsx` & `client/src/routes/AppRoutes.jsx` (`/hatchery/test-inventory`).
  - `client/src/pages/hatchery/HatcheryFoundationPage.jsx` (link card to Temp. Inventory Masters).
  - `client/src/components/hatchery/GradingFumigationStagePanel.jsx` (chemical dropdown from `lookups.testInventoryMasters.fumigant_item`).
  - `client/src/components/hatchery/VaccinationPackingStagePanel.jsx` (vaccine & packing box dropdowns from `lookups.testInventoryMasters`).
  - `client/src/pages/hatchery/HatcheryReportsPage.jsx` (displays `vaccineItem`/`packingBoxItem` snapshots).

### 4.2 Migration Plan to Production `StockItem` & `Warehouse`

1. **Provision Production Masters:**
   - Create production `StockItem` records (with proper `uom`, `expiryRequired: true` for vaccines/medicines/eggs, `lotRequired: true`, `isInventoryItem: true`) for:
     - Breeder Feeds, Medicines/Vaccines, Hatching Eggs, Commercial Table Eggs, Cracked Eggs.
     - Hatchery Fumigants, Chick Vaccines, DOC Packing Boxes, Grade-A DOCs.
   - Create and bind role-specific production `Warehouse` records in `BreederUnitConfig.warehouses` (`rawMaterial`, `finishedFeed`, `medicalStore`, `eggStorage`) and `HatcheryConfig.warehouses` (`eggColdRoom`, `vaccineStore`, `packingStore`, `docHoldingRoom`).
2. **Backfill Mapping References on Test Masters:**
   - Populate `HatcheryTestInventoryMaster.futureStockItemRef` / `futureWarehouseRef` for every active Hatchery test master.
   - Add equivalent `futureStockItemRef` / `futureWarehouseRef` fields on `BreederTestInventoryMaster` (or a mapping table) for any non-test historical records.
3. **Update Operational Validation & Lookups (at cutover only):**
   - Switch `HatcheryFumigation.chemicalItem`, `HatcheryVaccinationPacking.vaccineItem`, and `HatcheryVaccinationPacking.packingBoxItem` to resolve production `StockItem` (supporting dual lookup during transition via `futureStockItemRef` for historical reads).
   - Set `BREEDER_ALLOW_TEST_MASTERS=false` in production `.env` so Breeder dropdowns only return real `StockItem` and `Warehouse` records; keep `isTestRecord: true` records flagged `inventorySyncStatus: 'not_applicable'` so test data never pollutes live `StockBatchLot` or `StockMovement` ledgers.
4. **Opening Stock Seeding:**
   - Seed initial `StockBatchLot` balances (`sourceType: 'OPENING'`) or GRN receipts before enabling live `consumeStockFEFO` / `produceStock` invocations in the Breeder and Hatchery approval hooks.

---

## 5. Pending Client & Business Rule Dependencies

1. **2% Chick Transport Buffer Rule (`VaccinationPackingStagePanel.jsx` / `hatcheryIncubationService.js`):**
   - Currently, `VaccinationPackingStagePanel.jsx` defaults `extraBufferChicks` to the remainder `availableSaleableChicks % 100` and allows any manual integer as long as `boxesPacked * chicksPerBox + extraBufferChicks <= totalSaleableChicksAvailable`.
   - Before automating DOC packing & commercial dispatch billing: confirm whether the **2% chick transport mortality buffer** (`Math.ceil(boxesPacked * chicksPerBox * 0.02)` or `Math.floor(...)`) should be auto-computed/defaulted in the UI, how buffer chicks affect `dispatchQuantity` vs invoiced quantity (free-of-cost buffer vs billed quantity), and how buffer chicks are costed in `produceStock` / `dispatchSale`.
2. **UOM Alignment & Conversion (`StockItem.uom` vs Operational Units):**
   - `BreederShedFeedDetail` accepts `['Kg', 'Bags', 'Tons', 'Quintals', 'Grams']`, and `BreederVaccinationLog` accepts `['Doses', 'mL', 'Liters', 'Drops', 'Grams', 'Kg', 'Vials', 'Tablets', 'Sachets']`.
   - `consumeStockFEFO` and `produceStock` enforce that `items[].uom` matches `StockItem.uom` (base UOM). Before enabling live hooks, operational services must normalize/convert operational quantities to each `StockItem`'s base `uom` (e.g., `Bags` -> `Kg` via `StockItem.uomRelation` or UOM conversion factor).
3. **Batch Cost Absorption (`additionalWipCost`):**
   - Decide whether `BreederEggGrading` (`produceStock`) and `HatcheryPullout` (`produceStock`) absorb accumulated `CostCentre` / `OperationalBatch` expenses into `additionalWipCost` at production time or via period-end cost allocation.
4. **Pending Core Inventory Services:**
   - Implement `transferStock` (required for `BreederEggDispatch` -> `HatcheryEggInward` inter-branch egg transit reconciliation) and `dispatchSale` (required for `HatcheryDocDispatch` commercial sale & AR/GST invoice posting).
