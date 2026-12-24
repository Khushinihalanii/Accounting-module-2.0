import { Router } from 'express';
import {
  authenticate,
  requireCompanyAccess,
  requireHatcheryAccess,
  requireModuleAccess,
  requirePermission,
} from '../middleware/auth.js';
import { HATCHERY_READ_PERMISSIONS } from '../config/modulesRegistry.js';
import {
  getHatcheryContext,
  verifyBranchWriteScope,
} from '../controllers/hatcheryFoundationController.js';
import * as hatcheryMasterController from '../controllers/hatcheryMasterController.js';
import * as hatcheryEggInwardController from '../controllers/hatcheryEggInwardController.js';
import * as hatcheryGradingFumigationController from '../controllers/hatcheryGradingFumigationController.js';
import * as hatcheryIncubationController from '../controllers/hatcheryIncubationController.js';
import * as hatcheryReportController from '../controllers/hatcheryReportController.js';

const router = Router({ mergeParams: true });

router.use(authenticate);
router.use(requireCompanyAccess('companyId', { allowSuperAdmin: true }));
router.use(requireModuleAccess('hatchery'));
router.use(requireHatcheryAccess);

// Foundation & RBAC Verification Endpoints
router.get(
  '/context',
  requirePermission(...HATCHERY_READ_PERMISSIONS),
  getHatcheryContext
);
router.get(
  '/dashboard',
  requirePermission(...HATCHERY_READ_PERMISSIONS),
  hatcheryReportController.getDashboard
);
router.get(
  '/reports',
  requirePermission('hatchery_reports.read'),
  hatcheryReportController.getReports
);
router.post(
  '/branch-access-check',
  requirePermission('hatchery_masters.create', 'hatchery_inward.create', 'hatchery_incubation.create'),
  verifyBranchWriteScope
);

// Phase 1: Branch-Safe Hatchery Lookups
router.get(
  '/lookups',
  requirePermission(...HATCHERY_READ_PERMISSIONS),
  hatcheryMasterController.getLookups
);

// Phase 1: Hatchery Configuration (Per Company + Branch)
router.get(
  '/configs',
  requirePermission('hatchery_masters.read'),
  hatcheryMasterController.listConfigs
);
router.get(
  '/config',
  requirePermission('hatchery_masters.read'),
  hatcheryMasterController.getConfig
);
router.put(
  '/config',
  requirePermission('hatchery_masters.update', 'hatchery_masters.create'),
  hatcheryMasterController.upsertConfig
);

// Phase 1: Hatchery Machine Master (Setter / Hatcher)
router.get(
  '/machines/next-code',
  requirePermission('hatchery_masters.create'),
  hatcheryMasterController.previewMachineCode
);
router.get(
  '/machines',
  requirePermission('hatchery_masters.read'),
  hatcheryMasterController.listMachines
);
router.get(
  '/machines/:id',
  requirePermission('hatchery_masters.read'),
  hatcheryMasterController.getMachine
);
router.post(
  '/machines',
  requirePermission('hatchery_masters.create'),
  hatcheryMasterController.createMachine
);
router.put(
  '/machines/:id',
  requirePermission('hatchery_masters.update'),
  hatcheryMasterController.updateMachine
);
router.patch(
  '/machines/:id/status',
  requirePermission('hatchery_masters.update'),
  hatcheryMasterController.updateMachineStatus
);
router.delete(
  '/machines/:id',
  requirePermission('hatchery_masters.delete'),
  hatcheryMasterController.deleteMachine
);

// Phase 1: Incubation Settings Master
router.get(
  '/incubation-settings/next-code',
  requirePermission('hatchery_masters.create'),
  hatcheryMasterController.previewIncubationSettingCode
);
router.get(
  '/incubation-settings',
  requirePermission('hatchery_masters.read'),
  hatcheryMasterController.listIncubationSettings
);
router.get(
  '/incubation-settings/:id',
  requirePermission('hatchery_masters.read'),
  hatcheryMasterController.getIncubationSetting
);
router.post(
  '/incubation-settings',
  requirePermission('hatchery_masters.create'),
  hatcheryMasterController.createIncubationSetting
);
router.put(
  '/incubation-settings/:id',
  requirePermission('hatchery_masters.update'),
  hatcheryMasterController.updateIncubationSetting
);
router.patch(
  '/incubation-settings/:id/status',
  requirePermission('hatchery_masters.update'),
  hatcheryMasterController.updateIncubationSettingStatus
);
router.delete(
  '/incubation-settings/:id',
  requirePermission('hatchery_masters.delete'),
  hatcheryMasterController.deleteIncubationSetting
);

