# Existing Backend API & Inventory Technical Audit

**Audit Scope:** Read-only technical audit of the existing ERP backend (`server/src`) prior to implementing the full Inventory Module.  
**Audit Method:** Direct inspection of route definitions, middleware, controllers, services, Mongoose models, and configuration registries. No code files were modified.

---

## 1. Backend Structure (`server/src`)

### 1.1 Entry & Application Bootstrap
- `server/src/server.js`: HTTP server bootstrap, port binding (`env.port`, default `5000`), MongoDB connection (`connectDB`), reconnect scheduling, Super Admin presence warning, and graceful shutdown.
- `server/src/app.js`: Express app setup (`helmet`, `cors`, `express.json`/`urlencoded` 3 MB limit, `cookieParser`, MongoDB `$`/prototype key sanitizer, `express-rate-limit` on `/api`, MongoDB readiness gate returning `503` when DB is unavailable, route mounting under `/api/...`, 404 handler, and centralized `errorHandler`).

### 1.2 Configuration (`server/src/config`)
- `server/src/config/db.js`: MongoDB connection manager, DNS SRV fallback, readiness ping cache (`verifyDbReady`), reconnect backoff, and startup index/role/party migrations (`runStartupIndexMigrations`).
- `server/src/config/env.js`: Environment variable validation (`MONGODB_URI`, `JWT_SECRET`), origin parsing, `TEST_ONLY_WEB_SUPER_ADMIN_SETUP` guard, and `BREEDER_ALLOW_TEST_MASTERS` flag (`isBreederTestMastersEnabled()` — returns `true` only when `process.env.BREEDER_ALLOW_TEST_MASTERS === 'true'`).
- `server/src/config/erpDropdowns.js`: Shared ERP dropdown enums (`BILL_ALLOCATION_METHODS`, `GST_TYPES`, `MSME_STATUSES`, `PROFILE_STATUSES`, `ACCOUNT_TYPES`, `CREDITOR_*`, `NOMINEE_RELATIONSHIPS`).
- `server/src/config/modulesRegistry.js`: Central `ERP_MODULES` and 4-level `ERP_MODULE_TREE` registry, `expandEffectivePermissions`, `isModuleEnabledForCompany`, module ID lists (`BREEDER_MODULE_IDS`, `HATCHERY_MODULE_IDS`, `HATCHERY_READ_PERMISSIONS`), and upcoming non-executable `comingSoon` placeholders including `inventory_management`, `purchasing`, `sales_distribution`, `production_management`, `hr_payroll`, `mis`, `crm`.
- `server/src/config/roleTemplates.js`: Empty template array (`ROLE_TEMPLATES = []`); company admins create custom roles.

### 1.3 Middleware (`server/src/middleware`)
- `server/src/middleware/auth.js`:
  - `authenticate`: Validates Bearer JWT / `fids_token` cookie, `tokenVersion`, role version signature (`rv`), `mustChangePassword`, Super Admin path allowlist (`SUPER_ADMIN_API_PATHS`), active company policy, and effective permissions.
  - `requirePermission(...permissions)`: Checks `req.userPermissions` (supporting `<module>.manage` expansion) and `req.revokedPermissions`.
  - `requireModuleAccess(moduleId)`: Verifies `isModuleEnabledForCompany(moduleId, req.activeCompanyPolicy, req.systemSettings)`.
  - `requireOperationalUser`, `requireSuperAdmin`, `requireCompanyAdmin`, `requireRole(...)`.
  - `requireBreederAccess`, `requireBreederSupervisor`: Enforces Breeder permissions and `supervisor` active role context handling.
  - `requireHatcheryAccess`: Enforces Hatchery permissions and blocks `supervisor` active role context.
  - `requireRecordOwnership(getOwnerIdFn)`: Enforces `own_records` scope.
  - `requireCompanyAccess(paramKey, options)`: Validates company ObjectId, cross-parameter consistency, and `assignedCompanies`.
  - `requireBranchAccess(options)`: Validates branch existence, company ownership, `allowedBranchIds`, consolidated view permissions, and `legacy`/`unassigned` scope.
- `server/src/middleware/errorHandler.js`: Maps Mongoose `ValidationError`, `CastError`, duplicate key `11000`, Mongo network/TLS errors, JWT errors, and custom `statusCode` errors into standard JSON error payloads.

### 1.4 Utilities & Internal Scripts (`server/src/utils`, `server/src/scripts`)
- `server/src/utils/accountingNature.js`, `bankLedger.js`, `bankValidation.js`, `gstUtils.js`, `ledgerOpening.js`, `money.js`, `narrationValidator.js`: Accounting, GST, banking, and money helpers.
- `server/src/utils/branchAccess.js`: Branch auth context, authorized branch resolution (`resolveAuthorizedBranchReadFilter`, `resolveAuthorizedWritableBranch`, `assertDocumentBranchAccess`, `validateCompanyBranch`).
- `server/src/utils/breederAgeAndCurve.js`: Calendar-date flock age calculation (`computeFlockAgeFromCalendarDates`), breed standard curve lookup (`resolveMatchedBreedStandard`), and daily performance comparison (`buildDailyPerformanceComparison`).
- `server/src/utils/branchProfileUtils.js`, `dto.js`, `regex.js`, `response.js` (`successResponse`, `errorResponse`), `tenantScope.js` (company/role/permission aggregation & module permission helpers), `textInput.js`, `token.js` (JWT sign/verify & role version signature), `keyedLock.js` (`withKeyedLock`, `withCompanyBooksLock` for in-process single-node concurrency serialization on books/stock).
- `server/src/scripts/reconcilePartyAccounts.js`, `server/src/scripts/reconcilePartyLedgers.js`: Party account/ledger reconciliation helpers.

### 1.5 Complete Inventory of Routes, Controllers, Services, and Models in `server/src`

#### Routes (`server/src/routes` — 52 files)
| Route File | Mounted Base Path(s) in `server/src/app.js` | Domain |
|---|---|---|
| `health.js` | `/api` | Health & DB readiness |
| `auth.js` | `/api/auth` | Auth & setup |
| `users.js` | `/api/users` | User management |
| `roles.js` | `/api/roles` | RBAC roles |
| `companies.js` | `/api/companies` | Companies |
| `groups.js` | `/api/groups` | Company groups |
| `branches.js` | `/api/branches` | Branches |
| `branchGroups.js` | `/api/branch-groups` | Branch groups |
| `systemSettings.js` | `/api/system-settings` | Global settings |
| `accountingGroups.js` | `/api/companies/:companyId/accounting-groups` | Chart of Accounts groups |
| `ledgers.js` | `/api/companies/:companyId/ledgers` | Ledgers |
| `voucherTypes.js` | `/api/companies/:companyId/voucher-types` | Voucher types |
| `vouchers.js` | `/api/companies/:companyId/vouchers` | Accounting vouchers |
| `transactions.js` | `/api/transactions` | Double-entry journal stream |
| `costCategories.js` | `/api/companies/:companyId/cost-categories`, `/api/cost-categories` | Cost categories |
| `costCentres.js` | `/api/companies/:companyId/cost-centres`, `/api/cost-centres` | Cost centres |
| `accountBranchMappings.js` | `/api/companies/:companyId/account-branch-mappings` | Account-branch mappings |
| `tdsConfigurations.js` | `/api/companies/:companyId/tds-configurations` | TDS config |
| `serviceChargeOthers.js` | `/api/companies/:companyId/service-charges-others` | Service charges |
| `budgets.js` | `/api/companies/:companyId/budgets` | Budgets |
| `interest.js` | `/api/companies/:companyId/interest` | Interest calculation |
| `outstanding.js` | `/api/companies/:companyId/outstanding` | Outstanding & credit limits |
| `banking.js` | `/api/companies/:companyId/banking` | Banking & BRS |
| `branchVoucherNumbering.js` | `/api/companies/:companyId/branch-voucher-numbering` | Branch voucher numbering |
| `reports.js` | `/api/companies/:companyId/reports` | Financial reports |
| `inventory.js` | `/api/companies/:companyId/inventory` | Inventory masters & stock summary |
| `inventoryVouchers.js` | `/api/companies/:companyId/inventory-vouchers` | Standalone inventory vouchers |
| `voucherLinks.js` | `/api/companies/:companyId/voucher-links` | Accounting-Inventory voucher links |
| `operationalBatches.js` | `/api/companies/:companyId/operational-batches` | Operational batches/flocks |
| `vendors.js` | `/api/companies/:companyId/vendors`, `/api/vendors` | Vendors / Suppliers |
| `customers.js` | `/api/companies/:companyId/customers`, `/api/customers` | Customers / Buyers |
| `contractors.js` | `/api/companies/:companyId/contractors`, `/api/contractors` | Contractors |
| `transporters.js` | `/api/companies/:companyId/transporters`, `/api/transporters` | Transporters |
| `agents.js` | `/api/companies/:companyId/agents`, `/api/agents` | Agents |
| `employees.js` | `/api/companies/:companyId/employees`, `/api/employees` | Employees |
| `employeeFinancialProfiles.js` | `/api/companies/:companyId/employee-financial-profiles`, `/api/employee-financial-profiles` | Employee financial profiles |
| `paymentTerms.js` | `/api/companies/:companyId/payment-terms`, `/api/payment-terms` | Payment terms |
| `locations.js` | `/api/companies/:companyId/locations`, `/api/locations` | Locations (generic) |
| `departments.js` | `/api/companies/:companyId/departments`, `/api/departments` | Departments |
| `gstConfigurations.js` | `/api/companies/:companyId/gst-configurations`, `/api/gst-configurations` | GST configs |
| `billAllocations.js` | `/api/companies/:companyId/bill-allocations`, `/api/bill-allocations` | Manual bill allocations |
| `serviceOrderRecords.js` | `/api/companies/:companyId/service-order-records`, `/api/service-order-records` | Service order records |
| `receivableInvoices.js` | `/api/companies/:companyId/receivable-invoices`, `/api/receivable-invoices` | Receivable invoices |
| `vendorBills.js` | `/api/companies/:companyId/vendor-bills`, `/api/vendor-bills` | Vendor bills |
| `fpos.js` | `/api/fpos` | FPO profiles |
| `fpoBranchMappings.js` | `/api/fpo-branch-mappings` | FPO-branch mappings |
| `villages.js` | `/api/villages` | Villages |
| `villageMasters.js` | `/api/village-masters` | Village masters |
| `serviceProviders.js` | `/api/companies/:companyId/service-providers` | Service providers |
| `sundryDebtors.js` | `/api/companies/:companyId/sundry-debtors` | Sundry debtors |
| `sundryCreditors.js` | `/api/companies/:companyId/sundry-creditors` | Sundry creditors |
| `breeder.js` | `/api/companies/:companyId/breeder` | Breeder masters & dashboard (mounts `breederOperations.js` at `/`) |
| `breederOperations.js` | Mounted inside `breeder.js` at `/` | Breeder daily operations & consolidated report |
| `hatchery.js` | `/api/companies/:companyId/hatchery` | Hatchery config, masters, phases 2–4 & reports |

*(Note: Total route files in `server/src/routes/` = 54 files including `breederOperations.js` and `health.js`.)*

#### Controllers (`server/src/controllers` — 58 files)
- **Core / Admin:** `authController.js`, `userController.js`, `roleController.js`, `companyController.js`, `groupController.js`, `branchController.js`, `branchGroupController.js`, `systemSettingsController.js`
- **Accounting / Finance:** `accountingGroupController.js`, `ledgerController.js`, `voucherTypeController.js`, `voucherController.js`, `transactionController.js`, `costCategoryController.js`, `costCentreController.js`, `accountBranchMappingController.js`, `tdsConfigurationController.js`, `serviceChargeOtherController.js`, `budgetController.js`, `interestController.js`, `outstandingController.js`, `bankingController.js`, `branchVoucherNumberingController.js`, `billAllocationController.js`, `gstConfigurationController.js`, `receivableInvoiceController.js`, `vendorBillController.js`, `reportController.js`
- **Masters / FPO / Parties:** `vendorController.js`, `customerController.js`, `contractorController.js`, `transporterController.js`, `agentController.js`, `employeeController.js`, `employeeFinancialProfileController.js`, `paymentTermController.js`, `locationController.js`, `departmentController.js`, `serviceOrderRecordController.js`, `fpoController.js`, `fpoBranchMappingController.js`, `villageController.js`, `villageMasterController.js`, `serviceProviderController.js`, `sundryDebtorController.js`, `sundryCreditorController.js`
- **Inventory & Batches:** `inventoryController.js`, `inventoryVoucherController.js`, `voucherLinkController.js`, `operationalBatchController.js`
- **Breeder:** `breederMasterController.js`, `breederOperationsController.js`
- **Hatchery:** `hatcheryFoundationController.js`, `hatcheryMasterController.js`, `hatcheryEggInwardController.js`, `hatcheryGradingFumigationController.js`, `hatcheryIncubationController.js`, `hatcheryReportController.js`

#### Services (`server/src/services` — 91 files)
- **Core / Admin / CodeGen:** `bootstrapService.js`, `companyDeletionService.js`, `companyValidationService.js`, `codeGeneratorService.js`, `codeBackfillService.js`, `rbacMigrationService.js`, `systemSettingsService.js`, `branchFilterResolver.js`, `branchFpoService.js`
- **Accounting / Reports:** `accountingGroupService.js`, `accountBranchMappingService.js`, `advancePaymentTdsService.js`, `ageingReportService.js`, `balanceSheetService.js`, `bankingService.js`, `billAllocationService.js`, `branchVoucherNumberingService.js`, `budgetService.js`, `cashBalanceWarning.js`, `cashFlowService.js`, `creditLimitService.js`, `currencyService.js`, `dashboardSummaryService.js`, `dayBookService.js`, `gstConfigurationService.js`, `gstReportService.js`, `interestService.js`, `invoiceBillingHelper.js`, `invoicePdfService.js`, `ledgerReportService.js`, `ledgerService.js`, `outstandingService.js`, `partyLedgerService.js`, `partySyncService.js`, `profitLossService.js`, `receivableInvoiceService.js`, `tdsCalculationEngine.js`, `tdsComplianceCatalog.js`, `tdsConfigurationService.js`, `trialBalanceService.js`, `vendorBillService.js`, `voucherIndexMigrationService.js`, `voucherService.js`, `voucherTypeService.js`, `yearCarryForward.js`
- **Masters / Parties:** `agentService.js`, `buyerProfileService.js`, `contractorService.js`, `customerService.js`, `departmentService.js`, `employeeFinancialProfileService.js`, `employeeService.js`, `fpoBranchMappingService.js`, `fpoLogoStorageService.js`, `fpoService.js`, `locationService.js`, `paymentTermService.js`, `pinCodeService.js`, `serviceChargeOtherService.js`, `serviceOrderRecordService.js`, `serviceProviderService.js`, `sundryCreditorService.js`, `sundryDebtorService.js`, `supplierProfileService.js`, `transporterService.js`, `vendorService.js`, `villageMasterService.js`, `villageService.js`
- **Inventory & Batches:** `inventoryService.js`, `inventoryVoucherService.js`, `stockBalanceService.js`, `voucherLinkService.js`, `operationalBatchService.js`
- **Breeder:** `breederMasterService.js`, `breederBreedCurveService.js`, `breederBreedImportService.js`, `breederDashboardService.js`, `breederDailyLogService.js`, `breederFeedDetailService.js`, `breederEggGradingService.js`, `breederVaccinationService.js`, `breederDispatchService.js`, `breederReportService.js`, `breederTestMasterService.js`, `breederFeedInventoryInterface.js` (no-op), `breederEggInventoryInterface.js` (no-op), `breederVaccinationInventoryInterface.js` (no-op), `breederDispatchInventoryInterface.js` (no-op)
- **Hatchery:** `hatcheryMasterService.js`, `hatcheryEggInwardService.js`, `hatcheryGradingFumigationService.js`, `hatcheryIncubationService.js`, `hatcheryReportService.js`

