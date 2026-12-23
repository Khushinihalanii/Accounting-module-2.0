import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import Company from '../src/models/Company.js';
import Branch from '../src/models/Branch.js';
import Employee from '../src/models/Employee.js';
import Vendor from '../src/models/Vendor.js';
import HatcheryMachine from '../src/models/HatcheryMachine.js';
import HatcheryIncubationSetting from '../src/models/HatcheryIncubationSetting.js';
import HatcheryTestInventoryMaster from '../src/models/HatcheryTestInventoryMaster.js';
import HatcheryEggInward from '../src/models/HatcheryEggInward.js';
import HatcheryPullout from '../src/models/HatcheryPullout.js';
import OperationalBatch from '../src/models/OperationalBatch.js';
import CostCentre from '../src/models/CostCentre.js';
import AuditLog from '../src/models/AuditLog.js';
import StockMovement from '../src/models/StockMovement.js';
import InventoryVoucher from '../src/models/InventoryVoucher.js';
import Voucher from '../src/models/Voucher.js';
import { ensureDefaultRoles, bootstrapSuperAdmin } from '../src/services/bootstrapService.js';
import { HATCHERY_ALL_PERMISSIONS } from '../src/config/modulesRegistry.js';

function buildIsolatedTestDbUri() {
  const baseUri = process.env.MONGODB_URI_TEST || env.mongodbUri;
  return baseUri.replace(/\/([^/?]+)(\?|$)/, '/accouting_erp_hatchery_p3_test$2');
}