// Phase 1: Temporary Inventory Masters (Vaccines, Fumigants, Packing Boxes, Godowns)
router.get(
  '/test-inventory-masters/next-code',
  requirePermission('hatchery_masters.create'),
  hatcheryMasterController.previewTestInventoryCode
);
router.get(
  '/test-inventory-masters',
  requirePermission('hatchery_masters.read'),
  hatcheryMasterController.listTestInventoryMasters
);
router.get(
  '/test-inventory-masters/:id',
  requirePermission('hatchery_masters.read'),
  hatcheryMasterController.getTestInventoryMaster
);
router.post(
  '/test-inventory-masters',
  requirePermission('hatchery_masters.create'),
  hatcheryMasterController.createTestInventoryMaster
);
router.put(
  '/test-inventory-masters/:id',
  requirePermission('hatchery_masters.update'),
  hatcheryMasterController.updateTestInventoryMaster
);
router.patch(
  '/test-inventory-masters/:id/status',
  requirePermission('hatchery_masters.update'),
  hatcheryMasterController.updateTestInventoryMasterStatus
);
router.delete(
  '/test-inventory-masters/:id',
  requirePermission('hatchery_masters.delete'),
  hatcheryMasterController.deleteTestInventoryMaster
);

// Phase 2: Hatching Egg Inward
router.get(
  '/egg-inwards/next-code',
  requirePermission('hatchery_inward.create'),
  hatcheryEggInwardController.previewInwardNumber
);
router.get(
  '/egg-inwards/master-options',
  requirePermission('hatchery_inward.read', 'hatchery_inward.create', 'hatchery_inward.update'),
  hatcheryEggInwardController.getMasterOptions
);
router.get(
  '/egg-inwards/eligible-dispatches',
  requirePermission('hatchery_inward.read', 'hatchery_inward.create', 'hatchery_inward.update'),
  hatcheryEggInwardController.listEligibleDispatches
);
router.get(
  '/egg-inwards',
  requirePermission('hatchery_inward.read'),
  hatcheryEggInwardController.listEggInwards
);
router.get(
  '/egg-inwards/:id',
  requirePermission('hatchery_inward.read'),
  hatcheryEggInwardController.getEggInward
);
router.post(
  '/egg-inwards',
  requirePermission('hatchery_inward.create'),
  hatcheryEggInwardController.createEggInward
);
router.put(
  '/egg-inwards/:id',
  requirePermission('hatchery_inward.update'),
  hatcheryEggInwardController.updateEggInward
);
router.patch(
  '/egg-inwards/:id/submit',
  requirePermission('hatchery_inward.create', 'hatchery_inward.update'),
  hatcheryEggInwardController.submitEggInward
);
router.patch(
  '/egg-inwards/:id/approve',
  requirePermission('hatchery_inward.approve'),
  hatcheryEggInwardController.approveEggInward
);
router.patch(
  '/egg-inwards/:id/reject',
  requirePermission('hatchery_inward.approve'),
  hatcheryEggInwardController.rejectEggInward
);
router.delete(
  '/egg-inwards/:id',
  requirePermission('hatchery_inward.delete'),
  hatcheryEggInwardController.deleteEggInward
);

// Phase 3A: Egg Grading & Fumigation
router.get(
  '/egg-gradings/next-code',
  requirePermission('hatchery_inward.create'),
  hatcheryGradingFumigationController.previewGradingNumber
);
router.get(
  '/egg-gradings/eligible-inwards',
  requirePermission('hatchery_inward.read', 'hatchery_inward.create', 'hatchery_inward.update'),
  hatcheryGradingFumigationController.listEligibleInwards
);
router.get(
  '/egg-gradings',
  requirePermission('hatchery_inward.read'),
  hatcheryGradingFumigationController.listEggGradings
);
router.get(
  '/egg-gradings/:id',
  requirePermission('hatchery_inward.read'),
  hatcheryGradingFumigationController.getEggGrading
);
router.post(
  '/egg-gradings',
  requirePermission('hatchery_inward.create'),
  hatcheryGradingFumigationController.createEggGrading
);
router.put(
  '/egg-gradings/:id',
  requirePermission('hatchery_inward.update'),
  hatcheryGradingFumigationController.updateEggGrading
);
router.patch(
  '/egg-gradings/:id/approve',
  requirePermission('hatchery_inward.approve'),
  hatcheryGradingFumigationController.approveEggGrading
);
router.delete(
  '/egg-gradings/:id',
  requirePermission('hatchery_inward.delete'),
  hatcheryGradingFumigationController.deleteEggGrading
);

