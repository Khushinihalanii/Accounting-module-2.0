import { Router } from 'express';
import { authenticate, requirePermission, requireCompanyAccess } from '../middleware/auth.js';
import * as ctrl from '../controllers/broilerMasterController.js';
import * as mtCtrl from '../controllers/broilerMemberTransferController.js';
import shedMaintenanceRoutes from './broilerShedMaintenance.js';

const router = Router({ mergeParams: true });

router.use(authenticate);
router.use(requireCompanyAccess('companyId'));

router.get('/lookups', requirePermission('broiler_masters.read'), ctrl.getLookups);
router.get('/ifsc/:ifscCode', requirePermission('broiler_masters.read', 'broiler_masters.create', 'broiler_masters.update'), ctrl.lookupIfsc);

// SHGs
router.get('/shgs', requirePermission('broiler_masters.read'), ctrl.listShgs);
router.post('/shgs', requirePermission('broiler_masters.create'), ctrl.createShg);
router.put('/shgs/:id', requirePermission('broiler_masters.update'), ctrl.updateShg);
router.patch('/shgs/:id/status', requirePermission('broiler_masters.disable'), ctrl.toggleShgStatus);

// Members / Didi
router.get('/members/next-code', requirePermission('broiler_masters.read', 'broiler_masters.create'), ctrl.getNextMemberCode);
router.get('/members', requirePermission('broiler_masters.read'), ctrl.listMembers);
router.post('/members', requirePermission('broiler_masters.create'), ctrl.createMember);
router.put('/members/:id', requirePermission('broiler_masters.update'), ctrl.updateMember);
router.patch('/members/:id/status', requirePermission('broiler_masters.disable'), ctrl.toggleMemberStatus);

// Member Sheds
router.get('/member-sheds', requirePermission('broiler_masters.read'), ctrl.listMemberSheds);
router.post('/member-sheds', requirePermission('broiler_masters.create'), ctrl.createMemberShed);
router.put('/member-sheds/:id', requirePermission('broiler_masters.update'), ctrl.updateMemberShed);
router.patch('/member-sheds/:id/status', requirePermission('broiler_masters.disable'), ctrl.toggleMemberShedStatus);

// Supervisor Mappings (reuses Employee Master)
router.get('/supervisor-mappings', requirePermission('broiler_masters.read'), ctrl.listSupervisorMappings);
router.post('/supervisor-mappings', requirePermission('broiler_masters.create'), ctrl.createSupervisorMapping);
router.patch('/supervisor-mappings/:id/status', requirePermission('broiler_masters.disable'), ctrl.toggleSupervisorMappingStatus);

// Agreements (approval gated by broiler_masters.approve)
router.get('/agreements', requirePermission('broiler_masters.read'), ctrl.listAgreements);
router.post('/agreements', requirePermission('broiler_masters.create'), ctrl.createAgreement);
router.patch('/agreements/:id/decision', requirePermission('broiler_masters.approve'), ctrl.decideAgreement);

// Member Transfer Transactions (separate broiler_member_transfers RBAC module)
router.get('/member-transfers/next-code', requirePermission('broiler_member_transfers.read', 'broiler_member_transfers.create'), mtCtrl.getNextCode);
router.get('/member-transfers/member-options', requirePermission('broiler_member_transfers.read', 'broiler_member_transfers.create'), mtCtrl.getMemberOptions);
router.get('/member-transfers', requirePermission('broiler_member_transfers.read'), mtCtrl.list);
router.post('/member-transfers', requirePermission('broiler_member_transfers.create'), mtCtrl.create);
router.get('/member-transfers/:id', requirePermission('broiler_member_transfers.read'), mtCtrl.getById);
router.put('/member-transfers/:id', requirePermission('broiler_member_transfers.update'), mtCtrl.update);
router.patch('/member-transfers/:id/submit', requirePermission('broiler_member_transfers.submit'), mtCtrl.submit);
router.patch('/member-transfers/:id/approve', requirePermission('broiler_member_transfers.approve'), mtCtrl.approve);
router.patch('/member-transfers/:id/reject', requirePermission('broiler_member_transfers.reject'), mtCtrl.reject);
router.patch('/member-transfers/:id/cancel', requirePermission('broiler_member_transfers.cancel'), mtCtrl.cancel);
router.get('/member-transfers/:id/history', requirePermission('broiler_member_transfers.read'), mtCtrl.getHistory);

// Member Shed Maintenance (separate broiler_shed_maintenance RBAC module)
router.use('/shed-maintenance', shedMaintenanceRoutes);

export default router;
