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

const router = express.Router();

// All FPO Master endpoints require authenticated ERP session
router.use(authenticate);

// Configuration & next-code preview
router.get('/config', requirePermission('fpo.read'), getFpoConfig);
router.get('/next-code', requirePermission('fpo.create', 'fpo.read'), getNextFpoCodeHandler);

// Logo upload & safe authenticated logo retrieval
router.post('/logo', requirePermission('fpo.create', 'fpo.update'), uploadFpoLogoHandler);
router.get('/logos/:filename', requirePermission('fpo.read'), serveFpoLogoHandler);

// Core FPO Master CRUD & Activation/Deactivation
router.get('/', requirePermission('fpo.read'), listFposHandler);
router.post('/', requirePermission('fpo.create'), createFpoHandler);
router.get('/:id', requirePermission('fpo.read'), getFpoByIdHandler);
router.put('/:id', requirePermission('fpo.update'), updateFpoHandler);
router.patch('/:id', requirePermission('fpo.update'), updateFpoHandler);
router.patch('/:id/status', requirePermission('fpo.disable'), updateFpoStatusHandler);

export default router;
