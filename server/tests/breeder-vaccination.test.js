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
import UnitOfMeasurement from '../src/models/UnitOfMeasurement.js';
import StockMovement from '../src/models/StockMovement.js';
import InventoryVoucher from '../src/models/InventoryVoucher.js';
import BreederVaccinationLog from '../src/models/BreederVaccinationLog.js';
import BreederTestInventoryMaster from '../src/models/BreederTestInventoryMaster.js';
import { ensureDefaultRoles, bootstrapSuperAdmin } from '../src/services/bootstrapService.js';
import { env } from '../src/config/env.js';
import { generateToken } from '../src/utils/token.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_breeder_vaccination_test';
const TEST_PASS = 'VaccinationPass123!';

describe('Breeder Operations – Vaccination / Medicine Log API, Validations, Workflow & Inventory Isolation', () => {
  let superAdminToken;
  let companyAId;
  let companyBId;
  let branchAId;
  let branchBId;

  let fullSupToken;
  let readOnlySupToken;
  let creatorNoApproveToken;
  let supCoBToken;
  let accountantToken;

  let activeFlockId;
  let closedFlockId;
  let crossCoFlockId;

  let vaccineWithUomId;
  let medicineNoUomId;
  let inactiveMedId;
  let crossCoMedId;

  let vacc1Id;
  let vacc2Id;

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
        name: 'MPWPCL Vaccination Co A',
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
        name: 'External Vaccination Co B',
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
      name: 'Bhopal Health Branch',
      code: 'BR-BPL-V1',
      status: 'active',
    });
    branchAId = branchA._id.toString();

    const branchB = await Branch.create({
      company: companyBId,
      name: 'Anand Health Branch',
      code: 'BR-AND-V1',
      status: 'active',
    });
    branchBId = branchB._id.toString();

    const fullSupRole = await Role.create({
      name: 'Full Vaccination Supervisor',
      key: `sup_vacc_full_${companyAId}`,
      code: 'SUPERVISOR',
      company: companyAId,
      permissions: [
        'breeder_masters.read',
        'breeder_masters.create',
        'breeder_sheds.read',
        'breeder_sheds.create',
        'breeder_flocks.read',
        'breeder_flocks.create',
        'breeder_flocks.approve',
        'breeder_flocks.delete',
        'breeder_vaccination.read',
        'breeder_vaccination.create',
        'breeder_vaccination.update',
        'breeder_vaccination.approve',
      ],
      status: 'active',
    });

    const readSupRole = await Role.create({
      name: 'Read Only Vaccination Supervisor',
      key: `sup_vacc_read_${companyAId}`,
      code: 'SUP_READ',
      company: companyAId,
      permissions: ['breeder_vaccination.read'],
      status: 'active',
    });

    const creatorSupRole = await Role.create({
      name: 'Entry Vaccination Supervisor',
      key: `sup_vacc_entry_${companyAId}`,
      code: 'SUP_ENTRY',
      company: companyAId,
      permissions: [
        'breeder_vaccination.read',
        'breeder_vaccination.create',
        'breeder_vaccination.update',
      ],
      status: 'active',
    });

    const supCoBRole = await Role.create({
      name: 'CoB Vaccination Supervisor',
      key: `sup_vacc_cob_${companyBId}`,
      code: 'SUPERVISOR',
      company: companyBId,
      permissions: [
        'breeder_masters.read',
        'breeder_masters.create',
        'breeder_sheds.read',
        'breeder_sheds.create',
        'breeder_flocks.read',
        'breeder_flocks.create',
        'breeder_vaccination.read',
        'breeder_vaccination.create',
      ],
      status: 'active',
    });

    const accRole = await Role.create({
      name: 'Accountant Role',
      key: `acc_vacc_${companyAId}`,
      code: 'ACC',
      company: companyAId,
      permissions: ['ledgers.read', 'vouchers.read'],
      status: 'active',
    });

    const [fullSupUser, readSupUser, creatorSupUser, supCoBUser, accUser] = await Promise.all([
      User.create({
        name: 'Full Vaccination Supervisor',
        email: 'full.vacc@mpwpcl.local',
        passwordHash: TEST_PASS,
        roles: [fullSupRole._id],
        assignedCompanies: [companyAId],
        assignedBranches: [branchA._id],
        allBranchesAccess: true,
        status: 'active',
      }),
      User.create({
        name: 'Read Vaccination Supervisor',
        email: 'read.vacc@mpwpcl.local',
        passwordHash: TEST_PASS,
        roles: [readSupRole._id],
        assignedCompanies: [companyAId],
        allBranchesAccess: true,
        status: 'active',
      }),
      User.create({
        name: 'Entry Vaccination Supervisor',
        email: 'entry.vacc@mpwpcl.local',
        passwordHash: TEST_PASS,
        roles: [creatorSupRole._id],
        assignedCompanies: [companyAId],
        allBranchesAccess: true,
        status: 'active',
      }),
      User.create({
        name: 'CoB Vaccination Supervisor',
        email: 'cob.vacc@mpwpcl.local',
        passwordHash: TEST_PASS,
        roles: [supCoBRole._id],
        assignedCompanies: [companyBId],
        assignedBranches: [branchB._id],
        allBranchesAccess: true,
        status: 'active',
      }),
      User.create({
        name: 'Accountant User',
        email: 'acc.vacc@mpwpcl.local',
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
    supCoBToken = generateToken(supCoBUser);
    accountantToken = generateToken(accUser);

    // Seed Company A Masters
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
          shedName: 'Brooding Shed V1',
          branch_id: branchAId,
          shedType: 'Deep Litter',
          capacityBirds: 4000,
          status: 'active',
        }),
      request(app)
        .post(`/api/companies/${companyAId}/breeder/sheds`)
        .set('Authorization', `Bearer ${fullSupToken}`)
        .send({
          shedName: 'Closed Flock Shed V2',
          branch_id: branchAId,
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
        flockName: 'Health Batch A1',
        breed: breedRes.body.data._id,
        shed: shed1Res.body.data._id,
        placementDate: '2026-06-01',
        openingMaleCount: 120,
        openingFemaleCount: 1200,
        liveMaleCount: 120,
        liveFemaleCount: 1200,
        currentSheds: [{ shed: shed1Res.body.data._id, maleCount: 120, femaleCount: 1200 }],
      });
    assert.equal(flock1Res.status, 201);
    activeFlockId = flock1Res.body.data._id;

    const flock2Res = await request(app)
      .post(`/api/companies/${companyAId}/breeder/flocks`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({
        flockName: 'Old Closed Batch V2',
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

    // Seed Company B Flock for cross-company check
    const breedBRes = await request(app)
      .post(`/api/companies/${companyBId}/breeder/breeds`)
      .set('Authorization', `Bearer ${supCoBToken}`)
      .send({ breedName: 'Ross 308' });
    assert.equal(breedBRes.status, 201);

    const shedBRes = await request(app)
      .post(`/api/companies/${companyBId}/breeder/sheds`)
      .set('Authorization', `Bearer ${supCoBToken}`)
      .send({
        shedName: 'External Shed VB1',
        branch_id: branchBId,
        shedType: 'Cage',
        capacityBirds: 3000,
        status: 'active',
      });
    assert.equal(shedBRes.status, 201);

    const flockBRes = await request(app)
      .post(`/api/companies/${companyBId}/breeder/flocks`)
      .set('Authorization', `Bearer ${supCoBToken}`)
      .send({
        flockName: 'External Batch VB1',
        breed: breedBRes.body.data._id,
        shed: shedBRes.body.data._id,
        placementDate: '2026-06-01',
        openingMaleCount: 80,
        openingFemaleCount: 800,
      });
    assert.equal(flockBRes.status, 201);
    crossCoFlockId = flockBRes.body.data._id;

    // Seed UOM & Medicine / Vaccine StockItem masters
    const doseUom = await UnitOfMeasurement.create({
      company: companyAId,
      name: 'Doses',
      symbol: 'DOSES',
      code: 'UOM-DOSES',
      status: 'active',
    });

    const [vacUom, medNoUom, medInactive, medCross] = await Promise.all([
      StockItem.create({
        company: companyAId,
        name: 'NDV Lasota Vaccine',
        code: 'VAC-NDV-01',
        uom: doseUom._id,
        currentStock: 5000,
        status: 'active',
      }),
      StockItem.create({
        company: companyAId,
        name: 'Electrolyte Stress Powder',
        code: 'MED-ELEC-01',
        uom: null,
        currentStock: 200,
        status: 'active',
      }),
      StockItem.create({
        company: companyAId,
        name: 'Discontinued Vaccine',
        code: 'VAC-OLD-01',
        currentStock: 100,
        status: 'inactive',
      }),
      StockItem.create({
        company: companyBId,
        name: 'External Vaccine',
        code: 'VAC-EXT-01',
        currentStock: 1000,
        status: 'active',
      }),
    ]);

    vaccineWithUomId = vacUom._id.toString();
    medicineNoUomId = medNoUom._id.toString();
    inactiveMedId = medInactive._id.toString();
    crossCoMedId = medCross._id.toString();
  });

  after(async () => {
    await mongoose.connection.dropDatabase().catch(() => {});
    await disconnectDB();
  });

  test('1. RBAC, Company & Branch Isolation, and Helper Option Endpoints', async () => {
    const saRes = await request(app)
      .get(`/api/companies/${companyAId}/breeder/vaccinations`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(saRes.status, 403);

    const accRes = await request(app)
      .get(`/api/companies/${companyAId}/breeder/vaccinations`)
      .set('Authorization', `Bearer ${accountantToken}`);
    assert.equal(accRes.status, 403);

    // Read-only vaccination supervisor can load flock options, unit options, and list
    const [flockOpts, unitOpts] = await Promise.all([
      request(app)
        .get(`/api/companies/${companyAId}/breeder/vaccinations/flock-options`)
        .set('Authorization', `Bearer ${readOnlySupToken}`),
      request(app)
        .get(`/api/companies/${companyAId}/breeder/vaccinations/unit-options`)
        .set('Authorization', `Bearer ${readOnlySupToken}`),
    ]);
    assert.equal(flockOpts.status, 200);
    assert.equal(flockOpts.body.data.flocks.length, 2);
    assert.equal(unitOpts.status, 200);
    assert.ok(unitOpts.body.data.units.includes('DOSES'));

    const forbiddenCreate = await request(app)
      .post(`/api/companies/${companyAId}/breeder/vaccinations`)
      .set('Authorization', `Bearer ${readOnlySupToken}`)
      .send({
        flock: activeFlockId,
        medicineItem: vaccineWithUomId,
        administeredDate: '2026-12-14',
        doseQuantity: 1000,
        unit: 'Doses',
      });
    assert.equal(forbiddenCreate.status, 403);

    // Cross-company read blocked
    const crossRes = await request(app)
      .get(`/api/companies/${companyBId}/breeder/vaccinations`)
      .set('Authorization', `Bearer ${fullSupToken}`);
    assert.equal(crossRes.status, 403);
  });

  test('2. Validations: Flock/Medicine refs, zero/negative dose, dates, and unit checks', async () => {
    const endpoint = `/api/companies/${companyAId}/breeder/vaccinations`;

    // Cross-company flock rejected
    const crossFlockRes = await request(app)
      .post(endpoint)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({
        flock: crossCoFlockId,
        medicineItem: vaccineWithUomId,
        administeredDate: '2026-12-14',
        doseQuantity: 100,
        unit: 'Doses',
      });
    assert.equal(crossFlockRes.status, 400);

    // Closed flock rejected
    const closedFlockRes = await request(app)
      .post(endpoint)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({
        flock: closedFlockId,
        medicineItem: vaccineWithUomId,
        administeredDate: '2026-12-14',
        doseQuantity: 100,
        unit: 'Doses',
      });
    assert.equal(closedFlockRes.status, 400);

    // Inactive & cross-company medicine rejected
    const inactiveMedRes = await request(app)
      .post(endpoint)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({
        flock: activeFlockId,
        medicineItem: inactiveMedId,
        administeredDate: '2026-12-14',
        doseQuantity: 100,
        unit: 'Doses',
      });
    assert.equal(inactiveMedRes.status, 400);

    const crossMedRes = await request(app)
      .post(endpoint)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({
        flock: activeFlockId,
        medicineItem: crossCoMedId,
        administeredDate: '2026-12-14',
        doseQuantity: 100,
        unit: 'Doses',
      });
    assert.equal(crossMedRes.status, 400);

    // Zero and negative dose quantities rejected
    for (const badDose of [0, -25, 'invalid']) {
      const doseRes = await request(app)
        .post(endpoint)
        .set('Authorization', `Bearer ${fullSupToken}`)
        .send({
          flock: activeFlockId,
          medicineItem: vaccineWithUomId,
          administeredDate: '2026-12-14',
          doseQuantity: badDose,
          unit: 'Doses',
        });
      assert.equal(doseRes.status, 400);
    }

    // Administered date earlier than scheduled date rejected
    const earlyAdminRes = await request(app)
      .post(endpoint)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({
        flock: activeFlockId,
        medicineItem: vaccineWithUomId,
        scheduledDate: '2026-12-20',
        administeredDate: '2026-12-14',
        doseQuantity: 500,
        unit: 'Doses',
      });
    assert.equal(earlyAdminRes.status, 400);

    // Invalid calendar date rejected
    const badDateRes = await request(app)
      .post(endpoint)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({
        flock: activeFlockId,
        medicineItem: vaccineWithUomId,
        administeredDate: '2026-02-30',
        doseQuantity: 500,
        unit: 'Doses',
      });
    assert.equal(badDateRes.status, 400);

    // Mismatched unit vs medicine item UOM rejected
    const mismatchUnitRes = await request(app)
      .post(endpoint)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({
        flock: activeFlockId,
        medicineItem: vaccineWithUomId,
        administeredDate: '2026-12-14',
        doseQuantity: 500,
        unit: 'Kg',
      });
    assert.equal(mismatchUnitRes.status, 400);

    // Unsupported unit when medicine item has no UOM rejected
    const unsupportedUnitRes = await request(app)
      .post(endpoint)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({
        flock: activeFlockId,
        medicineItem: medicineNoUomId,
        administeredDate: '2026-12-14',
        doseQuantity: 250,
        unit: 'UnknownUnitXYZ',
      });
    assert.equal(unsupportedUnitRes.status, 400);
  });

  test('3. Create record, optional stock_batch_lot_id handling & MongoDB persistence across reload', async () => {
    // Case A: stockBatchLotId omitted (defaults to null)
    const createRes1 = await request(app)
      .post(`/api/companies/${companyAId}/breeder/vaccinations`)
      .set('Authorization', `Bearer ${creatorNoApproveToken}`)
      .send({
        flock: activeFlockId,
        medicineItem: vaccineWithUomId,
        scheduledAge: 14,
        scheduledAgeUnit: 'Days',
        scheduledDate: '2026-12-14',
        administeredDate: '2026-12-14',
        doseQuantity: 1320,
        unit: 'Doses',
        remarks: 'Lasota eye drop administration',
      });
    assert.equal(createRes1.status, 201);
    const created1 = createRes1.body.data;
    vacc1Id = created1._id;

    assert.equal(created1.vaccLogId, 'VAC-0001');
    assert.equal(created1.status, 'draft');
    assert.equal(created1.stockBatchLotId, null);
    assert.equal(created1.scheduledAge, 14);
    assert.equal(created1.scheduledDateKey, '2026-12-14');
    assert.equal(created1.administeredDateKey, '2026-12-14');
    assert.equal(created1.doseQuantity, 1320);
    assert.equal(created1.unit, 'DOSES');

    // Case B: Optional stockBatchLotId provided alongside medicine without fixed UOM
    const createRes2 = await request(app)
      .post(`/api/companies/${companyAId}/breeder/vaccinations`)
      .set('Authorization', `Bearer ${creatorNoApproveToken}`)
      .send({
        flock: activeFlockId,
        medicineItem: medicineNoUomId,
        stockBatchLotId: 'LOT-PENDING-09',
        administeredDate: '2026-12-15',
        doseQuantity: 2.5,
        unit: 'Kg',
      });
    assert.equal(createRes2.status, 201);
    vacc2Id = createRes2.body.data._id;
    assert.equal(createRes2.body.data.vaccLogId, 'VAC-0002');
    assert.equal(createRes2.body.data.stockBatchLotId, 'LOT-PENDING-09');
    assert.equal(createRes2.body.data.scheduledDateKey, null);

    // Reload persistence & filters check
    const filterRes = await request(app)
      .get(`/api/companies/${companyAId}/breeder/vaccinations?flockId=${activeFlockId}&date=2026-12-14`)
      .set('Authorization', `Bearer ${readOnlySupToken}`);
    assert.equal(filterRes.status, 200);
    assert.equal(filterRes.body.data.vaccinationLogs.length, 1);
    assert.equal(filterRes.body.data.vaccinationLogs[0].vaccLogId, 'VAC-0001');

    // Draft delete on vacc2Id
    const delDraftRes = await request(app)
      .delete(`/api/companies/${companyAId}/breeder/vaccinations/${vacc2Id}`)
      .set('Authorization', `Bearer ${creatorNoApproveToken}`);
    assert.equal(delDraftRes.status, 200);
    const deletedDoc = await BreederVaccinationLog.findById(vacc2Id);
    assert.equal(deletedDoc, null);
  });

  test('4. Draft -> Submit -> Approve Workflow, Edit Restrictions, Flock Delete Guard & Zero Inventory FEFO Mutation', async () => {
    // Update draft cleanly
    const updateDraftRes = await request(app)
      .put(`/api/companies/${companyAId}/breeder/vaccinations/${vacc1Id}`)
      .set('Authorization', `Bearer ${creatorNoApproveToken}`)
      .send({
        doseQuantity: 1350,
        administeredDate: '2026-12-15',
        remarks: 'Updated dose after headcount verification',
      });
    assert.equal(updateDraftRes.status, 200);
    assert.equal(updateDraftRes.body.data.doseQuantity, 1350);
    assert.equal(updateDraftRes.body.data.administeredDateKey, '2026-12-15');

    // Direct status change blocked on PUT
    const hijackRes = await request(app)
      .put(`/api/companies/${companyAId}/breeder/vaccinations/${vacc1Id}`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({ status: 'approved' });
    assert.equal(hijackRes.status, 400);

    // Submit draft
    const submitRes = await request(app)
      .patch(`/api/companies/${companyAId}/breeder/vaccinations/${vacc1Id}/submit`)
      .set('Authorization', `Bearer ${creatorNoApproveToken}`);
    assert.equal(submitRes.status, 200);
    assert.equal(submitRes.body.data.status, 'pending_approval');

    // Pending approval locked from edit/delete
    const editPendingRes = await request(app)
      .put(`/api/companies/${companyAId}/breeder/vaccinations/${vacc1Id}`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({ doseQuantity: 100 });
    assert.equal(editPendingRes.status, 409);

    const delPendingRes = await request(app)
      .delete(`/api/companies/${companyAId}/breeder/vaccinations/${vacc1Id}`)
      .set('Authorization', `Bearer ${fullSupToken}`);
    assert.equal(delPendingRes.status, 409);

    // Creator without approve permission blocked (403)
    const forbiddenApproveRes = await request(app)
      .patch(`/api/companies/${companyAId}/breeder/vaccinations/${vacc1Id}/approve`)
      .set('Authorization', `Bearer ${creatorNoApproveToken}`);
    assert.equal(forbiddenApproveRes.status, 403);

    // Full supervisor approves
    const approveRes = await request(app)
      .patch(`/api/companies/${companyAId}/breeder/vaccinations/${vacc1Id}/approve`)
      .set('Authorization', `Bearer ${fullSupToken}`);
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.body.data.status, 'approved');
    assert.equal(approveRes.body.data.inventorySyncStatus, 'pending_integration');
    assert.equal(approveRes.body.data.inventoryVoucherRef, null);

    // Approved record immutable against edit, delete, and re-approve
    const editApprovedRes = await request(app)
      .put(`/api/companies/${companyAId}/breeder/vaccinations/${vacc1Id}`)
      .set('Authorization', `Bearer ${fullSupToken}`)
      .send({ doseQuantity: 100 });
    assert.equal(editApprovedRes.status, 409);

    const delApprovedRes = await request(app)
      .delete(`/api/companies/${companyAId}/breeder/vaccinations/${vacc1Id}`)
      .set('Authorization', `Bearer ${fullSupToken}`);
    assert.equal(delApprovedRes.status, 409);

    const reApproveRes = await request(app)
      .patch(`/api/companies/${companyAId}/breeder/vaccinations/${vacc1Id}/approve`)
      .set('Authorization', `Bearer ${fullSupToken}`);
    assert.equal(reApproveRes.status, 409);

    // Verify Flock Master referential delete guard blocks deleting flock with vaccination logs
    const deleteFlockRes = await request(app)
      .delete(`/api/companies/${companyAId}/breeder/flocks/${activeFlockId}`)
      .set('Authorization', `Bearer ${fullSupToken}`);
    assert.equal(deleteFlockRes.status, 409);

    // Strictly verify ZERO FEFO stock deduction, movement, or inventory voucher creation
    const [vacDocAfter, movementCount, invVoucherCount] = await Promise.all([
      StockItem.findById(vaccineWithUomId).lean(),
      StockMovement.countDocuments({ company: companyAId }),
      InventoryVoucher.countDocuments({ company: companyAId }),
    ]);
    assert.equal(vacDocAfter.currentStock, 5000);
    assert.equal(movementCount, 0);
    assert.equal(invVoucherCount, 0);
  });

  test('5. Breeder-only operator fetches real Inventory Medicine Items via /vaccinations/medicine-options and saves TEST vaccination log', async () => {
    const testMed = await StockItem.create({
      company: companyAId,
      name: 'TEST - Marek Live Vaccine',
      code: 'TEST-MED-99',
      currentStock: 800,
      status: 'active',
    });

    const optRes = await request(app)
      .get(`/api/companies/${companyAId}/breeder/vaccinations/medicine-options`)
      .set('Authorization', `Bearer ${creatorNoApproveToken}`)
      .set('X-Branch-Id', branchAId);
    assert.equal(optRes.status, 200);
    const fetchedMed = optRes.body.data.medicineItems.find((m) => String(m._id) === String(testMed._id));
    assert.ok(fetchedMed);

    const saveRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/vaccinations`)
      .set('Authorization', `Bearer ${creatorNoApproveToken}`)
      .set('X-Branch-Id', branchAId)
      .send({
        flock: activeFlockId,
        medicineItem: fetchedMed._id,
        administeredDate: '2026-12-15',
        doseQuantity: 500,
        unit: 'Doses',
        remarks: 'TEST medicine verification',
      });
    assert.equal(saveRes.status, 201);
    assert.equal(String(saveRes.body.data.medicineItem._id), String(testMed._id));
  });

  test('6. Temporary TEST Medicine items are closed by default, work only when BREEDER_ALLOW_TEST_MASTERS=true, and preserve historical records when disabled', async () => {
    const stockItemsBefore = await StockItem.countDocuments({ company: companyAId });

    const prevFlagOuter = process.env.BREEDER_ALLOW_TEST_MASTERS;
    delete process.env.BREEDER_ALLOW_TEST_MASTERS;

    const defaultClosedRes = await request(app)
      .get(`/api/companies/${companyAId}/breeder/vaccinations/medicine-options`)
      .set('Authorization', `Bearer ${creatorNoApproveToken}`)
      .set('X-Branch-Id', branchAId);
    assert.equal(defaultClosedRes.status, 200);
    assert.equal(defaultClosedRes.body.data.testingModeEnabled, false);
    assert.equal(defaultClosedRes.body.data.medicineItems.some((m) => m.isTestMaster), false);

    process.env.BREEDER_ALLOW_TEST_MASTERS = 'true';
    try {
      const optRes = await request(app)
        .get(`/api/companies/${companyAId}/breeder/vaccinations/medicine-options`)
        .set('Authorization', `Bearer ${creatorNoApproveToken}`)
        .set('X-Branch-Id', branchAId);
      assert.equal(optRes.status, 200);
      assert.equal(optRes.body.data.testingModeEnabled, true);

    const expectedMedicines = [
      "TEST - Marek's Vaccine",
      'TEST - Newcastle Disease Vaccine',
      'TEST - Infectious Bronchitis Vaccine',
    ];
    for (const medName of expectedMedicines) {
      const match = optRes.body.data.medicineItems.find((m) => m.name === medName);
      assert.ok(match, `Missing test medicine option: ${medName}`);
      assert.equal(match.isTestMaster, true);
      assert.ok(mongoose.Types.ObjectId.isValid(match._id));
    }

    const [stockItemsAfter, testMedCount] = await Promise.all([
      StockItem.countDocuments({ company: companyAId }),
      BreederTestInventoryMaster.countDocuments({ company: companyAId, optionType: 'medicine_item' }),
    ]);
    assert.equal(stockItemsAfter, stockItemsBefore);
    assert.equal(testMedCount, 3);

    const newcastleOpt = optRes.body.data.medicineItems.find(
      (m) => m.name === 'TEST - Newcastle Disease Vaccine'
    );

    const createTestVaccRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/vaccinations`)
      .set('Authorization', `Bearer ${creatorNoApproveToken}`)
      .set('X-Branch-Id', branchAId)
      .send({
        flock: activeFlockId,
        medicineItem: newcastleOpt._id,
        stockBatchLotId: null,
        scheduledAge: 4,
        scheduledAgeUnit: 'Weeks',
        scheduledDate: '2026-12-10',
        administeredDate: '2026-12-15',
        doseQuantity: 1000,
        unit: 'Doses',
        remarks: 'Temporary test vaccine log',
      });
    assert.equal(createTestVaccRes.status, 201);
    assert.equal(createTestVaccRes.body.data.isTestRecord, true);
    assert.equal(createTestVaccRes.body.data.medicineItemSource, 'test_master');
    assert.equal(createTestVaccRes.body.data.inventorySyncStatus, 'not_applicable');
    assert.equal(createTestVaccRes.body.data.stockBatchLotId, null);
    assert.equal(createTestVaccRes.body.data.medicineItem.name, 'TEST - Newcastle Disease Vaccine');
    assert.equal(createTestVaccRes.body.data.medicineItem.isTestMaster, true);

    const testVaccId = createTestVaccRes.body.data._id;

    // Cross-company isolation: company B supervisor cannot use company A's test medicine master ID
    const crossCoCreateRes = await request(app)
      .post(`/api/companies/${companyBId}/breeder/vaccinations`)
      .set('Authorization', `Bearer ${supCoBToken}`)
      .send({
        flock: crossCoFlockId,
        medicineItem: newcastleOpt._id,
        administeredDate: '2026-12-15',
        doseQuantity: 200,
        unit: 'Doses',
      });
    assert.equal(crossCoCreateRes.status, 400);

    // Submit & approve workflow works while skipping Inventory FEFO sync
    const submitRes = await request(app)
      .patch(`/api/companies/${companyAId}/breeder/vaccinations/${testVaccId}/submit`)
      .set('Authorization', `Bearer ${creatorNoApproveToken}`);
    assert.equal(submitRes.status, 200);
    assert.equal(submitRes.body.data.medicineItem.name, 'TEST - Newcastle Disease Vaccine');

    const approveRes = await request(app)
      .patch(`/api/companies/${companyAId}/breeder/vaccinations/${testVaccId}/approve`)
      .set('Authorization', `Bearer ${fullSupToken}`);
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.body.data.status, 'approved');
    assert.equal(approveRes.body.data.isTestRecord, true);
    assert.equal(approveRes.body.data.inventorySyncStatus, 'not_applicable');
    assert.equal(approveRes.body.data.inventoryVoucherRef, null);

    // Zero Inventory movement or voucher writes
    const [movementCount, invVoucherCount] = await Promise.all([
      StockMovement.countDocuments({ company: companyAId }),
      InventoryVoucher.countDocuments({ company: companyAId }),
    ]);
    assert.equal(movementCount, 0);
    assert.equal(invVoucherCount, 0);

    // Turning off BREEDER_ALLOW_TEST_MASTERS removes test options, blocks new test logs, and retains old log hydration
    const prevFlag = process.env.BREEDER_ALLOW_TEST_MASTERS;
    process.env.BREEDER_ALLOW_TEST_MASTERS = 'false';
    try {
      const disabledOptsRes = await request(app)
        .get(`/api/companies/${companyAId}/breeder/vaccinations/medicine-options`)
        .set('Authorization', `Bearer ${creatorNoApproveToken}`)
        .set('X-Branch-Id', branchAId);
      assert.equal(disabledOptsRes.status, 200);
      assert.equal(disabledOptsRes.body.data.testingModeEnabled, false);
      assert.equal(disabledOptsRes.body.data.medicineItems.some((m) => m.isTestMaster), false);

      const rejectedRes = await request(app)
        .post(`/api/companies/${companyAId}/breeder/vaccinations`)
        .set('Authorization', `Bearer ${creatorNoApproveToken}`)
        .set('X-Branch-Id', branchAId)
        .send({
          flock: activeFlockId,
          medicineItem: newcastleOpt._id,
          administeredDate: '2026-12-15',
          doseQuantity: 100,
          unit: 'Doses',
        });
      assert.equal(rejectedRes.status, 400);

      const [listRes, getRes] = await Promise.all([
        request(app)
          .get(`/api/companies/${companyAId}/breeder/vaccinations`)
          .set('Authorization', `Bearer ${readOnlySupToken}`),
        request(app)
          .get(`/api/companies/${companyAId}/breeder/vaccinations/${testVaccId}`)
          .set('Authorization', `Bearer ${readOnlySupToken}`),
      ]);
      assert.equal(listRes.status, 200);
      const listMatch = listRes.body.data.vaccinationLogs.find((r) => String(r._id) === String(testVaccId));
      assert.ok(listMatch);
      assert.equal(listMatch.medicineItem.name, 'TEST - Newcastle Disease Vaccine');
      assert.equal(listMatch.isTestRecord, true);

      assert.equal(getRes.status, 200);
      assert.equal(getRes.body.data.medicineItem.name, 'TEST - Newcastle Disease Vaccine');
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
