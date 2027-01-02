import express from 'express';
import { authenticate, requirePermission } from '../middleware/auth.js';
import {
  getVillageLookupsHandler,
  getNextVillageCodeHandler,
  listVillagesHandler,
  getVillageByIdHandler,
  getVillageHistoryHandler,
  createVillageHandler,
  updateVillageHandler,
  updateVillageStatusHandler,
  validateImportHandler,
  bulkImportHandler,
} from '../controllers/villageController.js';
import { deleteMasterHandler } from '../controllers/masterDeleteController.js';

const router = express.Router();

router.use(authenticate);

// Lookup, code preview & Excel/CSV migration readiness routes
router.get('/lookups', requirePermission('village.read'), getVillageLookupsHandler);
router.get('/next-code', requirePermission('village.create', 'village.read'), getNextVillageCodeHandler);
router.post('/import/validate', requirePermission('village.create'), validateImportHandler);
router.post('/import/commit', requirePermission('village.create'), bulkImportHandler);

// Core Village Master CRUD & soft status lifecycle
router.get('/', requirePermission('village.read'), listVillagesHandler);
router.post('/', requirePermission('village.create'), createVillageHandler);
router.get('/:id', requirePermission('village.read'), getVillageByIdHandler);
router.get('/:id/history', requirePermission('village.read'), getVillageHistoryHandler);
router.put('/:id', requirePermission('village.update'), updateVillageHandler);
router.patch('/:id', requirePermission('village.update'), updateVillageHandler);
router.patch('/:id/status', requirePermission('village.disable'), updateVillageStatusHandler);
router.delete('/:id', requirePermission('village.disable'), deleteMasterHandler('villageMapping'));

export default router;
