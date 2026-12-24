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
import Vendor from '../src/models/Vendor.js';
import HatcheryMachine from '../src/models/HatcheryMachine.js';
import HatcheryIncubationSetting from '../src/models/HatcheryIncubationSetting.js';
import HatcheryTestInventoryMaster from '../src/models/HatcheryTestInventoryMaster.js';
import { ensureDefaultRoles, bootstrapSuperAdmin } from '../src/services/bootstrapService.js';
import { HATCHERY_ALL_PERMISSIONS } from '../src/config/modulesRegistry.js';

function buildIsolatedTestDbUri() {
  const baseUri = process.env.MONGODB_URI_TEST || env.mongodbUri;
  return baseUri.replace(/\/([^/?]+)(\?|$)/, '/accouting_erp_hatchery_p4_rpt_test$2');
}

describe('Hatchery Module – Dashboard & All 9 Operational Reports', () => {
  let superAdminToken;
  let companyAId;
  let anuppurBranchId;
  let jamaniBranchId;

  let anuppurManagerToken;
  let jamaniManagerToken;
  let accountantToken;

  let vendorId;
  let setterAnuId;
  let hatcherAnuId;
  let setterJamId;
  let fumigantAnuId;
  let vaccineAnuId;
  let packingBoxAnuId;

  let anuBatchId;
  let jamBatchId;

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
      name: 'MP Hatchery Reports Test Co.',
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
      Branch.create({ company: companyAId, name: 'Anuppur Hatchery', code: 'ANU-001', status: 'active' }),
      Branch.create({ company: companyAId, name: 'Jamani Hatchery', code: 'JAM-001', status: 'active' }),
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
        name: 'Anuppur Manager',
        email: 'anu.mgr@mpwpcl.local',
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
        name: 'Jamani Manager',
        email: 'jam.mgr@mpwpcl.local',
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
        name: 'Accountant',
        email: 'acc.rpt@mpwpcl.local',
        passwordHash: 'Account@123',
        roles: [accountantRole._id],
        assignedCompanies: [companyAId],
        assignedBranches: [anuppurBranchId],
        defaultBranch: anuppurBranchId,
        allBranchesAccess: false,
        dataAccessScope: 'own_branch',
        status: 'active',
      }),
    ]);

    const [anuLogin, jamLogin, accLogin] = await Promise.all([
      request(app).post('/api/auth/login').send({ email: 'anu.mgr@mpwpcl.local', password: 'Hatchery@123' }),
      request(app).post('/api/auth/login').send({ email: 'jam.mgr@mpwpcl.local', password: 'Hatchery@123' }),
      request(app).post('/api/auth/login').send({ email: 'acc.rpt@mpwpcl.local', password: 'Account@123' }),
    ]);
    anuppurManagerToken = anuLogin.body.data.token;
    jamaniManagerToken = jamLogin.body.data.token;
    accountantToken = accLogin.body.data.token;

    const [vendor, setterAnu, hatcherAnu, setterJam, , fumigantAnu, vaccineAnu, packingBoxAnu] =
      await Promise.all([
        Vendor.create({
          companyId: companyAId,
          branchId: null,
          vendorCode: 'PTY-001',
          vendorName: 'Supplier Egg Farm',
          partyRole: 'Supplier',
          status: 'Active',
        }),
        HatcheryMachine.create({
          company: companyAId,
          branch: anuppurBranchId,
          machineCode: 'ANU-MAC-001',
          machineName: 'Anuppur Setter',
          machineType: 'Setter',
          eggCapacity: 5000,
          trayCapacity: 50,
          eggsPerTray: 100,
          status: 'active',
        }),
        HatcheryMachine.create({
          company: companyAId,
          branch: anuppurBranchId,
          machineCode: 'ANU-MAC-002',
          machineName: 'Anuppur Hatcher',
          machineType: 'Hatcher',
          eggCapacity: 5000,
          trayCapacity: 50,
          eggsPerTray: 100,
          status: 'active',
        }),
        HatcheryMachine.create({
          company: companyAId,
          branch: jamaniBranchId,
          machineCode: 'JAM-MAC-001',
          machineName: 'Jamani Setter',
          machineType: 'Setter',
          eggCapacity: 5000,
          trayCapacity: 50,
          eggsPerTray: 100,
          status: 'active',
        }),
        HatcheryIncubationSetting.create({
          company: companyAId,
          branch: anuppurBranchId,
          settingCode: 'ANU-SET-001',
          settingName: 'Standard',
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
          isDefault: true,
          status: 'active',
        }),
        HatcheryTestInventoryMaster.create({
          company: companyAId,
          branch: anuppurBranchId,
          optionType: 'fumigant_item',
          code: 'ANU-HTI-001',
          name: 'Formalin',
          defaultUnit: 'mL',
          status: 'active',
        }),
        HatcheryTestInventoryMaster.create({
          company: companyAId,
          branch: anuppurBranchId,
          optionType: 'vaccine_item',
          code: 'ANU-HTI-002',
          name: "Marek's Vaccine",
          defaultUnit: 'doses',
          status: 'active',
        }),
        HatcheryTestInventoryMaster.create({
          company: companyAId,
          branch: anuppurBranchId,
          optionType: 'packing_box_item',
          code: 'ANU-HTI-003',
          name: '100-Chick Carton',
          defaultUnit: 'boxes',
          status: 'active',
        }),
      ]);

    vendorId = vendor._id.toString();
    setterAnuId = setterAnu._id.toString();
    hatcherAnuId = hatcherAnu._id.toString();
    setterJamId = setterJam._id.toString();
    fumigantAnuId = fumigantAnu._id.toString();
    vaccineAnuId = vaccineAnu._id.toString();
    packingBoxAnuId = packingBoxAnu._id.toString();
  });

  after(async () => {
    await mongoose.connection.dropDatabase().catch(() => {});
    await disconnectDB();
  });

  test('1. Empty State & RBAC Enforcement', async () => {
    // Non-hatchery role denied
    assert.equal(
      (
        await request(app)
          .get(`/api/companies/${companyAId}/hatchery/dashboard`)
          .set('Authorization', `Bearer ${accountantToken}`)
      ).status,
      403
    );
    assert.equal(
      (
        await request(app)
          .get(`/api/companies/${companyAId}/hatchery/reports`)
          .set('Authorization', `Bearer ${accountantToken}`)
      ).status,
      403
    );

    // Empty dashboard returns clean zeros (no dummy numbers)
    const emptyDash = await request(app)
      .get(`/api/companies/${companyAId}/hatchery/dashboard`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`);
    assert.equal(emptyDash.status, 200);
    assert.equal(emptyDash.body.data.kpis.totalEggsReceived, 0);
    assert.equal(emptyDash.body.data.kpis.fertilityPct, 0);
    assert.equal(emptyDash.body.data.kpis.hatchabilityPct, 0);
    assert.equal(emptyDash.body.data.kpis.remainingPackedChicks, 0);
    assert.equal(emptyDash.body.data.batchSummaries.length, 0);

    // Empty reports return 0 summaries & empty arrays
    const emptyRpt = await request(app)
      .get(`/api/companies/${companyAId}/hatchery/reports`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`);
    assert.equal(emptyRpt.status, 200);
    assert.equal(emptyRpt.body.data.reports.batchSummary.rows.length, 0);
    assert.equal(emptyRpt.body.data.reports.docDispatch.summary.totalDispatchedQty, 0);
  });

  test('2. Full 9-Stage Data Accuracy, Partial Dispatch Reconciliation, Filters & Branch Isolation', async () => {
    // Seed full 9-stage cycle for Anuppur
    const inwAnu = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/egg-inwards`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({
        branchId: anuppurBranchId,
        inwardDate: '2026-12-01',
        sourceType: 'external_supplier',
        supplierVendor: vendorId,
        eggsReceived: 1000,
        transitBrokenEggs: 30,
        otherRejectedEggs: 20,
      });
    assert.equal(inwAnu.status, 201);
    const inwAnuId = inwAnu.body.data.inward._id;
    assert.equal((await request(app).patch(`/api/companies/${companyAId}/hatchery/egg-inwards/${inwAnuId}/submit`).set('Authorization', `Bearer ${anuppurManagerToken}`)).status, 200);
    assert.equal((await request(app).patch(`/api/companies/${companyAId}/hatchery/egg-inwards/${inwAnuId}/approve`).set('Authorization', `Bearer ${anuppurManagerToken}`)).status, 200);

    const grdAnu = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/egg-gradings`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({
        branchId: anuppurBranchId,
        gradingDate: '2026-12-01',
        eggInward: inwAnuId,
        totalEggsProcessed: 950,
        settableEggs: 900,
        crackedEggs: 20,
        dirtyEggs: 15,
        misshapenEggs: 10,
        otherRejectedEggs: 5,
        finalize: true,
      });
    assert.equal(grdAnu.status, 201);

    const fumAnu = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/fumigations`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({
        branchId: anuppurBranchId,
        fumigationDate: '2026-12-01',
        eggInward: inwAnuId,
        eggGrading: grdAnu.body.data.grading._id,
        chemicalItem: fumigantAnuId,
        quantity: 200,
        unit: 'mL',
        startTime: '09:00',
        endTime: '09:30',
      });
    assert.equal(fumAnu.status, 201);

    const batchRes = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/batches`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({
        branchId: anuppurBranchId,
        settingDate: '2026-12-02',
        setterMachine: setterAnuId,
        sources: [{ eggGrading: grdAnu.body.data.grading._id, eggsAllocated: 900 }],
      });
    assert.equal(batchRes.status, 201);
    anuBatchId = batchRes.body.data.batch._id;

    assert.equal(
      (
        await request(app)
          .post(`/api/companies/${companyAId}/hatchery/setter-loadings`)
          .set('Authorization', `Bearer ${anuppurManagerToken}`)
          .send({
            branchId: anuppurBranchId,
            batch: anuBatchId,
            setterMachine: setterAnuId,
            loadingDate: '2026-12-02',
            loadingTime: '10:00',
            traysLoaded: 9,
            eggsLoaded: 900,
          })
      ).status,
      201
    );

    assert.equal(
      (
        await request(app)
          .post(`/api/companies/${companyAId}/hatchery/environment-logs`)
          .set('Authorization', `Bearer ${anuppurManagerToken}`)
          .send({
            branchId: anuppurBranchId,
            batch: anuBatchId,
            machine: setterAnuId,
            logDate: '2026-12-03',
            logTime: '08:00',
            dryBulbTemp: 37.5,
            humidityPct: 55,
          })
      ).status,
      201
    );

    assert.equal(
      (
        await request(app)
          .post(`/api/companies/${companyAId}/hatchery/candling-audits`)
          .set('Authorization', `Bearer ${anuppurManagerToken}`)
          .send({
            branchId: anuppurBranchId,
            batch: anuBatchId,
            candlingDate: '2026-12-09',
            eggsInspected: 900,
            fertileEggs: 800,
            infertileClearEggs: 60,
            earlyDeadEggs: 25,
            rottenExplodedEggs: 15,
          })
      ).status,
      201
    );

    assert.equal(
      (
        await request(app)
          .patch(`/api/companies/${companyAId}/hatchery/batches/${anuBatchId}/lifecycle`)
          .set('Authorization', `Bearer ${anuppurManagerToken}`)
          .send({ lifecycleStatus: 'Ready for Transfer' })
      ).status,
      200
    );

    assert.equal(
      (
        await request(app)
          .post(`/api/companies/${companyAId}/hatchery/hatcher-transfers`)
          .set('Authorization', `Bearer ${anuppurManagerToken}`)
          .send({
            branchId: anuppurBranchId,
            batch: anuBatchId,
            targetHatcherMachine: hatcherAnuId,
            transferDate: '2026-12-20',
            transferTime: '10:00',
            eggsTransferred: 800,
            basketsUsed: 8,
            markInHatcher: true,
          })
      ).status,
      201
    );

    assert.equal(
      (
        await request(app)
          .post(`/api/companies/${companyAId}/hatchery/pullouts`)
          .set('Authorization', `Bearer ${anuppurManagerToken}`)
          .send({
            branchId: anuppurBranchId,
            batch: anuBatchId,
            pulloutDate: '2026-12-23',
            pulloutTime: '09:00',
            totalChicksHathed: 720,
            gradeASaleableDOCs: 690,
            weakChicks: 20,
            deformedChicks: 10,
            unhatchedEggs: 60,
            rottenOrOtherWaste: 20,
          })
      ).status,
      201
    );

    assert.equal(
      (
        await request(app)
          .post(`/api/companies/${companyAId}/hatchery/vaccination-packings`)
          .set('Authorization', `Bearer ${anuppurManagerToken}`)
          .send({
            branchId: anuppurBranchId,
            batch: anuBatchId,
            vaccinationDate: '2026-12-23',
            vaccinationTime: '11:00',
            vaccineItem: vaccineAnuId,
            vaccineQty: 1,
            packingBoxItem: packingBoxAnuId,
            chicksVaccinated: 680,
            boxesPacked: 6,
            chicksPerBox: 100,
            extraBufferChicks: 80,
          })
      ).status,
      201
    );

    // Two partial DOC dispatches: 400 (dispatched) + 150 (delivered) = 550 dispatched, 130 remaining
    const disp1 = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/doc-dispatches`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({
        branchId: anuppurBranchId,
        batch: anuBatchId,
        dispatchDate: '2026-12-23',
        dispatchTime: '14:00',
        dispatchType: 'village_cooperative_indent',
        receiverName: 'Coop Indent One',
        destinationLocation: 'Pushprajgarh',
        vehicleNumber: 'MP18A1111',
        dispatchQuantity: 400,
        boxesDispatched: 4,
        dispatchStatus: 'dispatched',
      });
    assert.equal(disp1.status, 201);

    const disp2 = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/doc-dispatches`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({
        branchId: anuppurBranchId,
        batch: anuBatchId,
        dispatchDate: '2026-12-24',
        dispatchTime: '09:30',
        dispatchType: 'direct_commercial_sale',
        receiverName: 'Commercial Buyer Two',
        destinationLocation: 'Shahdol',
        vehicleNumber: 'MP18B2222',
        dispatchQuantity: 150,
        boxesDispatched: 2,
        dispatchStatus: 'delivered',
      });
    assert.equal(disp2.status, 201);

    // Seed Jamani branch with its own inward + batch so branch isolation & Super Admin totals are verified
    const inwJam = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/egg-inwards`)
      .set('Authorization', `Bearer ${jamaniManagerToken}`)
      .send({
        branchId: jamaniBranchId,
        inwardDate: '2026-12-05',
        sourceType: 'external_supplier',
        supplierVendor: vendorId,
        eggsReceived: 500,
      });
    assert.equal(inwJam.status, 201);
    const inwJamId = inwJam.body.data.inward._id;
    assert.equal((await request(app).patch(`/api/companies/${companyAId}/hatchery/egg-inwards/${inwJamId}/submit`).set('Authorization', `Bearer ${jamaniManagerToken}`)).status, 200);
    assert.equal((await request(app).patch(`/api/companies/${companyAId}/hatchery/egg-inwards/${inwJamId}/approve`).set('Authorization', `Bearer ${jamaniManagerToken}`)).status, 200);
    const grdJam = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/egg-gradings`)
      .set('Authorization', `Bearer ${jamaniManagerToken}`)
      .send({
        branchId: jamaniBranchId,
        gradingDate: '2026-12-05',
        eggInward: inwJamId,
        totalEggsProcessed: 500,
        settableEggs: 480,
        crackedEggs: 20,
        finalize: true,
      });
    const jamBatchRes = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/batches`)
      .set('Authorization', `Bearer ${jamaniManagerToken}`)
      .send({
        branchId: jamaniBranchId,
        settingDate: '2026-12-06',
        setterMachine: setterJamId,
        sources: [{ eggGrading: grdJam.body.data.grading._id, eggsAllocated: 480 }],
      });
    jamBatchId = jamBatchRes.body.data.batch._id;

    // Verify Anuppur Dashboard calculations & branch isolation
    const anuDash = await request(app)
      .get(`/api/companies/${companyAId}/hatchery/dashboard`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`);
    assert.equal(anuDash.status, 200);
    const ak = anuDash.body.data.kpis;
    assert.equal(ak.totalEggsReceived, 1000);
    assert.equal(ak.acceptedEggs, 950);
    assert.equal(ak.rejectedEggs, 50);
    assert.equal(ak.eggsSetInSetters, 900);
    assert.equal(ak.eggsLoadedInSetters, 900);
    assert.equal(ak.fertilityPct, 88.89); // 800 / 900 * 100
    assert.equal(ak.hatchabilityPct, 90); // 720 / 800 * 100
    assert.equal(ak.totalChicksHatched, 720);
    assert.equal(ak.gradeASaleableChicks, 690);
    assert.equal(ak.weakAndDeformedChicks, 30);
    assert.equal(ak.chicksVaccinated, 680);
    assert.equal(ak.chicksPacked, 680);
    assert.equal(ak.totalChicksDispatched, 550);
    assert.equal(ak.remainingPackedChicks, 130); // No double counting across 2 partial dispatches
    assert.equal(anuDash.body.data.batchSummaries.length, 1);
    assert.equal(anuDash.body.data.batchSummaries[0].totalDocsDispatched, 550);
    assert.equal(anuDash.body.data.batchSummaries[0].remainingPackedDocs, 130);

    // Jamani Dashboard sees only Jamani (500 received, 480 set, 0 Anuppur data)
    const jamDash = await request(app)
      .get(`/api/companies/${companyAId}/hatchery/dashboard`)
      .set('Authorization', `Bearer ${jamaniManagerToken}`);
    assert.equal(jamDash.status, 200);
    assert.equal(jamDash.body.data.kpis.totalEggsReceived, 500);
    assert.equal(jamDash.body.data.kpis.eggsSetInSetters, 480);
    assert.equal(jamDash.body.data.kpis.totalChicksHatched, 0);

    // Cross-branch request denied
    assert.equal(
      (
        await request(app)
          .get(`/api/companies/${companyAId}/hatchery/reports?branchId=${jamaniBranchId}`)
          .set('Authorization', `Bearer ${anuppurManagerToken}`)
      ).status,
      403
    );

    // Consolidated Super Admin Dashboard aggregates Anuppur + Jamani (1000+500 = 1500 received)
    const saDash = await request(app)
      .get(`/api/companies/${companyAId}/hatchery/dashboard?branchId=all`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(saDash.status, 200);
    assert.equal(saDash.body.data.kpis.totalEggsReceived, 1500);
    assert.equal(saDash.body.data.kpis.eggsSetInSetters, 1380);
    assert.equal(saDash.body.data.batchSummaries.length, 2);

    // Verify all 9 Reports for Anuppur
    const anuRpt = await request(app)
      .get(`/api/companies/${companyAId}/hatchery/reports`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`);
    assert.equal(anuRpt.status, 200);
    const rr = anuRpt.body.data.reports;
    assert.equal(rr.eggInward.rows.length, 1);
    assert.equal(rr.gradingFumigation.gradings.length, 1);
    assert.equal(rr.gradingFumigation.fumigations.length, 1);
    assert.equal(rr.incubation.setterLoadings.length, 1);
    assert.equal(rr.incubation.environmentLogs.length, 1);
    assert.equal(rr.candling.summary.fertilityPct, 88.89);
    assert.equal(rr.hatcherTransfer.summary.eggsTransferred, 800);
    assert.equal(rr.chickProduction.summary.hatchabilityPct, 90);
    assert.equal(rr.vaccinationPacking.summary.totalChicksPacked, 680);
    assert.equal(rr.docDispatch.rows.length, 2);
    assert.equal(rr.docDispatch.summary.totalDispatchedQty, 550);
    assert.equal(rr.docDispatch.summary.distinctPackedChicksInBatches, 680);
    assert.equal(rr.docDispatch.summary.remainingPackedQty, 130);
    assert.equal(rr.batchSummary.rows.length, 1);

    // Verify Dispatch Status filter (`delivered` narrows rows cleanly without skewing remainingPackedQty)
    const deliveredOnly = await request(app)
      .get(`/api/companies/${companyAId}/hatchery/reports?dispatchStatus=delivered`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`);
    assert.equal(deliveredOnly.status, 200);
    assert.equal(deliveredOnly.body.data.reports.docDispatch.rows.length, 1);
    assert.equal(deliveredOnly.body.data.reports.docDispatch.summary.totalDispatchedQty, 150);
    assert.equal(deliveredOnly.body.data.reports.docDispatch.summary.remainingPackedQty, 130);

    // Verify Batch filter (`batchId=jamBatchId` by Super Admin)
    const jamOnlyRpt = await request(app)
      .get(`/api/companies/${companyAId}/hatchery/reports?branchId=all&batchId=${jamBatchId}`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(jamOnlyRpt.status, 200);
    assert.equal(jamOnlyRpt.body.data.reports.batchSummary.rows.length, 1);
    assert.equal(String(jamOnlyRpt.body.data.reports.batchSummary.rows[0]._id), jamBatchId);
    assert.equal(jamOnlyRpt.body.data.reports.eggInward.rows.length, 1);
    assert.equal(jamOnlyRpt.body.data.reports.docDispatch.rows.length, 0);

    // Verify Date range filter outside range returns clean empty state
    const futureEmpty = await request(app)
      .get(`/api/companies/${companyAId}/hatchery/reports?fromDate=2028-01-01&toDate=2028-01-31`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`);
    assert.equal(futureEmpty.status, 200);
    assert.equal(futureEmpty.body.data.reports.batchSummary.rows.length, 0);
    assert.equal(futureEmpty.body.data.reports.docDispatch.summary.totalDispatchedQty, 0);
  });
});
