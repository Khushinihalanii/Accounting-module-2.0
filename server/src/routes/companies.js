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
  getNextBranchCode,
  listBranches,
  createBranch,
} from '../controllers/branchController.js';
import {
  getNextBranchGroupCode,
  listBranchGroups,
  createBranchGroup,
} from '../controllers/branchGroupController.js';
import { authenticate, requirePermission, requireBranchAccess } from '../middleware/auth.js';
import { successResponse } from '../utils/response.js';

const router = Router();

router.use(authenticate);

// Company routes
router.get('/', requirePermission('companies.read'), listCompanies);
router.post('/', requirePermission('companies.create'), createCompany);
router.get('/:id', requirePermission('companies.read'), getCompany);
router.patch('/:id', requirePermission('companies.update'), updateCompany);
router.put('/:id', requirePermission('companies.update'), updateCompany);
router.patch('/:id/status', requirePermission('companies.archive'), updateCompanyStatus);
router.get('/:id/last-entry', requirePermission('companies.read'), getLastEntryDate);

// Sub-resource: Branches under a company
router.get(
  '/:companyId/branches/next-code',
  requirePermission('branches.manage', 'companies.read', 'branches.read', 'ledgers.read', 'vouchers.read'),
  getNextBranchCode
);
router.get(
  '/:companyId/branches',
  requirePermission('branches.manage', 'companies.read', 'branches.read', 'ledgers.read', 'vouchers.read'),
  listBranches
);
router.post('/:companyId/branches', requirePermission('branches.manage'), createBranch);

// Sub-resource: Branch Groups under a company
router.get(
  '/:companyId/branch-groups/next-code',
  requirePermission('branches.manage', 'companies.read', 'branches.read', 'ledgers.read', 'vouchers.read'),
  getNextBranchGroupCode
);
router.get(
  '/:companyId/branch-groups',
  requirePermission('branches.manage', 'companies.read', 'branches.read', 'ledgers.read', 'vouchers.read'),
  listBranchGroups
);
router.post('/:companyId/branch-groups', requirePermission('branches.manage'), createBranchGroup);

// Branch access verification endpoints:
router.get(
  '/:companyId/branches/validate-access',
  requireBranchAccess({ required: false }),
  (req, res) => {
    return successResponse(res, {
      authorized: true,
      branchId: req.branchId,
      branch: req.branch,
      isConsolidated: req.isConsolidated,
    });
  }
);

router.get(
  '/:companyId/branches/:branchId/validate-access',
  requireBranchAccess({ required: false }),
  (req, res) => {
    return successResponse(res, {
      authorized: true,
      branchId: req.branchId,
      branch: req.branch,
      isConsolidated: req.isConsolidated,
    });
  }
);

export default router;