describe('Hatchery Module – Phase 3: Incubation Lifecycle', () => {
  let superAdminToken;
  let companyAId;
  let anuppurBranchId;
  let jamaniBranchId;

  let anuppurManagerToken;
  let jamaniManagerToken;
  let accountantToken;

  let anuppurEmpId;
  let jamaniEmpId;
  let vendorId;

  let setterSmallId;
  let hatcherSmallId;
  let jamaniSetterId;
  let settingId;
  let fumigantId;

  let approvedInward1Id;
  let approvedInward2Id;
  let draftInwardId;
  let jamaniInwardId;

  before(async () => {
    if (mongoose.connection.readyState === 1) {
      await disconnectDB();
    }
    await connectDB(buildIsolatedTestDbUri());
    await mongoose.connection.dropDatabase();
    await ensureDefaultRoles();

    await bootstrapSuperAdmin({
      name: 'Super Administrator',
      email: 'Admin@fids.local',
      password: 'superadmin',
      setupKey: env.superAdminSetupKey,
    });

    const saLogin = await request(app).post('/api/auth/login').send({
      email: 'Admin@fids.local',
      password: 'superadmin',
    });
    assert.equal(saLogin.status, 200);
    superAdminToken = saLogin.body.data.token;

    const comp = await Company.create({
      name: 'MP Agro & Poultry Feeds Pvt. Ltd. (P3 Incubation Test)',
      country: 'India',
      state: 'Madhya Pradesh',
      city: 'Anuppur',
      financialYearFrom: new Date('2026-04-01'),
      booksBeginningFrom: new Date('2026-04-01'),
      currencyCode: 'INR',
      currencySymbol: '₹',
      status: 'active',
    });
    companyAId = comp._id.toString();

    const [anuppurBranch, jamaniBranch] = await Promise.all([
      Branch.create({
        company: companyAId,
        name: 'Anuppur Hatchery Branch',
        code: 'ANU-001',
        status: 'active',
      }),
      Branch.create({
        company: companyAId,
        name: 'Jamani Hatchery Unit',
        code: 'JAM-001',
        status: 'active',
      }),
    ]);
    anuppurBranchId = anuppurBranch._id.toString();
    jamaniBranchId = jamaniBranch._id.toString();

    const suffix = companyAId.slice(-6).toLowerCase();
    const [hatcheryManagerRole, accountantRole] = await Promise.all([
      Role.create({
        name: 'Hatchery Manager',
        key: `c_${suffix}_hatchery_manager`,
        code: 'HATCHERY_MANAGER',
        department: 'Hatchery Operations',
        permissions: [...HATCHERY_ALL_PERMISSIONS],
        schemaVersion: 2,
        isSystem: false,
        status: 'active',
        company: companyAId,
      }),
      Role.create({
        name: 'Accountant',
        key: `c_${suffix}_accountant`,
        code: 'ACCOUNTANT',
        permissions: ['dashboard.read', 'ledgers.read', 'vouchers.read'],
        schemaVersion: 2,
        isSystem: false,
        status: 'active',
        company: companyAId,
      }),
    ]);

    await Promise.all([
      User.create({
        name: 'Anuppur Hatchery Manager',
        email: 'hatchery.anuppur@mpwpcl.local',
        passwordHash: 'Hatchery@123',
        roles: [hatcheryManagerRole._id],
        assignedCompanies: [companyAId],
        assignedBranches: [anuppurBranchId],
        defaultBranch: anuppurBranchId,
        allBranchesAccess: false,
        dataAccessScope: 'own_branch',
        status: 'active',
      }),
      User.create({
        name: 'Jamani Hatchery Manager',
        email: 'hatchery.jamani@mpwpcl.local',
        passwordHash: 'Hatchery@123',
        roles: [hatcheryManagerRole._id],
        assignedCompanies: [companyAId],
        assignedBranches: [jamaniBranchId],
        defaultBranch: jamaniBranchId,
        allBranchesAccess: false,
        dataAccessScope: 'own_branch',
        status: 'active',
      }),
      User.create({
        name: 'ERP Accountant',
        email: 'accountant@mpwpcl.local',
        passwordHash: 'Account@123',
        roles: [accountantRole._id],
        assignedCompanies: [companyAId],
        assignedBranches: [anuppurBranchId],
        defaultBranch: anuppurBranchId,
        allBranchesAccess: false,
        status: 'active',
      }),
    ]);

    const [anuLogin, jamLogin, accLogin] = await Promise.all([
      request(app).post('/api/auth/login').send({
        email: 'hatchery.anuppur@mpwpcl.local',
        password: 'Hatchery@123',
      }),
      request(app).post('/api/auth/login').send({
        email: 'hatchery.jamani@mpwpcl.local',
        password: 'Hatchery@123',
      }),
      request(app).post('/api/auth/login').send({
        email: 'accountant@mpwpcl.local',
        password: 'Account@123',
      }),
    ]);
    anuppurManagerToken = anuLogin.body.data.token;
    jamaniManagerToken = jamLogin.body.data.token;
    accountantToken = accLogin.body.data.token;

    const [empAnu, empJam, vendor, setterAnu, hatcherAnu, setterJam, settingAnu, fumigantAnu] =
      await Promise.all([
        Employee.create({
          companyId: companyAId,
          branchId: anuppurBranchId,
          employeeCode: 'ANU-EMP-001',
          fullName: 'Anuppur Hatchery Operator',
          employmentStatus: 'Active',
        }),
        Employee.create({
          companyId: companyAId,
          branchId: jamaniBranchId,
          employeeCode: 'JAM-EMP-001',
          fullName: 'Jamani Hatchery Operator',
          employmentStatus: 'Active',
        }),
        Vendor.create({
          companyId: companyAId,
          branchId: null,
          vendorCode: 'PTY-EXT-001',
          vendorName: 'External Broiler Egg Farm',
          partyRole: 'Supplier',
          status: 'Active',
        }),
        HatcheryMachine.create({
          company: companyAId,
          branch: anuppurBranchId,
          machineCode: 'ANU-MAC-001',
          machineName: 'Anuppur Setter S1',
          machineType: 'Setter',
          eggCapacity: 1200,
          trayCapacity: 10,
          eggsPerTray: 120,
          status: 'active',
        }),
        HatcheryMachine.create({
          company: companyAId,
          branch: anuppurBranchId,
          machineCode: 'ANU-MAC-002',
          machineName: 'Anuppur Hatcher H1',
          machineType: 'Hatcher',
          eggCapacity: 900,
          trayCapacity: 10,
          eggsPerTray: 90,
          status: 'active',
        }),
        HatcheryMachine.create({
          company: companyAId,
          branch: jamaniBranchId,
          machineCode: 'JAM-MAC-001',
          machineName: 'Jamani Setter J1',
          machineType: 'Setter',
          eggCapacity: 2000,
          trayCapacity: 20,
          eggsPerTray: 100,
          status: 'active',
        }),
        HatcheryIncubationSetting.create({
          company: companyAId,
          branch: anuppurBranchId,
          settingCode: 'ANU-SET-001',
          settingName: 'Cobb Standard Profile',
          tempUnit: 'C',
          setterTemperature: 37.5,
          setterTemperatureMin: 37.2,
          setterTemperatureMax: 37.8,
          setterHumidityPct: 55,
          setterHumidityMinPct: 50,
          setterHumidityMaxPct: 60,
          hatcherTemperature: 37.0,
          hatcherTemperatureMin: 36.8,
          hatcherTemperatureMax: 37.3,
          hatcherHumidityPct: 70,
          hatcherHumidityMinPct: 65,
          hatcherHumidityMaxPct: 75,
          turningIntervalMinutes: 60,
          expectedCandlingDay: 7,
          expectedTransferDay: 18,
          expectedHatchDay: 21,
          ventilationCo2MaxPpm: 3000,
          isDefault: true,
          status: 'active',
        }),
        HatcheryTestInventoryMaster.create({
          company: companyAId,
          branch: anuppurBranchId,
          optionType: 'fumigant_item',
          code: 'ANU-HTI-001',
          name: 'Formalin 40% Solution',
          defaultUnit: 'mL',
          isTestMaster: true,
          status: 'active',
        }),
      ]);

    anuppurEmpId = empAnu._id.toString();
    jamaniEmpId = empJam._id.toString();
    vendorId = vendor._id.toString();
    setterSmallId = setterAnu._id.toString();
    hatcherSmallId = hatcherAnu._id.toString();
    jamaniSetterId = setterJam._id.toString();
    settingId = settingAnu._id.toString();
    fumigantId = fumigantAnu._id.toString();

    // Seed Phase 2 Egg Inwards (2 approved Anuppur inwards, 1 draft Anuppur inward, 1 approved Jamani inward)
    const [inw1, inw2, inwDraft, inwJam] = await Promise.all([
      request(app)
        .post(`/api/companies/${companyAId}/hatchery/egg-inwards`)
        .set('Authorization', `Bearer ${anuppurManagerToken}`)
        .send({
          branchId: anuppurBranchId,
          inwardDate: '2026-12-20',
          sourceType: 'external_supplier',
          supplierVendor: vendorId,
          eggsReceived: 800,
          transitBrokenEggs: 20,
          otherRejectedEggs: 10,
        }),
      request(app)
        .post(`/api/companies/${companyAId}/hatchery/egg-inwards`)
        .set('Authorization', `Bearer ${anuppurManagerToken}`)
        .send({
          branchId: anuppurBranchId,
          inwardDate: '2026-12-20',
          sourceType: 'external_supplier',
          supplierVendor: vendorId,
          eggsReceived: 600,
          transitBrokenEggs: 0,
          otherRejectedEggs: 0,
        }),
      request(app)
        .post(`/api/companies/${companyAId}/hatchery/egg-inwards`)
        .set('Authorization', `Bearer ${anuppurManagerToken}`)
        .send({
          branchId: anuppurBranchId,
          inwardDate: '2026-12-21',
          sourceType: 'external_supplier',
          supplierVendor: vendorId,
          eggsReceived: 300,
          transitBrokenEggs: 0,
          otherRejectedEggs: 0,
        }),
      request(app)
        .post(`/api/companies/${companyAId}/hatchery/egg-inwards`)
        .set('Authorization', `Bearer ${jamaniManagerToken}`)
        .send({
          branchId: jamaniBranchId,
          inwardDate: '2026-12-20',
          sourceType: 'external_supplier',
          supplierVendor: vendorId,
          eggsReceived: 500,
          transitBrokenEggs: 0,
          otherRejectedEggs: 0,
        }),
    ]);

    approvedInward1Id = inw1.body.data.inward._id;
    approvedInward2Id = inw2.body.data.inward._id;
    draftInwardId = inwDraft.body.data.inward._id;
    jamaniInwardId = inwJam.body.data.inward._id;

    await Promise.all([
      request(app)
        .patch(`/api/companies/${companyAId}/hatchery/egg-inwards/${approvedInward1Id}/approve`)
        .set('Authorization', `Bearer ${anuppurManagerToken}`),
      request(app)
        .patch(`/api/companies/${companyAId}/hatchery/egg-inwards/${approvedInward2Id}/approve`)
        .set('Authorization', `Bearer ${anuppurManagerToken}`),
      request(app)
        .patch(`/api/companies/${companyAId}/hatchery/egg-inwards/${jamaniInwardId}/approve`)
        .set('Authorization', `Bearer ${jamaniManagerToken}`),
    ]);
  });

  after(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await disconnectDB();
    }
  });

  let grading1Id;
  let grading2Id;
  let batch1Id;

  test('1. Egg Grading & Fumigation: Validations, No Double Processing, and Zero Stock Deduction', async () => {
    // Accountant rejected
    assert.equal(
      (
        await request(app)
          .get(`/api/companies/${companyAId}/hatchery/egg-gradings`)
          .set('Authorization', `Bearer ${accountantToken}`)
      ).status,
      403
    );

    // Reject unapproved/draft inward
    const draftInwRes = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/egg-gradings`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({
        branchId: anuppurBranchId,
        gradingDate: '2026-12-21',
        eggInward: draftInwardId,
        totalEggsProcessed: 300,
        settableEggs: 280,
        crackedEggs: 20,
      });
    assert.equal(draftInwRes.status, 400);

    // Reject category reconciliation mismatch
    const mismatchRes = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/egg-gradings`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({
        branchId: anuppurBranchId,
        gradingDate: '2026-12-21',
        eggInward: approvedInward1Id,
        totalEggsProcessed: 770,
        settableEggs: 700,
        crackedEggs: 20,
      });
    assert.equal(mismatchRes.status, 400);

    // Grade Inward 1 (acceptedEggs = 770 -> 700 settable + 30 cracked + 20 dirty + 15 misshapen + 5 other)
    const g1Res = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/egg-gradings`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({
        branchId: anuppurBranchId,
        gradingDate: '2026-12-21',
        eggInward: approvedInward1Id,
        totalEggsProcessed: 770,
        settableEggs: 700,
        crackedEggs: 30,
        dirtyEggs: 20,
        misshapenEggs: 15,
        otherRejectedEggs: 5,
        gradedByEmployee: anuppurEmpId,
        finalize: true,
      });
    assert.equal(g1Res.status, 201);
    grading1Id = g1Res.body.data.grading._id;
    assert.match(g1Res.body.data.grading.gradingNumber, /^ANU-EGR-\d{4}$/);
    assert.equal(g1Res.body.data.grading.status, 'approved');

    // Prevent grading the same inward quantity twice
    const dupGradeRes = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/egg-gradings`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({
        branchId: anuppurBranchId,
        gradingDate: '2026-12-21',
        eggInward: approvedInward1Id,
        totalEggsProcessed: 100,
        settableEggs: 100,
      });
    assert.equal(dupGradeRes.status, 409);

    // Grade Inward 2 (acceptedEggs = 600 -> 450 settable + 150 rejects)
    const g2Res = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/egg-gradings`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({
        branchId: anuppurBranchId,
        gradingDate: '2026-12-21',
        eggInward: approvedInward2Id,
        totalEggsProcessed: 600,
        settableEggs: 450,
        crackedEggs: 100,
        dirtyEggs: 50,
        finalize: true,
      });
    assert.equal(g2Res.status, 201);
    grading2Id = g2Res.body.data.grading._id;

    // Record Fumigation using Temporary Inventory Master chemical (end time validation + zero stock movement)
    const badTimeFum = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/fumigations`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({
        branchId: anuppurBranchId,
        fumigationDate: '2026-12-21',
        eggGrading: grading1Id,
        chemicalItem: fumigantId,
        quantity: 250,
        unit: 'mL',
        startTime: '09:00',
        endTime: '08:30',
        performedByEmployee: anuppurEmpId,
      });
    assert.equal(badTimeFum.status, 400);

    const fumRes = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/fumigations`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({
        branchId: anuppurBranchId,
        fumigationDate: '2026-12-21',
        eggGrading: grading1Id,
        chemicalItem: fumigantId,
        quantity: 250,
        unit: 'mL',
        startTime: '08:00',
        endTime: '08:30',
        performedByEmployee: anuppurEmpId,
        remarks: 'Pre-setting formaldehyde cycle',
      });
    assert.equal(fumRes.status, 201);
    assert.match(fumRes.body.data.fumigation.fumigationNumber, /^ANU-FUM-\d{4}$/);
    assert.equal(String(fumRes.body.data.fumigation.eggInward._id), approvedInward1Id);
  });

  test('2. Incubation Batch (Multi-Source, OperationalBatch & CostCentre), Allocation Guard, & Invalid Stage Skip Prevention', async () => {
    // Attempt allocating more than grading1 available (700)
    const overAllocRes = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/batches`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({
        branchId: anuppurBranchId,
        settingDate: '2026-12-22',
        setterMachine: setterSmallId,
        incubationSetting: settingId,
        sources: [{ eggGrading: grading1Id, eggsAllocated: 750 }],
      });
    assert.equal(overAllocRes.status, 409);

    // Create multi-source Incubation Batch: 700 (from g1) + 450 (from g2) = 1150 eggs
    const batchRes = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/batches`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({
        branchId: anuppurBranchId,
        batchName: 'December Anuppur Mixed Batch 1',
        settingDate: '2026-12-22',
        settingTime: '08:30',
        setterMachine: setterSmallId,
        incubationSetting: settingId,
        sources: [
          { eggGrading: grading1Id, eggsAllocated: 700 },
          { eggGrading: grading2Id, eggsAllocated: 450 },
        ],
      });
    assert.equal(batchRes.status, 201);
    const batch = batchRes.body.data.batch;
    batch1Id = batch._id;

    assert.match(batch.batchNumber, /^ANU-HIB-\d{4}$/);
    assert.equal(batch.totalEggsSet, 1150);
    assert.equal(batch.lifecycleStatus, 'Ready for Setting');
    assert.equal(batch.expectedCandlingDateKey, '2026-12-29'); // +7 days
    assert.equal(batch.expectedTransferDateKey, '2027-01-09'); // +18 days
    assert.equal(batch.expectedHatchDateKey, '2027-01-12'); // +21 days
    assert.ok(batch.operationalBatch);
    assert.ok(batch.costCentre);

    const [opBatchDoc, ccDoc] = await Promise.all([
      OperationalBatch.findById(batch.operationalBatch._id).lean(),
      CostCentre.findById(batch.costCentre._id).lean(),
    ]);
    assert.equal(opBatchDoc.batchType, 'Hatchery Batch');
    assert.equal(opBatchDoc.openingQuantity, 1150);
    assert.ok(ccDoc);

    // Eligible gradings now shows 0 left for both g1 & g2
    const remGradings = await request(app)
      .get(`/api/companies/${companyAId}/hatchery/batches/eligible-gradings?branchId=${anuppurBranchId}`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`);
    assert.equal(remGradings.status, 200);
    assert.equal(remGradings.body.data.gradings.length, 0);

    // Invalid lifecycle jumps BEFORE Setter Loading
    const skipCandling = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/candling-audits`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({
        branchId: anuppurBranchId,
        batch: batch1Id,
        candlingDate: '2026-12-29',
        eggsInspected: 100,
        fertileEggs: 90,
        infertileClearEggs: 10,
        performedByEmployee: anuppurEmpId,
      });
    assert.equal(skipCandling.status, 409);
    assert.equal(skipCandling.body.error.code, 'INVALID_LIFECYCLE_TRANSITION');

    const skipToHatcher = await request(app)
      .patch(`/api/companies/${companyAId}/hatchery/batches/${batch1Id}/lifecycle`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({ lifecycleStatus: 'In Hatcher' });
    assert.equal(skipToHatcher.status, 409);
  });

  test('3. Setter Loading Capacity Validation, Daily Environment Logs (Multiple/Day & Deviations), Candling & Hatcher Transfer', async () => {
    // Attempt loading more eggs than Setter eggCapacity (1200) -> 1250 rejected
    const capErr = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/setter-loadings`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({
        branchId: anuppurBranchId,
        batch: batch1Id,
        setterMachine: setterSmallId,
        loadingDate: '2026-12-22',
        loadingTime: '09:00',
        eggsLoaded: 1150,
        traysLoaded: 15, // exceeds trayCapacity (10)
        operatorEmployee: anuppurEmpId,
      });
    assert.equal(capErr.status, 400);

    // Partial load 1: 700 eggs (Ready for Setting -> In Setter)
    const load1 = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/setter-loadings`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({
        branchId: anuppurBranchId,
        batch: batch1Id,
        setterMachine: setterSmallId,
        loadingDate: '2026-12-22',
        loadingTime: '09:00',
        trolleyCode: 'TRL-1',
        traysLoaded: 6,
        eggsLoaded: 700,
        operatorEmployee: anuppurEmpId,
      });
    assert.equal(load1.status, 201);
    assert.equal(load1.body.data.batch.lifecycleStatus, 'In Setter');
    assert.equal(load1.body.data.batch.eggsLoadedInSetter, 700);

    // Attempt loading remaining + extra (500 > 450 remaining) -> 409
    const overBatchLoad = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/setter-loadings`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({
        branchId: anuppurBranchId,
        batch: batch1Id,
        setterMachine: setterSmallId,
        loadingDate: '2026-12-22',
        loadingTime: '09:30',
        eggsLoaded: 500,
        traysLoaded: 4,
        operatorEmployee: anuppurEmpId,
      });
    assert.equal(overBatchLoad.status, 409);

    // Partial load 2: remaining 450 eggs (700 + 450 = 1150 <= 1200 machine cap)
    const load2 = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/setter-loadings`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({
        branchId: anuppurBranchId,
        batch: batch1Id,
        setterMachine: setterSmallId,
        loadingDate: '2026-12-22',
        loadingTime: '09:45',
        trolleyCode: 'TRL-2',
        traysLoaded: 4,
        eggsLoaded: 450,
        operatorEmployee: anuppurEmpId,
      });
    assert.equal(load2.status, 201);
    assert.equal(load2.body.data.batch.eggsLoadedInSetter, 1150);

    // Multiple Daily Environment Logs on same date (1 within config, 1 with temp deviation)
    const env1 = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/environment-logs`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({
        branchId: anuppurBranchId,
        batch: batch1Id,
        machine: setterSmallId,
        logDate: '2026-12-23',
        logTime: '08:00',
        dryBulbTemp: 37.5,
        wetBulbTemp: 29.0,
        humidityPct: 55,
        turningStatus: 'Auto',
        turningFrequencyCount: 24,
        airflowObservation: 'Dampers 50% open',
        recordedByEmployee: anuppurEmpId,
      });
    assert.equal(env1.status, 201);
    assert.equal(env1.body.data.log.deviations.hasDeviation, false);

    const env2 = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/environment-logs`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({
        branchId: anuppurBranchId,
        batch: batch1Id,
        machine: setterSmallId,
        logDate: '2026-12-23',
        logTime: '20:00',
        dryBulbTemp: 38.4, // > 37.8 configured max
        humidityPct: 54,
        turningStatus: 'Auto',
        recordedByEmployee: anuppurEmpId,
      });
    assert.equal(env2.status, 201);
    assert.equal(env2.body.data.log.deviations.hasDeviation, true);
    assert.ok(env2.body.data.log.deviations.flags.length >= 1);

    // Cannot Hatcher Transfer before Candling
    const earlyTransfer = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/hatcher-transfers`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({
        branchId: anuppurBranchId,
        batch: batch1Id,
        targetHatcherMachine: hatcherSmallId,
        transferDate: '2027-01-09',
        transferTime: '10:00',
        eggsTransferred: 800,
        operatorEmployee: anuppurEmpId,
      });
    assert.equal(earlyTransfer.status, 409);

    // Candling Audit validation checks
    const badCandlingSum = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/candling-audits`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({
        branchId: anuppurBranchId,
        batch: batch1Id,
        candlingDate: '2026-12-29',
        eggsInspected: 1150,
        fertileEggs: 1000,
        infertileClearEggs: 50,
        performedByEmployee: anuppurEmpId,
      });
    assert.equal(badCandlingSum.status, 400);

    // Valid Candling Audit: 1150 inspected -> 980 fertile, 110 clear, 40 early dead, 20 rotten (85.22%)
    const candlingRes = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/candling-audits`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({
        branchId: anuppurBranchId,
        batch: batch1Id,
        candlingDate: '2026-12-29',
        eggsInspected: 1150,
        fertileEggs: 980,
        infertileClearEggs: 110,
        earlyDeadEggs: 40,
        rottenExplodedEggs: 20,
        performedByEmployee: anuppurEmpId,
      });
    assert.equal(candlingRes.status, 201);
    assert.equal(candlingRes.body.data.audit.fertilityPct, 85.22);
    assert.equal(candlingRes.body.data.batch.lifecycleStatus, 'Candling Completed');

    // Cannot transfer while Candling Completed (must move to Ready for Transfer)
    const transferBeforeReady = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/hatcher-transfers`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({
        branchId: anuppurBranchId,
        batch: batch1Id,
        targetHatcherMachine: hatcherSmallId,
        transferDate: '2027-01-09',
        transferTime: '10:00',
        eggsTransferred: 850,
        operatorEmployee: anuppurEmpId,
      });
    assert.equal(transferBeforeReady.status, 409);

    // Mark Ready for Transfer
    const readyRes = await request(app)
      .patch(`/api/companies/${companyAId}/hatchery/batches/${batch1Id}/lifecycle`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({ lifecycleStatus: 'Ready for Transfer' });
    assert.equal(readyRes.status, 200);
    assert.equal(readyRes.body.data.batch.lifecycleStatus, 'Ready for Transfer');

    // Exceeding Hatcher Machine Capacity (900) with 950 viable eggs -> 409 MACHINE_CAPACITY_EXCEEDED
    const hatcherCapErr = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/hatcher-transfers`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({
        branchId: anuppurBranchId,
        batch: batch1Id,
        targetHatcherMachine: hatcherSmallId,
        transferDate: '2027-01-09',
        transferTime: '10:00',
        eggsTransferred: 950,
        operatorEmployee: anuppurEmpId,
      });
    assert.equal(hatcherCapErr.status, 409);
    assert.equal(hatcherCapErr.body.error.code, 'MACHINE_CAPACITY_EXCEEDED');

    // Valid Hatcher Transfer of 900 eggs (within Hatcher 900 capacity & <= 980 fertile)
    const transferRes = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/hatcher-transfers`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({
        branchId: anuppurBranchId,
        batch: batch1Id,
        targetHatcherMachine: hatcherSmallId,
        transferDate: '2027-01-09',
        transferTime: '10:00',
        eggsTransferred: 900,
        basketsUsed: 10,
        operatorEmployee: anuppurEmpId,
      });
    assert.equal(transferRes.status, 201);
    assert.equal(transferRes.body.data.batch.lifecycleStatus, 'Transferred to Hatcher');
    assert.equal(String(transferRes.body.data.transfer.sourceSetterMachine._id), setterSmallId);
    assert.equal(String(transferRes.body.data.transfer.targetHatcherMachine._id), hatcherSmallId);

    // Transition to In Hatcher
    const inHatcherRes = await request(app)
      .patch(`/api/companies/${companyAId}/hatchery/batches/${batch1Id}/lifecycle`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({ lifecycleStatus: 'In Hatcher' });
    assert.equal(inHatcherRes.status, 200);
    assert.equal(inHatcherRes.body.data.batch.lifecycleStatus, 'In Hatcher');

    // Complete Batch Detail & Reconciliation check
    const detailRes = await request(app)
      .get(`/api/companies/${companyAId}/hatchery/batches/${batch1Id}`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`);
    assert.equal(detailRes.status, 200);
    assert.equal(detailRes.body.data.setterLoadings.length, 2);
    assert.equal(detailRes.body.data.environmentLogs.length, 2);
    assert.equal(detailRes.body.data.candlingAudits.length, 1);
    assert.equal(detailRes.body.data.hatcherTransfers.length, 1);
    assert.equal(detailRes.body.data.fumigations.length, 1);
    assert.equal(detailRes.body.data.reconciliation.totalEggsSet, 1150);
    assert.equal(detailRes.body.data.reconciliation.eggsTransferredToHatcher, 900);
  });

  test('4. Chick Pullout & Grading – Reconciliation, Persistence, Duplicate Guard, Correction & Isolation', async () => {
    // Hatchery Pullout permission is required
    const accountantCreate = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/pullouts`)
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({
        branchId: anuppurBranchId,
        batch: batch1Id,
        pulloutDate: '2027-01-12',
        pulloutTime: '10:00',
        operatorEmployee: anuppurEmpId,
        totalChicksHathed: 820,
        gradeASaleableDOCs: 800,
        weakChicks: 10,
        deformedChicks: 10,
        unhatchedEggs: 60,
        rottenOrOtherWaste: 20,
      });
    assert.equal(accountantCreate.status, 403);

    // Cross-branch batch selection is rejected
    const jamaniCreate = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/pullouts`)
      .set('Authorization', `Bearer ${jamaniManagerToken}`)
      .send({
        branchId: jamaniBranchId,
        batch: batch1Id,
        pulloutDate: '2027-01-12',
        pulloutTime: '10:00',
        operatorEmployee: jamaniEmpId,
        totalChicksHathed: 820,
        gradeASaleableDOCs: 800,
        weakChicks: 10,
        deformedChicks: 10,
        unhatchedEggs: 60,
        rottenOrOtherWaste: 20,
      });
    assert.equal(jamaniCreate.status, 403);

    const negativeQty = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/pullouts`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({
        branchId: anuppurBranchId,
        batch: batch1Id,
        pulloutDate: '2027-01-12',
        pulloutTime: '10:00',
        operatorEmployee: anuppurEmpId,
        totalChicksHathed: -1,
        gradeASaleableDOCs: 0,
      });
    assert.equal(negativeQty.status, 400);

    const categoryMismatch = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/pullouts`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({
        branchId: anuppurBranchId,
        batch: batch1Id,
        pulloutDate: '2027-01-12',
        pulloutTime: '10:00',
        operatorEmployee: anuppurEmpId,
        totalChicksHathed: 800,
        gradeASaleableDOCs: 750,
        weakChicks: 30,
        deformedChicks: 30,
      });
    assert.equal(categoryMismatch.status, 400);

    const wasteMismatch = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/pullouts`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({
        branchId: anuppurBranchId,
        batch: batch1Id,
        pulloutDate: '2027-01-12',
        pulloutTime: '10:00',
        operatorEmployee: anuppurEmpId,
        totalChicksHathed: 820,
        gradeASaleableDOCs: 800,
        weakChicks: 10,
        deformedChicks: 10,
        unhatchedEggs: 850,
        rottenOrOtherWaste: 100,
      });
    assert.equal(wasteMismatch.status, 400);

    const createRes = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/pullouts`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({
        branchId: anuppurBranchId,
        batch: batch1Id,
        pulloutDate: '2027-01-12',
        pulloutTime: '10:00',
        operatorEmployee: anuppurEmpId,
        totalChicksHathed: 820,
        gradeASaleableDOCs: 800,
        weakChicks: 10,
        deformedChicks: 10,
        unhatchedEggs: 60,
        rottenOrOtherWaste: 20,
        remarks: 'Initial pullout',
      });
    assert.equal(createRes.status, 201);
    const pullout = createRes.body.data.pullout;
    assert.match(pullout.pulloutNumber, /^ANU-HPO-\d{4}$/);
    assert.equal(pullout.totalEggsSet, 1150);
    assert.equal(pullout.eggsTransferredToHatcher, 900);
    assert.equal(pullout.hatchabilityPct, 91.11);
    assert.equal(pullout.saleableDocPct, 69.57);
    assert.equal(createRes.body.data.batch.lifecycleStatus, 'Pullout Completed');

    const duplicateRes = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/pullouts`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({
        branchId: anuppurBranchId,
        batch: batch1Id,
        pulloutDate: '2027-01-12',
        pulloutTime: '10:00',
        operatorEmployee: anuppurEmpId,
        totalChicksHathed: 820,
        gradeASaleableDOCs: 800,
      });
    assert.equal(duplicateRes.status, 409);
    assert.equal(duplicateRes.body.error.code, 'DUPLICATE_PULLOUT');

    const persistedRes = await request(app)
      .get(`/api/companies/${companyAId}/hatchery/batches/${batch1Id}`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`);
    assert.equal(persistedRes.status, 200);
    assert.equal(persistedRes.body.data.pullouts.length, 1);
    assert.equal(persistedRes.body.data.pullouts[0].pulloutNumber, pullout.pulloutNumber);
    assert.equal(persistedRes.body.data.reconciliation.hatchabilityPct, 91.11);
    assert.equal(persistedRes.body.data.reconciliation.saleableDocPct, 69.57);

    const correctionRes = await request(app)
      .patch(`/api/companies/${companyAId}/hatchery/pullouts/${pullout._id}`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({
        branchId: anuppurBranchId,
        expectedUpdatedAt: pullout.updatedAt,
        pulloutDate: '2027-01-12',
        pulloutTime: '11:00',
        operatorEmployee: anuppurEmpId,
        totalChicksHathed: 820,
        gradeASaleableDOCs: 810,
        weakChicks: 5,
        deformedChicks: 5,
        unhatchedEggs: 60,
        rottenOrOtherWaste: 20,
        remarks: 'Corrected Grade-A count',
      });
    assert.equal(correctionRes.status, 200);
    assert.equal(correctionRes.body.data.pullout.pulloutTime, '11:00');
    assert.equal(correctionRes.body.data.pullout.gradeASaleableDOCs, 810);
    assert.equal(correctionRes.body.data.pullout.saleableDocPct, 70.43);

    // A stale correction timestamp is rejected after a concurrent database update.
    await HatcheryPullout.updateOne(
      { _id: pullout._id, company: companyAId },
      { $set: { remarks: 'Concurrent database update' } }
    );
    const staleCorrection = await request(app)
      .patch(`/api/companies/${companyAId}/hatchery/pullouts/${pullout._id}`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({
        branchId: anuppurBranchId,
        expectedUpdatedAt: correctionRes.body.data.pullout.updatedAt,
        pulloutDate: '2027-01-12',
        pulloutTime: '12:00',
        operatorEmployee: anuppurEmpId,
        totalChicksHathed: 820,
        gradeASaleableDOCs: 810,
        weakChicks: 5,
        deformedChicks: 5,
        unhatchedEggs: 60,
        rottenOrOtherWaste: 20,
      });
    assert.equal(staleCorrection.status, 409);
    assert.equal(staleCorrection.body.error.code, 'CONCURRENT_WORKFLOW_CONFLICT');

    const jamaniList = await request(app)
      .get(`/api/companies/${companyAId}/hatchery/pullouts?branchId=${jamaniBranchId}`)
      .set('Authorization', `Bearer ${jamaniManagerToken}`);
    assert.equal(jamaniList.status, 200);
    assert.equal(jamaniList.body.data.pullouts.length, 0);
  });

  test('5. Branch Isolation (Anuppur vs Jamani), Phase 2 Intact Check, & Zero Stock/Voucher Mutations', async () => {
    // Jamani creates its own grading & batch
    const jamGrd = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/egg-gradings`)
      .set('Authorization', `Bearer ${jamaniManagerToken}`)
      .send({
        branchId: jamaniBranchId,
        gradingDate: '2026-12-21',
        eggInward: jamaniInwardId,
        totalEggsProcessed: 500,
        settableEggs: 480,
        crackedEggs: 20,
        gradedByEmployee: jamaniEmpId,
        finalize: true,
      });
    assert.equal(jamGrd.status, 201);

    const jamBatch = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/batches`)
      .set('Authorization', `Bearer ${jamaniManagerToken}`)
      .send({
        branchId: jamaniBranchId,
        settingDate: '2026-12-22',
        setterMachine: jamaniSetterId,
        sources: [{ eggGrading: jamGrd.body.data.grading._id, eggsAllocated: 480 }],
      });
    assert.equal(jamBatch.status, 201);
    const jamBatchId = jamBatch.body.data.batch._id;

    // Anuppur Manager cannot read Jamani batch, grade Jamani inward, or load Anuppur eggs into Jamani setter
    assert.equal(
      (
        await request(app)
          .get(`/api/companies/${companyAId}/hatchery/batches/${jamBatchId}`)
          .set('Authorization', `Bearer ${anuppurManagerToken}`)
      ).status,
      403
    );
    assert.equal(
      (
        await request(app)
          .post(`/api/companies/${companyAId}/hatchery/egg-gradings`)
          .set('Authorization', `Bearer ${anuppurManagerToken}`)
          .send({
            branchId: anuppurBranchId,
            gradingDate: '2026-12-22',
            eggInward: jamaniInwardId,
            totalEggsProcessed: 100,
            settableEggs: 100,
          })
      ).status,
      403
    );

    // Phase 2 Egg Inward remains completely intact, AuditLogs recorded, ZERO stock/voucher records created
    const [inw1After, stockMoves, invVouchers, vouchers, auditLogs] = await Promise.all([
      HatcheryEggInward.findById(approvedInward1Id).lean(),
      StockMovement.countDocuments({ company: companyAId }),
      InventoryVoucher.countDocuments({ company: companyAId }),
      Voucher.countDocuments({ company: companyAId }),
      AuditLog.countDocuments({
        company: companyAId,
        action: {
          $in: [
            'HATCHERY_EGG_GRADING_APPROVED',
            'HATCHERY_FUMIGATION_CREATED',
            'HATCHERY_BATCH_CREATED',
            'HATCHERY_SETTER_LOADING_CREATED',
            'HATCHERY_ENV_LOG_CREATED',
            'HATCHERY_CANDLING_CREATED',
            'HATCHERY_TRANSFER_CREATED',
          ],
        },
      }),
    ]);

    assert.equal(inw1After.acceptedEggs, 770);
    assert.equal(inw1After.status, 'approved');
    assert.equal(inw1After.eligibleForGrading, true);
    assert.equal(stockMoves, 0);
    assert.equal(invVouchers, 0);
    assert.equal(vouchers, 0);
    assert.ok(auditLogs >= 8);
  });
});