#### Models (`server/src/models` — 84 files)
- **Core / Admin:** `User.js`, `Role.js`, `DeletedRole.js`, `Company.js`, `Group.js`, `Branch.js`, `BranchGroup.js`, `SystemSettings.js`, `AuditLog.js`, `MasterSequence.js`, `Division.js`, `Zone.js`
- **Accounting:** `AccountingGroup.js`, `Ledger.js`, `VoucherType.js`, `Voucher.js`, `Transaction.js`, `CostCategory.js`, `CostCentre.js`, `AccountBranchMapping.js`, `TdsConfiguration.js`, `ServiceChargeOther.js`, `Budget.js`, `InterestRule.js`, `InterestPosting.js`, `CreditLimitOverride.js`, `BankReconciliation.js`, `BankStatement.js`, `BankStatementEntry.js`, `BranchVoucherNumbering.js`, `ManualBillAllocation.js`, `GstConfiguration.js`, `Currency.js`, `ReceivableInvoice.js`, `VendorBill.js`
- **Masters / FPO / Parties:** `Vendor.js`, `Customer.js`, `Contractor.js`, `Transporter.js`, `Agent.js`, `Employee.js`, `EmployeeFinancialProfile.js`, `PaymentTerm.js`, `Location.js`, `Department.js`, `ServiceOrderRecord.js`, `Fpo.js`, `FpoBranchMapping.js`, `FpoCounter.js`, `Village.js`, `VillageMappingHistory.js`, `VillageMaster.js`, `ServiceProviderProfile.js`, `SundryDebtorProfile.js`, `SundryCreditorProfile.js`
- **Inventory & Batches:** `StockItem.js`, `ItemCategory.js`, `UnitOfMeasurement.js`, `Warehouse.js`, `StockMovement.js`, `InventoryVoucher.js`, `VoucherLink.js`, `OperationalBatch.js`
- **Breeder (11 models):** `BreederUnitConfig.js`, `BreederBreed.js`, `BreederBreedStandardCurve.js`, `BreederShed.js`, `BreederFlock.js`, `BreederDailyLog.js`, `BreederShedFeedDetail.js`, `BreederEggGrading.js`, `BreederVaccinationLog.js`, `BreederEggDispatch.js`, `BreederTestInventoryMaster.js`
- **Hatchery (15 models):** `HatcheryConfig.js`, `HatcheryMachine.js`, `HatcheryIncubationSetting.js`, `HatcheryTestInventoryMaster.js`, `HatcheryEggInward.js`, `HatcheryEggGrading.js`, `HatcheryFumigation.js`, `HatcheryIncubationBatch.js`, `HatcherySetterLoading.js`, `HatcheryEnvironmentLog.js`, `HatcheryCandlingAudit.js`, `HatcheryHatcherTransfer.js`, `HatcheryPullout.js`, `HatcheryVaccinationPacking.js`, `HatcheryDocDispatch.js`

---

## 2. Breeder Module Audit

All Breeder endpoints are mounted at `/api/companies/:companyId/breeder` via `server/src/routes/breeder.js`, with router-level middleware: `authenticate`, `requireBreederAccess`, `requireCompanyAccess('companyId')`, `requireModuleAccess('breeder')`.

### 2.1 Route Files, Controllers & Services
- **Routes:**
  - `server/src/routes/breeder.js` (dashboard, lookups, singleton unit, breeds, breed standard curves, sheds, flocks; mounts `breederOperations.js` at `/`)
  - `server/src/routes/breederOperations.js` (daily logs, feed details, egg gradings, vaccinations, dispatches, consolidated report)
- **Controllers:**
  - `server/src/controllers/breederMasterController.js`
  - `server/src/controllers/breederOperationsController.js`
- **Services:**
  - `server/src/services/breederDashboardService.js`: `getBreederHomeDashboard`, date/HDP/age helpers
  - `server/src/services/breederMasterService.js`: `getBreederLookupMasters`, `getOrInitSingletonUnitConfig`, `updateSingletonUnitConfig`, `getNextBreedCode`, `listBreeds`, `getBreedById`, `createBreed`, `updateBreed`, `deleteBreed`, `getNextShedCode`, `listSheds`, `getShedById`, `createShed`, `updateShed`, `deactivateShed`, `deleteShed`, `getNextFlockCode`, `listFlocks`, `getFlockById`, `createFlock`, `updateFlock`, `transitionFlockStage`, `closeFlock`, `deleteFlock`
  - `server/src/services/breederBreedImportService.js`: `previewBulkImportBreeds`, `executeBulkImportBreeds`
  - `server/src/services/breederBreedCurveService.js`: `getNextCurveCode`, `listBreedStandardCurves`, `getBreedStandardCurveById`, `createBreedStandardCurve`, `createBreedStandardCurvesBulk`, `updateBreedStandardCurve`, `deleteBreedStandardCurve`
  - `server/src/services/breederDailyLogService.js`: `listFlockOptionsForDailyLog`, `getOpeningBirdCounts`, `listDailyLogs`, `getDailyLogById`, `createDailyLog`, `updateDailyLog`, `submitDailyLog`, `approveDailyLog`, `deleteDailyLog`
  - `server/src/services/breederFeedDetailService.js`: `listFeedMasterOptions`, `listFeedDetails`, `getFeedDetailById`, `createFeedDetail`, `createFeedDetailsBatch`, `updateFeedDetail`, `submitFeedDetail`, `approveFeedDetail`, `deleteFeedDetail`
  - `server/src/services/breederEggGradingService.js`: `listDailyLogOptionsForGrading`, `listEggGradings`, `getEggGradingById`, `createEggGrading`, `updateEggGrading`, `submitEggGrading`, `approveEggGrading`, `deleteEggGrading`
  - `server/src/services/breederVaccinationService.js`: `listFlockOptionsForVaccination`, `listMedicineOptionsForVaccination`, `listApprovedUnitsForVaccination`, `listVaccinationLogs`, `getVaccinationLogById`, `createVaccinationLog`, `updateVaccinationLog`, `submitVaccinationLog`, `approveVaccinationLog`, `deleteVaccinationLog`
  - `server/src/services/breederDispatchService.js`: `listDispatchMasterOptions`, `listDispatches`, `getDispatchById`, `createDispatch`, `updateDispatch`, `submitDispatch`, `approveDispatch`, `deleteDispatch`
  - `server/src/services/breederReportService.js`: `getConsolidatedBreederReport`
  - `server/src/services/breederTestMasterService.js`: `ensureTestInventoryMastersForCompany`, `findTestInventoryMasterById`, `hydrateFeedAndGodownRefs`, `hydrateMedicineRefs`
  - **No-op Inventory Interfaces:**
    - `server/src/services/breederFeedInventoryInterface.js` (`notifyInventoryOnFeedApproval`)
    - `server/src/services/breederEggInventoryInterface.js` (`notifyInventoryOnEggGradingApproval`)
    - `server/src/services/breederVaccinationInventoryInterface.js` (`notifyInventoryOnVaccinationApproval`)
    - `server/src/services/breederDispatchInventoryInterface.js` (`notifyInventoryOnDispatchApproval`)

### 2.2 Breeder Models, Fields & Collections

| Model | File Path | MongoDB Collection | Key Fields & References |
|---|---|---|---|
| `BreederUnitConfig` | `server/src/models/BreederUnitConfig.js` | `breeder_unit_configs` | `singletonKey` (`'GLOBAL_BREEDER_UNIT'`, unique), `unitCode`, `unitName`, `company` (`Company`), `branch` (`Branch`), `costCategory` (`CostCategory`), `warehouses.{rawMaterial, finishedFeed, medicalStore, eggStorage}` (`Warehouse`), `defaultLedgers.{feedExpense, mortalityWriteoff, flockWipAsset, eggInventory, hatchingEggSales, commercialEggSales, cullBirdSales, grnClearing}` (`Ledger`), `biosecurityLevel`, `defaultCurrency`, `status` |
| `BreederBreed` | `server/src/models/BreederBreed.js` | `breeder_breeds` | `company`, `breedCode`, `breedName`, `speciesCategory`, `maleFemaleRatio`, `layStartWeek`, `peakLayWeek`, `depletionWeek`, `weeklyStandards[]` (`weekNumber`, `stdHenDayPct`, `stdHatchingEggPct`, `stdMortalityPct`, `stdFeedGmsPerBird`, `stdBodyWeightGms`), `remarks`, `status` |
| `BreederBreedStandardCurve` | `server/src/models/BreederBreedStandardCurve.js` | `breeder_breed_standard_curves` | `company`, `curveCode`, `breed` (`BreederBreed`), `ageWeek`, `stdHdpPct`, `stdHatchableEggPct`, `stdCumMortalityPct` |
| `BreederShed` | `server/src/models/BreederShed.js` | `breeder_sheds` | `company`, `branch` (`Branch`), `shedCode`, `shedName`, `shedType` (`Deep Litter`/`Cage`), `capacityBirds`, `costCentre` (`CostCentre`), `status` (`active`/`inactive`/`vacant`) |
| `BreederFlock` | `server/src/models/BreederFlock.js` | `breeder_flocks` | `company`, `branch` (`Branch`), `flockCode`, `flockName`, `operationalBatch` (`OperationalBatch`, unique 1:1), `shed` (`BreederShed`), `breed` (`BreederBreed`), `costCentre` (`CostCentre`), `hatchDate`, `placementDate`, `openingMaleCount`, `openingFemaleCount`, `liveMaleCount`, `liveFemaleCount`, `currentSheds[]` (`shed`, `maleCount`, `femaleCount`), `lifecycleStage`, `birdStage` (`Brooding`/`Growing`/`Layering`), `stageHistory[]`, `closureDate`, `status` (`active`/`closed`/`inactive`) |
| `BreederDailyLog` | `server/src/models/BreederDailyLog.js` | `breeder_daily_logs` | `company`, `branch`, `logNumber`, `logDate`, `logDateKey`, `shed` (`BreederShed`), `flock` (`BreederFlock`), `birdStage`, `openingFemale`/`Male`, `additionsFemale`/`Male`, `mortalityFemale`/`Male`, `cullingFemale`/`Male`, `cullingDisposition`, `culledSaleVoucher` (`Voucher`, always set to `null` in service), `culledSaleRef` (always `''` in service), `salesFemale`/`Male` (rejected if non-zero), `transfersOutFemale`/`Male` (rejected if non-zero), `closingFemale`/`Male`, `avgFemaleWeightGrams`, `avgMaleWeightGrams`, `flockAgeDays`/`Weeks`/`RemDays`, `curveAgeWeek`, `standardSnapshot`, `birdMovementApplied`, `waterIntake`, `waterUnit`, `minTemp`, `maxTemp`, `tempUnit`, `status` (`draft`/`pending_approval`/`approved`) |
| `BreederShedFeedDetail` | `server/src/models/BreederShedFeedDetail.js` | `breeder_shed_feed_details` | `company`, `branch`, `feedEntryNumber`, `dailyLog` (`BreederDailyLog`), `logDate`, `logDateKey`, `shed`, `flock`, `feedItem` (`StockItem` or `BreederTestInventoryMaster`), `feedItemSource` (`inventory`/`test_master`), `godown` (`Warehouse` or `BreederTestInventoryMaster`), `godownSource` (`inventory`/`test_master`), `isTestRecord`, `quantity`, `unit` (`Kg`/`Bags`/`Tons`/`Quintals`/`Grams`), `feedingShift`, `status`, `inventorySyncStatus` (`pending_integration`/`synced`/`not_applicable`), `inventoryVoucherRef` (`InventoryVoucher`, always `null`) |
| `BreederEggGrading` | `server/src/models/BreederEggGrading.js` | `breeder_egg_gradings` | `company`, `branch`, `eggGradingId`, `dailyLog` (`BreederDailyLog`, unique per company), `logDate`, `logDateKey`, `shed`, `flock`, `hatchingEggs`, `commercialTableEggs`, `crackedEggs`, `wasteEggs`, `totalEggs`, `status`, `inventorySyncStatus`, `inventoryVoucherRef` (`InventoryVoucher`, always `null`) |
| `BreederVaccinationLog` | `server/src/models/BreederVaccinationLog.js` | `breeder_vaccination_logs` | `company`, `branch`, `vaccLogId`, `flock`, `shed`, `medicineItem` (`StockItem` or `BreederTestInventoryMaster`), `medicineItemSource` (`inventory`/`test_master`), `isTestRecord`, `stockBatchLotId` (optional free-text string), `scheduledAge`, `scheduledAgeUnit`, `scheduledDate`/`Key`, `administeredDate`/`Key`, `doseQuantity`, `unit`, `status`, `inventorySyncStatus`, `inventoryVoucherRef` (`InventoryVoucher`, always `null`) |
| `BreederEggDispatch` | `server/src/models/BreederEggDispatch.js` | `breeder_egg_dispatches` | `company`, `branch`, `dispatchId`, `flock`, `shed`, `destinationBranch` (`Branch`), `dispatchDate`/`Key`, `quantityDispatched`, `challanRef`, `quantityReceived`, `transitBreakage`, `reconciliationCompleted`, `status`, `inventorySyncStatus`, `inventoryVoucherRef` (`InventoryVoucher`, always `null`) |
| `BreederTestInventoryMaster` | `server/src/models/BreederTestInventoryMaster.js` | `breeder_test_inventory_masters` | `company`, `branch`, `optionType` (`feed_item`/`godown`/`medicine_item`), `code`, `name`, `defaultUnit`, `isTestMaster` (`true`, immutable), `status` |

### 2.3 Master Data Dependencies & Inventory Interactions (Breeder)
- **Master Dependencies:** `Company`, `Branch`, `CostCategory` (auto-creates `BREEDER-OPS`), `CostCentre` (auto-created for `BreederShed` and `BreederFlock`), `OperationalBatch` (auto-created 1:1 with `BreederFlock` as `batchType: 'Breeder Flock'`), `Ledger` (stored in `BreederUnitConfig.defaultLedgers`, not posted to), `Warehouse`, `StockItem`, `UnitOfMeasurement`.
- **Inventory Interactions (Traced):**
  - **Read-only dropdowns/validations:** `breederMasterService.getBreederLookupMasters`, `breederFeedDetailService.listFeedMasterOptions` / `validateFeedItemAndGodown`, and `breederVaccinationService.listMedicineOptionsForVaccination` / `listApprovedUnitsForVaccination` / `validateMedicineRef` read `StockItem`, `Warehouse`, and `UnitOfMeasurement` (plus `BreederTestInventoryMaster` when `BREEDER_ALLOW_TEST_MASTERS === 'true'`).
  - **No stock writes:** `BreederShedFeedDetail`, `BreederEggGrading`, `BreederVaccinationLog`, and `BreederEggDispatch` invoke no-op interfaces on approval (`notifyInventoryOnFeedApproval`, `notifyInventoryOnEggGradingApproval`, `notifyInventoryOnVaccinationApproval`, `notifyInventoryOnDispatchApproval`) that return `{ synced: false, inventorySyncStatus: 'pending_integration', inventoryVoucherId: null }`. No `StockMovement`, `InventoryVoucher`, `StockItem.currentStock`, or `Voucher` records are created or modified.
  - **Delete guards in `inventoryService.js`:** `deleteWarehouse` checks `BreederShedFeedDetail` and `BreederUnitConfig`; `deleteStockItem` checks `BreederShedFeedDetail` and `BreederVaccinationLog`.

---

## 3. Hatchery Module Audit

All Hatchery endpoints are mounted at `/api/companies/:companyId/hatchery` via `server/src/routes/hatchery.js`, with router-level middleware: `authenticate`, `requireCompanyAccess('companyId')`, `requireModuleAccess('hatchery')`, `requireHatcheryAccess`.

### 3.1 Route File, Controllers & Services
- **Route:** `server/src/routes/hatchery.js`
- **Controllers:**
  - `server/src/controllers/hatcheryFoundationController.js`: `getHatcheryContext`, `verifyBranchWriteScope`
  - `server/src/controllers/hatcheryMasterController.js`: `getLookups`, `listConfigs`, `getConfig`, `upsertConfig`, `previewMachineCode`, `listMachines`, `getMachine`, `createMachine`, `updateMachine`, `updateMachineStatus`, `deleteMachine`, `previewIncubationSettingCode`, `listIncubationSettings`, `getIncubationSetting`, `createIncubationSetting`, `updateIncubationSetting`, `updateIncubationSettingStatus`, `deleteIncubationSetting`, `previewTestInventoryCode`, `listTestInventoryMasters`, `getTestInventoryMaster`, `createTestInventoryMaster`, `updateTestInventoryMaster`, `updateTestInventoryMasterStatus`, `deleteTestInventoryMaster`
  - `server/src/controllers/hatcheryEggInwardController.js`: `previewInwardNumber`, `getMasterOptions`, `listEligibleDispatches`, `listEggInwards`, `getEggInward`, `createEggInward`, `updateEggInward`, `submitEggInward`, `approveEggInward`, `rejectEggInward`, `deleteEggInward`
  - `server/src/controllers/hatcheryGradingFumigationController.js`: `previewGradingNumber`, `listEligibleInwards`, `listEggGradings`, `getEggGrading`, `createEggGrading`, `updateEggGrading`, `approveEggGrading`, `deleteEggGrading`, `previewFumigationNumber`, `listFumigations`, `getFumigation`, `createFumigation`, `deleteFumigation`
  - `server/src/controllers/hatcheryIncubationController.js`: `previewBatchNumber`, `listEligibleGradings`, `getMachineCapacityOverview`, `listBatches`, `getBatchDetail`, `createBatch`, `transitionLifecycle`, `deleteBatch`, `listSetterLoadings`, `createSetterLoading`, `listEnvironmentLogs`, `createEnvironmentLog`, `listCandlingAudits`, `createCandlingAudit`, `listHatcherTransfers`, `createHatcherTransfer`, `listPullouts`, `createPullout`, `updatePullout`, `listVaccinationPackings`, `createVaccinationPacking`, `updateVaccinationPacking`, `previewDocDispatchNumber`, `listDocDispatches`, `createDocDispatch`, `updateDocDispatch`
  - `server/src/controllers/hatcheryReportController.js`: `getDashboard`, `getReports`
