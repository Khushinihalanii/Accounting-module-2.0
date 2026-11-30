import express from 'express';
import { authenticate } from '../middleware/auth.js';
import { requireCompanyAccess } from '../middleware/companyAccess.js';
import * as departmentController from '../controllers/departmentController.js';

const router = express.Router({ mergeParams: true });

router.use(authenticate);
router.use(requireCompanyAccess);

router.get('/next-code', departmentController.getNextDepartmentCode);
router.get('/', departmentController.listDepartments);
router.get('/:id', departmentController.getDepartmentById);
router.post('/', departmentController.createDepartment);
router.put('/:id', departmentController.updateDepartment);
router.patch('/:id/toggle-status', departmentController.toggleDepartmentStatus);
router.delete('/:id', departmentController.deleteDepartment);

export default router;
