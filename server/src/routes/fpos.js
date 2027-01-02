import express from 'express';
import { authenticate, requirePermission } from '../middleware/auth.js';
import {
  getFpoConfig,
  getNextFpoCodeHandler,
  uploadFpoLogoHandler,
  serveFpoLogoHandler,
  listFposHandler,
  getFpoByIdHandler,
  createFpoHandler,
  updateFpoHandler,
  updateFpoStatusHandler,
} from '../controllers/fpoController.js';
import { deleteMasterHandler } from '../controllers/masterDeleteController.js';

const router = express.Router();

// Whoever may create branches must be able to pick an FPO for them.
const FPO_READ_PERMISSIONS = ['fpo.read', 'branches.manage'];

// All FPO Master endpoints require authenticated ERP session
router.use(authenticate);

// Configuration & next-code preview
router.get('/config', requirePermission('fpo.read'), getFpoConfig);
router.get('/next-code', requirePermission('fpo.create', 'fpo.read'), getNextFpoCodeHandler);

// Logo upload & safe authenticated logo retrieval
router.post('/logo', requirePermission('fpo.create', 'fpo.update'), uploadFpoLogoHandler);
router.get('/logos/:filename', requirePermission(...FPO_READ_PERMISSIONS), serveFpoLogoHandler);

// Core FPO Master CRUD & Activation/Deactivation
router.get('/', requirePermission(...FPO_READ_PERMISSIONS), listFposHandler);
router.post('/', requirePermission('fpo.create'), createFpoHandler);
router.get('/:id', requirePermission(...FPO_READ_PERMISSIONS), getFpoByIdHandler);
router.put('/:id', requirePermission('fpo.update'), updateFpoHandler);
router.patch('/:id', requirePermission('fpo.update'), updateFpoHandler);
router.patch('/:id/status', requirePermission('fpo.disable'), updateFpoStatusHandler);
router.delete('/:id', requirePermission('fpo.disable'), deleteMasterHandler('fpo'));

export default router;