- **Services:**
  - `server/src/services/hatcheryMasterService.js`
  - `server/src/services/hatcheryEggInwardService.js`
  - `server/src/services/hatcheryGradingFumigationService.js`
  - `server/src/services/hatcheryIncubationService.js`
  - `server/src/services/hatcheryReportService.js`

### 3.2 Hatchery Models, Fields & Collections

| Model | File Path | MongoDB Collection | Key Fields & References |
|---|---|---|---|
| `HatcheryConfig` | `server/src/models/HatcheryConfig.js` | `hatchery_configs` | `company`, `branch` (unique per company+branch), `unitCode`, `unitName`, `costCategory` (`CostCategory`), `defaultIncubationDays`, `defaultSetterDays`, `defaultHatcherDays`, `defaultTrayCapacityEggs`, `defaultDocBoxCapacity`, `defaultTempUnit`, `biosecurityLevel`, `allowExternalEggInward`, `warehouses.{eggColdRoom, vaccineStore, packingStore, docHoldingRoom}` (`Warehouse`), `defaultLedgers.{eggInwardClearing, hatcheryWip, vaccineExpense, packingExpense, docInventory, docSales, cullRejectionLoss}` (`Ledger`), `status` |
| `HatcheryMachine` | `server/src/models/HatcheryMachine.js` | `hatchery_machines` | `company`, `branch`, `machineCode`, `machineName`, `machineType` (`Setter`/`Hatcher`), `manufacturer`, `modelNumber`, `serialNumber`, `installationDate`, `eggCapacity`, `trayCapacity`, `eggsPerTray`, `trolleyCount`, `costCentre` (`CostCentre`), `status` (`active`/`inactive`) |
| `HatcheryIncubationSetting` | `server/src/models/HatcheryIncubationSetting.js` | `hatchery_incubation_settings` | `company`, `branch`, `settingCode`, `settingName`, `breed` (`BreederBreed`), `tempUnit`, `setterTemperature` (+Min/Max), `hatcherTemperature` (+Min/Max), `setterHumidityPct` (+Min/Max), `hatcherHumidityPct` (+Min/Max), `turningIntervalMinutes`, `turningFrequencyPerDay`, `turningAngleDegrees`, `expectedCandlingDay`, `expectedTransferDay`, `expectedHatchDay`, `ventilationCo2MaxPpm`, `coolingProtocol`, `fumigationProtocol`, `isDefault`, `status` |
| `HatcheryTestInventoryMaster` | `server/src/models/HatcheryTestInventoryMaster.js` | `hatchery_test_inventory_masters` | `company`, `branch`, `optionType` (`vaccine_item`/`fumigant_item`/`packing_box_item`/`godown`), `code`, `name`, `defaultUnit`, `description`, `isTestMaster` (`true`, immutable), `futureStockItemRef` (`StockItem`, unused), `futureWarehouseRef` (`Warehouse`, unused), `status` |
| `HatcheryEggInward` | `server/src/models/HatcheryEggInward.js` | `hatchery_egg_inwards` | `company`, `branch`, `inwardNumber`, `inwardDate`/`Key`, `sourceType` (`breeder_farm`/`external_supplier`), `breederDispatch` (`BreederEggDispatch`), `sourceBranch`, `sourceFlock` (`BreederFlock`), `sourceShed` (`BreederShed`), `breed` (`BreederBreed`), `supplierVendor` (`Vendor`), `sourceName`, `dispatchReferenceSnapshot`, `challanReference`, `transporter` (`Transporter`), `vehicleNumber`, `driverName`/`Contact`, `receivedByEmployee` (`Employee`), `eggsDispatched`, `eggsReceived`, `transitBrokenEggs`, `otherRejectedEggs`, `acceptedEggs`, `reconciliationDifference`, `eggCondition`, `arrivalTemperature`, `attachment`, `status` (`draft`/`pending_approval`/`approved`/`rejected`), `eligibleForGrading`, `inventorySyncStatus` (`pending_integration`) |
| `HatcheryEggGrading` | `server/src/models/HatcheryEggGrading.js` | `hatchery_egg_gradings` | `company`, `branch`, `gradingNumber`, `eggInward` (`HatcheryEggInward`), `gradingDate`/`Key`, `totalEggsProcessed`, `settableEggs`, `crackedEggs`, `dirtyEggs`, `misshapenEggs`, `otherRejectedEggs`, `gradedByEmployee` (`Employee`), `status` (`draft`/`approved`) |
| `HatcheryFumigation` | `server/src/models/HatcheryFumigation.js` | `hatchery_fumigations` | `company`, `branch`, `fumigationNumber`, `eggInward` (`HatcheryEggInward`), `eggGrading` (`HatcheryEggGrading`), `fumigationDate`/`Key`, `chemicalItem` (`HatcheryTestInventoryMaster`), `chemicalNameSnapshot`, `quantity`, `unit`, `startTime`, `endTime`, `performedByEmployee` (`Employee`), `inventorySyncStatus` (`not_applicable`) |
| `HatcheryIncubationBatch` | `server/src/models/HatcheryIncubationBatch.js` | `hatchery_incubation_batches` | `company`, `branch`, `batchNumber`, `batchName`, `operationalBatch` (`OperationalBatch`, 1:1), `costCentre` (`CostCentre`, 1:1), `sources[]` (`eggGrading`, `eggInward`, `eggsAllocated`, `breed`, `sourceFlock`), `incubationSetting` (`HatcheryIncubationSetting`), `setterMachine` (`HatcheryMachine`), `hatcherMachine` (`HatcheryMachine`), `settingDate`/`Key`, `settingTime`, `expectedCandlingDate`/`TransferDate`/`HatchDate`, `totalEggsSet`, `eggsLoadedInSetter`, `totalCandledEggs`, `fertileEggs`, `infertileClearEggs`, `earlyDeadEggs`, `rottenExplodedEggs`, `fertilityPct`, `eggsTransferredToHatcher`, `totalDocsDispatched`, `lifecycleStatus` (10-stage enum), `lifecycleHistory[]` |
| `HatcherySetterLoading` | `server/src/models/HatcherySetterLoading.js` | `hatchery_setter_loadings` | `company`, `branch`, `loadingNumber`, `batch` (`HatcheryIncubationBatch`), `setterMachine` (`HatcheryMachine`), `loadingDate`/`Key`, `loadingTime`, `trolleyCode`, `traysLoaded`, `eggsLoaded`, `operatorEmployee` (`Employee`) |
| `HatcheryEnvironmentLog` | `server/src/models/HatcheryEnvironmentLog.js` | `hatchery_environment_logs` | `company`, `branch`, `batch`, `machine` (`HatcheryMachine`), `machinePhase` (`Setter`/`Hatcher`), `logDate`/`Key`, `logTime`, `dryBulbTemp`, `tempUnit`, `wetBulbTemp`, `humidityPct`, `turningStatus`, `turningFrequencyCount`, `airflowObservation`, `co2Ppm`, `recordedByEmployee` (`Employee`), `incubationSettingRef`, `configuredTargetSnapshot`, `deviations` |
| `HatcheryCandlingAudit` | `server/src/models/HatcheryCandlingAudit.js` | `hatchery_candling_audits` | `company`, `branch`, `auditNumber`, `batch`, `candlingDate`/`Key`, `eggsInspected`, `fertileEggs`, `infertileClearEggs`, `earlyDeadEggs`, `rottenExplodedEggs`, `fertilityPct`, `performedByEmployee` (`Employee`) |
| `HatcheryHatcherTransfer` | `server/src/models/HatcheryHatcherTransfer.js` | `hatchery_hatcher_transfers` | `company`, `branch`, `transferNumber`, `batch`, `sourceSetterMachine`, `targetHatcherMachine`, `transferDate`/`Key`, `transferTime`, `eggsTransferred`, `basketsUsed`, `operatorEmployee` (`Employee`) |
| `HatcheryPullout` | `server/src/models/HatcheryPullout.js` | `hatchery_pullouts` | `company`, `branch`, `pulloutNumber`, `batch` (unique per company), `hatcherMachine`, `pulloutDate`/`Key`, `pulloutTime`, `operatorEmployee` (`Employee`), `totalEggsSet`, `eggsTransferredToHatcher`, `totalChicksHathed` *(note: field spelling in schema is `totalChicksHathed`)*, `gradeASaleableDOCs`, `weakChicks`, `deformedChicks`, `unhatchedEggs`, `rottenOrOtherWaste`, `hatchabilityPct`, `saleableDocPct` |
| `HatcheryVaccinationPacking` | `server/src/models/HatcheryVaccinationPacking.js` | `hatchery_vaccination_packings` | `company`, `branch`, `recordNumber`, `batch` (unique per company), `pullout` (`HatcheryPullout`), `vaccinationDate`/`Key`, `vaccinationTime`, `vaccineItem` (`HatcheryTestInventoryMaster`), `vaccineNameSnapshot`, `vaccineQty`, `vaccineUnit`, `vaccinationDetails`, `packingBoxItem` (`HatcheryTestInventoryMaster`), `packingBoxNameSnapshot`, `totalSaleableChicksAvailable`, `chicksVaccinated`, `boxesPacked`, `chicksPerBox`, `extraBufferChicks`, `totalChicksPacked`, `packingDetails`, `performedByEmployee` (`Employee`), `inventorySyncStatus` (`not_applicable`) |
| `HatcheryDocDispatch` | `server/src/models/HatcheryDocDispatch.js` | `hatchery_doc_dispatches` | `company`, `branch`, `dispatchNumber`, `batch`, `vaccinationPacking` (`HatcheryVaccinationPacking`), `dispatchDate`/`Key`, `dispatchTime`, `dispatchType` (`village_cooperative_indent`/`direct_commercial_sale`), `customer` (`Customer`), `vendor` (`Vendor`), `fpo` (`Fpo`), `village` (`VillageMaster`), `receiverName`, `receiverContact`, `destinationLocation`, `availablePackedBeforeDispatch`, `dispatchQuantity`, `remainingPackedAfterDispatch`, `boxesDispatched`, `transporter` (`Transporter`), `transporterNameSnapshot`, `vehicleNumber`, `driverName`/`Contact`, `deliveryChallanNumber`, `dispatchedByEmployee` (`Employee`), `dispatchStatus` (`dispatched`/`in_transit`/`delivered`), `clientRequestId`, `inventorySyncStatus`/`gstInvoiceStatus`/`ewayBillStatus`/`accountingSyncStatus` (all `'pending_integration'`) |

### 3.3 Master Data Dependencies & Inventory Interactions (Hatchery)
- **Master Dependencies:** `Company`, `Branch`, `Employee`, `BreederBreed`, `BreederFlock`, `BreederShed`, `BreederEggDispatch` (reads approved dispatches for Egg Inward), `Vendor` (external egg suppliers & DOC buyers), `Customer`, `Fpo`, `VillageMaster`, `Transporter`, `CostCategory` (`HATCHERY-OPS` auto-created), `CostCentre` (auto-created for `HatcheryMachine` & `HatcheryIncubationBatch`), `OperationalBatch` (auto-created 1:1 with `HatcheryIncubationBatch` as `batchType: 'Hatchery Batch'`), `Warehouse` & `Ledger` (config references only).
- **Inventory Interactions (Traced):**
  - **Config & Lookups only:** `HatcheryConfig` validates and populates `Warehouse` references (`eggColdRoom`, `vaccineStore`, `packingStore`, `docHoldingRoom`) and `Ledger` references; `getHatcheryLookups` returns `Warehouse` list and `HatcheryTestInventoryMaster` lists.
  - **Operational transactions use `HatcheryTestInventoryMaster`, NOT `StockItem`/`Warehouse`:** `HatcheryFumigation` requires `chemicalItem` from `HatcheryTestInventoryMaster` (`fumigant_item`); `HatcheryVaccinationPacking` requires `vaccineItem` (`vaccine_item`) and optional `packingBoxItem` (`packing_box_item`) from `HatcheryTestInventoryMaster`.
  - **Zero Stock/Voucher Integration:** `HatcheryEggInward`, `HatcheryFumigation`, `HatcheryVaccinationPacking`, and `HatcheryDocDispatch` never read or mutate `StockItem`, `StockMovement`, `InventoryVoucher`, or `Voucher`. Sync status flags remain hardcoded as `'pending_integration'` or `'not_applicable'`.
  - **Delete guard in `inventoryService.js`:** `deleteWarehouse` checks `HatcheryConfig.warehouses.*`.

---

## 4. Existing Inventory & Costing Components Audit

### 4.1 Item Master (`StockItem`)
- **File Path:** `server/src/models/StockItem.js` (Collection: `stockitems`)
- **Important Fields:** `company`, `name`, `code` (auto-generated `ITM-001`), `category` (`ItemCategory`), `uom` (`UnitOfMeasurement`), `hsnCode`, `gstRate`, `defaultWarehouse` (`Warehouse`), `purchaseAccount` (`Ledger`), `salesAccount` (`Ledger`), `standardPurchaseRate`, `standardSellingRate`, `costingMethod` (`FIFO`/`Weighted Average`/`Standard Cost`), `openingStock`, `openingRate`, `openingValue` (computed in `pre('save')`), `currentStock`, `status` (`active`/`inactive`).
- **Existing APIs (`/api/companies/:companyId/inventory`):**
  - `GET /stock-items/next-code`, `GET /stock-items`, `POST /stock-items`, `PUT /stock-items/:id`, `PATCH /stock-items/:id`, `DELETE /stock-items/:id`, plus `GET /masters`, `GET /stock-summary`.
- **Controller & Service:** `server/src/controllers/inventoryController.js` -> `server/src/services/inventoryService.js` & `server/src/services/stockBalanceService.js`.
- **Current Functionality:** Org-level CRUD, `ITM-xxx` code generation, opening stock sets `currentStock`, valuation in `getStockSummaryReport` via `getStockValues` (FIFO / Weighted Average / Standard Cost), dependency checks on delete (`StockMovement`, `InventoryVoucher`, `Voucher`, `BreederShedFeedDetail`, `BreederVaccinationLog`).
- **Missing Functionality (identifiable from code):** No lot/batch/serial/expiry tracking (no FEFO fields on `StockItem`), no per-warehouse stock balance cache (warehouse balances are aggregated dynamically from `StockMovement`), no reorder level/min-max stock/safety stock fields, no item type classification (Feed/Medicine/Egg/Consumable/Asset) or multi-UOM conversion, no update protection on `openingStock`/`openingRate` after movements exist (`updateStockItem` ignores `openingStock` & `openingRate`).

### 4.2 Item Category (`ItemCategory`)
- **File Path:** `server/src/models/ItemCategory.js` (Collection: `itemcategories`)
- **Important Fields:** `company`, `name`, `code` (auto-generated `ICAT-001`), `parent` (`ItemCategory`), `description`, `status`.
- **Existing APIs (`/api/companies/:companyId/inventory`):**
  - `GET /categories/next-code`, `GET /categories`, `POST /categories`, `PUT /categories/:id`, `PATCH /categories/:id`, `DELETE /categories/:id`.
- **Controller & Service:** `server/src/controllers/inventoryController.js` -> `server/src/services/inventoryService.js`.
- **Current Functionality:** Hierarchical parent-child categories with `ICAT-xxx` auto-codes and delete protection against `StockItem` and child `ItemCategory`.
- **Missing Functionality:** `updateItemCategory` does not allow updating `parent` (ignores `data.parent`), no default ledger/HSN/GST inheritance on category, no circular parent validation on `createItemCategory`/`updateItemCategory`.

### 4.3 Unit of Measurement (`UnitOfMeasurement`)
- **File Path:** `server/src/models/UnitOfMeasurement.js` (Collection: `unitofmeasurements`)
- **Important Fields:** `company`, `name`, `symbol` (uppercase, unique per company), `code` (`UOM-001`), `decimalPlaces` (`0`–`4`), `status`.
- **Existing APIs (`/api/companies/:companyId/inventory`):**
  - `GET /uoms/next-code`, `GET /uoms`, `POST /uoms`, `PUT /uoms/:id`, `PATCH /uoms/:id`, `DELETE /uoms/:id`.
