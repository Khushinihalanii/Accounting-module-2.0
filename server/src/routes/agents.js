import { Router } from 'express';
import {
  createAgent,
  listAgents,
  getAgentById,
  updateAgent,
  toggleAgentStatus,
  deleteAgent,
  getNextCode,
} from '../controllers/agentController.js';
import { authenticate, requirePermission, requireCompanyAccess } from '../middleware/auth.js';

const router = Router({ mergeParams: true });

router.use(authenticate);

router.use(requireCompanyAccess('companyId'));

router.get(
  '/next-code',
  requirePermission('ledgers.read', 'companies.read'),
  getNextCode
);

router.get(
  '/',
  requirePermission('ledgers.read', 'companies.read'),
  listAgents
);

router.post(
  '/',
  requirePermission('ledgers.create'),
  createAgent
);

router.get(
  '/:id',
  requirePermission('ledgers.read', 'companies.read'),
  getAgentById
);

router.put(
  '/:id',
  requirePermission('ledgers.update'),
  updateAgent
);

router.patch(
  '/:id',
  requirePermission('ledgers.update'),
  updateAgent
);

router.patch(
  '/:id/status',
  requirePermission('ledgers.update'),
  toggleAgentStatus
);

router.delete(
  '/:id',
  requirePermission('ledgers.delete'),
  deleteAgent
);

export default router;