router.get(
  '/fumigations/next-code',
  requirePermission('hatchery_inward.create'),
  hatcheryGradingFumigationController.previewFumigationNumber
);
router.get(
  '/fumigations',
  requirePermission('hatchery_inward.read'),
  hatcheryGradingFumigationController.listFumigations
);
router.get(
  '/fumigations/:id',
  requirePermission('hatchery_inward.read'),
  hatcheryGradingFumigationController.getFumigation
);
router.post(
  '/fumigations',
  requirePermission('hatchery_inward.create'),
  hatcheryGradingFumigationController.createFumigation
);
router.delete(
  '/fumigations/:id',
  requirePermission('hatchery_inward.delete'),
  hatcheryGradingFumigationController.deleteFumigation
);

// Phase 3B: Incubation Batches, Setter Loading, Environment Logs, Candling & Hatcher Transfer
router.get(
  '/batches/next-code',
  requirePermission('hatchery_incubation.create'),
  hatcheryIncubationController.previewBatchNumber
);
router.get(
  '/batches/eligible-gradings',
  requirePermission('hatchery_incubation.read', 'hatchery_incubation.create'),
  hatcheryIncubationController.listEligibleGradings
);
router.get(
  '/batches/machine-capacity',
  requirePermission('hatchery_incubation.read', 'hatchery_incubation.create'),
  hatcheryIncubationController.getMachineCapacityOverview
);
router.get(
  '/batches',
  requirePermission('hatchery_incubation.read'),
  hatcheryIncubationController.listBatches
);
router.get(
  '/batches/:id',
  requirePermission('hatchery_incubation.read'),
  hatcheryIncubationController.getBatchDetail
);
router.post(
  '/batches',
  requirePermission('hatchery_incubation.create'),
  hatcheryIncubationController.createBatch
);
router.patch(
  '/batches/:id/lifecycle',
  requirePermission('hatchery_incubation.update', 'hatchery_incubation.approve'),
  hatcheryIncubationController.transitionLifecycle
);
router.delete(
  '/batches/:id',
  requirePermission('hatchery_incubation.delete'),
  hatcheryIncubationController.deleteBatch
);

router.get(
  '/setter-loadings',
  requirePermission('hatchery_incubation.read'),
  hatcheryIncubationController.listSetterLoadings
);
router.post(
  '/setter-loadings',
  requirePermission('hatchery_incubation.create'),
  hatcheryIncubationController.createSetterLoading
);

router.get(
  '/environment-logs',
  requirePermission('hatchery_incubation.read'),
  hatcheryIncubationController.listEnvironmentLogs
);
router.post(
  '/environment-logs',
  requirePermission('hatchery_incubation.create'),
  hatcheryIncubationController.createEnvironmentLog
);

router.get(
  '/candling-audits',
  requirePermission('hatchery_candling.read'),
  hatcheryIncubationController.listCandlingAudits
);
router.post(
  '/candling-audits',
  requirePermission('hatchery_candling.create'),
  hatcheryIncubationController.createCandlingAudit
);

router.get(
  '/hatcher-transfers',
  requirePermission('hatchery_incubation.read'),
  hatcheryIncubationController.listHatcherTransfers
);
router.post(
  '/hatcher-transfers',
  requirePermission('hatchery_incubation.create'),
  hatcheryIncubationController.createHatcherTransfer
);

router.get(
  '/pullouts',
  requirePermission('hatchery_pullout.read'),
  hatcheryIncubationController.listPullouts
);
router.post(
  '/pullouts',
  requirePermission('hatchery_pullout.create'),
  hatcheryIncubationController.createPullout
);
router.patch(
  '/pullouts/:id',
  requirePermission('hatchery_pullout.update', 'hatchery_pullout.approve'),
  hatcheryIncubationController.updatePullout
);

router.get(
  '/vaccination-packings',
  requirePermission('hatchery_vaccination_packing.read'),
  hatcheryIncubationController.listVaccinationPackings
);
router.post(
  '/vaccination-packings',
  requirePermission('hatchery_vaccination_packing.create'),
  hatcheryIncubationController.createVaccinationPacking
);
router.patch(
  '/vaccination-packings/:id',
  requirePermission(
    'hatchery_vaccination_packing.update',
    'hatchery_vaccination_packing.approve'
  ),
  hatcheryIncubationController.updateVaccinationPacking
);

router.get(
  '/doc-dispatches/next-code',
  requirePermission('hatchery_vaccination_packing.create'),
  hatcheryIncubationController.previewDocDispatchNumber
);
router.get(
  '/doc-dispatches',
  requirePermission('hatchery_vaccination_packing.read'),
  hatcheryIncubationController.listDocDispatches
);
router.post(
  '/doc-dispatches',
  requirePermission('hatchery_vaccination_packing.create'),
  hatcheryIncubationController.createDocDispatch
);
router.patch(
  '/doc-dispatches/:id',
  requirePermission(
    'hatchery_vaccination_packing.update',
    'hatchery_vaccination_packing.approve'
  ),
  hatcheryIncubationController.updateDocDispatch
);

export default router;