- **Controller & Service:** `server/src/controllers/inventoryController.js` -> `server/src/services/inventoryService.js`.
- **Current Functionality:** Org-level CRUD with `UOM-xxx` auto-code and `StockItem` delete guard.
- **Missing Functionality:** No compound/alternate UOM or unit conversion factors (e.g., Tray/Box/Bag <-> Eggs/Kg/Doses).

### 4.4 Warehouse / Godown (`Warehouse`)
- **File Path:** `server/src/models/Warehouse.js` (Collection: `warehouses`)
- **Important Fields:** `company`, `branch` (`Branch`), `name`, `code` (`{UNITPREFIX}-WH-001` or `WH-001`), `address`, `isDefault`, `status`.
- **Existing APIs (`/api/companies/:companyId/inventory`):**
  - `GET /warehouses/next-code`, `GET /warehouses`, `POST /warehouses`, `PUT /warehouses/:id`, `PATCH /warehouses/:id`, `DELETE /warehouses/:id`.
- **Controller & Service:** `server/src/controllers/inventoryController.js` -> `server/src/services/inventoryService.js`.
- **Current Functionality:** Unit/branch-scoped warehouse CRUD with delete checks across `StockMovement`, `InventoryVoucher`, `Voucher`, `StockItem`, `BreederShedFeedDetail`, `BreederUnitConfig`, `HatcheryConfig`, `OperationalBatch`.
- **Missing Functionality:** No warehouse type/purpose (Cold Room, Feed Store, Medical Store, Quarantine), no bin/rack locations, no capacity/temperature constraints, `createWarehouse`/`updateWarehouse` do not enforce branch write scope via `requireBranchAccess` on `POST`/`PUT`/`PATCH`/`DELETE` routes (only `GET /warehouses` and `GET /warehouses/next-code` attach `requireBranchAccess`).

### 4.5 Stock Movement (`StockMovement`)
- **File Path:** `server/src/models/StockMovement.js` (Collection: `stockmovements`)
- **Important Fields:** `company`, `branch`, `voucher` (`Voucher`), `inventoryVoucher` (`InventoryVoucher`), `voucherType` (`VoucherType`), `voucherNumber`, `date`, `stockItem` (`StockItem`), `warehouse` (`Warehouse`), `movementType` (`'in'`/`'out'`), `quantity`, `rate`, `amount`, `status` (`draft`/`posted`/`cancelled`), `narration`.
- **Existing APIs:** No dedicated Stock Movement HTTP endpoints exist ("Controller: Not found" for direct StockMovement queries/ledger report). Movements are created/deleted internally by `stockBalanceService.js`, `inventoryService.js`, and `inventoryVoucherService.js`.
- **Controller & Service:** Direct Controller: Not found. Services: `server/src/services/stockBalanceService.js` (`assertStockMasters`, `assertStockSufficient`, `applyStockMovements`, `removeStockMovements`, `getStockValues`), `server/src/services/inventoryService.js` (`postInventoryMovements`, `revertInventoryMovements`), `server/src/services/inventoryVoucherService.js`.
- **Current Functionality:** Immutable-style posting ledger used to compute per-warehouse balances, prevent negative stock (`assertStockSufficient`), and compute stock valuation (`getStockValues`).
- **Missing Functionality:** No Stock Ledger / Stock Movement Register / Godown-wise Stock Balance HTTP API; no lot/batch/expiry fields (`batchNumber`, `expiryDate`, `operationalBatch`, `costCentre`); no source document polymorphic link to Breeder/Hatchery operational records.

### 4.6 Inventory Voucher (`InventoryVoucher`)
- **File Path:** `server/src/models/InventoryVoucher.js` (Collection: `inventoryvouchers`)
- **Important Fields:** `company`, `branch`, `voucherNumber`, `numericalNumber`, `voucherType` (`'Stock Receipt'`, `'Stock Issue'`, `'Stock Transfer'`, `'Stock Adjustment'`, `'Physical Stock Verification'`, `'Stock Reconciliation'`), `date`, `referenceNumber`, `referenceDate`, `party` (`Ledger`), `sourceWarehouse`, `destinationWarehouse`, `items[]` (`stockItem`, `warehouse`, `sourceWarehouse`, `destinationWarehouse`, `systemQuantity`, `countedQuantity`, `varianceQuantity`, `quantity`, `uom`, `rate`, `discount`, `taxableAmount`, `gstRate`, `gstAmount`, `totalAmount`), `subtotal`, `taxTotal`, `grandTotal`, `status` (`draft`/`posted`/`cancelled`), `linkingStatus`, `linkedAccountingVoucher` (`Voucher`), `linkType`.
- **Existing APIs (`/api/companies/:companyId/inventory-vouchers`):**
  - `GET /next-number`, `GET /`, `POST /`, `GET /:id`, `POST /:id/post`, `POST /:id/cancel`.
- **Controller & Service:** `server/src/controllers/inventoryVoucherController.js` -> `server/src/services/inventoryVoucherService.js`.
- **Current Functionality:** Creates, posts, and cancels standalone inventory vouchers; validates stock sufficiency; inserts/removes `StockMovement` and updates `StockItem.currentStock` via `stockBalanceService`.
- **Missing Functionality:**
  - `Stock Adjustment` in `buildMovements` (`inventoryVoucherService.js` line 133) **only** creates `'in'` movements (`add('in', row.warehouse, row.quantity, ...)`), so negative stock adjustments cannot be represented via `Stock Adjustment`.
  - `Physical Stock Verification` creates **no** `StockMovement` rows (only `Stock Reconciliation` creates variance `'in'`/`'out'` movements).
  - No `PUT`/`PATCH` update endpoint for draft inventory vouchers and no `DELETE` endpoint.
  - No Operational Batch, Cost Centre, Lot/Batch/Expiry, or Breeder/Hatchery source tracking on voucher/items.
  - No automatic accounting journal generation when posting an `InventoryVoucher` (linking to accounting `Voucher` is manual via `VoucherLink`).

### 4.7 Operational Batch (`OperationalBatch`)
- **File Path:** `server/src/models/OperationalBatch.js` (Collection: `operationalbatches`)
- **Important Fields:** `company`, `branch`, `division` (`Division`), `code` (`{UNITPREFIX}-BAT-001` or `BAT-001`), `name`, `batchType` (`'Breeder Flock'`, `'Hatchery Batch'`, `'Broiler Batch'`, `'Layer Flock'`, `'Feed Production Batch'`, `'Other'`), `costCentre` (`CostCentre`), `warehouse` (`Warehouse`), `startDate`, `expectedEndDate`, `openingQuantity`, `status` (`active`/`closed`/`inactive`), `remarks`.
- **Existing APIs (`/api/companies/:companyId/operational-batches`):**
  - `GET /next-code`, `GET /`, `POST /`, `GET /:id`, `PUT /:id`, `PATCH /:id`, `DELETE /:id`.
- **Controller & Service:** `server/src/controllers/operationalBatchController.js` -> `server/src/services/operationalBatchService.js`.
- **Current Functionality:** CRUD + automatic 1:1 provisioning by `breederMasterService.createFlock` (`'Breeder Flock'`) and `hatcheryIncubationService.createIncubationBatch` (`'Hatchery Batch'`).
- **Missing Functionality:** No linkage from `StockMovement`, `InventoryVoucher`, or `Voucher` to `OperationalBatch`; `deleteOperationalBatch` has no referential guard against `BreederFlock` or `HatcheryIncubationBatch`.

### 4.8 Cost Centre (`CostCentre`) & Cost Category (`CostCategory`)
- **File Paths:** `server/src/models/CostCentre.js` (Collection: `costcentres`), `server/src/models/CostCategory.js` (Collection: `costcategories`)
- **Important Fields:**
  - `CostCategory`: `company`, `name`, `code` (`CCAT-001`), `description`, `status`.
  - `CostCentre`: `company`, `branch`, `name`, `code` (`{UNITPREFIX}-CC-001` or `CC-001`), `category` (`CostCategory`), `parent` (`CostCentre`), `description`, `status`.
- **Existing APIs (`/api/companies/:companyId/cost-centres`, `/api/cost-centres`, `/api/companies/:companyId/cost-categories`, `/api/cost-categories`):**
  - Cost Centres: `GET /allocations`, `GET /next-code`, `GET /bidirectional-report`, `GET /`, `GET /:id`, `POST /`, `PATCH /:id/status`, `PATCH /:id`, `PUT /:id`, `DELETE /:id`.
  - Cost Categories: `GET /allocations`, `GET /stats`, `GET /next-code`, `GET /`, `GET /:id`, `POST /`, `PATCH /:id/status`, `PATCH /:id`, `PUT /:id`, `DELETE /:id`.
- **Controller & Service:** `server/src/controllers/costCentreController.js` and `server/src/controllers/costCategoryController.js`. **Dedicated Service files: Not found** (business logic resides directly in the controllers, using `codeGeneratorService.js` and `branchFilterResolver.js`).
- **Current Functionality:** Full hierarchical Cost Centre & Cost Category CRUD, voucher cost-centre allocation reporting (`Voucher.entries[].costCentreAllocations`), circular hierarchy guard, and dependency checks across vouchers, budgets, operational batches, breeder sheds/flocks, and hatchery machines/batches.
- **Missing Functionality:** No `CostCentre` allocation field on `InventoryVoucher` or `StockMovement`.

### 4.9 Other Inventory-Related Models & Services
- **Accounting Voucher Inventory Integration (`Voucher.inventoryItems`):**
  - `server/src/models/Voucher.js` + `server/src/controllers/voucherController.js` + `server/src/services/voucherService.js` + `server/src/services/inventoryService.js`.
  - Posting/updating/cancelling/deleting a `Purchase`, `Sales`, `Credit Note`, or `Debit Note` `Voucher` with `inventoryItems` calls `validateStockAvailability`, `postInventoryMovements`, `assertInventoryReversible`, and `revertInventoryMovements` directly against `StockMovement` and `StockItem.currentStock`.
  - Also `POST /api/companies/:companyId/inventory/calculate-entries` computes balanced `Dr`/`Cr` voucher rows from `inventoryItems`.
- **Accounting-Inventory Voucher Linking (`VoucherLink`):**
  - `server/src/models/VoucherLink.js` (Collection: `voucherlinks`) -> `server/src/routes/voucherLinks.js` -> `server/src/controllers/voucherLinkController.js` -> `server/src/services/voucherLinkService.js`.
  - Endpoints under `/api/companies/:companyId/voucher-links`: `GET /register`, `GET /candidates`, `POST /link`, `POST /manual-link`, `POST /unlink/:id`, `POST /:id/unlink`.
  - Manually pairs an accounting `Voucher` with an `InventoryVoucher` and computes `itemMatchSummary`.
- **Billing Documents (`ReceivableInvoice`, `VendorBill`):**
  - `server/src/models/ReceivableInvoice.js`, `server/src/models/VendorBill.js` -> `receivableInvoiceService.js`, `vendorBillService.js`.
  - Store free-text line items only; **not** connected to `StockItem`, `Warehouse`, or `StockMovement`.
- **Generic Location Master (`Location`):**
  - `server/src/models/Location.js` -> `server/src/routes/locations.js` -> `locationController.js` -> `locationService.js`.
  - Has `locationType: 'Warehouse' | 'Factory' | ...` and overlaps conceptually with `Warehouse`, though it has no stock movement integration.
- **Temporary Inventory Masters (`BreederTestInventoryMaster`, `HatcheryTestInventoryMaster`):**
  - Isolated per-module dropdown collections used instead of / alongside `StockItem` and `Warehouse`.
- **RBAC / Module Registry Gap:**
  - In `server/src/config/modulesRegistry.js`, `inventory_management` is marked `comingSoon: true` (non-executable). Current `/api/companies/:companyId/inventory` and `/inventory-vouchers` routes rely on `ledgers.*`, `companies.*`, `vouchers.*`, and `reports.read` permissions rather than dedicated `inventory.*` permissions.

---

## 5. Integration Analysis (Breeder & Hatchery <-> Inventory)

### 5.1 Actual Working Integrations
1. **Production Master Reads & Validation (Breeder only):**
   - `breederMasterService.getBreederLookupMasters` reads `Warehouse`, `StockItem`, `CostCategory`, `Ledger`, `Branch`.
   - `breederFeedDetailService.listFeedMasterOptions` & `validateFeedItemAndGodown` validate real `StockItem` and `Warehouse` IDs (when not using test masters).
   - `breederVaccinationService.listMedicineOptionsForVaccination`, `listApprovedUnitsForVaccination`, and `validateMedicineRef` validate real `StockItem` and `UnitOfMeasurement` records.
2. **Delete-Time Referential Integrity (`inventoryService.js`):**
   - `deleteWarehouse` blocks deletion if referenced in `BreederShedFeedDetail`, `BreederUnitConfig.warehouses`, `HatcheryConfig.warehouses`, or `OperationalBatch`.
   - `deleteStockItem` blocks deletion if referenced in `BreederShedFeedDetail` or `BreederVaccinationLog`.
3. **Costing & Batch Master Sync (Both Breeder & Hatchery -> `OperationalBatch` & `CostCentre`):**
   - `BreederShed` creation auto-creates a `CostCentre` under `BREEDER-OPS`.
   - `BreederFlock` creation auto-creates a `CostCentre` and a 1:1 `OperationalBatch` (`'Breeder Flock'`), and `updateFlock`/`closeFlock`/`deleteFlock` sync status/closure/deletion to `OperationalBatch`.
   - `HatcheryMachine` creation auto-creates a `CostCentre` under `HATCHERY-OPS`.
   - `HatcheryIncubationBatch` creation auto-creates a `CostCentre` and a 1:1 `OperationalBatch` (`'Hatchery Batch'`), and `deleteIncubationBatch` cleans them up.
4. **Configuration Storage (No Transactional Usage):**
   - `BreederUnitConfig` and `HatcheryConfig` validate and persist references to `Warehouse` and `Ledger` documents, and `HatcheryMasterService.getHatcheryLookups` returns `Warehouse` and `Ledger` lists, but **no operational service reads these warehouse/ledger mappings to post stock or accounting entries**.

### 5.2 Temporary Dropdowns & Test Masters
1. **Breeder (`BreederTestInventoryMaster` / `breeder_test_inventory_masters`):**
   - Controlled by `isBreederTestMastersEnabled()` (`BREEDER_ALLOW_TEST_MASTERS === 'true'` in `server/src/config/env.js`).
   - Seeds hardcoded items (`TEST-FEED-01..03`, `TEST-GDN-01..02`, `TEST-MED-01..03`) via `ensureTestInventoryMastersForCompany`.
   - Feed and vaccination records referencing test masters are marked `isTestRecord: true`, `feedItemSource`/`godownSource`/`medicineItemSource: 'test_master'`, and `inventorySyncStatus: 'not_applicable'`.
2. **Hatchery (`HatcheryTestInventoryMaster` / `hatchery_test_inventory_masters`):**
   - Always active (not gated by an env flag); exposes full CRUD routes (`/hatchery/test-inventory-masters`) for `vaccine_item`, `fumigant_item`, `packing_box_item`, and `godown`.
   - `HatcheryFumigation.chemicalItem` and `HatcheryVaccinationPacking.vaccineItem`/`packingBoxItem` **strictly require** `HatcheryTestInventoryMaster` IDs (they do not accept `StockItem` IDs at all!).
   - Schema includes unused placeholder fields `futureStockItemRef` and `futureWarehouseRef` (always `null`).

### 5.3 Placeholder / No-Op Functions
- `server/src/services/breederFeedInventoryInterface.js` -> `notifyInventoryOnFeedApproval(payload)`
- `server/src/services/breederEggInventoryInterface.js` -> `notifyInventoryOnEggGradingApproval(payload)`
- `server/src/services/breederVaccinationInventoryInterface.js` -> `notifyInventoryOnVaccinationApproval(payload)`
- `server/src/services/breederDispatchInventoryInterface.js` -> `notifyInventoryOnDispatchApproval(payload)`
- All four are invoked when the corresponding Breeder record is approved, ignore `payload` (`void payload`), perform zero DB/stock operations, and return `{ synced: false, inventorySyncStatus: 'pending_integration', inventoryVoucherId: null }`.

