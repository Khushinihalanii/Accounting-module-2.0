import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import {
  listCompanies,
  listCompanyCurrencies,
  checkCompanyDuplicates,
  sendEmailOtp,
  verifyEmailOtp,
  createCompany,
  getCompany,
  updateCompany,
  updateCompanyStatus,
  getLastEntryDate,
  provisionCompanyAdmin,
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
import { env } from '../config/env.js';
import { BREEDER_MODULE_IDS, HATCHERY_READ_PERMISSIONS } from '../config/modulesRegistry.js';
import { successResponse } from '../utils/response.js';

const BREEDER_READ_PERMISSIONS = BREEDER_MODULE_IDS.map((m) => `${m}.read`);

const router = Router();

const otpSendLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.nodeEnv === 'test' ? 50 : 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: 'OTP_RATE_LIMIT_EXCEEDED',
      message: 'Too many OTP requests. Please try again after 15 minutes.',
    },
  },
});

const otpVerifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.nodeEnv === 'test' ? 60 : 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: 'OTP_RATE_LIMIT_EXCEEDED',
      message: 'Too many OTP verification attempts. Please try again after 15 minutes.',
    },
  },
});

router.use(authenticate);

// Company routes (static endpoints mounted before /:id)
router.get('/currencies', listCompanyCurrencies);
router.post('/check-duplicates', requirePermission('companies.create', 'companies.update'), checkCompanyDuplicates);
router.post('/email-otp/send', requirePermission('companies.create'), otpSendLimiter, sendEmailOtp);
router.post('/email-otp/verify', requirePermission('companies.create'), otpVerifyLimiter, verifyEmailOtp);

router.get('/', requirePermission('companies.read', 'companies.create', 'branches.manage', ...BREEDER_READ_PERMISSIONS, ...HATCHERY_READ_PERMISSIONS), listCompanies);
router.post('/', requirePermission('companies.create'), createCompany);
router.get('/:id', requirePermission('companies.read', 'branches.manage'), getCompany);
router.patch('/:id', requireSuperAdmin, updateCompany);
router.put('/:id', requireSuperAdmin, updateCompany);
router.patch('/:id/status', requireSuperAdmin, updateCompanyStatus);
router.post('/:id/provision-admin', requireSuperAdmin, provisionCompanyAdmin);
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
  requirePermission('branches.manage', 'companies.read', 'branches.read', 'ledgers.read', 'vouchers.read', ...BREEDER_READ_PERMISSIONS, ...HATCHERY_READ_PERMISSIONS),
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
  requireCompanyAccess('companyId', { allowSuperAdmin: true }),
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
  requireCompanyAccess('companyId', { allowSuperAdmin: true }),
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
