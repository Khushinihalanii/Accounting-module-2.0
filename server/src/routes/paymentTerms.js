import express from 'express';
import { authenticate, requireCompanyAccess, requirePermission } from '../middleware/auth.js';
import * as paymentTermController from '../controllers/paymentTermController.js';

const router = express.Router({ mergeParams: true });

router.use(authenticate);
router.use((req, res, next) => {
  const companyId = req.params.companyId || req.headers['x-company-id'] || req.body.companyId;
  if (companyId) {
    return requireCompanyAccess('companyId')(req, res, next);
  }
  next();
});

router.get('/next-code', requirePermission('ledgers.read', 'companies.read'), paymentTermController.getNextTermCode);
router.get('/', requirePermission('ledgers.read', 'companies.read'), paymentTermController.listPaymentTerms);
router.get('/:id', requirePermission('ledgers.read', 'companies.read'), paymentTermController.getPaymentTermById);
router.post('/', requirePermission('ledgers.create'), paymentTermController.createPaymentTerm);
router.put('/:id', requirePermission('ledgers.update'), paymentTermController.updatePaymentTerm);
router.patch('/:id/toggle-status', requirePermission('ledgers.update'), paymentTermController.togglePaymentTermStatus);
router.delete('/:id', requirePermission('ledgers.delete'), paymentTermController.deletePaymentTerm);

export default router;
