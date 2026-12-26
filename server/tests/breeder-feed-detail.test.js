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
import Warehouse from '../src/models/Warehouse.js';
import StockMovement from '../src/models/StockMovement.js';
import InventoryVoucher from '../src/models/InventoryVoucher.js';
import BreederTestInventoryMaster from '../src/models/BreederTestInventoryMaster.js';
import { ensureDefaultRoles, bootstrapSuperAdmin } from '../src/services/bootstrapService.js';
import { env } from '../src/config/env.js';
import { generateToken } from '../src/utils/token.js';
import { createCompanyAdminToken } from './helpers/companyAdminToken.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_breeder_feed_detail_test';
const TEST_PASS = 'FeedDetailPass123!';

describe('Breeder Operations – Shed Daily Feed Detail API, Workflow & Inventory Isolation', () => {
  let superAdminToken;
  let companyAdminToken;
  let companyAId;
  let companyBId;
  let branchAId;
  let branchBId;

  let fullSupToken;
  let readOnlySupToken;
  let creatorNoApproveToken;
  let accountantToken;

  let dailyLogId;
  let feedItem1Id;
  let feedItem2Id;
  let inactiveFeedItemId;
  let crossCoFeedItemId;
  let godown1Id;
  let inactiveGodownId;
  let crossCoGodownId;

  let singleFeedId;
  let batchFeedIds = [];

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
        name: 'MPWPCL Feed Co A',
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
        name: 'External Feed Co B',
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

    const branchA = await Branch.create({
      company: companyAId,
      name: 'Bhopal Farm Branch',
      code: 'BR-BPL-F1',
      status: 'active',
    });
    branchAId = branchA._id.toString();
    companyAdminToken = await createCompanyAdminToken([{ _id: companyAId }]);

    const branchB = await Branch.create({
      company: companyBId,
      name: 'Anand Farm Branch',
      code: 'BR-AND-F1',
      status: 'active',
    });
    branchBId = branchB._id.toString();

    const fullSupRole = await Role.create({
      name: 'Full Breeder Supervisor',
      key: `sup_feed_full_${companyAId}`,
      code: 'SUPERVISOR',
      company: companyAId,
      permissions: [
        'breeder_masters.read',
        'breeder_masters.create',
        'breeder_sheds.read',
        'breeder_sheds.create',
        'breeder_flocks.read',
        'breeder_flocks.create',
        'breeder_production.read',
        'breeder_production.create',
        'breeder_production.update',
        'breeder_production.approve',
      ],
      status: 'active',
    });

    const readSupRole = await Role.create({
      name: 'Read Only Breeder Supervisor',
      key: `sup_feed_read_${companyAId}`,
      code: 'SUP_READ',
      company: companyAId,
      permissions: ['breeder_production.read'],
      status: 'active',
    });

    const creatorSupRole = await Role.create({
      name: 'Entry Breeder Supervisor',
      key: `sup_feed_entry_${companyAId}`,
      code: 'SUP_ENTRY',
      company: companyAId,
      permissions: ['breeder_production.read', 'breeder_production.create', 'breeder_production.update'],
      status: 'active',
    });

    const accRole = await Role.create({
      name: 'Accountant Role',
      key: `acc_feed_${companyAId}`,
      code: 'ACC',
      company: companyAId,
      permissions: ['ledgers.read', 'vouchers.read'],
      status: 'active',
    });

    const fullSupUser = await User.create({
      name: 'Full Feed Supervisor',
      email: 'full.feed@mpwpcl.local',
      passwordHash: TEST_PASS,
      roles: [fullSupRole._id],
      assignedCompanies: [companyAId],
      assignedBranches: [branchA._id],
      allBranchesAccess: true,
      status: 'active',
    });
    await fullSupUser.populate('roles');
    fullSupToken = generateToken(fullSupUser);

    const readSupUser = await User.create({
      name: 'Read Feed Supervisor',
      email: 'read.feed@mpwpcl.local',
      passwordHash: TEST_PASS,
      roles: [readSupRole._id],
      assignedCompanies: [companyAId],
      allBranchesAccess: true,
      status: 'active',
    });
    await readSupUser.populate('roles');
    readOnlySupToken = generateToken(readSupUser);

    const creatorSupUser = await User.create({
      name: 'Entry Feed Supervisor',
      email: 'entry.feed@mpwpcl.local',
      passwordHash: TEST_PASS,
      roles: [creatorSupRole._id],
      assignedCompanies: [companyAId],
      allBranchesAccess: true,
      status: 'active',
    });
    await creatorSupUser.populate('roles');
    creatorNoApproveToken = generateToken(creatorSupUser);

    const accUser = await User.create({
      name: 'Accountant User',
      email: 'acc.feed@mpwpcl.local',
      passwordHash: TEST_PASS,
      roles: [accRole._id],
      assignedCompanies: [companyAId],
      allBranchesAccess: true,
      status: 'active',
    });
    await accUser.populate('roles');
    accountantToken = generateToken(accUser);

    // Seed Breed, Shed, Flock, and Daily Shed Performance Log
    const breedRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/breeds`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({ breedName: 'Cobb 430' });
    assert.equal(breedRes.status, 201);

    const shedRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/sheds`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({ shedName: 'Feed Shed 01', branch_id: branchAId, shedType: 'Deep Litter', capacityBirds: 4000, status: 'active' });
    assert.equal(shedRes.status, 201);
    const shedId = shedRes.body.data._id;

    const flockRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/flocks`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({
        flockName: 'Feed Batch 01',
        breed: breedRes.body.data._id,
        placementDate: '2026-06-01',
        openingMaleCount: 100,
        openingFemaleCount: 1000,
        liveMaleCount: 100,
        liveFemaleCount: 1000,
        currentSheds: [{ shed: shedId, maleCount: 100, femaleCount: 1000 }],
      });
    assert.equal(flockRes.status, 201);

    const dailyRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/daily-logs`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({
        logDate: '2026-12-14',
        shed: shedId,
        flock: flockRes.body.data._id,
        mortalityFemale: 2,
        mortalityMale: 0,
      });
    assert.equal(dailyRes.status, 201);
    dailyLogId = dailyRes.body.data._id;

    // Seed Inventory StockItem & Warehouse records (no Inventory transactions)
    const [wh1, whInactive, whCross, fi1, fi2, fiInactive, fiCross] = await Promise.all([
      Warehouse.create({ company: companyAId, branch: branchAId, name: 'Finished Feed Godown', code: 'WH-FEED-1', status: 'active' }),
      Warehouse.create({ company: companyAId, branch: branchAId, name: 'Closed Godown', code: 'WH-OLD', status: 'inactive' }),
      Warehouse.create({ company: companyBId, branch: branchBId, name: 'External Godown', code: 'WH-EXT', status: 'active' }),
      StockItem.create({ company: companyAId, name: 'Breeder Starter Mash', code: 'FEED-001', currentStock: 5000, status: 'active' }),
      StockItem.create({ company: companyAId, name: 'Breeder Layer Pellet', code: 'FEED-002', currentStock: 3000, status: 'active' }),
      StockItem.create({ company: companyAId, name: 'Discontinued Feed', code: 'FEED-OLD', currentStock: 100, status: 'inactive' }),
      StockItem.create({ company: companyBId, name: 'External Feed', code: 'FEED-EXT', currentStock: 2000, status: 'active' }),
    ]);

    godown1Id = wh1._id.toString();
    inactiveGodownId = whInactive._id.toString();
    crossCoGodownId = whCross._id.toString();
    feedItem1Id = fi1._id.toString();
    feedItem2Id = fi2._id.toString();
    inactiveFeedItemId = fiInactive._id.toString();
    crossCoFeedItemId = fiCross._id.toString();
  });

  after(async () => {
    await mongoose.connection.dropDatabase().catch(() => {});
    await disconnectDB();
  });

  test('1. RBAC, Authentication, Company & Branch Scoping', async () => {
    const unauth = await request(app).get(`/api/companies/${companyAId}/breeder/feed-details`);
    assert.equal(unauth.status, 401);

    const sa = await request(app)
      .get(`/api/companies/${companyAId}/breeder/feed-details`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(sa.status, 403);

    const acc = await request(app)
      .get(`/api/companies/${companyAId}/breeder/feed-details`)
      .set('Authorization', `Bearer ${accountantToken}`);
    assert.equal(acc.status, 403);

    const crossCo = await request(app)
      .get(`/api/companies/${companyBId}/breeder/feed-details`)
      .set('Authorization', `Bearer ${fullSupToken}`);
    assert.equal(crossCo.status, 403);

    const badBranch = await request(app)
      .get(`/api/companies/${companyAId}/breeder/feed-details`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .set('X-Branch-Id', branchBId);
    assert.equal(badBranch.status, 400);

    const readList = await request(app)
      .get(`/api/companies/${companyAId}/breeder/feed-details`)
      .set('Authorization', `Bearer ${readOnlySupToken}`);
    assert.equal(readList.status, 200);

    const readCreate = await request(app)
      .post(`/api/companies/${companyAId}/breeder/feed-details`)
      .set('Authorization', `Bearer ${readOnlySupToken}`)
      .send({ dailyLog: dailyLogId, feedItem: feedItem1Id, godown: godown1Id, quantity: 50, unit: 'Kg' });
    assert.equal(readCreate.status, 403);
  });

  test('2. Validations: rejects fake/invalid/inactive/cross-company masters, non-positive qty, invalid unit', async () => {
    // Non-ObjectId fake feedItem
    const fakeFeed = await request(app)
      .post(`/api/companies/${companyAId}/breeder/feed-details`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({ dailyLog: dailyLogId, feedItem: 'TEMP_FEED_01', godown: godown1Id, quantity: 50, unit: 'Kg' });
    assert.equal(fakeFeed.status, 400);

    // Inactive feedItem & inactive godown
    const inactiveItem = await request(app)
      .post(`/api/companies/${companyAId}/breeder/feed-details`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({ dailyLog: dailyLogId, feedItem: inactiveFeedItemId, godown: godown1Id, quantity: 50, unit: 'Kg' });
    assert.equal(inactiveItem.status, 400);

    const inactiveWh = await request(app)
      .post(`/api/companies/${companyAId}/breeder/feed-details`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({ dailyLog: dailyLogId, feedItem: feedItem1Id, godown: inactiveGodownId, quantity: 50, unit: 'Kg' });
    assert.equal(inactiveWh.status, 400);

    // Cross-company feedItem & godown
    const crossItem = await request(app)
      .post(`/api/companies/${companyAId}/breeder/feed-details`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({ dailyLog: dailyLogId, feedItem: crossCoFeedItemId, godown: godown1Id, quantity: 50, unit: 'Kg' });
    assert.equal(crossItem.status, 400);

    const crossWh = await request(app)
      .post(`/api/companies/${companyAId}/breeder/feed-details`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({ dailyLog: dailyLogId, feedItem: feedItem1Id, godown: crossCoGodownId, quantity: 50, unit: 'Kg' });
    assert.equal(crossWh.status, 400);

    // Zero or negative quantity
    const zeroQty = await request(app)
      .post(`/api/companies/${companyAId}/breeder/feed-details`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({ dailyLog: dailyLogId, feedItem: feedItem1Id, godown: godown1Id, quantity: 0, unit: 'Kg' });
    assert.equal(zeroQty.status, 400);

    // Invalid unit
    const badUnit = await request(app)
      .post(`/api/companies/${companyAId}/breeder/feed-details`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({ dailyLog: dailyLogId, feedItem: feedItem1Id, godown: godown1Id, quantity: 25, unit: 'Buckets' });
    assert.equal(badUnit.status, 400);
  });

  test('3. Multiple Feed Details linked to one Daily Shed Log (single + batch) & filtering', async () => {
    // Single create (even if client passes status: 'approved', forced to 'draft')
    const singleRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/feed-details`)
      .set('Authorization', `Bearer ${creatorNoApproveToken}`)
      .send({
        dailyLog: dailyLogId,
        feedItem: feedItem1Id,
        godown: godown1Id,
        quantity: 120.5,
        unit: 'Kg',
        feedingShift: 'Morning',
        remarks: 'Morning mash ration',
        status: 'approved',
      });
    assert.equal(singleRes.status, 201);
    singleFeedId = singleRes.body.data._id;
    assert.equal(singleRes.body.data.status, 'draft');
    assert.equal(singleRes.body.data.logDateKey, '2026-12-14');
    assert.equal(singleRes.body.data.inventorySyncStatus, 'pending_integration');

    // Batch create 2 additional feed records linked to the SAME dailyLogId
    const batchRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/feed-details/batch`)
      .set('Authorization', `Bearer ${creatorNoApproveToken}`)
      .send({
        dailyLog: dailyLogId,
        lines: [
          {
            feedItem: feedItem2Id,
            godown: godown1Id,
            quantity: 3,
            unit: 'Bags',
            feedingShift: 'Evening',
            remarks: 'Evening pellets',
          },
          {
            feedItem: feedItem1Id,
            godown: godown1Id,
            quantity: 45,
            unit: 'Kg',
            feedingShift: 'Afternoon',
          },
        ],
      });
    assert.equal(batchRes.status, 201);
    assert.equal(batchRes.body.data.count, 2);
    batchFeedIds = batchRes.body.data.feedDetails.map((d) => d._id);

    // Filter by dailyLogId returns all 3 linked feed records
    const listByLog = await request(app)
      .get(`/api/companies/${companyAId}/breeder/feed-details?dailyLogId=${dailyLogId}`)
      .set('Authorization', `Bearer ${fullSupToken}`);
    assert.equal(listByLog.status, 200);
    assert.equal(listByLog.body.data.feedDetails.length, 3);
    assert.equal(listByLog.body.data.stats.draft, 3);
  });

  test('4. Draft -> Submit -> Approve Workflow, Edit/Delete Locks & Zero Inventory Stock Mutation', async () => {
    // Edit draft succeeds
    const editRes = await request(app)
      .put(`/api/companies/${companyAId}/breeder/feed-details/${singleFeedId}`)
      .set('Authorization', `Bearer ${creatorNoApproveToken}`)
      .send({ quantity: 135, remarks: 'Adjusted morning mash' });
    assert.equal(editRes.status, 200);
    assert.equal(editRes.body.data.quantity, 135);

    // Submit draft -> pending_approval
    const submitRes = await request(app)
      .patch(`/api/companies/${companyAId}/breeder/feed-details/${singleFeedId}/submit`)
      .set('Authorization', `Bearer ${creatorNoApproveToken}`);
    assert.equal(submitRes.status, 200);
    assert.equal(submitRes.body.data.status, 'pending_approval');

    // Pending approval cannot be edited or deleted
    const editPending = await request(app)
      .put(`/api/companies/${companyAId}/breeder/feed-details/${singleFeedId}`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({ quantity: 140 });
    assert.equal(editPending.status, 409);
    assert.equal(editPending.body.error.code, 'PENDING_APPROVAL_LOCKED');

    const delPending = await request(app)
      .delete(`/api/companies/${companyAId}/breeder/feed-details/${singleFeedId}`)
      .set('Authorization', `Bearer ${fullSupToken}`);
    assert.equal(delPending.status, 409);

    // Entry supervisor without .approve cannot approve (403)
    const forbiddenApprove = await request(app)
      .patch(`/api/companies/${companyAId}/breeder/feed-details/${singleFeedId}/approve`)
      .set('Authorization', `Bearer ${creatorNoApproveToken}`);
    assert.equal(forbiddenApprove.status, 403);

    // Supervisor WITH breeder_production.approve approves
    const approveRes = await request(app)
      .patch(`/api/companies/${companyAId}/breeder/feed-details/${singleFeedId}/approve`)
      .set('Authorization', `Bearer ${fullSupToken}`);
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.body.data.status, 'approved');
    assert.equal(approveRes.body.data.inventorySyncStatus, 'pending_integration');
    assert.equal(approveRes.body.data.inventoryVoucherRef, null);

    // Approved record cannot be edited, deleted, or re-approved
    const editApproved = await request(app)
      .put(`/api/companies/${companyAId}/breeder/feed-details/${singleFeedId}`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({ quantity: 100 });
    assert.equal(editApproved.status, 409);
    assert.equal(editApproved.body.error.code, 'IMMUTABLE_APPROVED_RECORD');

    const delApproved = await request(app)
      .delete(`/api/companies/${companyAId}/breeder/feed-details/${singleFeedId}`)
      .set('Authorization', `Bearer ${fullSupToken}`);
    assert.equal(delApproved.status, 409);

    // Draft record can be deleted
    const delDraft = await request(app)
      .delete(`/api/companies/${companyAId}/breeder/feed-details/${batchFeedIds[1]}`)
      .set('Authorization', `Bearer ${creatorNoApproveToken}`);
    assert.equal(delDraft.status, 200);

    // Verify Inventory is completely untouched (no stock deduction, no StockMovement, no InventoryVoucher)
    const [fi1After, fi2After, moveCount, voucherCount] = await Promise.all([
      StockItem.findById(feedItem1Id).lean(),
      StockItem.findById(feedItem2Id).lean(),
      StockMovement.countDocuments({ company: companyAId }),
      InventoryVoucher.countDocuments({ company: companyAId }),
    ]);
    assert.equal(fi1After.currentStock, 5000);
    assert.equal(fi2After.currentStock, 3000);
    assert.equal(moveCount, 0);
    assert.equal(voucherCount, 0);
  });

  test('5. Breeder-only operator fetches real Inventory Feed Items & Godowns via /feed-details/master-options and saves TEST record', async () => {
    // Create clearly labelled TEST Inventory records through Mongoose masters (simulating Inventory setup)
    const [testWh, testFeed] = await Promise.all([
      Warehouse.create({
        company: companyAId,
        branch: branchAId,
        name: 'TEST - Poultry Feed Store',
        code: 'TEST-WH-FD',
        status: 'active',
      }),
      StockItem.create({
        company: companyAId,
        name: 'TEST - Breeder Pre-Lay Feed',
        code: 'TEST-FEED-99',
        currentStock: 1000,
        status: 'active',
      }),
    ]);

    // Entry supervisor WITHOUT ledgers.read / companies.read MUST succeed via /feed-details/master-options
    const optRes = await request(app)
      .get(`/api/companies/${companyAId}/breeder/feed-details/master-options`)
      .set('Authorization', `Bearer ${creatorNoApproveToken}`)
      .set('X-Branch-Id', branchAId);
    assert.equal(optRes.status, 200);
    const fetchedFeed = optRes.body.data.feedItems.find((i) => String(i._id) === String(testFeed._id));
    const fetchedWh = optRes.body.data.godowns.find((g) => String(g._id) === String(testWh._id));
    assert.ok(fetchedFeed);
    assert.ok(fetchedWh);

    const saveRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/feed-details`)
      .set('Authorization', `Bearer ${creatorNoApproveToken}`)
      .set('X-Branch-Id', branchAId)
      .send({
        dailyLog: dailyLogId,
        feedItem: fetchedFeed._id,
        godown: fetchedWh._id,
        quantity: 75,
        unit: 'Kg',
      });
    assert.equal(saveRes.status, 201);
    assert.equal(String(saveRes.body.data.feedItem._id), String(testFeed._id));
    assert.equal(String(saveRes.body.data.godown._id), String(testWh._id));
  });

  test('6. Temporary TEST Feed Items & Godowns are closed by default, work only when BREEDER_ALLOW_TEST_MASTERS=true, and hydrate historical records after closing', async () => {
    const stockItemsBefore = await StockItem.countDocuments({ company: companyAId });
    const warehousesBefore = await Warehouse.countDocuments({ company: companyAId });

    const prevFlagOuter = process.env.BREEDER_ALLOW_TEST_MASTERS;
    delete process.env.BREEDER_ALLOW_TEST_MASTERS;

    // Closed by default when BREEDER_ALLOW_TEST_MASTERS is unset
    const defaultClosedRes = await request(app)
      .get(`/api/companies/${companyAId}/breeder/feed-details/master-options`)
      .set('Authorization', `Bearer ${creatorNoApproveToken}`)
      .set('X-Branch-Id', branchAId);
    assert.equal(defaultClosedRes.status, 200);
    assert.equal(defaultClosedRes.body.data.testingModeEnabled, false);
    assert.equal(defaultClosedRes.body.data.feedItems.some((i) => i.isTestMaster), false);
    assert.equal(defaultClosedRes.body.data.godowns.some((g) => g.isTestMaster), false);

    process.env.BREEDER_ALLOW_TEST_MASTERS = 'true';
    try {
      // Fetch master options — designated TEST options are seeded strictly into BreederTestInventoryMaster
      const optRes = await request(app)
        .get(`/api/companies/${companyAId}/breeder/feed-details/master-options`)
        .set('Authorization', `Bearer ${creatorNoApproveToken}`)
        .set('X-Branch-Id', branchAId);
      assert.equal(optRes.status, 200);
      assert.equal(optRes.body.data.testingModeEnabled, true);

    const expectedFeeds = [
      'TEST - Pre-Starter Feed',
      'TEST - Starter Feed',
      'TEST - Layer Feed',
    ];
    const expectedGodowns = [
      'TEST - Main Feed Godown',
      'TEST - Breeder Feed Store',
    ];

    for (const feedName of expectedFeeds) {
      const match = optRes.body.data.feedItems.find((i) => i.name === feedName);
      assert.ok(match, `Missing test feed option: ${feedName}`);
      assert.equal(match.isTestMaster, true);
      assert.ok(mongoose.Types.ObjectId.isValid(match._id));
    }
    for (const gdnName of expectedGodowns) {
      const match = optRes.body.data.godowns.find((g) => g.name === gdnName);
      assert.ok(match, `Missing test godown option: ${gdnName}`);
      assert.equal(match.isTestMaster, true);
      assert.ok(mongoose.Types.ObjectId.isValid(match._id));
    }

    // Production StockItem & Warehouse collections must NOT have been touched
    const [stockItemsAfter, warehousesAfter, testMasterCount] = await Promise.all([
      StockItem.countDocuments({ company: companyAId }),
      Warehouse.countDocuments({ company: companyAId }),
      BreederTestInventoryMaster.countDocuments({ company: companyAId }),
    ]);
    assert.equal(stockItemsAfter, stockItemsBefore);
    assert.equal(warehousesAfter, warehousesBefore);
    assert.equal(testMasterCount, 5); // 3 feed items + 2 godowns seeded for feed master-options

    const testFeedOpt = optRes.body.data.feedItems.find((i) => i.name === 'TEST - Starter Feed');
    const testGdnOpt = optRes.body.data.godowns.find((g) => g.name === 'TEST - Main Feed Godown');

    // Create, submit, and approve a Feed Detail using the designated test options
    const createTestRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/feed-details`)
      .set('Authorization', `Bearer ${creatorNoApproveToken}`)
      .set('X-Branch-Id', branchAId)
      .send({
        dailyLog: dailyLogId,
        feedItem: testFeedOpt._id,
        godown: testGdnOpt._id,
        quantity: 60,
        unit: 'Kg',
        remarks: 'Temporary test master consumption entry',
      });
    assert.equal(createTestRes.status, 201);
    assert.equal(createTestRes.body.data.isTestRecord, true);
    assert.equal(createTestRes.body.data.feedItemSource, 'test_master');
    assert.equal(createTestRes.body.data.godownSource, 'test_master');
    assert.equal(createTestRes.body.data.inventorySyncStatus, 'not_applicable');
    assert.equal(createTestRes.body.data.feedItem.name, 'TEST - Starter Feed');
    assert.equal(createTestRes.body.data.feedItem.isTestMaster, true);
    assert.equal(createTestRes.body.data.godown.name, 'TEST - Main Feed Godown');
    assert.equal(createTestRes.body.data.godown.isTestMaster, true);

    const testFeedRecId = createTestRes.body.data._id;

    // Cross-company isolation: company B cannot use company A's test master IDs
    // (tested implicitly by strict company scoping in validateFeedItemAndGodown)
    const submitTestRes = await request(app)
      .patch(`/api/companies/${companyAId}/breeder/feed-details/${testFeedRecId}/submit`)
      .set('Authorization', `Bearer ${creatorNoApproveToken}`);
    assert.equal(submitTestRes.status, 200);
    assert.equal(submitTestRes.body.data.feedItem.name, 'TEST - Starter Feed');

    const approveTestRes = await request(app)
      .patch(`/api/companies/${companyAId}/breeder/feed-details/${testFeedRecId}/approve`)
      .set('Authorization', `Bearer ${fullSupToken}`);
    assert.equal(approveTestRes.status, 200);
    assert.equal(approveTestRes.body.data.status, 'approved');
    assert.equal(approveTestRes.body.data.isTestRecord, true);
    assert.equal(approveTestRes.body.data.inventorySyncStatus, 'not_applicable');
    assert.equal(approveTestRes.body.data.inventoryVoucherRef, null);

    // Consolidated report must hydrate the approved test feed item without crashing or nulling
    const reportRes = await request(app)
      .get(`/api/companies/${companyAId}/breeder/reports/consolidated?date=2026-12-14`)
      .set('Authorization', `Bearer ${companyAdminToken}`)
      .set('X-Branch-Id', branchAId);
    assert.equal(reportRes.status, 200);
    const reportFeedLine = reportRes.body.data.sections.feedAndMedicineSummary.feedByItem.find(
      (item) => item.feedItemName === 'TEST - Starter Feed'
    );
    assert.ok(reportFeedLine, 'Approved test feed item must hydrate in consolidated report');
    assert.equal(reportFeedLine.totalQuantity, 60);

    // Ensure zero Inventory side effects
    const [moveCountAfterTest, voucherCountAfterTest] = await Promise.all([
      StockMovement.countDocuments({ company: companyAId }),
      InventoryVoucher.countDocuments({ company: companyAId }),
    ]);
    assert.equal(moveCountAfterTest, 0);
    assert.equal(voucherCountAfterTest, 0);

    // Disabling BREEDER_ALLOW_TEST_MASTERS removes test options, blocks new test saves, and preserves old record hydration
    const prevFlag = process.env.BREEDER_ALLOW_TEST_MASTERS;
    process.env.BREEDER_ALLOW_TEST_MASTERS = 'false';
    try {
      const disabledOptsRes = await request(app)
        .get(`/api/companies/${companyAId}/breeder/feed-details/master-options`)
        .set('Authorization', `Bearer ${creatorNoApproveToken}`)
        .set('X-Branch-Id', branchAId);
      assert.equal(disabledOptsRes.status, 200);
      assert.equal(disabledOptsRes.body.data.testingModeEnabled, false);
      assert.equal(disabledOptsRes.body.data.feedItems.some((i) => i.isTestMaster), false);
      assert.equal(disabledOptsRes.body.data.godowns.some((g) => g.isTestMaster), false);

      const rejectedRes = await request(app)
        .post(`/api/companies/${companyAId}/breeder/feed-details`)
        .set('Authorization', `Bearer ${creatorNoApproveToken}`)
        .set('X-Branch-Id', branchAId)
        .send({
          dailyLog: dailyLogId,
          feedItem: testFeedOpt._id,
          godown: testGdnOpt._id,
          quantity: 15,
          unit: 'Kg',
        });
      assert.equal(rejectedRes.status, 400);

      // Historical saved test records remain readable & hydrated even when test mode is turned off
      const [listRes, getRes] = await Promise.all([
        request(app)
          .get(`/api/companies/${companyAId}/breeder/feed-details`)
          .set('Authorization', `Bearer ${readOnlySupToken}`),
        request(app)
          .get(`/api/companies/${companyAId}/breeder/feed-details/${testFeedRecId}`)
          .set('Authorization', `Bearer ${readOnlySupToken}`),
      ]);
      assert.equal(listRes.status, 200);
      const listMatch = listRes.body.data.feedDetails.find((r) => String(r._id) === String(testFeedRecId));
      assert.ok(listMatch);
      assert.equal(listMatch.feedItem.name, 'TEST - Starter Feed');
      assert.equal(listMatch.godown.name, 'TEST - Main Feed Godown');
      assert.equal(listMatch.isTestRecord, true);

      assert.equal(getRes.status, 200);
      assert.equal(getRes.body.data.feedItem.name, 'TEST - Starter Feed');
      assert.equal(getRes.body.data.godown.name, 'TEST - Main Feed Godown');
    } finally {
      if (prevFlag === undefined) {
        delete process.env.BREEDER_ALLOW_TEST_MASTERS;
      } else {
        process.env.BREEDER_ALLOW_TEST_MASTERS = prevFlag;
      }
    }
    } finally {
      if (prevFlagOuter === undefined) {
        delete process.env.BREEDER_ALLOW_TEST_MASTERS;
      } else {
        process.env.BREEDER_ALLOW_TEST_MASTERS = prevFlagOuter;
      }
    }
  });
});