### 5.4 Disconnected / Unimplemented Integrations
- **Breeder Feed Consumption (`approveFeedDetail`):** Never issues feed from `Warehouse` or creates `StockMovement`/`InventoryVoucher`.
- **Breeder Egg Production (`approveEggGrading`):** Never receives graded eggs into `eggStorage` warehouse or creates egg `StockItem`/`StockMovement`.
- **Breeder Vaccination (`approveVaccinationLog`):** Never performs FEFO lot lookup/deduction; `stockBatchLotId` is an unvalidated optional string.
- **Breeder Mortality / Culled Bird Sales (`approveDailyLog`):** Updates `BreederFlock` live bird counts only; `culledSaleVoucher` and `culledSaleRef` are forced to `null`/`''` in `validateCullingAndWeight`.
- **Breeder Egg Dispatch -> Hatchery Egg Inward:** `approveDispatch` does not call `transferStock()` (which does not exist). `HatcheryEggInward` links directly to `BreederEggDispatch` (`breederDispatch`) without any stock transfer or warehouse receipt.
- **Hatchery Fumigation / Vaccination & Packing:** Consumes only temporary `HatcheryTestInventoryMaster` names; zero `StockItem`/`Warehouse`/`StockMovement` mutations.
- **Hatchery DOC Pullout & Dispatch (`createPullout`, `createDocDispatch`):** Tracks chick counts on `HatcheryIncubationBatch`/`HatcheryPullout`/`HatcheryVaccinationPacking` only; `inventorySyncStatus`, `gstInvoiceStatus`, `ewayBillStatus`, and `accountingSyncStatus` remain `'pending_integration'`.

---

## 6. Final Deliverables

### Table A – Breeder API Mapping

Base path for all routes: `/api/companies/:companyId/breeder`

| API Method | Endpoint | Route File | Controller Function | Service | Model(s) |
|---|---|---|---|---|---|
| GET | `/api/companies/:companyId/breeder/dashboard` | `server/src/routes/breeder.js` | `breederMasterController.getHomeDashboard` | `breederDashboardService.getBreederHomeDashboard` | `BreederUnitConfig`, `BreederShed`, `BreederFlock`, `BreederBreedStandardCurve`, `BreederDailyLog`, `BreederEggGrading`, `BreederShedFeedDetail`, `BreederEggDispatch` |
| GET | `/api/companies/:companyId/breeder/lookups` | `server/src/routes/breeder.js` | `breederMasterController.getLookupMasters` | `breederMasterService.getBreederLookupMasters` | `Branch`, `Warehouse`, `StockItem`, `ItemCategory`, `UnitOfMeasurement`, `CostCategory`, `Ledger`, `BreederUnitConfig` |
| GET | `/api/companies/:companyId/breeder/unit` | `server/src/routes/breeder.js` | `breederMasterController.getUnitConfig` | `breederMasterService.getOrInitSingletonUnitConfig` | `BreederUnitConfig` |
| PUT | `/api/companies/:companyId/breeder/unit` | `server/src/routes/breeder.js` | `breederMasterController.updateUnitConfig` | `breederMasterService.updateSingletonUnitConfig` | `BreederUnitConfig`, `Branch`, `CostCategory`, `Warehouse`, `Ledger`, `AuditLog` |
| GET | `/api/companies/:companyId/breeder/breeds/next-code` | `server/src/routes/breeder.js` | `breederMasterController.previewBreedCode` | `breederMasterService.getNextBreedCode` | `BreederBreed`, `MasterSequence` |
| POST | `/api/companies/:companyId/breeder/breeds/bulk-import/preview` | `server/src/routes/breeder.js` | `breederMasterController.previewBulkImportBreeds` | `breederBreedImportService.previewBulkImportBreeds` | `BreederBreed` |
| POST | `/api/companies/:companyId/breeder/breeds/bulk-import` | `server/src/routes/breeder.js` | `breederMasterController.bulkImportBreeds` | `breederBreedImportService.executeBulkImportBreeds` | `BreederBreed`, `MasterSequence`, `AuditLog` |
| GET | `/api/companies/:companyId/breeder/breeds` | `server/src/routes/breeder.js` | `breederMasterController.listBreeds` | `breederMasterService.listBreeds` | `BreederBreed` |
| GET | `/api/companies/:companyId/breeder/breeds/:id` | `server/src/routes/breeder.js` | `breederMasterController.getBreed` | `breederMasterService.getBreedById` | `BreederBreed` |
| POST | `/api/companies/:companyId/breeder/breeds` | `server/src/routes/breeder.js` | `breederMasterController.createBreed` | `breederMasterService.createBreed` | `BreederBreed`, `MasterSequence`, `AuditLog` |
| PUT | `/api/companies/:companyId/breeder/breeds/:id` | `server/src/routes/breeder.js` | `breederMasterController.updateBreed` | `breederMasterService.updateBreed` | `BreederBreed`, `AuditLog` |
| DELETE | `/api/companies/:companyId/breeder/breeds/:id` | `server/src/routes/breeder.js` | `breederMasterController.deleteBreed` | `breederMasterService.deleteBreed` | `BreederBreed`, `BreederFlock`, `BreederBreedStandardCurve`, `AuditLog` |
| GET | `/api/companies/:companyId/breeder/breed-standard-curves/next-code` | `server/src/routes/breeder.js` | `breederMasterController.previewBreedStandardCurveCode` | `breederBreedCurveService.getNextCurveCode` | `BreederBreedStandardCurve`, `MasterSequence` |
| GET | `/api/companies/:companyId/breeder/breed-standard-curves` | `server/src/routes/breeder.js` | `breederMasterController.listBreedStandardCurves` | `breederBreedCurveService.listBreedStandardCurves` | `BreederBreedStandardCurve`, `BreederBreed` |
| GET | `/api/companies/:companyId/breeder/breed-standard-curves/:id` | `server/src/routes/breeder.js` | `breederMasterController.getBreedStandardCurve` | `breederBreedCurveService.getBreedStandardCurveById` | `BreederBreedStandardCurve`, `BreederBreed` |
| POST | `/api/companies/:companyId/breeder/breed-standard-curves/bulk` | `server/src/routes/breeder.js` | `breederMasterController.createBreedStandardCurvesBulk` | `breederBreedCurveService.createBreedStandardCurvesBulk` | `BreederBreedStandardCurve`, `BreederBreed`, `MasterSequence`, `AuditLog` |
| POST | `/api/companies/:companyId/breeder/breed-standard-curves` | `server/src/routes/breeder.js` | `breederMasterController.createBreedStandardCurve` | `breederBreedCurveService.createBreedStandardCurve` | `BreederBreedStandardCurve`, `BreederBreed`, `MasterSequence`, `AuditLog` |
| PUT | `/api/companies/:companyId/breeder/breed-standard-curves/:id` | `server/src/routes/breeder.js` | `breederMasterController.updateBreedStandardCurve` | `breederBreedCurveService.updateBreedStandardCurve` | `BreederBreedStandardCurve`, `BreederBreed`, `AuditLog` |
| DELETE | `/api/companies/:companyId/breeder/breed-standard-curves/:id` | `server/src/routes/breeder.js` | `breederMasterController.deleteBreedStandardCurve` | `breederBreedCurveService.deleteBreedStandardCurve` | `BreederBreedStandardCurve`, `BreederDailyLog`, `AuditLog` |
| GET | `/api/companies/:companyId/breeder/sheds/next-code` | `server/src/routes/breeder.js` | `breederMasterController.previewShedCode` | `breederMasterService.getNextShedCode` | `BreederShed`, `MasterSequence` |
| GET | `/api/companies/:companyId/breeder/sheds` | `server/src/routes/breeder.js` | `breederMasterController.listSheds` | `breederMasterService.listSheds` | `BreederShed`, `BreederFlock`, `Branch`, `CostCentre` |
| GET | `/api/companies/:companyId/breeder/sheds/:id` | `server/src/routes/breeder.js` | `breederMasterController.getShed` | `breederMasterService.getShedById` | `BreederShed`, `BreederFlock`, `Branch`, `CostCentre` |
| POST | `/api/companies/:companyId/breeder/sheds` | `server/src/routes/breeder.js` | `breederMasterController.createShed` | `breederMasterService.createShed` | `BreederShed`, `BreederUnitConfig`, `Branch`, `CostCategory`, `CostCentre`, `MasterSequence`, `AuditLog` |
| PUT | `/api/companies/:companyId/breeder/sheds/:id` | `server/src/routes/breeder.js` | `breederMasterController.updateShed` | `breederMasterService.updateShed` | `BreederShed`, `BreederFlock`, `Branch`, `CostCentre`, `AuditLog` |
| PATCH | `/api/companies/:companyId/breeder/sheds/:id/deactivate` | `server/src/routes/breeder.js` | `breederMasterController.deactivateShed` | `breederMasterService.deactivateShed` | `BreederShed`, `BreederFlock`, `AuditLog` |
| DELETE | `/api/companies/:companyId/breeder/sheds/:id` | `server/src/routes/breeder.js` | `breederMasterController.deleteShed` | `breederMasterService.deleteShed` | `BreederShed`, `BreederFlock`, operational collections, `AuditLog` |
| GET | `/api/companies/:companyId/breeder/flocks/next-code` | `server/src/routes/breeder.js` | `breederMasterController.previewFlockCode` | `breederMasterService.getNextFlockCode` | `BreederFlock`, `MasterSequence` |
| GET | `/api/companies/:companyId/breeder/flocks` | `server/src/routes/breeder.js` | `breederMasterController.listFlocks` | `breederMasterService.listFlocks` | `BreederFlock`, `BreederShed`, `BreederBreed`, `OperationalBatch`, `CostCentre` |
| GET | `/api/companies/:companyId/breeder/flocks/:id` | `server/src/routes/breeder.js` | `breederMasterController.getFlock` | `breederMasterService.getFlockById` | `BreederFlock`, `BreederShed`, `BreederBreed`, `OperationalBatch`, `CostCentre` |
| POST | `/api/companies/:companyId/breeder/flocks` | `server/src/routes/breeder.js` | `breederMasterController.createFlock` | `breederMasterService.createFlock` + `operationalBatchService.createOperationalBatch` | `BreederFlock`, `BreederBreed`, `BreederShed`, `BreederUnitConfig`, `CostCategory`, `CostCentre`, `OperationalBatch`, `MasterSequence`, `AuditLog` |
| PUT | `/api/companies/:companyId/breeder/flocks/:id` | `server/src/routes/breeder.js` | `breederMasterController.updateFlock` | `breederMasterService.updateFlock` | `BreederFlock`, `BreederShed`, `OperationalBatch`, `CostCentre`, `AuditLog` |
| PATCH | `/api/companies/:companyId/breeder/flocks/:id/transition-stage` | `server/src/routes/breeder.js` | `breederMasterController.transitionFlockStage` | `breederMasterService.transitionFlockStage` | `BreederFlock`, `AuditLog` |
| PATCH | `/api/companies/:companyId/breeder/flocks/:id/close` | `server/src/routes/breeder.js` | `breederMasterController.closeFlock` | `breederMasterService.closeFlock` | `BreederFlock`, `OperationalBatch`, `AuditLog` |
| DELETE | `/api/companies/:companyId/breeder/flocks/:id` | `server/src/routes/breeder.js` | `breederMasterController.deleteFlock` | `breederMasterService.deleteFlock` | `BreederFlock`, `OperationalBatch`, operational collections, `AuditLog` |
| GET | `/api/companies/:companyId/breeder/daily-logs/flock-options` | `server/src/routes/breederOperations.js` | `breederOperationsController.listDailyLogFlockOptions` | `breederDailyLogService.listFlockOptionsForDailyLog` | `BreederFlock`, `BreederShed` |
| GET | `/api/companies/:companyId/breeder/daily-logs/opening-counts` | `server/src/routes/breederOperations.js` | `breederOperationsController.getDailyLogOpeningCounts` | `breederDailyLogService.getOpeningBirdCounts` | `BreederDailyLog`, `BreederShed`, `BreederFlock` |
| GET | `/api/companies/:companyId/breeder/daily-logs` | `server/src/routes/breederOperations.js` | `breederOperationsController.listDailyLogs` | `breederDailyLogService.listDailyLogs` | `BreederDailyLog`, `BreederFlock`, `BreederShed`, `BreederEggGrading`, `BreederBreedStandardCurve` |
| GET | `/api/companies/:companyId/breeder/daily-logs/:id` | `server/src/routes/breederOperations.js` | `breederOperationsController.getDailyLog` | `breederDailyLogService.getDailyLogById` | `BreederDailyLog`, `BreederFlock`, `BreederShed`, `BreederEggGrading`, `BreederBreedStandardCurve` |
| POST | `/api/companies/:companyId/breeder/daily-logs` | `server/src/routes/breederOperations.js` | `breederOperationsController.createDailyLog` | `breederDailyLogService.createDailyLog` | `BreederDailyLog`, `BreederShed`, `BreederFlock`, `BreederBreedStandardCurve`, `AuditLog` |
| PUT | `/api/companies/:companyId/breeder/daily-logs/:id` | `server/src/routes/breederOperations.js` | `breederOperationsController.updateDailyLog` | `breederDailyLogService.updateDailyLog` | `BreederDailyLog`, `BreederShed`, `BreederFlock`, `BreederBreedStandardCurve`, `AuditLog` |
| PATCH | `/api/companies/:companyId/breeder/daily-logs/:id/submit` | `server/src/routes/breederOperations.js` | `breederOperationsController.submitDailyLog` | `breederDailyLogService.submitDailyLog` | `BreederDailyLog`, `BreederShed`, `BreederFlock`, `AuditLog` |
| PATCH | `/api/companies/:companyId/breeder/daily-logs/:id/approve` | `server/src/routes/breederOperations.js` | `breederOperationsController.approveDailyLog` | `breederDailyLogService.approveDailyLog` | `BreederDailyLog`, `BreederFlock`, `BreederShed`, `BreederBreedStandardCurve`, `AuditLog` |
| DELETE | `/api/companies/:companyId/breeder/daily-logs/:id` | `server/src/routes/breederOperations.js` | `breederOperationsController.deleteDailyLog` | `breederDailyLogService.deleteDailyLog` | `BreederDailyLog`, `BreederEggGrading`, `BreederShedFeedDetail`, `AuditLog` |
| GET | `/api/companies/:companyId/breeder/feed-details/master-options` | `server/src/routes/breederOperations.js` | `breederOperationsController.listFeedMasterOptions` | `breederFeedDetailService.listFeedMasterOptions` + `breederTestMasterService.ensureTestInventoryMastersForCompany` | `StockItem`, `Warehouse`, `ItemCategory`, `UnitOfMeasurement`, `BreederTestInventoryMaster` |
| GET | `/api/companies/:companyId/breeder/feed-details` | `server/src/routes/breederOperations.js` | `breederOperationsController.listFeedDetails` | `breederFeedDetailService.listFeedDetails` | `BreederShedFeedDetail`, `StockItem`, `Warehouse`, `BreederTestInventoryMaster`, `BreederDailyLog`, `BreederShed`, `BreederFlock` |
| GET | `/api/companies/:companyId/breeder/feed-details/:id` | `server/src/routes/breederOperations.js` | `breederOperationsController.getFeedDetail` | `breederFeedDetailService.getFeedDetailById` | `BreederShedFeedDetail`, `StockItem`, `Warehouse`, `BreederTestInventoryMaster` |
| POST | `/api/companies/:companyId/breeder/feed-details/batch` | `server/src/routes/breederOperations.js` | `breederOperationsController.createFeedDetailsBatch` | `breederFeedDetailService.createFeedDetailsBatch` | `BreederShedFeedDetail`, `BreederDailyLog`, `StockItem`, `Warehouse`, `BreederTestInventoryMaster`, `AuditLog` |
| POST | `/api/companies/:companyId/breeder/feed-details` | `server/src/routes/breederOperations.js` | `breederOperationsController.createFeedDetail` | `breederFeedDetailService.createFeedDetail` | `BreederShedFeedDetail`, `BreederDailyLog`, `StockItem`, `Warehouse`, `BreederTestInventoryMaster`, `AuditLog` |
| PUT | `/api/companies/:companyId/breeder/feed-details/:id` | `server/src/routes/breederOperations.js` | `breederOperationsController.updateFeedDetail` | `breederFeedDetailService.updateFeedDetail` | `BreederShedFeedDetail`, `BreederDailyLog`, `StockItem`, `Warehouse`, `BreederTestInventoryMaster`, `AuditLog` |
| PATCH | `/api/companies/:companyId/breeder/feed-details/:id/submit` | `server/src/routes/breederOperations.js` | `breederOperationsController.submitFeedDetail` | `breederFeedDetailService.submitFeedDetail` | `BreederShedFeedDetail`, `BreederDailyLog`, `StockItem`, `Warehouse`, `BreederTestInventoryMaster`, `AuditLog` |
| PATCH | `/api/companies/:companyId/breeder/feed-details/:id/approve` | `server/src/routes/breederOperations.js` | `breederOperationsController.approveFeedDetail` | `breederFeedDetailService.approveFeedDetail` + `breederFeedInventoryInterface.notifyInventoryOnFeedApproval` (no-op) | `BreederShedFeedDetail`, `BreederDailyLog`, `StockItem`, `Warehouse`, `BreederTestInventoryMaster`, `AuditLog` |
| DELETE | `/api/companies/:companyId/breeder/feed-details/:id` | `server/src/routes/breederOperations.js` | `breederOperationsController.deleteFeedDetail` | `breederFeedDetailService.deleteFeedDetail` | `BreederShedFeedDetail`, `AuditLog` |
| GET | `/api/companies/:companyId/breeder/egg-gradings/daily-log-options` | `server/src/routes/breederOperations.js` | `breederOperationsController.listEggGradingDailyLogOptions` | `breederEggGradingService.listDailyLogOptionsForGrading` | `BreederDailyLog`, `BreederEggGrading` |
| GET | `/api/companies/:companyId/breeder/egg-gradings` | `server/src/routes/breederOperations.js` | `breederOperationsController.listEggGradings` | `breederEggGradingService.listEggGradings` | `BreederEggGrading`, `BreederDailyLog`, `BreederShed`, `BreederFlock` |
| GET | `/api/companies/:companyId/breeder/egg-gradings/:id` | `server/src/routes/breederOperations.js` | `breederOperationsController.getEggGrading` | `breederEggGradingService.getEggGradingById` | `BreederEggGrading`, `BreederDailyLog`, `BreederShed`, `BreederFlock` |
| POST | `/api/companies/:companyId/breeder/egg-gradings` | `server/src/routes/breederOperations.js` | `breederOperationsController.createEggGrading` | `breederEggGradingService.createEggGrading` | `BreederEggGrading`, `BreederDailyLog`, `AuditLog` |
| PUT | `/api/companies/:companyId/breeder/egg-gradings/:id` | `server/src/routes/breederOperations.js` | `breederOperationsController.updateEggGrading` | `breederEggGradingService.updateEggGrading` | `BreederEggGrading`, `BreederDailyLog`, `AuditLog` |
| PATCH | `/api/companies/:companyId/breeder/egg-gradings/:id/submit` | `server/src/routes/breederOperations.js` | `breederOperationsController.submitEggGrading` | `breederEggGradingService.submitEggGrading` | `BreederEggGrading`, `BreederDailyLog`, `AuditLog` |
| PATCH | `/api/companies/:companyId/breeder/egg-gradings/:id/approve` | `server/src/routes/breederOperations.js` | `breederOperationsController.approveEggGrading` | `breederEggGradingService.approveEggGrading` + `breederEggInventoryInterface.notifyInventoryOnEggGradingApproval` (no-op) | `BreederEggGrading`, `BreederDailyLog`, `AuditLog` |
| DELETE | `/api/companies/:companyId/breeder/egg-gradings/:id` | `server/src/routes/breederOperations.js` | `breederOperationsController.deleteEggGrading` | `breederEggGradingService.deleteEggGrading` | `BreederEggGrading`, `AuditLog` |
| GET | `/api/companies/:companyId/breeder/vaccinations/flock-options` | `server/src/routes/breederOperations.js` | `breederOperationsController.listVaccinationFlockOptions` | `breederVaccinationService.listFlockOptionsForVaccination` | `BreederFlock`, `BreederShed` |
| GET | `/api/companies/:companyId/breeder/vaccinations/medicine-options` | `server/src/routes/breederOperations.js` | `breederOperationsController.listVaccinationMedicineOptions` | `breederVaccinationService.listMedicineOptionsForVaccination` | `StockItem`, `ItemCategory`, `UnitOfMeasurement`, `BreederTestInventoryMaster` |
| GET | `/api/companies/:companyId/breeder/vaccinations/unit-options` | `server/src/routes/breederOperations.js` | `breederOperationsController.listVaccinationUnitOptions` | `breederVaccinationService.listApprovedUnitsForVaccination` | `UnitOfMeasurement` |
| GET | `/api/companies/:companyId/breeder/vaccinations` | `server/src/routes/breederOperations.js` | `breederOperationsController.listVaccinationLogs` | `breederVaccinationService.listVaccinationLogs` | `BreederVaccinationLog`, `BreederFlock`, `StockItem`, `BreederTestInventoryMaster` |
| GET | `/api/companies/:companyId/breeder/vaccinations/:id` | `server/src/routes/breederOperations.js` | `breederOperationsController.getVaccinationLog` | `breederVaccinationService.getVaccinationLogById` | `BreederVaccinationLog`, `BreederFlock`, `StockItem`, `BreederTestInventoryMaster` |
| POST | `/api/companies/:companyId/breeder/vaccinations` | `server/src/routes/breederOperations.js` | `breederOperationsController.createVaccinationLog` | `breederVaccinationService.createVaccinationLog` | `BreederVaccinationLog`, `BreederFlock`, `StockItem`, `UnitOfMeasurement`, `BreederTestInventoryMaster`, `AuditLog` |
| PUT | `/api/companies/:companyId/breeder/vaccinations/:id` | `server/src/routes/breederOperations.js` | `breederOperationsController.updateVaccinationLog` | `breederVaccinationService.updateVaccinationLog` | `BreederVaccinationLog`, `BreederFlock`, `StockItem`, `UnitOfMeasurement`, `BreederTestInventoryMaster`, `AuditLog` |
| PATCH | `/api/companies/:companyId/breeder/vaccinations/:id/submit` | `server/src/routes/breederOperations.js` | `breederOperationsController.submitVaccinationLog` | `breederVaccinationService.submitVaccinationLog` | `BreederVaccinationLog`, `BreederFlock`, `StockItem`, `BreederTestInventoryMaster`, `AuditLog` |
| PATCH | `/api/companies/:companyId/breeder/vaccinations/:id/approve` | `server/src/routes/breederOperations.js` | `breederOperationsController.approveVaccinationLog` | `breederVaccinationService.approveVaccinationLog` + `breederVaccinationInventoryInterface.notifyInventoryOnVaccinationApproval` (no-op) | `BreederVaccinationLog`, `BreederFlock`, `StockItem`, `BreederTestInventoryMaster`, `AuditLog` |
| DELETE | `/api/companies/:companyId/breeder/vaccinations/:id` | `server/src/routes/breederOperations.js` | `breederOperationsController.deleteVaccinationLog` | `breederVaccinationService.deleteVaccinationLog` | `BreederVaccinationLog`, `AuditLog` |
| GET | `/api/companies/:companyId/breeder/dispatches/master-options` | `server/src/routes/breederOperations.js` | `breederOperationsController.listDispatchMasterOptions` | `breederDispatchService.listDispatchMasterOptions` | `BreederFlock`, `BreederShed`, `Branch` |
| GET | `/api/companies/:companyId/breeder/dispatches` | `server/src/routes/breederOperations.js` | `breederOperationsController.listDispatches` | `breederDispatchService.listDispatches` | `BreederEggDispatch`, `BreederFlock`, `BreederShed`, `Branch` |
| GET | `/api/companies/:companyId/breeder/dispatches/:id` | `server/src/routes/breederOperations.js` | `breederOperationsController.getDispatch` | `breederDispatchService.getDispatchById` | `BreederEggDispatch`, `BreederFlock`, `BreederShed`, `Branch` |
| POST | `/api/companies/:companyId/breeder/dispatches` | `server/src/routes/breederOperations.js` | `breederOperationsController.createDispatch` | `breederDispatchService.createDispatch` | `BreederEggDispatch`, `BreederFlock`, `Branch`, `AuditLog` |
| PUT | `/api/companies/:companyId/breeder/dispatches/:id` | `server/src/routes/breederOperations.js` | `breederOperationsController.updateDispatch` | `breederDispatchService.updateDispatch` | `BreederEggDispatch`, `BreederFlock`, `Branch`, `AuditLog` |
| PATCH | `/api/companies/:companyId/breeder/dispatches/:id/submit` | `server/src/routes/breederOperations.js` | `breederOperationsController.submitDispatch` | `breederDispatchService.submitDispatch` | `BreederEggDispatch`, `BreederFlock`, `Branch`, `AuditLog` |
| PATCH | `/api/companies/:companyId/breeder/dispatches/:id/approve` | `server/src/routes/breederOperations.js` | `breederOperationsController.approveDispatch` | `breederDispatchService.approveDispatch` + `breederDispatchInventoryInterface.notifyInventoryOnDispatchApproval` (no-op) | `BreederEggDispatch`, `BreederFlock`, `Branch`, `AuditLog` |
| DELETE | `/api/companies/:companyId/breeder/dispatches/:id` | `server/src/routes/breederOperations.js` | `breederOperationsController.deleteDispatch` | `breederDispatchService.deleteDispatch` | `BreederEggDispatch`, `AuditLog` |
| GET | `/api/companies/:companyId/breeder/reports/consolidated` | `server/src/routes/breederOperations.js` | `breederOperationsController.getConsolidatedBreederReport` | `breederReportService.getConsolidatedBreederReport` | `Company`, `BreederUnitConfig`, `BreederShed`, `BreederFlock`, `BreederDailyLog`, `BreederShedFeedDetail`, `BreederEggGrading`, `BreederVaccinationLog`, `BreederEggDispatch`, `StockItem`, `Warehouse`, `BreederTestInventoryMaster` |

