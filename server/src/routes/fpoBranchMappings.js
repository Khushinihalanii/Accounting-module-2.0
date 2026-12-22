import express from 'express';
import { authenticate, requirePermission } from '../middleware/auth.js';
import {
  getLookupsHandler,
  listMappingsHandler,
  getHistoryHandler,
  getMappingByIdHandler,
  createMappingHandler,
  updateMappingHandler,
  setPrimaryHandler,
  disableMappingHandler,
} from '../controllers/fpoBranchMappingController.js';

const router = express.Router();

router.use(authenticate);

// Lookup & history routes before /:id
router.get('/lookups', requirePermission('fpo_branch_mapping.read', 'fpo.read'), getLookupsHandler);
router.get('/history', requirePermission('fpo_branch_mapping.read'), getHistoryHandler);

// CRUD, Primary Branch promotion & soft deactivation
router.get('/', requirePermission('fpo_branch_mapping.read'), listMappingsHandler);
router.post('/', requirePermission('fpo_branch_mapping.create'), createMappingHandler);
router.get('/:id', requirePermission('fpo_branch_mapping.read'), getMappingByIdHandler);
router.put('/:id', requirePermission('fpo_branch_mapping.update'), updateMappingHandler);
router.patch('/:id', requirePermission('fpo_branch_mapping.update'), updateMappingHandler);
router.patch('/:id/set-primary', requirePermission('fpo_branch_mapping.update'), setPrimaryHandler);
router.patch('/:id/disable', requirePermission('fpo_branch_mapping.disable'), disableMappingHandler);

export default router;
