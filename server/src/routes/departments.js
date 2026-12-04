import express from 'express';
import { authenticate, requireCompanyAccess, requirePermission } from '../middleware/auth.js';
import * as departmentController from '../controllers/departmentController.js';

const router = express.Router({ mergeParams: true });

router.use(authenticate);
router.use((req, res, next) => {
  const companyId = req.params.companyId || req.headers['x-company-id'] || req.body.companyId;
  if (companyId) {
    return requireCompanyAccess('companyId')(req, res, next);
  }
  next();
});

router.get('/next-code', requirePermission('ledgers.read', 'companies.read'), departmentController.getNextDepartmentCode);
router.get('/', requirePermission('ledgers.read', 'companies.read'), departmentController.listDepartments);
router.get('/:id', requirePermission('ledgers.read', 'companies.read'), departmentController.getDepartmentById);
router.post('/', requirePermission('ledgers.create', 'companies.create'), departmentController.createDepartment);
router.put('/:id', requirePermission('ledgers.update', 'companies.update'), departmentController.updateDepartment);
router.patch('/:id/toggle-status', requirePermission('ledgers.update', 'companies.update'), departmentController.toggleDepartmentStatus);
router.delete('/:id', requirePermission('ledgers.delete', 'companies.update'), departmentController.deleteDepartment);

export default router;
