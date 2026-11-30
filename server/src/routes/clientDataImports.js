import { Router } from 'express';
import {
  preview,
  execute,
} from '../controllers/clientDataImportController.js';
import { authenticate, requirePermission, requireCompanyAccess } from '../middleware/auth.js';

const router = Router({ mergeParams: true });

router.use(authenticate);

router.use((req, res, next) => {
  const companyId = req.params.companyId || req.headers['x-company-id'] || req.body.companyId;
  if (companyId) {
    return requireCompanyAccess('companyId')(req, res, next);
  }
  next();
});

router.post('/preview', requirePermission('ledgers.create', 'companies.manage'), preview);
router.post('/execute', requirePermission('ledgers.create', 'companies.manage'), execute);

export default router;