---

### Table B – Hatchery API Mapping

Base path for all routes: `/api/companies/:companyId/hatchery`  
Route file for all endpoints: `server/src/routes/hatchery.js`

| API Method | Endpoint | Route File | Controller Function | Service | Model(s) |
|---|---|---|---|---|---|
| GET | `/api/companies/:companyId/hatchery/context` | `server/src/routes/hatchery.js` | `hatcheryFoundationController.getHatcheryContext` | Not found (logic in controller + `branchAccess.js`) | `Branch`, `Company` |
| GET | `/api/companies/:companyId/hatchery/dashboard` | `server/src/routes/hatchery.js` | `hatcheryReportController.getDashboard` | `hatcheryReportService.getHatcheryDashboard` | `HatcheryEggInward`, `HatcheryEggGrading`, `HatcheryIncubationBatch`, `HatcherySetterLoading`, `HatcheryEnvironmentLog`, `HatcheryCandlingAudit`, `HatcheryHatcherTransfer`, `HatcheryPullout`, `HatcheryVaccinationPacking`, `HatcheryDocDispatch`, `HatcheryMachine`, `Branch` |
| GET | `/api/companies/:companyId/hatchery/reports` | `server/src/routes/hatchery.js` | `hatcheryReportController.getReports` | `hatcheryReportService.getHatcheryReports` | `HatcheryEggInward`, `HatcheryEggGrading`, `HatcheryFumigation`, `HatcheryIncubationBatch`, `HatcherySetterLoading`, `HatcheryEnvironmentLog`, `HatcheryCandlingAudit`, `HatcheryHatcherTransfer`, `HatcheryPullout`, `HatcheryVaccinationPacking`, `HatcheryDocDispatch`, `HatcheryMachine`, `Branch` |
| POST | `/api/companies/:companyId/hatchery/branch-access-check` | `server/src/routes/hatchery.js` | `hatcheryFoundationController.verifyBranchWriteScope` | Not found (uses `branchAccess.js`) | `Branch` |
| GET | `/api/companies/:companyId/hatchery/lookups` | `server/src/routes/hatchery.js` | `hatcheryMasterController.getLookups` | `hatcheryMasterService.getHatcheryLookups` | `Company`, `Branch`, `Employee`, `BreederBreed`, `CostCategory`, `Warehouse`, `Ledger`, `HatcheryTestInventoryMaster`, `Customer`, `Vendor`, `Fpo`, `VillageMaster`, `Transporter` |
| GET | `/api/companies/:companyId/hatchery/configs` | `server/src/routes/hatchery.js` | `hatcheryMasterController.listConfigs` | `hatcheryMasterService.listHatcheryConfigs` | `HatcheryConfig` |
| GET | `/api/companies/:companyId/hatchery/config` | `server/src/routes/hatchery.js` | `hatcheryMasterController.getConfig` | `hatcheryMasterService.getHatcheryConfig` | `HatcheryConfig`, `Branch`, `CostCategory`, `Warehouse`, `Ledger` |
| PUT | `/api/companies/:companyId/hatchery/config` | `server/src/routes/hatchery.js` | `hatcheryMasterController.upsertConfig` | `hatcheryMasterService.upsertHatcheryConfig` | `HatcheryConfig`, `CostCategory`, `Warehouse`, `Ledger`, `AuditLog` |
| GET | `/api/companies/:companyId/hatchery/machines/next-code` | `server/src/routes/hatchery.js` | `hatcheryMasterController.previewMachineCode` | `hatcheryMasterService.previewMachineCode` | `HatcheryMachine`, `MasterSequence` |
| GET | `/api/companies/:companyId/hatchery/machines` | `server/src/routes/hatchery.js` | `hatcheryMasterController.listMachines` | `hatcheryMasterService.listMachines` | `HatcheryMachine`, `Branch`, `CostCentre` |
| GET | `/api/companies/:companyId/hatchery/machines/:id` | `server/src/routes/hatchery.js` | `hatcheryMasterController.getMachine` | `hatcheryMasterService.getMachineById` | `HatcheryMachine`, `Branch`, `CostCentre` |
| POST | `/api/companies/:companyId/hatchery/machines` | `server/src/routes/hatchery.js` | `hatcheryMasterController.createMachine` | `hatcheryMasterService.createMachine` | `HatcheryMachine`, `HatcheryConfig`, `CostCategory`, `CostCentre`, `MasterSequence`, `AuditLog` |
| PUT | `/api/companies/:companyId/hatchery/machines/:id` | `server/src/routes/hatchery.js` | `hatcheryMasterController.updateMachine` | `hatcheryMasterService.updateMachine` | `HatcheryMachine`, `AuditLog` |
| PATCH | `/api/companies/:companyId/hatchery/machines/:id/status` | `server/src/routes/hatchery.js` | `hatcheryMasterController.updateMachineStatus` | `hatcheryMasterService.updateMachineStatus` | `HatcheryMachine`, `AuditLog` |
| DELETE | `/api/companies/:companyId/hatchery/machines/:id` | `server/src/routes/hatchery.js` | `hatcheryMasterController.deleteMachine` | `hatcheryMasterService.deleteMachine` | `HatcheryMachine`, `AuditLog` |
| GET | `/api/companies/:companyId/hatchery/incubation-settings/next-code` | `server/src/routes/hatchery.js` | `hatcheryMasterController.previewIncubationSettingCode` | `hatcheryMasterService.previewIncubationSettingCode` | `HatcheryIncubationSetting`, `MasterSequence` |
| GET | `/api/companies/:companyId/hatchery/incubation-settings` | `server/src/routes/hatchery.js` | `hatcheryMasterController.listIncubationSettings` | `hatcheryMasterService.listIncubationSettings` | `HatcheryIncubationSetting`, `BreederBreed` |
| GET | `/api/companies/:companyId/hatchery/incubation-settings/:id` | `server/src/routes/hatchery.js` | `hatcheryMasterController.getIncubationSetting` | `hatcheryMasterService.getIncubationSettingById` | `HatcheryIncubationSetting`, `BreederBreed` |
| POST | `/api/companies/:companyId/hatchery/incubation-settings` | `server/src/routes/hatchery.js` | `hatcheryMasterController.createIncubationSetting` | `hatcheryMasterService.createIncubationSetting` | `HatcheryIncubationSetting`, `BreederBreed`, `MasterSequence`, `AuditLog` |
| PUT | `/api/companies/:companyId/hatchery/incubation-settings/:id` | `server/src/routes/hatchery.js` | `hatcheryMasterController.updateIncubationSetting` | `hatcheryMasterService.updateIncubationSetting` | `HatcheryIncubationSetting`, `BreederBreed`, `AuditLog` |
| PATCH | `/api/companies/:companyId/hatchery/incubation-settings/:id/status` | `server/src/routes/hatchery.js` | `hatcheryMasterController.updateIncubationSettingStatus` | `hatcheryMasterService.updateIncubationSettingStatus` | `HatcheryIncubationSetting`, `AuditLog` |
| DELETE | `/api/companies/:companyId/hatchery/incubation-settings/:id` | `server/src/routes/hatchery.js` | `hatcheryMasterController.deleteIncubationSetting` | `hatcheryMasterService.deleteIncubationSetting` | `HatcheryIncubationSetting`, `AuditLog` |
| GET | `/api/companies/:companyId/hatchery/test-inventory-masters/next-code` | `server/src/routes/hatchery.js` | `hatcheryMasterController.previewTestInventoryCode` | `hatcheryMasterService.previewTestInventoryCode` | `HatcheryTestInventoryMaster`, `MasterSequence` |
| GET | `/api/companies/:companyId/hatchery/test-inventory-masters` | `server/src/routes/hatchery.js` | `hatcheryMasterController.listTestInventoryMasters` | `hatcheryMasterService.listTestInventoryMasters` | `HatcheryTestInventoryMaster` |
| GET | `/api/companies/:companyId/hatchery/test-inventory-masters/:id` | `server/src/routes/hatchery.js` | `hatcheryMasterController.getTestInventoryMaster` | `hatcheryMasterService.getTestInventoryMasterById` | `HatcheryTestInventoryMaster` |
| POST | `/api/companies/:companyId/hatchery/test-inventory-masters` | `server/src/routes/hatchery.js` | `hatcheryMasterController.createTestInventoryMaster` | `hatcheryMasterService.createTestInventoryMaster` | `HatcheryTestInventoryMaster`, `MasterSequence`, `AuditLog` |
| PUT | `/api/companies/:companyId/hatchery/test-inventory-masters/:id` | `server/src/routes/hatchery.js` | `hatcheryMasterController.updateTestInventoryMaster` | `hatcheryMasterService.updateTestInventoryMaster` | `HatcheryTestInventoryMaster`, `AuditLog` |
| PATCH | `/api/companies/:companyId/hatchery/test-inventory-masters/:id/status` | `server/src/routes/hatchery.js` | `hatcheryMasterController.updateTestInventoryMasterStatus` | `hatcheryMasterService.updateTestInventoryMasterStatus` | `HatcheryTestInventoryMaster`, `AuditLog` |
| DELETE | `/api/companies/:companyId/hatchery/test-inventory-masters/:id` | `server/src/routes/hatchery.js` | `hatcheryMasterController.deleteTestInventoryMaster` | `hatcheryMasterService.deleteTestInventoryMaster` | `HatcheryTestInventoryMaster`, `AuditLog` |
| GET | `/api/companies/:companyId/hatchery/egg-inwards/next-code` | `server/src/routes/hatchery.js` | `hatcheryEggInwardController.previewInwardNumber` | `hatcheryEggInwardService.previewInwardNumber` | `HatcheryEggInward`, `MasterSequence` |
| GET | `/api/companies/:companyId/hatchery/egg-inwards/master-options` | `server/src/routes/hatchery.js` | `hatcheryEggInwardController.getMasterOptions` | `hatcheryEggInwardService.getInwardMasterOptions` | `Branch`, `HatcheryConfig`, `Vendor`, `Transporter`, `Employee`, `BreederBreed` |
| GET | `/api/companies/:companyId/hatchery/egg-inwards/eligible-dispatches` | `server/src/routes/hatchery.js` | `hatcheryEggInwardController.listEligibleDispatches` | `hatcheryEggInwardService.listEligibleDispatches` | `BreederEggDispatch`, `HatcheryEggInward`, `BreederFlock`, `BreederShed`, `Branch` |
| GET | `/api/companies/:companyId/hatchery/egg-inwards` | `server/src/routes/hatchery.js` | `hatcheryEggInwardController.listEggInwards` | `hatcheryEggInwardService.listEggInwards` | `HatcheryEggInward` |
| GET | `/api/companies/:companyId/hatchery/egg-inwards/:id` | `server/src/routes/hatchery.js` | `hatcheryEggInwardController.getEggInward` | `hatcheryEggInwardService.getEggInwardById` | `HatcheryEggInward` |
| POST | `/api/companies/:companyId/hatchery/egg-inwards` | `server/src/routes/hatchery.js` | `hatcheryEggInwardController.createEggInward` | `hatcheryEggInwardService.createEggInward` | `HatcheryEggInward`, `BreederEggDispatch`, `Vendor`, `Transporter`, `Employee`, `BreederBreed`, `MasterSequence`, `AuditLog` |
| PUT | `/api/companies/:companyId/hatchery/egg-inwards/:id` | `server/src/routes/hatchery.js` | `hatcheryEggInwardController.updateEggInward` | `hatcheryEggInwardService.updateEggInward` | `HatcheryEggInward`, `BreederEggDispatch`, `AuditLog` |
| PATCH | `/api/companies/:companyId/hatchery/egg-inwards/:id/submit` | `server/src/routes/hatchery.js` | `hatcheryEggInwardController.submitEggInward` | `hatcheryEggInwardService.submitEggInward` | `HatcheryEggInward`, `AuditLog` |
| PATCH | `/api/companies/:companyId/hatchery/egg-inwards/:id/approve` | `server/src/routes/hatchery.js` | `hatcheryEggInwardController.approveEggInward` | `hatcheryEggInwardService.approveEggInward` | `HatcheryEggInward`, `BreederEggDispatch`, `AuditLog` |
| PATCH | `/api/companies/:companyId/hatchery/egg-inwards/:id/reject` | `server/src/routes/hatchery.js` | `hatcheryEggInwardController.rejectEggInward` | `hatcheryEggInwardService.rejectEggInward` | `HatcheryEggInward`, `AuditLog` |
| DELETE | `/api/companies/:companyId/hatchery/egg-inwards/:id` | `server/src/routes/hatchery.js` | `hatcheryEggInwardController.deleteEggInward` | `hatcheryEggInwardService.deleteEggInward` | `HatcheryEggInward`, `AuditLog` |
| GET | `/api/companies/:companyId/hatchery/egg-gradings/next-code` | `server/src/routes/hatchery.js` | `hatcheryGradingFumigationController.previewGradingNumber` | `hatcheryGradingFumigationService.previewGradingNumber` | `HatcheryEggGrading`, `MasterSequence` |
| GET | `/api/companies/:companyId/hatchery/egg-gradings/eligible-inwards` | `server/src/routes/hatchery.js` | `hatcheryGradingFumigationController.listEligibleInwards` | `hatcheryGradingFumigationService.listEligibleInwardsForGrading` | `HatcheryEggInward`, `HatcheryEggGrading` |
| GET | `/api/companies/:companyId/hatchery/egg-gradings` | `server/src/routes/hatchery.js` | `hatcheryGradingFumigationController.listEggGradings` | `hatcheryGradingFumigationService.listEggGradings` | `HatcheryEggGrading`, `HatcheryEggInward`, `Employee` |
| GET | `/api/companies/:companyId/hatchery/egg-gradings/:id` | `server/src/routes/hatchery.js` | `hatcheryGradingFumigationController.getEggGrading` | `hatcheryGradingFumigationService.getEggGradingById` | `HatcheryEggGrading`, `HatcheryEggInward`, `Employee` |
| POST | `/api/companies/:companyId/hatchery/egg-gradings` | `server/src/routes/hatchery.js` | `hatcheryGradingFumigationController.createEggGrading` | `hatcheryGradingFumigationService.createEggGrading` | `HatcheryEggGrading`, `HatcheryEggInward`, `Employee`, `MasterSequence`, `AuditLog` |
| PUT | `/api/companies/:companyId/hatchery/egg-gradings/:id` | `server/src/routes/hatchery.js` | `hatcheryGradingFumigationController.updateEggGrading` | `hatcheryGradingFumigationService.updateEggGrading` | `HatcheryEggGrading`, `HatcheryEggInward`, `AuditLog` |
| PATCH | `/api/companies/:companyId/hatchery/egg-gradings/:id/approve` | `server/src/routes/hatchery.js` | `hatcheryGradingFumigationController.approveEggGrading` | `hatcheryGradingFumigationService.approveEggGrading` | `HatcheryEggGrading`, `HatcheryEggInward`, `AuditLog` |
| DELETE | `/api/companies/:companyId/hatchery/egg-gradings/:id` | `server/src/routes/hatchery.js` | `hatcheryGradingFumigationController.deleteEggGrading` | `hatcheryGradingFumigationService.deleteEggGrading` | `HatcheryEggGrading`, `HatcheryIncubationBatch`, `AuditLog` |
| GET | `/api/companies/:companyId/hatchery/fumigations/next-code` | `server/src/routes/hatchery.js` | `hatcheryGradingFumigationController.previewFumigationNumber` | `hatcheryGradingFumigationService.previewFumigationNumber` | `HatcheryFumigation`, `MasterSequence` |
| GET | `/api/companies/:companyId/hatchery/fumigations` | `server/src/routes/hatchery.js` | `hatcheryGradingFumigationController.listFumigations` | `hatcheryGradingFumigationService.listFumigations` | `HatcheryFumigation`, `HatcheryTestInventoryMaster` |
| GET | `/api/companies/:companyId/hatchery/fumigations/:id` | `server/src/routes/hatchery.js` | `hatcheryGradingFumigationController.getFumigation` | `hatcheryGradingFumigationService.getFumigationById` | `HatcheryFumigation`, `HatcheryTestInventoryMaster` |
| POST | `/api/companies/:companyId/hatchery/fumigations` | `server/src/routes/hatchery.js` | `hatcheryGradingFumigationController.createFumigation` | `hatcheryGradingFumigationService.createFumigation` | `HatcheryFumigation`, `HatcheryEggGrading`, `HatcheryEggInward`, `HatcheryTestInventoryMaster`, `Employee`, `MasterSequence`, `AuditLog` |
| DELETE | `/api/companies/:companyId/hatchery/fumigations/:id` | `server/src/routes/hatchery.js` | `hatcheryGradingFumigationController.deleteFumigation` | `hatcheryGradingFumigationService.deleteFumigation` | `HatcheryFumigation`, `AuditLog` |
| GET | `/api/companies/:companyId/hatchery/batches/next-code` | `server/src/routes/hatchery.js` | `hatcheryIncubationController.previewBatchNumber` | `hatcheryIncubationService.previewBatchNumber` | `HatcheryIncubationBatch`, `MasterSequence` |
| GET | `/api/companies/:companyId/hatchery/batches/eligible-gradings` | `server/src/routes/hatchery.js` | `hatcheryIncubationController.listEligibleGradings` | `hatcheryIncubationService.listEligibleGradingsForBatch` | `HatcheryEggGrading`, `HatcheryIncubationBatch` |
| GET | `/api/companies/:companyId/hatchery/batches/machine-capacity` | `server/src/routes/hatchery.js` | `hatcheryIncubationController.getMachineCapacityOverview` | `hatcheryIncubationService.getMachineCapacityOverview` | `HatcheryMachine`, `HatcheryIncubationBatch` |
| GET | `/api/companies/:companyId/hatchery/batches` | `server/src/routes/hatchery.js` | `hatcheryIncubationController.listBatches` | `hatcheryIncubationService.listIncubationBatches` | `HatcheryIncubationBatch`, `OperationalBatch`, `CostCentre` |
| GET | `/api/companies/:companyId/hatchery/batches/:id` | `server/src/routes/hatchery.js` | `hatcheryIncubationController.getBatchDetail` | `hatcheryIncubationService.getIncubationBatchDetail` | `HatcheryIncubationBatch` + linked phase models |
| POST | `/api/companies/:companyId/hatchery/batches` | `server/src/routes/hatchery.js` | `hatcheryIncubationController.createBatch` | `hatcheryIncubationService.createIncubationBatch` + `operationalBatchService.createOperationalBatch` | `HatcheryIncubationBatch`, `HatcheryEggGrading`, `HatcheryMachine`, `HatcheryIncubationSetting`, `HatcheryConfig`, `CostCategory`, `CostCentre`, `OperationalBatch`, `MasterSequence`, `AuditLog` |
| PATCH | `/api/companies/:companyId/hatchery/batches/:id/lifecycle` | `server/src/routes/hatchery.js` | `hatcheryIncubationController.transitionLifecycle` | `hatcheryIncubationService.transitionBatchLifecycle` | `HatcheryIncubationBatch`, `AuditLog` |
| DELETE | `/api/companies/:companyId/hatchery/batches/:id` | `server/src/routes/hatchery.js` | `hatcheryIncubationController.deleteBatch` | `hatcheryIncubationService.deleteIncubationBatch` | `HatcheryIncubationBatch`, `OperationalBatch`, `CostCentre`, `AuditLog` |
| GET | `/api/companies/:companyId/hatchery/setter-loadings` | `server/src/routes/hatchery.js` | `hatcheryIncubationController.listSetterLoadings` | `hatcheryIncubationService.listSetterLoadings` | `HatcherySetterLoading`, `HatcheryIncubationBatch`, `HatcheryMachine` |
| POST | `/api/companies/:companyId/hatchery/setter-loadings` | `server/src/routes/hatchery.js` | `hatcheryIncubationController.createSetterLoading` | `hatcheryIncubationService.createSetterLoading` | `HatcherySetterLoading`, `HatcheryIncubationBatch`, `HatcheryMachine`, `Employee`, `AuditLog` |
| GET | `/api/companies/:companyId/hatchery/environment-logs` | `server/src/routes/hatchery.js` | `hatcheryIncubationController.listEnvironmentLogs` | `hatcheryIncubationService.listEnvironmentLogs` | `HatcheryEnvironmentLog`, `HatcheryIncubationBatch`, `HatcheryMachine` |
| POST | `/api/companies/:companyId/hatchery/environment-logs` | `server/src/routes/hatchery.js` | `hatcheryIncubationController.createEnvironmentLog` | `hatcheryIncubationService.createEnvironmentLog` | `HatcheryEnvironmentLog`, `HatcheryIncubationBatch`, `HatcheryMachine`, `HatcheryIncubationSetting`, `Employee`, `AuditLog` |
| GET | `/api/companies/:companyId/hatchery/candling-audits` | `server/src/routes/hatchery.js` | `hatcheryIncubationController.listCandlingAudits` | `hatcheryIncubationService.listCandlingAudits` | `HatcheryCandlingAudit`, `HatcheryIncubationBatch` |
| POST | `/api/companies/:companyId/hatchery/candling-audits` | `server/src/routes/hatchery.js` | `hatcheryIncubationController.createCandlingAudit` | `hatcheryIncubationService.createCandlingAudit` | `HatcheryCandlingAudit`, `HatcheryIncubationBatch`, `Employee`, `AuditLog` |
| GET | `/api/companies/:companyId/hatchery/hatcher-transfers` | `server/src/routes/hatchery.js` | `hatcheryIncubationController.listHatcherTransfers` | `hatcheryIncubationService.listHatcherTransfers` | `HatcheryHatcherTransfer`, `HatcheryIncubationBatch`, `HatcheryMachine` |
| POST | `/api/companies/:companyId/hatchery/hatcher-transfers` | `server/src/routes/hatchery.js` | `hatcheryIncubationController.createHatcherTransfer` | `hatcheryIncubationService.createHatcherTransfer` | `HatcheryHatcherTransfer`, `HatcheryIncubationBatch`, `HatcheryMachine`, `Employee`, `AuditLog` |
| GET | `/api/companies/:companyId/hatchery/pullouts` | `server/src/routes/hatchery.js` | `hatcheryIncubationController.listPullouts` | `hatcheryIncubationService.listPullouts` | `HatcheryPullout`, `HatcheryIncubationBatch`, `HatcheryMachine` |
| POST | `/api/companies/:companyId/hatchery/pullouts` | `server/src/routes/hatchery.js` | `hatcheryIncubationController.createPullout` | `hatcheryIncubationService.createPullout` | `HatcheryPullout`, `HatcheryIncubationBatch`, `HatcheryMachine`, `Employee`, `AuditLog` |
| PATCH | `/api/companies/:companyId/hatchery/pullouts/:id` | `server/src/routes/hatchery.js` | `hatcheryIncubationController.updatePullout` | `hatcheryIncubationService.updatePullout` | `HatcheryPullout`, `HatcheryIncubationBatch`, `AuditLog` |
| GET | `/api/companies/:companyId/hatchery/vaccination-packings` | `server/src/routes/hatchery.js` | `hatcheryIncubationController.listVaccinationPackings` | `hatcheryIncubationService.listVaccinationPackings` | `HatcheryVaccinationPacking`, `HatcheryIncubationBatch`, `HatcheryPullout`, `HatcheryTestInventoryMaster` |
| POST | `/api/companies/:companyId/hatchery/vaccination-packings` | `server/src/routes/hatchery.js` | `hatcheryIncubationController.createVaccinationPacking` | `hatcheryIncubationService.createVaccinationPacking` | `HatcheryVaccinationPacking`, `HatcheryIncubationBatch`, `HatcheryPullout`, `HatcheryTestInventoryMaster`, `Employee`, `AuditLog` |
| PATCH | `/api/companies/:companyId/hatchery/vaccination-packings/:id` | `server/src/routes/hatchery.js` | `hatcheryIncubationController.updateVaccinationPacking` | `hatcheryIncubationService.updateVaccinationPacking` | `HatcheryVaccinationPacking`, `HatcheryIncubationBatch`, `HatcheryPullout`, `HatcheryTestInventoryMaster`, `AuditLog` |
| GET | `/api/companies/:companyId/hatchery/doc-dispatches/next-code` | `server/src/routes/hatchery.js` | `hatcheryIncubationController.previewDocDispatchNumber` | `hatcheryIncubationService.previewDocDispatchNumber` | `HatcheryDocDispatch`, `MasterSequence` |
| GET | `/api/companies/:companyId/hatchery/doc-dispatches` | `server/src/routes/hatchery.js` | `hatcheryIncubationController.listDocDispatches` | `hatcheryIncubationService.listDocDispatches` | `HatcheryDocDispatch`, `HatcheryIncubationBatch`, `HatcheryVaccinationPacking`, `Customer`, `Vendor`, `Fpo`, `VillageMaster`, `Transporter` |
| POST | `/api/companies/:companyId/hatchery/doc-dispatches` | `server/src/routes/hatchery.js` | `hatcheryIncubationController.createDocDispatch` | `hatcheryIncubationService.createDocDispatch` | `HatcheryDocDispatch`, `HatcheryIncubationBatch`, `HatcheryVaccinationPacking`, `Customer`, `Vendor`, `Fpo`, `VillageMaster`, `Transporter`, `Employee`, `AuditLog` |
| PATCH | `/api/companies/:companyId/hatchery/doc-dispatches/:id` | `server/src/routes/hatchery.js` | `hatcheryIncubationController.updateDocDispatch` | `hatcheryIncubationService.updateDocDispatch` | `HatcheryDocDispatch`, `AuditLog` |

