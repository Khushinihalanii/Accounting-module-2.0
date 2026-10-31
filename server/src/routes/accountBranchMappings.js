import { Router } from 'express';
import {
  listDivisions,
  createDivision,
  listZones,
  createZone,
  listMappings,
  getEligibleBranches,
  getMapping,
  createOrUpdateMapping,
  updateMapping,
  deleteMapping,
} from '../controllers/accountBranchMappingController.js';
import { authenticate, requirePermission, requireCompanyAccess } from '../middleware/auth.js';

const router = Router({ mergeParams: true });

router.use(authenticate);
router.use(requireCompanyAccess('companyId'));

// Divisions & Zones
router.get(
  '/divisions',
  requirePermission('branches.manage', 'companies.read', 'ledgers.read'),
  listDivisions
);

router.post(
  '/divisions',
  requirePermission('branches.manage'),
  createDivision
);

router.get(
  '/zones',
  requirePermission('branches.manage', 'companies.read', 'ledgers.read'),
  listZones
);

router.post(
  '/zones',
  requirePermission('branches.manage'),
  createZone
);

// Branch candidates
router.get(
  '/eligible-branches',
  requirePermission('branches.manage', 'branches.read', 'ledgers.read'),
  getEligibleBranches
);

// Mappings CRUD
router.get(
  '/',
  requirePermission('branches.manage', 'branches.read', 'ledgers.read'),
  listMappings
);

router.post(
  '/',
  requirePermission('branches.manage', 'ledgers.create'),
  createOrUpdateMapping
);

router.get(
  '/:id',
  requirePermission('branches.manage', 'branches.read', 'ledgers.read'),
  getMapping
);

router.patch(
  '/:id',
  requirePermission('branches.manage', 'ledgers.update'),
  updateMapping
);

router.delete(
  '/:id',
  requirePermission('branches.manage', 'ledgers.delete'),
  deleteMapping
);

export default router;

