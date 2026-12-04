import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import Company from '../src/models/Company.js';
import Branch from '../src/models/Branch.js';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import AuditLog from '../src/models/AuditLog.js';
import AccountingGroup from '../src/models/AccountingGroup.js';
import VoucherType from '../src/models/VoucherType.js';
import { generateToken } from '../src/utils/token.js';
import { ensureDefaultRoles } from '../src/services/bootstrapService.js';
import { seedCompanyPredefinedGroups } from '../src/services/accountingGroupService.js';
import { seedCompanyPredefinedLedgers } from '../src/services/ledgerService.js';
import { seedCompanyPredefinedVoucherTypes } from '../src/services/voucherTypeService.js';

function getTestDbUri() {
  if (process.env.MONGODB_URI_TEST) return process.env.MONGODB_URI_TEST;
  if (env.mongodbUri) {
    return env.mongodbUri.replace(/\/[^/?]+(\?|$)/, '/fids_accounting_erp_test$1');
  }
  return 'mongodb://127.0.0.1:27017/fids_accounting_erp_test';
}

describe('FIDS ERP Enterprise RBAC End-to-End Security & Persistence Suite', () => {
  let superAdminToken;
  let companyAId;
  let companyBId;
  let branchNorthAId;
  let branchSouthAId;

  let companyAdminAToken;
  let companyAdminBToken;
  let companyAdminAId;

  let cashLedgerA;
  let capitalLedgerA;
  let journalVchTypeA;

  let customRoleAId;
  let clonedRoleAId;
  let draftClerkUser;
  let draftClerkToken;
  let draftVoucherId;

  before(async () => {
    await connectDB(getTestDbUri());
    await ensureDefaultRoles();

    let superAdmin = await User.findOne({ email: 'admin@fids.local' }).populate('roles');
    if (!superAdmin) {
      await request(app)
        .post('/api/auth/setup-admin')
        .send({
          name: 'Super Administrator',
          email: 'admin@fids.local',
          password: 'AdminPassword123!',
          setupKey: env.superAdminSetupKey,
        });
      superAdmin = await User.findOne({ email: 'admin@fids.local' }).populate('roles');
    }
    superAdminToken = generateToken(superAdmin);

    const ts = Date.now();
    const [cARes, cBRes] = await Promise.all([
      request(app)
        .post('/api/companies')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          name: `RBAC Corp Alpha ${ts}`,
          financialYearFrom: '2026-04-01',
          booksBeginningFrom: '2026-04-01',
        }),
      request(app)
        .post('/api/companies')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          name: `RBAC Corp Beta ${ts}`,
          financialYearFrom: '2026-04-01',
          booksBeginningFrom: '2026-04-01',
        }),
    ]);

    assert.equal(cARes.status, 201);
    assert.equal(cBRes.status, 201);
    companyAId = cARes.body.data.company._id;
    companyBId = cBRes.body.data.company._id;

    await Promise.all([
      seedCompanyPredefinedGroups(companyAId),
      seedCompanyPredefinedLedgers(companyAId),
      seedCompanyPredefinedVoucherTypes(companyAId),
      seedCompanyPredefinedGroups(companyBId),
      seedCompanyPredefinedLedgers(companyBId),
      seedCompanyPredefinedVoucherTypes(companyBId),
    ]);

    const [bNorth, bSouth] = await Promise.all([
      Branch.create({
        company: companyAId,
        name: `North Branch ${ts}`,
        code: `NB${String(ts).slice(-4)}`,
        isPrimary: true,
        status: 'active',
      }),
      Branch.create({
        company: companyAId,
        name: `South Branch ${ts}`,
        code: `SB${String(ts).slice(-4)}`,
        isPrimary: false,
        status: 'active',
      }),
    ]);
    branchNorthAId = bNorth._id.toString();
    branchSouthAId = bSouth._id.toString();

    const cashGrp = await AccountingGroup.findOne({ company: companyAId, name: 'Cash-in-Hand' });
    const capGrp = await AccountingGroup.findOne({ company: companyAId, name: 'Capital Account' });
    journalVchTypeA = await VoucherType.findOne({ company: companyAId, category: 'Journal' });

    const [cashRes, capRes] = await Promise.all([
      request(app)
        .post(`/api/companies/${companyAId}/ledgers`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ name: 'RBAC Cash A/c', group: cashGrp._id, openingBalance: 50000, openingBalanceType: 'Dr' }),
      request(app)
        .post(`/api/companies/${companyAId}/ledgers`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ name: 'RBAC Capital A/c', group: capGrp._id, openingBalance: 50000, openingBalanceType: 'Cr' }),
    ]);
    cashLedgerA = cashRes.body.data.ledger;
    capitalLedgerA = capRes.body.data.ledger;

    // Create Company Admin A & Company Admin B (each holding company_admin system role scoped to their company)
    const companyAdminRole = await Role.findOne({ key: 'company_admin' });
    assert.ok(companyAdminRole);

    const [adminARes, adminBRes] = await Promise.all([
      request(app)
        .post('/api/users')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          name: 'Company A Admin',
          email: `admin-a-${ts}@rbac.local`,
          password: 'Password123!',
          employeeCode: `EMP-A-${String(ts).slice(-4)}`,
          department: 'Finance & Accounts',
          roles: [companyAdminRole._id],
          assignedCompanies: [companyAId],
          allBranchesAccess: true,
        }),
      request(app)
        .post('/api/users')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          name: 'Company B Admin',
          email: `admin-b-${ts}@rbac.local`,
          password: 'Password123!',
          employeeCode: `EMP-B-${String(ts).slice(-4)}`,
          department: 'Operations',
          roles: [companyAdminRole._id],
          assignedCompanies: [companyBId],
          allBranchesAccess: true,
        }),
    ]);

    assert.equal(adminARes.status, 201);
    assert.equal(adminBRes.status, 201);
    companyAdminAId = adminARes.body.data.user._id;
    companyAdminAToken = generateToken(adminARes.body.data.user);
    companyAdminBToken = generateToken(adminBRes.body.data.user);
  });

  after(async () => {
    await Promise.all([
      companyAId ? Company.deleteOne({ _id: companyAId }) : Promise.resolve(),
      companyBId ? Company.deleteOne({ _id: companyBId }) : Promise.resolve(),
    ]).catch(() => {});
    await disconnectDB();
  });

  test('1. Super Admin receives full 4-level Module Tree, Special Operations & Coming Soon separation', async () => {
    const res = await request(app)
      .get(`/api/roles/permissions-registry?companyId=${companyAId}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(res.status, 200);
    const { moduleTree, specialOperations, companyBranches } = res.body.data;
    assert.ok(Array.isArray(moduleTree) && moduleTree.length >= 10);
    assert.ok(Array.isArray(specialOperations) && specialOperations.length >= 10);
    assert.equal(companyBranches.length, 2);

    const finMod = moduleTree.find((m) => m.id === 'financial_accounting');
    assert.ok(finMod && finMod.comingSoon === false);
    assert.ok(finMod.submodules.some((s) => s.id === 'master_records'));
    assert.ok(finMod.submodules.some((s) => s.id === 'voucher_operations'));
    assert.ok(finMod.submodules.some((s) => s.id === 'manual_bill_allocation'));

    const invMod = moduleTree.find((m) => m.id === 'inventory_management');
    assert.ok(invMod && invMod.comingSoon === true);
    const invCreateOp = invMod.submodules[0].features[0].operations.find((o) => o.opType === 'create');
    assert.equal(invCreateOp.executable, false);
  });

  test('2. Multi-tenant custom role creation enforces Coming Soon block, high-risk acknowledgment & unique company codes', async () => {
    // 2a. Reject Coming Soon executable operation
    const comingSoonRes = await request(app)
      .post('/api/roles')
      .set('Authorization', `Bearer ${companyAdminAToken}`)
      .send({
        name: 'Blocked Coming Soon Role',
        code: 'CS_TEST',
        permissions: ['inventory_management.create'],
        schemaVersion: 2,
      });
    assert.equal(comingSoonRes.status, 403);
    assert.equal(comingSoonRes.body.error.code, 'MODULE_UNAVAILABLE');

    // 2b. Reject HIGH-risk v2 role when highRiskAcknowledged is explicitly false
    const unackRes = await request(app)
      .post('/api/roles')
      .set('Authorization', `Bearer ${companyAdminAToken}`)
      .send({
        name: 'Unacknowledged High Risk',
        code: 'HR_UNACK',
        permissions: ['ledgers.read', 'vouchers.delete'],
        highRiskAcknowledged: false,
        schemaVersion: 2,
      });
    assert.equal(unackRes.status, 400);

    // 2c. Create valid v2 Draft Voucher Clerk role in Company A (ONLY vouchers.read + vouchers.create, NO vouchers.post or vouchers.cancel)
    const createRes = await request(app)
      .post('/api/roles')
      .set('Authorization', `Bearer ${companyAdminAToken}`)
      .send({
        name: 'Voucher Entry Clerk',
        code: 'VCH_CLERK',
        department: 'Finance & Accounts',
        description: 'Can create draft vouchers & view reports within North branch',
        permissions: ['companies.read', 'ledgers.read', 'voucher_types.read', 'vouchers.read', 'vouchers.create', 'reports.read'],
        dataAccessScope: { type: 'selected_branches', branchIds: [branchNorthAId] },
        highRiskAcknowledged: true,
        schemaVersion: 2,
        reason: 'Onboarding branch voucher entry clerks',
      });
    assert.equal(createRes.status, 201);
    customRoleAId = createRes.body.data.role._id;
    assert.equal(createRes.body.data.role.code, 'VCH_CLERK');
    assert.equal(createRes.body.data.role.company._id.toString(), companyAId.toString());
    assert.equal(createRes.body.data.role.riskLevel, 'MEDIUM');

    // 2d. Company B Admin can independently create a role with the SAME name and code in Company B
    const createBRes = await request(app)
      .post('/api/roles')
      .set('Authorization', `Bearer ${companyAdminBToken}`)
      .send({
        name: 'Voucher Entry Clerk',
        code: 'VCH_CLERK',
        department: 'Accounts',
        permissions: ['ledgers.read', 'vouchers.read'],
        schemaVersion: 2,
      });
    assert.equal(createBRes.status, 201);
    assert.equal(createBRes.body.data.role.company._id.toString(), companyBId.toString());
  });

  test('3. Cross-company isolation blocks Company B Admin from viewing, editing, cloning, or viewing audit logs of Company A roles', async () => {
    const [getRes, patchRes, cloneRes, histRes, listAInB] = await Promise.all([
      request(app).get(`/api/roles/${customRoleAId}`).set('Authorization', `Bearer ${companyAdminBToken}`),
      request(app)
        .patch(`/api/roles/${customRoleAId}`)
        .set('Authorization', `Bearer ${companyAdminBToken}`)
        .send({ name: 'Hijacked Role' }),
      request(app)
        .post(`/api/roles/${customRoleAId}/duplicate`)
        .set('Authorization', `Bearer ${companyAdminBToken}`)
        .send({ name: 'Stolen Clone' }),
      request(app).get(`/api/roles/${customRoleAId}/history`).set('Authorization', `Bearer ${companyAdminBToken}`),
      request(app).get(`/api/roles?companyId=${companyAId}`).set('Authorization', `Bearer ${companyAdminBToken}`),
    ]);

    assert.equal(getRes.status, 403);
    assert.equal(patchRes.status, 403);
    assert.equal(cloneRes.status, 403);
    assert.equal(histRes.status, 403);
    assert.equal(listAInB.status, 403);
  });

  test('4. Enforces Operation-Level, Branch-Level, Newly Guarded Routes, and Multi-Role + Mandatory Deny Rules', async () => {
    const ts = Date.now();
    const userRes = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${companyAdminAToken}`)
      .send({
        name: 'North Draft Clerk',
        email: `clerk-${ts}@rbac.local`,
        password: 'Password123!',
        employeeCode: 'CLK-01',
        department: 'Finance & Accounts',
        roles: [customRoleAId],
        assignedCompanies: [companyAId],
        assignedBranches: [branchNorthAId],
        allBranchesAccess: false,
      });
    assert.equal(userRes.status, 201);
    draftClerkUser = userRes.body.data.user;
    draftClerkToken = generateToken(draftClerkUser);

    // 4a. Allowed: View vouchers & create DRAFT voucher in North Branch
    const createDraft = await request(app)
      .post(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${draftClerkToken}`)
      .send({
        voucherType: journalVchTypeA._id,
        branch: branchNorthAId,
        date: '2026-06-10',
        status: 'draft',
        narration: 'Draft test entry',
        entries: [
          { ledger: cashLedgerA._id, type: 'Dr', amount: 1000 },
          { ledger: capitalLedgerA._id, type: 'Cr', amount: 1000 },
        ],
      });
    assert.equal(createDraft.status, 201);
    draftVoucherId = createDraft.body.data.voucher._id;

    // 4b. Operation-level block: Direct POST as 'posted' OR POST /:id/post requires `vouchers.post` (user only has `vouchers.create`)
    const directPostRes = await request(app)
      .post(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${draftClerkToken}`)
      .send({
        voucherType: journalVchTypeA._id,
        branch: branchNorthAId,
        date: '2026-06-10',
        status: 'posted',
        narration: 'Unauthorized direct post',
        entries: [
          { ledger: cashLedgerA._id, type: 'Dr', amount: 1000 },
          { ledger: capitalLedgerA._id, type: 'Cr', amount: 1000 },
        ],
      });
    assert.equal(directPostRes.status, 403);

    const postActionRes = await request(app)
      .post(`/api/companies/${companyAId}/vouchers/${draftVoucherId}/post`)
      .set('Authorization', `Bearer ${draftClerkToken}`);
    assert.equal(postActionRes.status, 403);

    // 4c. Cancel requires `vouchers.cancel`
    const cancelRes = await request(app)
      .post(`/api/companies/${companyAId}/vouchers/${draftVoucherId}/cancel`)
      .set('Authorization', `Bearer ${draftClerkToken}`);
    assert.equal(cancelRes.status, 403);

    // 4d. Newly guarded routes: voucherLinks unlink, inventoryVouchers cancel & departments POST must deny clerk without permissions
    const unlinkRes = await request(app)
      .post(`/api/companies/${companyAId}/voucher-links/unlink/${draftVoucherId}`)
      .set('Authorization', `Bearer ${draftClerkToken}`)
      .send({});
    assert.equal(unlinkRes.status, 403);

    const invCancelRes = await request(app)
      .post(`/api/companies/${companyAId}/inventory-vouchers/${draftVoucherId}/cancel`)
      .set('Authorization', `Bearer ${draftClerkToken}`);
    assert.equal(invCancelRes.status, 403);

    const deptPostRes = await request(app)
      .post(`/api/companies/${companyAId}/departments`)
      .set('Authorization', `Bearer ${draftClerkToken}`)
      .send({ name: 'Unauthorized Dept' });
    assert.equal(deptPostRes.status, 403);

    // 4e. Branch restriction: Clerk cannot access South Branch or Consolidated validate-access
    const southBranchRes = await request(app)
      .get(`/api/companies/${companyAId}/branches/${branchSouthAId}/validate-access`)
      .set('Authorization', `Bearer ${draftClerkToken}`);
    assert.equal(southBranchRes.status, 403);

    const northBranchRes = await request(app)
      .get(`/api/companies/${companyAId}/branches/${branchNorthAId}/validate-access`)
      .set('Authorization', `Bearer ${draftClerkToken}`);
    assert.equal(northBranchRes.status, 200);
  });

  test('5. Permission Ceiling, Privilege Escalation Prevention & Instant Session Invalidations', async () => {
    // 5a. Company Admin cannot grant Super Admin permissions or system_settings
    const escRes = await request(app)
      .post('/api/roles')
      .set('Authorization', `Bearer ${companyAdminAToken}`)
      .send({
        name: 'Escalated Admin',
        permissions: ['system_settings.update', 'companies.create'],
        schemaVersion: 2,
      });
    assert.equal(escRes.status, 403);

    // 5b. Super Admin restricts Company A permissionCeilings (removing `vouchers.create` & `ledgers.delete`)
    const ceilingRes = await request(app)
      .patch(`/api/system-settings/companies/${companyAId}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        permissionCeilings: ['companies.read', 'ledgers.read', 'voucher_types.read', 'vouchers.read', 'reports.read', 'roles.read', 'roles.create', 'roles.update', 'users.read'],
        reason: 'Tighten financial posting ceiling during year-end audit',
      });
    assert.equal(ceilingRes.status, 200);

    // 5c. Active session using draftClerkToken IMMEDIATELY loses `vouchers.create` due to live DB ceiling enforcement
    const blockedDraft = await request(app)
      .post(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${draftClerkToken}`)
      .send({
        voucherType: journalVchTypeA._id,
        branch: branchNorthAId,
        date: '2026-06-11',
        status: 'draft',
        entries: [
          { ledger: cashLedgerA._id, type: 'Dr', amount: 500 },
          { ledger: capitalLedgerA._id, type: 'Cr', amount: 500 },
        ],
      });
    assert.equal(blockedDraft.status, 403);

    // 5d. Company Admin A cannot create a role containing `vouchers.create` while it is outside Company A's ceiling
    const ceilingCreateBlocked = await request(app)
      .post('/api/roles')
      .set('Authorization', `Bearer ${companyAdminAToken}`)
      .send({
        name: 'Beyond Ceiling Role',
        permissions: ['vouchers.create'],
        schemaVersion: 2,
      });
    assert.equal(ceilingCreateBlocked.status, 403);
    assert.equal(ceilingCreateBlocked.body.error.code, 'CEILING_EXCEEDED');

    // Restore unrestricted ceiling on Company A for remaining tests
    await request(app)
      .patch(`/api/system-settings/companies/${companyAId}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ permissionCeilings: null, reason: 'Restore normal policy after audit' });
  });

  test('6. Role Editing, Cloning, Deactivation, Multi-Role Aggregation & Immutable Audit Trail', async () => {
    // 6a. Edit customRoleAId to add `vouchers.post` and `vouchers.delete`, then remove `vouchers.delete` -> inspect Audit Trail
    const editAddRes = await request(app)
      .patch(`/api/roles/${customRoleAId}`)
      .set('Authorization', `Bearer ${companyAdminAToken}`)
      .send({
        permissions: ['companies.read', 'ledgers.read', 'voucher_types.read', 'vouchers.read', 'vouchers.create', 'vouchers.post', 'vouchers.delete', 'reports.read'],
        highRiskAcknowledged: true,
        schemaVersion: 2,
        reason: 'Grant voucher posting temporarily',
      });
    assert.equal(editAddRes.status, 200);
    assert.equal(editAddRes.body.data.role.riskLevel, 'HIGH');

    // Clerk active session NOW immediately gains `vouchers.post` and can post their draft voucher!
    const postNowRes = await request(app)
      .post(`/api/companies/${companyAId}/vouchers/${draftVoucherId}/post`)
      .set('Authorization', `Bearer ${draftClerkToken}`);
    assert.equal(postNowRes.status, 200);

    // 6b. Multi-role mandatory deny override: assign `-vouchers.delete` override to Clerk -> denies delete even though Role has `vouchers.delete`
    await request(app)
      .patch(`/api/users/${draftClerkUser._id}`)
      .set('Authorization', `Bearer ${companyAdminAToken}`)
      .send({
        permissionOverrides: ['-vouchers.delete'],
        reason: 'Revoke deletion capability on clerk user',
      });

    const deniedDeleteRes = await request(app)
      .delete(`/api/companies/${companyAId}/vouchers/${draftVoucherId}`)
      .set('Authorization', `Bearer ${draftClerkToken}`);
    assert.equal(deniedDeleteRes.status, 403);

    // 6c. Clone Role
    const cloneRes = await request(app)
      .post(`/api/roles/${customRoleAId}/duplicate`)
      .set('Authorization', `Bearer ${companyAdminAToken}`)
      .send({
        name: 'Cloned Voucher Clerk',
        code: 'VCH_CLK_2',
        reason: 'Create duplicate for secondary team',
      });
    assert.equal(cloneRes.status, 201);
    clonedRoleAId = cloneRes.body.data.role._id;

    // 6d. Deactivating role immediately suspends Clerk permissions
    const deactivateRes = await request(app)
      .patch(`/api/roles/${customRoleAId}/status`)
      .set('Authorization', `Bearer ${companyAdminAToken}`)
      .send({ status: 'inactive', reason: 'Suspend role temporarily' });
    assert.equal(deactivateRes.status, 200);

    const suspendedReadRes = await request(app)
      .get(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${draftClerkToken}`);
    assert.equal(suspendedReadRes.status, 403);

    // 6e. Verify Role History & Audit Trail records and immutability
    const histRes = await request(app)
      .get(`/api/roles/${customRoleAId}/history`)
      .set('Authorization', `Bearer ${companyAdminAToken}`);
    assert.equal(histRes.status, 200);
    const actions = histRes.body.data.history.map((h) => h.action);
    assert.ok(actions.includes('ROLE_CREATED'));
    assert.ok(actions.includes('ROLE_UPDATED'));
    assert.ok(actions.includes('PERMISSION_GRANTED'));
    assert.ok(actions.includes('ROLE_DEACTIVATED'));

    const auditListRes = await request(app)
      .get(`/api/roles/audit-logs?companyId=${companyAId}`)
      .set('Authorization', `Bearer ${companyAdminAToken}`);
    assert.equal(auditListRes.status, 200);
    assert.ok(auditListRes.body.data.logs.some((l) => l.action === 'COMPANY_CEILING_CHANGED'));

    // Verify AuditLog cannot be mutated or individually deleted
    const sampleLog = histRes.body.data.history[0];
    await assert.rejects(
      async () => AuditLog.updateOne({ _id: sampleLog._id }, { $set: { reason: 'Tampered' } }),
      /immutable/i
    );
    await assert.rejects(
      async () => AuditLog.deleteOne({ _id: sampleLog._id }),
      /immutable/i
    );

    // 6f. Existing Accounting Workflow Sanity: Reports balance accurately after posted voucher
    const bsRes = await request(app)
      .get(`/api/companies/${companyAId}/reports/balance-sheet`)
      .set('Authorization', `Bearer ${companyAdminAToken}`);
    assert.equal(bsRes.status, 200);
    assert.equal(bsRes.body.data.summary.isBalanced, true);
    assert.equal(bsRes.body.data.summary.difference, 0);
  });
});
