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

export default router;
