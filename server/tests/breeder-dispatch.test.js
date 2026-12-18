import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import Branch from '../src/models/Branch.js';
import StockItem from '../src/models/StockItem.js';
import StockMovement from '../src/models/StockMovement.js';
import InventoryVoucher from '../src/models/InventoryVoucher.js';
import BreederEggDispatch from '../src/models/BreederEggDispatch.js';
import { ensureDefaultRoles, bootstrapSuperAdmin } from '../src/services/bootstrapService.js';
import { env } from '../src/config/env.js';
import { generateToken } from '../src/utils/token.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_breeder_dispatch_test';
const TEST_PASS = 'DispatchPass123!';

describe('Breeder Operations – Hatching Egg Dispatch API, Validations, Workflow & Inventory Isolation', () => {
  let superAdminToken;
  let companyAId;
  let companyBId;
  let farmBranchId;
  let hatcheryBranchId;
  let inactiveBranchId;
  let crossCoBranchId;

  let fullSupToken;
  let readOnlySupToken;
  let creatorNoApproveToken;
  let accountantToken;

  let activeFlockId;
  let closedFlockId;
  let crossCoFlockId;

  let eggStockItemId;
  let dispatch1Id;
  let dispatch2Id;

  before(async () => {
    if (mongoose.connection.readyState === 1) {
      await disconnectDB();
    }
    await connectDB(TEST_DB_URI);
    await mongoose.connection.dropDatabase();
    await ensureDefaultRoles();

    const superAdmin = await bootstrapSuperAdmin({
      name: 'Super Administrator',
      email: 'Admin@fids.local',
      password: 'superadmin',
      setupKey: env.superAdminSetupKey,
    });
    await superAdmin.populate('roles');
    superAdminToken = generateToken(superAdmin);

    const compARes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'MPWPCL Dispatch Co A',
        country: 'India',
        state: 'Madhya Pradesh',
        city: 'Bhopal',
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
        currencyCode: 'INR',
        currencySymbol: '₹',
      });
    assert.equal(compARes.status, 201);
    companyAId = compARes.body.data.company._id;

    const compBRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'External Dispatch Co B',
        country: 'India',
        state: 'Gujarat',
        city: 'Anand',
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
        currencyCode: 'INR',
        currencySymbol: '₹',
      });
    assert.equal(compBRes.status, 201);
    companyBId = compBRes.body.data.company._id;

    const [farmBr, hatcheryBr, inactiveBr, crossBr] = await Promise.all([
      Branch.create({
        company: companyAId,
        name: 'Jamani Breeder Farm',
        code: 'BR-JMN-D1',
        status: 'active',
      }),
      Branch.create({
        company: companyAId,
        name: 'Bhopal Central Hatchery',
        code: 'BR-HATCH-D2',
        status: 'active',
      }),
      Branch.create({
        company: companyAId,
        name: 'Closed Old Hatchery',
        code: 'BR-OLD-D3',
        status: 'inactive',
      }),
      Branch.create({
        company: companyBId,
        name: 'External Co B Hatchery',
        code: 'BR-EXT-D4',
        status: 'active',
      }),
    ]);

    farmBranchId = farmBr._id.toString();
    hatcheryBranchId = hatcheryBr._id.toString();
    inactiveBranchId = inactiveBr._id.toString();
    crossCoBranchId = crossBr._id.toString();

    const fullSupRole = await Role.create({
      name: 'Full Dispatch Supervisor',
      key: `sup_dsp_full_${companyAId}`,
      code: 'SUPERVISOR',
      company: companyAId,
      permissions: [
        'breeder_masters.read',
        'breeder_masters.create',
        'breeder_sheds.read',
        'breeder_sheds.create',
        'breeder_flocks.read',
        'breeder_flocks.create',
        'breeder_dispatch.read',
        'breeder_dispatch.create',
        'breeder_dispatch.update',
        'breeder_dispatch.approve',
      ],
      status: 'active',
    });

    const readSupRole = await Role.create({
      name: 'Read Only Dispatch Supervisor',
      key: `sup_dsp_read_${companyAId}`,
      code: 'SUP_READ',
      company: companyAId,
      permissions: ['breeder_dispatch.read'],
      status: 'active',
    });

    const creatorSupRole = await Role.create({
      name: 'Entry Dispatch Supervisor',
      key: `sup_dsp_entry_${companyAId}`,
      code: 'SUP_ENTRY',
      company: companyAId,
      permissions: [
        'breeder_dispatch.read',
        'breeder_dispatch.create',
        'breeder_dispatch.update',
      ],
      status: 'active',
    });

    const supCoBRole = await Role.create({
      name: 'CoB Dispatch Supervisor',
      key: `sup_dsp_cob_${companyBId}`,
      code: 'SUPERVISOR',
      company: companyBId,
      permissions: [
        'breeder_masters.read',
        'breeder_masters.create',
        'breeder_sheds.read',
        'breeder_sheds.create',
        'breeder_flocks.read',
        'breeder_flocks.create',
        'breeder_dispatch.read',
        'breeder_dispatch.create',
      ],
      status: 'active',
    });

    const accRole = await Role.create({
      name: 'Accountant Role',
      key: `acc_dsp_${companyAId}`,
      code: 'ACC',
      company: companyAId,
      permissions: ['ledgers.read', 'vouchers.read'],
      status: 'active',
    });

    const [fullSupUser, readSupUser, creatorSupUser, supCoBUser, accUser] = await Promise.all([
      User.create({
        name: 'Full Dispatch Supervisor',
        email: 'full.dsp@mpwpcl.local',
        passwordHash: TEST_PASS,
        roles: [fullSupRole._id],
        assignedCompanies: [companyAId],
        assignedBranches: [farmBr._id],
        allBranchesAccess: true,
        status: 'active',
      }),
      User.create({
        name: 'Read Dispatch Supervisor',
        email: 'read.dsp@mpwpcl.local',
        passwordHash: TEST_PASS,
        roles: [readSupRole._id],
        assignedCompanies: [companyAId],
        allBranchesAccess: true,
        status: 'active',
      }),
      User.create({
        name: 'Entry Dispatch Supervisor',
        email: 'entry.dsp@mpwpcl.local',
        passwordHash: TEST_PASS,
        roles: [creatorSupRole._id],
        assignedCompanies: [companyAId],
        allBranchesAccess: true,
        status: 'active',
      }),
      User.create({
        name: 'CoB Dispatch Supervisor',
        email: 'cob.dsp@mpwpcl.local',
        passwordHash: TEST_PASS,
        roles: [supCoBRole._id],
        assignedCompanies: [companyBId],
        assignedBranches: [crossBr._id],
        allBranchesAccess: true,
        status: 'active',
      }),
      User.create({
        name: 'Accountant User',
        email: 'acc.dsp@mpwpcl.local',
        passwordHash: TEST_PASS,
        roles: [accRole._id],
        assignedCompanies: [companyAId],
        allBranchesAccess: true,
        status: 'active',
      }),
    ]);

    await Promise.all([
      fullSupUser.populate('roles'),
      readSupUser.populate('roles'),
      creatorSupUser.populate('roles'),
      supCoBUser.populate('roles'),
      accUser.populate('roles'),
    ]);

    fullSupToken = generateToken(fullSupUser);
    readOnlySupToken = generateToken(readSupUser);
    creatorNoApproveToken = generateToken(creatorSupUser);
    const supCoBToken = generateToken(supCoBUser);
    accountantToken = generateToken(accUser);

    // Seed Company A Breeds, Sheds & Flocks
    const breedRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/breeds`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({ breedName: 'Cobb 430' });
    assert.equal(breedRes.status, 201);

    const [shed1Res, shed2Res] = await Promise.all([
      request(app)
        .post(`/api/companies/${companyAId}/breeder/sheds`)
        .set('Authorization', `Bearer ${fullSupToken}`)
        .send({
          shedName: 'Laying Shed D1',
          branch_id: farmBranchId,
          shedType: 'Deep Litter',
          capacityBirds: 5000,
          status: 'active',
        }),
      request(app)
        .post(`/api/companies/${companyAId}/breeder/sheds`)
        .set('Authorization', `Bearer ${fullSupToken}`)
        .send({
          shedName: 'Depleted Shed D2',
          branch_id: farmBranchId,
          shedType: 'Deep Litter',
          capacityBirds: 2000,
          status: 'active',
        }),
    ]);
    assert.equal(shed1Res.status, 201);
    assert.equal(shed2Res.status, 201);

    const flock1Res = await request(app)
      .post(`/api/companies/${companyAId}/breeder/flocks`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({
        flockName: 'Hatching Flock A1',
        breed: breedRes.body.data._id,
        shed: shed1Res.body.data._id,
        placementDate: '2026-06-01',
        openingMaleCount: 150,
        openingFemaleCount: 1500,
      });
    assert.equal(flock1Res.status, 201);
    activeFlockId = flock1Res.body.data._id;

    const flock2Res = await request(app)
      .post(`/api/companies/${companyAId}/breeder/flocks`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({
        flockName: 'Closed Flock D2',
        breed: breedRes.body.data._id,
        shed: shed2Res.body.data._id,
        placementDate: '2025-01-01',
        openingMaleCount: 50,
        openingFemaleCount: 500,
        status: 'closed',
        lifecycleStage: 'Closed',
      });
    assert.equal(flock2Res.status, 201);
    closedFlockId = flock2Res.body.data._id;

    // Seed Company B Flock for cross-company validation
    const breedBRes = await request(app)
      .post(`/api/companies/${companyBId}/breeder/breeds`)
      .set('Authorization', `Bearer ${supCoBToken}`)
      .send({ breedName: 'Ross 308' });
    assert.equal(breedBRes.status, 201);

    const shedBRes = await request(app)
      .post(`/api/companies/${companyBId}/breeder/sheds`)
      .set('Authorization', `Bearer ${supCoBToken}`)
      .send({
        shedName: 'External Shed DB1',
        branch_id: crossCoBranchId,
        shedType: 'Cage',
        capacityBirds: 3000,
        status: 'active',
      });
    assert.equal(shedBRes.status, 201);

    const flockBRes = await request(app)
      .post(`/api/companies/${companyBId}/breeder/flocks`)
      .set('Authorization', `Bearer ${supCoBToken}`)
      .send({
        flockName: 'External Flock DB1',
        breed: breedBRes.body.data._id,
        shed: shedBRes.body.data._id,
        placementDate: '2026-06-01',
        openingMaleCount: 80,
        openingFemaleCount: 800,
      });
    assert.equal(flockBRes.status, 201);
    crossCoFlockId = flockBRes.body.data._id;

    // Seed an Egg StockItem in Company A to confirm ZERO stock transfers occur
    const eggStock = await StockItem.create({
      company: companyAId,
      name: 'Hatching Eggs Store',
      code: 'EGG-HATCH-01',
      currentStock: 10000,
      status: 'active',
    });
    eggStockItemId = eggStock._id.toString();
  });

  after(async () => {
    await mongoose.connection.dropDatabase().catch(() => {});
    await disconnectDB();
  });

  test('1. RBAC, Company & Branch Isolation, and Master Options', async () => {
    const saRes = await request(app)
      .get(`/api/companies/${companyAId}/breeder/dispatches`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(saRes.status, 200);

    const accRes = await request(app)
      .get(`/api/companies/${companyAId}/breeder/dispatches`)
      .set('Authorization', `Bearer ${accountantToken}`);
    assert.equal(accRes.status, 403);

    const optsRes = await request(app)
      .get(`/api/companies/${companyAId}/breeder/dispatches/master-options`)
      .set('Authorization', `Bearer ${readOnlySupToken}`);
    assert.equal(optsRes.status, 200);
    assert.equal(optsRes.body.data.flocks.length, 2);
    assert.equal(optsRes.body.data.branches.length, 2);

    const forbiddenCreate = await request(app)
      .post(`/api/companies/${companyAId}/breeder/dispatches`)
      .set('Authorization', `Bearer ${readOnlySupToken}`)
      .send({
        flock: activeFlockId,
        destinationBranch: hatcheryBranchId,
        dispatchDate: '2026-12-14',
        quantityDispatched: 3600,
      });
    assert.equal(forbiddenCreate.status, 403);

    const crossRes = await request(app)
      .get(`/api/companies/${companyBId}/breeder/dispatches`)
      .set('Authorization', `Bearer ${fullSupToken}`);
    assert.equal(crossRes.status, 403);
  });

  test('2. Validations: Flock/Branch refs, dispatch date, positive integers & no receiving before dispatch exists', async () => {
    const endpoint = `/api/companies/${companyAId}/breeder/dispatches`;

    // Cross-company & closed Flock rejected
    const crossFlockRes = await request(app)
      .post(endpoint)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({
        flock: crossCoFlockId,
        destinationBranch: hatcheryBranchId,
        dispatchDate: '2026-12-14',
        quantityDispatched: 1000,
      });
    assert.equal(crossFlockRes.status, 400);

    const closedFlockRes = await request(app)
      .post(endpoint)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({
        flock: closedFlockId,
        destinationBranch: hatcheryBranchId,
        dispatchDate: '2026-12-14',
        quantityDispatched: 1000,
      });
    assert.equal(closedFlockRes.status, 400);

    // Inactive & cross-company destination branch rejected
    const inactiveBranchRes = await request(app)
      .post(endpoint)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({
        flock: activeFlockId,
        destinationBranch: inactiveBranchId,
        dispatchDate: '2026-12-14',
        quantityDispatched: 1000,
      });
    assert.equal(inactiveBranchRes.status, 400);

    const crossBranchRes = await request(app)
      .post(endpoint)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({
        flock: activeFlockId,
        destinationBranch: crossCoBranchId,
        dispatchDate: '2026-12-14',
        quantityDispatched: 1000,
      });
    assert.equal(crossBranchRes.status, 400);

    // Missing or invalid dispatch date rejected
    const badDateRes = await request(app)
      .post(endpoint)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({
        flock: activeFlockId,
        destinationBranch: hatcheryBranchId,
        dispatchDate: '2026-02-31',
        quantityDispatched: 1000,
      });
    assert.equal(badDateRes.status, 400);

    // Zero, negative, and decimal quantityDispatched rejected
    for (const badQty of [0, -100, 120.5, '50.25']) {
      const qtyRes = await request(app)
        .post(endpoint)
        .set('Authorization', `Bearer ${fullSupToken}`)
        .send({
          flock: activeFlockId,
          destinationBranch: hatcheryBranchId,
          dispatchDate: '2026-12-14',
          quantityDispatched: badQty,
        });
      assert.equal(qtyRes.status, 400);
    }

    // Cannot submit receiving/reconciliation quantities on POST before dispatch exists
    const earlyReceivingRes = await request(app)
      .post(endpoint)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({
        flock: activeFlockId,
        destinationBranch: hatcheryBranchId,
        dispatchDate: '2026-12-14',
        quantityDispatched: 1000,
        quantityReceived: 990,
        transitBreakage: 10,
      });
    assert.equal(earlyReceivingRes.status, 400);
  });

  test('3. Create dispatch, pending receiving state, MongoDB reload persistence, duplicate challan guard & reconciliation', async () => {
    const createRes1 = await request(app)
      .post(`/api/companies/${companyAId}/breeder/dispatches`)
      .set('Authorization', `Bearer ${creatorNoApproveToken}`)
      .send({
        flock: activeFlockId,
        destinationBranch: hatcheryBranchId,
        dispatchDate: '2026-12-14',
        quantityDispatched: 5400,
        challanRef: 'CH-JMN-2026-001',
        remarks: '150 setter trays @ 36 eggs/tray',
      });
    assert.equal(createRes1.status, 201);
    const created1 = createRes1.body.data;
    dispatch1Id = created1._id;

    assert.equal(created1.dispatchId, 'DSP-0001');
    assert.equal(created1.status, 'draft');
    assert.equal(String(created1.flock._id), activeFlockId);
    assert.equal(String(created1.destinationBranch._id), hatcheryBranchId);
    assert.equal(created1.quantityDispatched, 5400);
    assert.equal(created1.challanRef, 'CH-JMN-2026-001');
    assert.equal(created1.quantityReceived, null);
    assert.equal(created1.transitBreakage, null);

    // Reload persistence & search/filter verification
    const reloadRes = await request(app)
      .get(`/api/companies/${companyAId}/breeder/dispatches?search=CH-JMN-2026-001&destinationBranchId=${hatcheryBranchId}`)
      .set('Authorization', `Bearer ${readOnlySupToken}`);
    assert.equal(reloadRes.status, 200);
    assert.equal(reloadRes.body.data.dispatches.length, 1);
    assert.equal(reloadRes.body.data.dispatches[0].dispatchId, 'DSP-0001');

    // Duplicate non-empty challanRef rejected with 409
    const dupChallanRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/dispatches`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({
        flock: activeFlockId,
        destinationBranch: hatcheryBranchId,
        dispatchDate: '2026-12-14',
        quantityDispatched: 1000,
        challanRef: 'ch-jmn-2026-001',
      });
    assert.equal(dupChallanRes.status, 409);
    assert.equal(dupChallanRes.body.error.code, 'DUPLICATE_CHALLAN_REF');

    // Reconciliation validations on existing draft dispatch
    const badNegReceived = await request(app)
      .put(`/api/companies/${companyAId}/breeder/dispatches/${dispatch1Id}`)
      .set('Authorization', `Bearer ${creatorNoApproveToken}`)
      .send({ quantityReceived: -1, transitBreakage: 0 });
    assert.equal(badNegReceived.status, 400);

    const badDecBreakage = await request(app)
      .put(`/api/companies/${companyAId}/breeder/dispatches/${dispatch1Id}`)
      .set('Authorization', `Bearer ${creatorNoApproveToken}`)
      .send({ quantityReceived: 5300, transitBreakage: 12.5 });
    assert.equal(badDecBreakage.status, 400);

    const exceedDispatched = await request(app)
      .put(`/api/companies/${companyAId}/breeder/dispatches/${dispatch1Id}`)
      .set('Authorization', `Bearer ${creatorNoApproveToken}`)
      .send({ quantityReceived: 5380, transitBreakage: 25 });
    assert.equal(exceedDispatched.status, 400);

    // Valid reconciliation (5385 + 15 = 5400)
    const validReconcile = await request(app)
      .put(`/api/companies/${companyAId}/breeder/dispatches/${dispatch1Id}`)
      .set('Authorization', `Bearer ${creatorNoApproveToken}`)
      .send({ quantityReceived: 5385, transitBreakage: 15 });
    assert.equal(validReconcile.status, 200);
    assert.equal(validReconcile.body.data.quantityReceived, 5385);
    assert.equal(validReconcile.body.data.transitBreakage, 15);

    // Second dispatch without challanRef + Draft Delete check
    const createRes2 = await request(app)
      .post(`/api/companies/${companyAId}/breeder/dispatches`)
      .set('Authorization', `Bearer ${creatorNoApproveToken}`)
      .send({
        flock: activeFlockId,
        destinationBranch: hatcheryBranchId,
        dispatchDate: '2026-12-15',
        quantityDispatched: 1800,
      });
    assert.equal(createRes2.status, 201);
    dispatch2Id = createRes2.body.data._id;
    assert.equal(createRes2.body.data.dispatchId, 'DSP-0002');
    assert.equal(createRes2.body.data.challanRef, '');

    const delDraftRes = await request(app)
      .delete(`/api/companies/${companyAId}/breeder/dispatches/${dispatch2Id}`)
      .set('Authorization', `Bearer ${creatorNoApproveToken}`);
    assert.equal(delDraftRes.status, 200);
    const deletedDoc = await BreederEggDispatch.findById(dispatch2Id);
    assert.equal(deletedDoc, null);
  });

  test('4. Draft -> Submit -> Approve Workflow, Edit Restrictions & Zero Inventory Stock Transfer', async () => {
    const hijackRes = await request(app)
      .put(`/api/companies/${companyAId}/breeder/dispatches/${dispatch1Id}`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({ status: 'approved' });
    assert.equal(hijackRes.status, 400);

    const submitRes = await request(app)
      .patch(`/api/companies/${companyAId}/breeder/dispatches/${dispatch1Id}/submit`)
      .set('Authorization', `Bearer ${creatorNoApproveToken}`);
    assert.equal(submitRes.status, 200);
    assert.equal(submitRes.body.data.status, 'pending_approval');

    const editPendingRes = await request(app)
      .put(`/api/companies/${companyAId}/breeder/dispatches/${dispatch1Id}`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({ quantityDispatched: 5000 });
    assert.equal(editPendingRes.status, 409);

    const delPendingRes = await request(app)
      .delete(`/api/companies/${companyAId}/breeder/dispatches/${dispatch1Id}`)
      .set('Authorization', `Bearer ${fullSupToken}`);
    assert.equal(delPendingRes.status, 409);

    const forbiddenApproveRes = await request(app)
      .patch(`/api/companies/${companyAId}/breeder/dispatches/${dispatch1Id}/approve`)
      .set('Authorization', `Bearer ${creatorNoApproveToken}`);
    assert.equal(forbiddenApproveRes.status, 403);

    const approveRes = await request(app)
      .patch(`/api/companies/${companyAId}/breeder/dispatches/${dispatch1Id}/approve`)
      .set('Authorization', `Bearer ${fullSupToken}`);
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.body.data.status, 'approved');
    assert.equal(approveRes.body.data.inventorySyncStatus, 'pending_integration');
    assert.equal(approveRes.body.data.inventoryVoucherRef, null);

    // Approved dispatch immutable against edit, delete, and re-approve
    const editApprovedRes = await request(app)
      .put(`/api/companies/${companyAId}/breeder/dispatches/${dispatch1Id}`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({ quantityReceived: 5000 });
    assert.equal(editApprovedRes.status, 409);

    const delApprovedRes = await request(app)
      .delete(`/api/companies/${companyAId}/breeder/dispatches/${dispatch1Id}`)
      .set('Authorization', `Bearer ${fullSupToken}`);
    assert.equal(delApprovedRes.status, 409);

    const reApproveRes = await request(app)
      .patch(`/api/companies/${companyAId}/breeder/dispatches/${dispatch1Id}/approve`)
      .set('Authorization', `Bearer ${fullSupToken}`);
    assert.equal(reApproveRes.status, 409);

    // Strictly verify ZERO stock transfer, movement, or inventory voucher mutation
    const [eggStockAfter, movementCount, invVoucherCount] = await Promise.all([
      StockItem.findById(eggStockItemId).lean(),
      StockMovement.countDocuments({ company: companyAId }),
      InventoryVoucher.countDocuments({ company: companyAId }),
    ]);
    assert.equal(eggStockAfter.currentStock, 10000);
    assert.equal(movementCount, 0);
    assert.equal(invVoucherCount, 0);
  });
});
