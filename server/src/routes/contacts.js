import { Router } from 'express';
import {
  list,
  getById,
  create,
  update,
  remove,
  getNextCode,
  getByParty,
} from '../controllers/contactController.js';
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

router.get('/next-code', requirePermission('ledgers.read'), getNextCode);
router.get('/parties/:partyId', requirePermission('ledgers.read'), getByParty);
router.get('/', requirePermission('ledgers.read'), list);
router.get('/:id', requirePermission('ledgers.read'), getById);
router.post('/', requirePermission('ledgers.create'), create);
router.put('/:id', requirePermission('ledgers.update'), update);
router.delete('/:id', requirePermission('ledgers.delete'), remove);

export default router;
