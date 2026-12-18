import { Router } from 'express';
import { requirePermission, requireBranchAccess } from '../middleware/auth.js';
import * as breederOperationsController from '../controllers/breederOperationsController.js';

/**
 * Breeder Operations Router (Person 2 modules).
 * Mounted inside `server/src/routes/breeder.js`, inheriting:
 * authenticate -> requireOperationalUser -> requireBreederSupervisor ->
 * requireCompanyAccess('companyId') -> requireModuleAccess('breeder').
 */
const router = Router({ mergeParams: true });
const branchScope = requireBranchAccess({
  required: false,
  allowConsolidated: true,
  allowSuperAdmin: true,
});

// 1. Daily Shed Performance Entry
router.get(
  '/daily-logs/flock-options',
  requirePermission(['breeder_production.read', 'breeder_production.create', 'breeder_production.update']),
  branchScope,
  breederOperationsController.listDailyLogFlockOptions
);
router.get(
  '/daily-logs/opening-counts',
  requirePermission(['breeder_production.read', 'breeder_production.create']),
  branchScope,
  breederOperationsController.getDailyLogOpeningCounts
);
router.get(
  '/daily-logs',
  requirePermission('breeder_production.read'),
  branchScope,
  breederOperationsController.listDailyLogs
);
router.get(
  '/daily-logs/:id',
  requirePermission('breeder_production.read'),
  branchScope,
  breederOperationsController.getDailyLog
);
router.post(
  '/daily-logs',
  requirePermission('breeder_production.create'),
  branchScope,
  breederOperationsController.createDailyLog
);
router.put(
  '/daily-logs/:id',
  requirePermission('breeder_production.update'),
  branchScope,
  breederOperationsController.updateDailyLog
);
router.patch(
  '/daily-logs/:id/submit',
  requirePermission(['breeder_production.create', 'breeder_production.update']),
  branchScope,
  breederOperationsController.submitDailyLog
);
router.patch(
  '/daily-logs/:id/approve',
  requirePermission('breeder_production.approve'),
  branchScope,
  breederOperationsController.approveDailyLog
);
router.delete(
  '/daily-logs/:id',
  requirePermission('breeder_production.update'),
  branchScope,
  breederOperationsController.deleteDailyLog
);

// 2. Shed Daily Feed Detail
router.get(
  '/feed-details/master-options',
  requirePermission(['breeder_production.read', 'breeder_production.create', 'breeder_production.update']),
  branchScope,
  breederOperationsController.listFeedMasterOptions
);
router.get(
  '/feed-details',
  requirePermission('breeder_production.read'),
  branchScope,
  breederOperationsController.listFeedDetails
);
router.get(
  '/feed-details/:id',
  requirePermission('breeder_production.read'),
  branchScope,
  breederOperationsController.getFeedDetail
);
router.post(
  '/feed-details/batch',
  requirePermission('breeder_production.create'),
  branchScope,
  breederOperationsController.createFeedDetailsBatch
);
router.post(
  '/feed-details',
  requirePermission('breeder_production.create'),
  branchScope,
  breederOperationsController.createFeedDetail
);
router.put(
  '/feed-details/:id',
  requirePermission('breeder_production.update'),
  branchScope,
  breederOperationsController.updateFeedDetail
);
router.patch(
  '/feed-details/:id/submit',
  requirePermission(['breeder_production.create', 'breeder_production.update']),
  branchScope,
  breederOperationsController.submitFeedDetail
);
router.patch(
  '/feed-details/:id/approve',
  requirePermission('breeder_production.approve'),
  branchScope,
  breederOperationsController.approveFeedDetail
);
router.delete(
  '/feed-details/:id',
  requirePermission('breeder_production.update'),
  branchScope,
  breederOperationsController.deleteFeedDetail
);

