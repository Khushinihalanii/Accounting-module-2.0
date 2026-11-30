import express from 'express';
import { authenticate, requireCompanyAccess } from '../middleware/auth.js';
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

router.get('/next-code', departmentController.getNextDepartmentCode);
router.get('/', departmentController.listDepartments);
router.get('/:id', departmentController.getDepartmentById);
router.post('/', departmentController.createDepartment);
router.put('/:id', departmentController.updateDepartment);
router.patch('/:id/toggle-status', departmentController.toggleDepartmentStatus);
router.delete('/:id', departmentController.deleteDepartment);

export default router;