---

### Table C – Inventory Existing Components

| Component | File Path | Model | Controller | Service | Current Status |
|---|---|---|---|---|---|
| Item Master | `server/src/models/StockItem.js` | `StockItem` (`stockitems`) | `server/src/controllers/inventoryController.js` | `server/src/services/inventoryService.js`, `server/src/services/stockBalanceService.js` | Working org-level CRUD + FIFO/Weighted Avg/Standard Cost valuation; lacks lot/batch/expiry (FEFO), item type classification, and multi-UOM conversion. |
| Item Category | `server/src/models/ItemCategory.js` | `ItemCategory` (`itemcategories`) | `server/src/controllers/inventoryController.js` | `server/src/services/inventoryService.js` | Working org-level CRUD with `ICAT-xxx` auto-codes; `updateItemCategory` does not update `parent`, no circular parent check. |
| Unit of Measurement | `server/src/models/UnitOfMeasurement.js` | `UnitOfMeasurement` (`unitofmeasurements`) | `server/src/controllers/inventoryController.js` | `server/src/services/inventoryService.js` | Working org-level CRUD with `UOM-xxx` auto-codes; no compound/alternate UOM conversion support. |
| Warehouse / Godown | `server/src/models/Warehouse.js` | `Warehouse` (`warehouses`) | `server/src/controllers/inventoryController.js` | `server/src/services/inventoryService.js` | Working unit-scoped CRUD (`{UNITPREFIX}-WH-xxx`); lacks warehouse type/cold-room/bin attributes and write-route `requireBranchAccess` enforcement. |
| Stock Movement | `server/src/models/StockMovement.js` | `StockMovement` (`stockmovements`) | Not found (no direct endpoints) | `server/src/services/stockBalanceService.js`, `server/src/services/inventoryService.js`, `server/src/services/inventoryVoucherService.js` | Working internal movement ledger (`in`/`out`) used for negative-stock checks and valuation; no direct register/ledger API, no lot/expiry/batch/cost-centre fields. |
| Inventory Voucher | `server/src/models/InventoryVoucher.js` | `InventoryVoucher` (`inventoryvouchers`) | `server/src/controllers/inventoryVoucherController.js` | `server/src/services/inventoryVoucherService.js` | Working create/list/get/post/cancel for 6 voucher types; `Stock Adjustment` only supports `'in'`, no draft edit/delete, no auto accounting JV, no batch/cost-centre/lot fields. |
| Stock Balance & Valuation Engine | `server/src/services/stockBalanceService.js` | Uses `StockItem`, `StockMovement`, `Warehouse` | Not found (helper service) | `server/src/services/stockBalanceService.js` | Working negative-stock validation, atomic-like movement insert/rollback, and FIFO/Weighted Avg/Standard Cost valuation; uses in-process `withCompanyBooksLock`. |
| Accounting-Inventory Voucher Link | `server/src/models/VoucherLink.js` | `VoucherLink` (`voucherlinks`) | `server/src/controllers/voucherLinkController.js` | `server/src/services/voucherLinkService.js` | Working manual pairing/unlinking & reconciliation register between `Voucher` and `InventoryVoucher`. |
| Accounting Voucher Integrated Stock Flow | `server/src/models/Voucher.js` (`inventoryItems`) | `Voucher` (`vouchers`) | `server/src/controllers/voucherController.js`, `inventoryController.js` (`calculateAccountingEntries`) | `server/src/services/voucherService.js`, `server/src/services/inventoryService.js` | Working stock movements on Purchase/Sales/Credit Note/Debit Note posting/cancellation/deletion. |
| Operational Batch | `server/src/models/OperationalBatch.js` | `OperationalBatch` (`operationalbatches`) | `server/src/controllers/operationalBatchController.js` | `server/src/services/operationalBatchService.js` | Working CRUD + 1:1 auto-linked from `BreederFlock` and `HatcheryIncubationBatch`; not linked to `StockMovement` or `InventoryVoucher`. |
| Cost Centre & Cost Category | `server/src/models/CostCentre.js`, `CostCategory.js` | `CostCentre`, `CostCategory` | `server/src/controllers/costCentreController.js`, `costCategoryController.js` | Not found (logic in controllers) | Working CRUD, hierarchy checks, voucher allocations; not wired into `InventoryVoucher` or `StockMovement`. |
| Breeder Temp Inventory Masters | `server/src/models/BreederTestInventoryMaster.js` | `breeder_test_inventory_masters` | Not found (auto-seeded internally) | `server/src/services/breederTestMasterService.js` | Temporary isolated feed/godown/medicine dropdown seeds gated by `BREEDER_ALLOW_TEST_MASTERS=true`. |
| Hatchery Temp Inventory Masters | `server/src/models/HatcheryTestInventoryMaster.js` | `hatchery_test_inventory_masters` | `server/src/controllers/hatcheryMasterController.js` | `server/src/services/hatcheryMasterService.js` | Working CRUD for temporary vaccine/fumigant/packing-box/godown masters; zero stock tracking. |
| Generic Location Master | `server/src/models/Location.js` | `Location` (`locations`) | `server/src/controllers/locationController.js` | `server/src/services/locationService.js` | Active address/site master including `locationType: 'Warehouse'`; overlaps conceptually with `Warehouse`, not used by stock movements. |

