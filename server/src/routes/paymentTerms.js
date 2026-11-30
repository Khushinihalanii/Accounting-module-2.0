import express from 'express';
import { authenticate, requireCompanyAccess } from '../middleware/auth.js';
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

router.get('/next-code', paymentTermController.getNextTermCode);
router.get('/', paymentTermController.listPaymentTerms);
router.get('/:id', paymentTermController.getPaymentTermById);
router.post('/', paymentTermController.createPaymentTerm);
router.put('/:id', paymentTermController.updatePaymentTerm);
router.patch('/:id/toggle-status', paymentTermController.togglePaymentTermStatus);
router.delete('/:id', paymentTermController.deletePaymentTerm);

export default router;
