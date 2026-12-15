import { Router } from 'express';
import {
  authenticate,
  requireBreederAccess,
  requireBranchAccess,
  requireCompanyAccess,
  requireModuleAccess,
  requirePermission,
} from '../middleware/auth.js';
import * as breederMasterController from '../controllers/breederMasterController.js';
import breederOperationsRoutes from './breederOperations.js';

const router = Router({ mergeParams: true });

router.use(authenticate);
router.use(requireBreederAccess);
router.use(requireCompanyAccess('companyId', { allowSuperAdmin: true }));
router.use(requireModuleAccess('breeder'));

// Breeder Home Dashboard (aggregated KPIs & trends)
router.get(
  '/dashboard',
  requirePermission([
    'breeder_masters.read',
    'breeder_sheds.read',
    'breeder_flocks.read',
    'breeder_production.read',
    'breeder_egg_grading.read',
    'breeder_reports.read',
  ]),
  breederMasterController.getHomeDashboard
);

// Read-only reference lookups for Breeder screens (Branches, Warehouses, StockItems, Cost Categories, Ledgers)
router.get(
  '/lookups',
  requirePermission([
    'breeder_masters.read',
    'breeder_sheds.read',
    'breeder_flocks.read',
    'breeder_production.read',
    'breeder_vaccination.read',
  ]),
  breederMasterController.getLookupMasters
);

// Singleton Global Breeder Unit (GET + PUT only — NO POST create or DELETE unit routes)
router.get('/unit', requirePermission('breeder_masters.read'), breederMasterController.getUnitConfig);
router.put('/unit', requirePermission('breeder_masters.update'), breederMasterController.updateUnitConfig);

// Breed Master
router.get('/breeds/next-code', requirePermission('breeder_masters.create'), breederMasterController.previewBreedCode);
router.get('/breeds', requirePermission('breeder_masters.read'), breederMasterController.listBreeds);
router.get('/breeds/:id', requirePermission('breeder_masters.read'), breederMasterController.getBreed);
router.post('/breeds', requirePermission('breeder_masters.create'), breederMasterController.createBreed);
router.put('/breeds/:id', requirePermission('breeder_masters.update'), breederMasterController.updateBreed);
router.delete('/breeds/:id', requirePermission('breeder_masters.delete'), breederMasterController.deleteBreed);

// Breeder-Breed Standard Curve Master
router.get(
  '/breed-standard-curves/next-code',
  requirePermission('breeder_masters.create'),
  breederMasterController.previewBreedStandardCurveCode
);
router.get(
  '/breed-standard-curves',
  requirePermission('breeder_masters.read'),
  breederMasterController.listBreedStandardCurves
);
router.get(
  '/breed-standard-curves/:id',
  requirePermission('breeder_masters.read'),
  breederMasterController.getBreedStandardCurve
);
router.post(
  '/breed-standard-curves/bulk',
  requirePermission('breeder_masters.create'),
  breederMasterController.createBreedStandardCurvesBulk
);
router.post(
  '/breed-standard-curves',
  requirePermission('breeder_masters.create'),
  breederMasterController.createBreedStandardCurve
);
router.put(
  '/breed-standard-curves/:id',
  requirePermission('breeder_masters.update'),
  breederMasterController.updateBreedStandardCurve
);
router.delete(
  '/breed-standard-curves/:id',
  requirePermission('breeder_masters.delete'),
  breederMasterController.deleteBreedStandardCurve
);

// Breeder-Shed Master
router.get('/sheds/next-code', requirePermission('breeder_sheds.create'), breederMasterController.previewShedCode);
router.get('/sheds', requirePermission('breeder_sheds.read'), breederMasterController.listSheds);
router.get('/sheds/:id', requirePermission('breeder_sheds.read'), breederMasterController.getShed);
router.post('/sheds', requirePermission('breeder_sheds.create'), breederMasterController.createShed);
router.put('/sheds/:id', requirePermission('breeder_sheds.update'), breederMasterController.updateShed);
router.patch(
  '/sheds/:id/deactivate',
  requirePermission(['breeder_sheds.update', 'breeder_sheds.delete']),
  breederMasterController.deactivateShed
);
router.delete(
  '/sheds/:id',
  requirePermission('breeder_sheds.delete'),
  requireBranchAccess({ required: false, allowConsolidated: true, allowSuperAdmin: true }),
  breederMasterController.deleteShed
);

// Breeder-Flock / Batch Master
router.get('/flocks/next-code', requirePermission('breeder_flocks.create'), breederMasterController.previewFlockCode);
router.get('/flocks', requirePermission('breeder_flocks.read'), breederMasterController.listFlocks);
router.get('/flocks/:id', requirePermission('breeder_flocks.read'), breederMasterController.getFlock);
router.post('/flocks', requirePermission('breeder_flocks.create'), breederMasterController.createFlock);
router.put('/flocks/:id', requirePermission('breeder_flocks.update'), breederMasterController.updateFlock);
router.patch(
  '/flocks/:id/transition-stage',
  requirePermission('breeder_flocks.update'),
  breederMasterController.transitionFlockStage
);
router.patch('/flocks/:id/close', requirePermission('breeder_flocks.approve'), breederMasterController.closeFlock);
router.delete(
  '/flocks/:id',
  requirePermission('breeder_flocks.delete'),
  requireBranchAccess({ required: false, allowConsolidated: true, allowSuperAdmin: true }),
  breederMasterController.deleteFlock
);

// Breeder Operations (Person 2 modules)
router.use('/', breederOperationsRoutes);

export default router;