---

### Table D – Integration Status

| Module | Operation | Current API/Function | Inventory Connected? | Missing Work |
|---|---|---|---|---|
| Breeder | Unit Config Warehouse & Ledger Mapping | `PUT /breeder/unit` (`updateSingletonUnitConfig`) | Partial (Master ref only) | Validates and saves `Warehouse` & `Ledger` ObjectIds, but operational services never read them for stock/JV posting. |
| Breeder | Shed & Flock Creation (`CostCentre` + `OperationalBatch`) | `POST /breeder/sheds`, `POST /breeder/flocks` (`createShed`, `createFlock`) | Partial (Costing/Batch only) | Links 1:1 to `OperationalBatch` & `CostCentre`, but `OperationalBatch` is not linked to `StockMovement`/`InventoryVoucher`. |
| Breeder | Daily Shed Performance (Mortality / Culled Bird Sales) | `PATCH /breeder/daily-logs/:id/approve` (`approveDailyLog`) | No | Updates `BreederFlock` live bird counts only; `culledSaleVoucher` is forced to `null`; no biological WIP/mortality write-off JV or livestock inventory movement. |
| Breeder | Shed Daily Feed Detail Lookup & Approval | `GET /feed-details/master-options`, `PATCH /feed-details/:id/approve` (`approveFeedDetail`) | Partial (Dropdown read only; Approval = No-Op) | Reads `StockItem` & `Warehouse` (plus `BreederTestInventoryMaster`), but `notifyInventoryOnFeedApproval` is a no-op; must issue Stock Issue `InventoryVoucher`/`StockMovement` from `finishedFeed` godown and debit feed expense/WIP. |
| Breeder | Daily Egg Grading Approval | `PATCH /egg-gradings/:id/approve` (`approveEggGrading`) | No (No-Op hook) | `notifyInventoryOnEggGradingApproval` is a no-op; must map egg grades to `StockItem`s, receive into `eggStorage` warehouse (`StockMovement` `'in'`), and post production valuation. |
| Breeder | Vaccination / Medicine Log Approval | `GET /vaccinations/medicine-options`, `PATCH /vaccinations/:id/approve` (`approveVaccinationLog`) | Partial (Dropdown read only; Approval = No-Op) | Reads `StockItem` & `UnitOfMeasurement` (plus test masters), but `stockBatchLotId` is plain text and `notifyInventoryOnVaccinationApproval` is a no-op; needs FEFO lot stock table, lot deduction, and `StockMovement` `'out'`. |
| Breeder | Hatching Egg Dispatch Approval | `PATCH /dispatches/:id/approve` (`approveDispatch`) | No (No-Op hook) | `notifyInventoryOnDispatchApproval` is a no-op; `transferStock()` does not exist; must perform inter-branch Stock Transfer (`StockMovement` `'out'`/`'in'` or in-transit) and breakage adjustment. |
| Hatchery | Branch Config Warehouse & Ledger Mapping | `PUT /hatchery/config` (`upsertHatcheryConfig`) | Partial (Master ref only) | Validates and stores `Warehouse` (`eggColdRoom`, `vaccineStore`, `packingStore`, `docHoldingRoom`) & `Ledger` refs; unused by transactions. |
| Hatchery | Incubation Batch Creation (`CostCentre` + `OperationalBatch`) | `POST /hatchery/batches` (`createIncubationBatch`) | Partial (Costing/Batch only) | Creates 1:1 `CostCentre` and `OperationalBatch` (`'Hatchery Batch'`), but no stock WIP transfer or movement occurs. |
| Hatchery | Hatching Egg Inward Approval | `PATCH /hatchery/egg-inwards/:id/approve` (`approveEggInward`) | No | Reads `BreederEggDispatch` / `Vendor` only; `inventorySyncStatus` stays `'pending_integration'`; must receive accepted eggs into `eggColdRoom` warehouse and reconcile transit breakage. |
| Hatchery | Egg Fumigation Log | `POST /hatchery/fumigations` (`createFumigation`) | No (Uses Temp Master) | Strictly requires `HatcheryTestInventoryMaster` (`fumigant_item`), sets `inventorySyncStatus: 'not_applicable'`; must switch to `StockItem` + `Warehouse` + stock issue. |
| Hatchery | Chick Pullout | `POST /hatchery/pullouts` (`createPullout`) | No | Records Grade-A/weak/deformed/unhatched counts on `HatcheryPullout` only; no DOC stock receipt or hatch waste accounting. |
| Hatchery | Vaccination & Packing | `POST /hatchery/vaccination-packings` (`createVaccinationPacking`) | No (Uses Temp Master) | Strictly requires `HatcheryTestInventoryMaster` (`vaccine_item`, `packing_box_item`); must deduct real `StockItem`s (vaccine with FEFO lot, packing boxes) and move packed DOCs into `docHoldingRoom`. |
| Hatchery | DOC Dispatch | `POST /hatchery/doc-dispatches` (`createDocDispatch`) | No | Decrements `HatcheryIncubationBatch` packed balance only; `inventorySyncStatus`, `gstInvoiceStatus`, `ewayBillStatus`, `accountingSyncStatus` remain `'pending_integration'`. |
| Accounting | Receivable Invoices & Vendor Bills | `POST /receivable-invoices`, `POST /vendor-bills` | No | Line items are free-text descriptions without `StockItem`, `Warehouse`, or `StockMovement` integration. |
| Accounting | Purchase/Sales/Credit/Debit Vouchers with `inventoryItems` | `POST /vouchers`, `POST /vouchers/:id/post` (`voucherService`) | Yes | Working `validateStockAvailability` + `postInventoryMovements` + `revertInventoryMovements`. |
| Inventory | Standalone Inventory Vouchers | `POST /inventory-vouchers`, `POST /:id/post`, `POST /:id/cancel` | Yes | Working `StockMovement` + `StockItem.currentStock` updates (with `Stock Adjustment` limited to `'in'`). |

---

## 7. Overlapping / Duplicate Models & Architectural Notes

1. **`Warehouse` vs `Location` vs Temp Godowns:**
   - `Warehouse` (`server/src/models/Warehouse.js`) is the active inventory warehouse used by `StockMovement`, `InventoryVoucher`, `Voucher`, `BreederUnitConfig`, and `HatcheryConfig`.
   - `Location` (`server/src/models/Location.js`) includes `locationType: 'Warehouse'` and duplicates site/godown metadata without stock links.
   - `BreederTestInventoryMaster` (`optionType: 'godown'`) and `HatcheryTestInventoryMaster` (`optionType: 'godown'`) create temporary godowns outside `Warehouse`.
   - **Recommendation:** Standardize all stock-holding locations on `Warehouse`, deprecate/retire temp godowns during Inventory cutover, and keep `Location` strictly for non-stock administrative sites if still needed.
2. **`StockItem` vs `BreederTestInventoryMaster` vs `HatcheryTestInventoryMaster`:**
   - Both Breeder and Hatchery created isolated temporary item collections (`feed_item`, `medicine_item`, `vaccine_item`, `fumigant_item`, `packing_box_item`) instead of `StockItem`.
   - Note that `HatcheryTestInventoryMaster` already defines `futureStockItemRef` and `futureWarehouseRef` fields intended for migration/mapping back to `StockItem` and `Warehouse`.
3. **`OperationalBatch` Reuse (Good Existing Pattern):**
   - `BreederFlock` and `HatcheryIncubationBatch` both create and link 1:1 to `OperationalBatch` (`server/src/models/OperationalBatch.js`) and `CostCentre` (`server/src/models/CostCentre.js`). The new Inventory Module should add `operationalBatch` and `costCentre` references to `StockMovement` / `InventoryVoucher` rather than creating a new batch model.
4. **Dual Stock Movement Paths (`Voucher.inventoryItems` vs `InventoryVoucher` + `VoucherLink`):**
   - Currently both `Voucher` (accounting) and `InventoryVoucher` (inventory) write directly to `StockMovement` and `StockItem.currentStock`, with `VoucherLink` manually tying them together. Any new Inventory architecture should unify movement creation and lot/batch tracking inside a single inventory posting engine.
5. **Module Permission Gate (`modulesRegistry.js`):**
   - `inventory_management` is currently marked `comingSoon: true` in `server/src/config/modulesRegistry.js`, while existing `/inventory` and `/inventory-vouchers` routes check `ledgers.*`, `companies.*`, `vouchers.*`, and `reports.read`. Real `inventory.*` RBAC permissions will need to be activated before locking down new Inventory endpoints.

---

## 8. Uncertainties & Codebase Observations

1. **Mongoose Default Collection Names:** `StockItem`, `ItemCategory`, `UnitOfMeasurement`, `Warehouse`, `StockMovement`, `InventoryVoucher`, `OperationalBatch`, `CostCentre`, `CostCategory`, `VoucherLink`, and `Location` do not explicitly pass `{ collection: '...' }` in their schema options. Their runtime MongoDB collection names (`stockitems`, `itemcategories`, `unitofmeasurements`, `warehouses`, `stockmovements`, `inventoryvouchers`, `operationalbatches`, `costcentres`, `costcategories`, `voucherlinks`, `locations`) are inferred from Mongoose's default pluralization/lowercasing (`stockBalanceService.js` line 169 confirms `'inventoryvouchers'`), rather than verified against a live MongoDB database.
2. **Test Inventory Master Environment Flag (`BREEDER_ALLOW_TEST_MASTERS`):** Whether Breeder test masters are currently active in deployed environments depends on `process.env.BREEDER_ALLOW_TEST_MASTERS === 'true'` at runtime (not audited against live deployment secrets).
3. **`HatcheryPullout` Field Typo:** `server/src/models/HatcheryPullout.js` defines the field `totalChicksHathed` (missing `c` in `Hatched`); downstream services/reports reading this model must account for the exact persisted field spelling unless migrated.
4. **`server/inventory-implementation-plan.md`:** A planning markdown file already exists at `server/inventory-implementation-plan.md`; it was intentionally not used as evidence of implemented behavior in this audit—all findings above reflect actual code in `server/src`.
