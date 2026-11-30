import { Router } from 'express';
import {
  getNextCode,
  createBatch,
  listBatches,
  getBatchById,
  updateBatch,
  deleteBatch,
} from '../controllers/operationalBatchController.js';
import { authenticate, requirePermission, requireCompanyAccess } from '../middleware/auth.js';

const router = Router({ mergeParams: true });

router.use(authenticate);
router.use(requireCompanyAccess('companyId'));

router.get('/next-code', requirePermission('ledgers.read', 'companies.read'), getNextCode);
router.get('/', requirePermission('ledgers.read', 'companies.read'), listBatches);
router.post('/', requirePermission('ledgers.create', 'companies.create'), createBatch);
router.get('/:id', requirePermission('ledgers.read', 'companies.read'), getBatchById);
router.put('/:id', requirePermission('ledgers.update', 'companies.update'), updateBatch);
router.patch('/:id', requirePermission('ledgers.update', 'companies.update'), updateBatch);
router.delete('/:id', requirePermission('ledgers.delete', 'companies.update'), deleteBatch);

export default router;