// 3. Daily Egg Grading
router.get(
  '/egg-gradings/daily-log-options',
  requirePermission(['breeder_egg_grading.read', 'breeder_egg_grading.create', 'breeder_egg_grading.update']),
  branchScope,
  breederOperationsController.listEggGradingDailyLogOptions
);
router.get(
  '/egg-gradings',
  requirePermission('breeder_egg_grading.read'),
  branchScope,
  breederOperationsController.listEggGradings
);
router.get(
  '/egg-gradings/:id',
  requirePermission('breeder_egg_grading.read'),
  branchScope,
  breederOperationsController.getEggGrading
);
router.post(
  '/egg-gradings',
  requirePermission('breeder_egg_grading.create'),
  branchScope,
  breederOperationsController.createEggGrading
);
router.put(
  '/egg-gradings/:id',
  requirePermission('breeder_egg_grading.update'),
  branchScope,
  breederOperationsController.updateEggGrading
);
router.patch(
  '/egg-gradings/:id/submit',
  requirePermission(['breeder_egg_grading.create', 'breeder_egg_grading.update']),
  branchScope,
  breederOperationsController.submitEggGrading
);
router.patch(
  '/egg-gradings/:id/approve',
  requirePermission('breeder_egg_grading.approve'),
  branchScope,
  breederOperationsController.approveEggGrading
);
router.delete(
  '/egg-gradings/:id',
  requirePermission('breeder_egg_grading.update'),
  branchScope,
  breederOperationsController.deleteEggGrading
);

// 4. Vaccination / Medicine Log
router.get(
  '/vaccinations/flock-options',
  requirePermission(['breeder_vaccination.read', 'breeder_vaccination.create', 'breeder_vaccination.update']),
  branchScope,
  breederOperationsController.listVaccinationFlockOptions
);
router.get(
  '/vaccinations/medicine-options',
  requirePermission(['breeder_vaccination.read', 'breeder_vaccination.create', 'breeder_vaccination.update']),
  branchScope,
  breederOperationsController.listVaccinationMedicineOptions
);
router.get(
  '/vaccinations/unit-options',
  requirePermission(['breeder_vaccination.read', 'breeder_vaccination.create', 'breeder_vaccination.update']),
  branchScope,
  breederOperationsController.listVaccinationUnitOptions
);
router.get(
  '/vaccinations',
  requirePermission('breeder_vaccination.read'),
  branchScope,
  breederOperationsController.listVaccinationLogs
);
router.get(
  '/vaccinations/:id',
  requirePermission('breeder_vaccination.read'),
  branchScope,
  breederOperationsController.getVaccinationLog
);
router.post(
  '/vaccinations',
  requirePermission('breeder_vaccination.create'),
  branchScope,
  breederOperationsController.createVaccinationLog
);
router.put(
  '/vaccinations/:id',
  requirePermission('breeder_vaccination.update'),
  branchScope,
  breederOperationsController.updateVaccinationLog
);
router.patch(
  '/vaccinations/:id/submit',
  requirePermission(['breeder_vaccination.create', 'breeder_vaccination.update']),
  branchScope,
  breederOperationsController.submitVaccinationLog
);
router.patch(
  '/vaccinations/:id/approve',
  requirePermission('breeder_vaccination.approve'),
  branchScope,
  breederOperationsController.approveVaccinationLog
);
router.delete(
  '/vaccinations/:id',
  requirePermission('breeder_vaccination.update'),
  branchScope,
  breederOperationsController.deleteVaccinationLog
);

// 5. Hatching Egg Dispatch
router.get(
  '/dispatches/master-options',
  requirePermission(['breeder_dispatch.read', 'breeder_dispatch.create', 'breeder_dispatch.update']),
  branchScope,
  breederOperationsController.listDispatchMasterOptions
);
router.get(
  '/dispatches',
  requirePermission('breeder_dispatch.read'),
  branchScope,
  breederOperationsController.listDispatches
);
router.get(
  '/dispatches/:id',
  requirePermission('breeder_dispatch.read'),
  branchScope,
  breederOperationsController.getDispatch
);
router.post(
  '/dispatches',
  requirePermission('breeder_dispatch.create'),
  branchScope,
  breederOperationsController.createDispatch
);
router.put(
  '/dispatches/:id',
  requirePermission('breeder_dispatch.update'),
  branchScope,
  breederOperationsController.updateDispatch
);
router.patch(
  '/dispatches/:id/submit',
  requirePermission(['breeder_dispatch.create', 'breeder_dispatch.update']),
  branchScope,
  breederOperationsController.submitDispatch
);
router.patch(
  '/dispatches/:id/approve',
  requirePermission('breeder_dispatch.approve'),
  branchScope,
  breederOperationsController.approveDispatch
);
router.delete(
  '/dispatches/:id',
  requirePermission('breeder_dispatch.update'),
  branchScope,
  breederOperationsController.deleteDispatch
);

// 6. Breeder Consolidated Daily / Periodic Reports
router.get(
  '/reports/consolidated',
  requirePermission('breeder_reports.read'),
  branchScope,
  breederOperationsController.getConsolidatedBreederReport
);

export default router;
