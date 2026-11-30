import express from 'express';
import { authenticate } from '../middleware/auth.js';
import { requireCompanyAccess } from '../middleware/companyAccess.js';
import * as paymentTermController from '../controllers/paymentTermController.js';

const router = express.Router({ mergeParams: true });

router.use(authenticate);
router.use(requireCompanyAccess);

router.get('/next-code', paymentTermController.getNextTermCode);
router.get('/', paymentTermController.listPaymentTerms);
router.get('/:id', paymentTermController.getPaymentTermById);
router.post('/', paymentTermController.createPaymentTerm);
router.put('/:id', paymentTermController.updatePaymentTerm);
router.patch('/:id/toggle-status', paymentTermController.togglePaymentTermStatus);
router.delete('/:id', paymentTermController.deletePaymentTerm);

export default router;
