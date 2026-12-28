import { Router } from 'express';
import {
  listCompanies,
  listOwnCompanies,
  listCompanyCurrencies,
  checkCompanyDuplicates,
  createCompany,
  getCompany,
  updateCompany,
  updateCompanyStatus,
  getLastEntryDate,
  provisionCompanyAdmin,
  getCompanyDeletionCheck,
  deleteCompany,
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
import { authenticate, requirePermission, requireSuperAdmin, requireOperationalUser, requireCompanyAccess, requireBranchAccess } from '../middleware/auth.js';
import { BREEDER_MODULE_IDS, HATCHERY_READ_PERMISSIONS } from '../config/modulesRegistry.js';
import { successResponse } from '../utils/response.js';

const BREEDER_READ_PERMISSIONS = BREEDER_MODULE_IDS.map((m) => `${m}.read`);

const hasAnyPermission = (req, permissions) => {
  const granted = Array.isArray(req.userPermissions) ? req.userPermissions : [];
  const revoked = req.revokedPermissions instanceof Set ? req.revokedPermissions : new Set();
  const holds = (permission) => granted.includes(permission) && !revoked.has(permission);
  return permissions.some((p) => !revoked.has(p) && (holds(p) || holds(`${p.split('.')[0]}.manage`)));
};

const router = Router();

router.use(authenticate);

// Company routes (static endpoints mounted before /:id)
router.get('/currencies', listCompanyCurrencies);
router.post('/check-duplicates', requirePermission('companies.create', 'companies.update'), checkCompanyDuplicates);

const COMPANY_LIST_PERMISSIONS = ['companies.read', 'companies.create', 'branches.manage', ...BREEDER_READ_PERMISSIONS, ...HATCHERY_READ_PERMISSIONS];
router.get('/', (req, res, next) =>
  hasAnyPermission(req, COMPANY_LIST_PERMISSIONS) ? listCompanies(req, res, next) : listOwnCompanies(req, res, next)
);
router.post('/', requirePermission('companies.create'), createCompany);
router.get('/:id', requirePermission('companies.read', 'branches.manage'), getCompany);
router.patch('/:id', requireSuperAdmin, updateCompany);
router.put('/:id', requireSuperAdmin, updateCompany);
router.patch('/:id/status', requireSuperAdmin, updateCompanyStatus);
router.post('/:id/provision-admin', requireSuperAdmin, provisionCompanyAdmin);
router.get('/:id/deletion-check', requireSuperAdmin, requirePermission('companies.archive'), getCompanyDeletionCheck);
router.delete('/:id', requireSuperAdmin, requirePermission('companies.archive'), deleteCompany);
router.get('/:id/last-entry', requireOperationalUser, requirePermission('companies.read', 'vouchers.read', 'reports.read'), getLastEntryDate);

// Sub-resource: Branches under a company (operational company administration only)
router.get(
  '/:companyId/branches/next-code',
  requireOperationalUser,
  requirePermission('branches.manage', 'companies.read', 'branches.read', 'ledgers.read', 'vouchers.read'),
  getNextBranchCode
);
router.get(
  '/:companyId/branches',
  requireOperationalUser,
  requirePermission('branches.manage', 'companies.read', 'branches.read', 'ledgers.read', 'vouchers.read', 'purchasing.read', ...BREEDER_READ_PERMISSIONS, ...HATCHERY_READ_PERMISSIONS),
  listBranches
);
router.post('/:companyId/branches', requireOperationalUser, requirePermission('branches.manage'), createBranch);

// Sub-resource: Branch Groups under a company (operational company administration only)
router.get(
  '/:companyId/branch-groups/next-code',
  requireOperationalUser,
  requireCompanyAccess('companyId'),
  requirePermission('branches.manage', 'companies.read', 'branches.read', 'ledgers.read', 'vouchers.read'),
  getNextBranchGroupCode
);
router.get(
  '/:companyId/branch-groups',
  requireOperationalUser,
  requireCompanyAccess('companyId'),
  requirePermission('branches.manage', 'companies.read', 'branches.read', 'ledgers.read', 'vouchers.read'),
  listBranchGroups
);
router.post('/:companyId/branch-groups', requireOperationalUser, requireCompanyAccess('companyId'), requirePermission('branches.manage'), createBranchGroup);

// Branch access verification endpoints:
router.get(
  '/:companyId/branches/validate-access',
  requireCompanyAccess('companyId'),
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
  requireCompanyAccess('companyId'),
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
