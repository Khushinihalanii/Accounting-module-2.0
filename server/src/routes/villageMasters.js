import express from 'express';
import { authenticate, requirePermission } from '../middleware/auth.js';
import {
  getLookupsHandler,
  getNextCodeHandler,
  listHandler,
  getByIdHandler,
  createHandler,
  updateHandler,
  updateStatusHandler,
} from '../controllers/villageMasterController.js';
import { deleteMasterHandler } from '../controllers/masterDeleteController.js';

const router = express.Router();

router.use(authenticate);

router.get('/lookups', requirePermission('village_master.read'), getLookupsHandler);
router.get('/next-code', requirePermission('village_master.create', 'village_master.read'), getNextCodeHandler);

router.get('/', requirePermission('village_master.read'), listHandler);
router.post('/', requirePermission('village_master.create'), createHandler);
router.get('/:id', requirePermission('village_master.read'), getByIdHandler);
router.put('/:id', requirePermission('village_master.update'), updateHandler);
router.patch('/:id', requirePermission('village_master.update'), updateHandler);
router.patch('/:id/status', requirePermission('village_master.disable'), updateStatusHandler);
router.delete('/:id', requirePermission('village_master.disable'), deleteMasterHandler('villageMaster'));

export default router;
