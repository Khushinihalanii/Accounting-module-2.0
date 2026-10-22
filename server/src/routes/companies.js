import { Router } from 'express';
import {
  listCompanies,
  createCompany,
  getCompany,
  updateCompany,
  updateCompanyStatus,
  getLastEntryDate,
} from '../controllers/companyController.js';
import {
  listBranches,
  createBranch,
} from '../controllers/branchController.js';
import { authenticate, requirePermission } from '../middleware/auth.js';

const router = Router();

router.use(authenticate);

// Company routes
router.get('/', requirePermission('companies.read'), listCompanies);
router.post('/', requirePermission('companies.create'), createCompany);
router.get('/:id', requirePermission('companies.read'), getCompany);
router.patch('/:id', requirePermission('companies.update'), updateCompany);
router.patch('/:id/status', requirePermission('companies.archive'), updateCompanyStatus);
router.get('/:id/last-entry', requirePermission('companies.read'), getLastEntryDate);

// Sub-resource: Branches under a company
router.get('/:companyId/branches', requirePermission('branches.manage', 'companies.read'), listBranches);
router.post('/:companyId/branches', requirePermission('branches.manage'), createBranch);

export default router;
