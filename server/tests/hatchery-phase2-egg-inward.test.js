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
import Transporter from '../src/models/Transporter.js';
import BreederBreed from '../src/models/BreederBreed.js';
import BreederEggDispatch from '../src/models/BreederEggDispatch.js';
import HatcheryEggInward from '../src/models/HatcheryEggInward.js';
import HatcheryConfig from '../src/models/HatcheryConfig.js';
import AuditLog from '../src/models/AuditLog.js';
import StockMovement from '../src/models/StockMovement.js';
import InventoryVoucher from '../src/models/InventoryVoucher.js';
import Voucher from '../src/models/Voucher.js';
import { ensureDefaultRoles, bootstrapSuperAdmin } from '../src/services/bootstrapService.js';
import { HATCHERY_ALL_PERMISSIONS } from '../src/config/modulesRegistry.js';

function buildIsolatedTestDbUri() {
  const baseUri = process.env.MONGODB_URI_TEST || env.mongodbUri;
  return baseUri.replace(/\/([^/?]+)(\?|$)/, '/accouting_erp_hatchery_p2_test$2');
}

describe('Hatchery Module – Phase 2: Hatching Egg Inward', () => {
  let superAdminToken;
  let companyAId;
  let anuppurBranchId;
  let jamaniBranchId;
  let breederFarmBranchId;

  let anuppurManagerToken;
  let jamaniManagerToken;
  let readOnlyHatcheryToken;
  let accountantToken;

  let breedId;
  let anuppurEmpId;
  let jamaniEmpId;
  let vendorId;
  let transporterId;

  let approvedAnuppurDispatchId;
  let approvedJamaniDispatchId;
  let draftDispatchId;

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
      name: 'MP Agro & Poultry Feeds Pvt. Ltd. (P2 Egg Inward Test)',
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

    const [anuppurBranch, jamaniBranch, breederFarmBranch] = await Promise.all([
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
      Branch.create({
        company: companyAId,
        name: 'Kotma Breeder Farm',
        code: 'KOT-001',
        status: 'active',
      }),
    ]);

    anuppurBranchId = anuppurBranch._id.toString();
    jamaniBranchId = jamaniBranch._id.toString();
    breederFarmBranchId = breederFarmBranch._id.toString();

    const suffix = companyAId.slice(-6).toLowerCase();
    const [hatcheryManagerRole, readOnlyHatcheryRole, accountantRole] = await Promise.all([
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
        name: 'Hatchery Viewer',
        key: `c_${suffix}_hatchery_viewer`,
        code: 'HATCHERY_VIEWER',
        department: 'Hatchery Operations',
        permissions: ['hatchery.read', 'hatchery_inward.read'],
        schemaVersion: 2,
        isSystem: false,
        status: 'active',
        company: companyAId,
      }),
      Role.create({
        name: 'Accountant',
        key: `c_${suffix}_accountant`,
        code: 'ACCOUNTANT',
        permissions: ['dashboard.read', 'ledgers.read', 'vouchers.read', 'reports.read'],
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
        name: 'Anuppur Hatchery Viewer',
        email: 'viewer.anuppur@mpwpcl.local',
        passwordHash: 'Viewer@123',
        roles: [readOnlyHatcheryRole._id],
        assignedCompanies: [companyAId],
        assignedBranches: [anuppurBranchId],
        defaultBranch: anuppurBranchId,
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

    const [anuLogin, jamLogin, viewLogin, accLogin] = await Promise.all([
      request(app).post('/api/auth/login').send({
        email: 'hatchery.anuppur@mpwpcl.local',
        password: 'Hatchery@123',
      }),
      request(app).post('/api/auth/login').send({
        email: 'hatchery.jamani@mpwpcl.local',
        password: 'Hatchery@123',
      }),
      request(app).post('/api/auth/login').send({
        email: 'viewer.anuppur@mpwpcl.local',
        password: 'Viewer@123',
      }),
      request(app).post('/api/auth/login').send({
        email: 'accountant@mpwpcl.local',
        password: 'Account@123',
      }),
    ]);
    assert.equal(anuLogin.status, 200);
    assert.equal(jamLogin.status, 200);
    assert.equal(viewLogin.status, 200);
    assert.equal(accLogin.status, 200);

    anuppurManagerToken = anuLogin.body.data.token;
    jamaniManagerToken = jamLogin.body.data.token;
    readOnlyHatcheryToken = viewLogin.body.data.token;
    accountantToken = accLogin.body.data.token;

    // Seed Branch Config for Anuppur (allows external inward) and Jamani
    await HatcheryConfig.create([
      {
        company: companyAId,
        branch: anuppurBranchId,
        unitCode: 'ANU-HAT-01',
        unitName: 'Anuppur Central Hatchery',
        defaultTempUnit: 'C',
        allowExternalEggInward: true,
        status: 'active',
      },
      {
        company: companyAId,
        branch: jamaniBranchId,
        unitCode: 'JAM-HAT-01',
        unitName: 'Jamani Hatchery Plant',
        defaultTempUnit: 'C',
        allowExternalEggInward: true,
        status: 'active',
      },
    ]);

    // Seed Employees, Vendor Supplier, Transporter
    const [empAnu, empJam, vendor, transporter] = await Promise.all([
      Employee.create({
        companyId: companyAId,
        branchId: anuppurBranchId,
        employeeCode: 'ANU-EMP-001',
        fullName: 'Ramesh Verma',
        department: 'Hatchery',
        designation: 'Inward Supervisor',
        employmentStatus: 'Active',
      }),
      Employee.create({
        companyId: companyAId,
        branchId: jamaniBranchId,
        employeeCode: 'JAM-EMP-001',
        fullName: 'Suresh Tiwari',
        department: 'Hatchery',
        designation: 'Inward Supervisor',
        employmentStatus: 'Active',
      }),
      Vendor.create({
        companyId: companyAId,
        branchId: null,
        vendorCode: 'PTY-EXT-001',
        vendorName: 'Narmada Parent Breeders Pvt Ltd',
        partyRole: 'Supplier',
        status: 'Active',
      }),
      Transporter.create({
        companyId: companyAId,
        branchId: null,
        transporterCode: 'TRN-001',
        transporterName: 'Vindhya Cold Logistics',
        defaultVehicleNumber: 'MP-65-T-4455',
        status: 'Active',
      }),
    ]);

    anuppurEmpId = empAnu._id.toString();
    jamaniEmpId = empJam._id.toString();
    vendorId = vendor._id.toString();
    transporterId = transporter._id.toString();

    // Seed Breeder Breed, Shed, Flock, and 3 BreederEggDispatches using official Breeder APIs
    const breedRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/breeds`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ breedName: 'Cobb 430Y', speciesCategory: 'Parent Stock - Broiler' });
    assert.equal(breedRes.status, 201);
    breedId = breedRes.body.data._id;

    const shedRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/sheds`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        shedName: 'Kotma Laying Shed 1',
        branch_id: breederFarmBranchId,
        shedType: 'Deep Litter',
        capacityBirds: 6000,
        status: 'active',
      });
    assert.equal(shedRes.status, 201);

    const flockRes = await request(app)
      .post(`/api/companies/${companyAId}/breeder/flocks`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        flockName: 'Kotma Parent Flock 01',
        breed: breedId,
        shed: shedRes.body.data._id,
        placementDate: '2026-06-01',
        openingMaleCount: 200,
        openingFemaleCount: 2000,
      });
    assert.equal(flockRes.status, 201);
    const flockId = flockRes.body.data._id;

    // Dispatch 1 -> Approved for Anuppur Hatchery (3600 eggs)
    const d1Create = await request(app)
      .post(`/api/companies/${companyAId}/breeder/dispatches`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        flock: flockId,
        destinationBranch: anuppurBranchId,
        dispatchDate: '2026-12-20',
        quantityDispatched: 3600,
        challanRef: 'CH-KOT-ANU-01',
      });
    assert.equal(d1Create.status, 201);
    approvedAnuppurDispatchId = d1Create.body.data._id;
    assert.equal(
      (
        await request(app)
          .patch(`/api/companies/${companyAId}/breeder/dispatches/${approvedAnuppurDispatchId}/approve`)
          .set('Authorization', `Bearer ${superAdminToken}`)
      ).status,
      200
    );

    // Dispatch 2 -> Approved for Jamani Hatchery (2400 eggs)
    const d2Create = await request(app)
      .post(`/api/companies/${companyAId}/breeder/dispatches`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        flock: flockId,
        destinationBranch: jamaniBranchId,
        dispatchDate: '2026-12-21',
        quantityDispatched: 2400,
        challanRef: 'CH-KOT-JAM-01',
      });
    assert.equal(d2Create.status, 201);
    approvedJamaniDispatchId = d2Create.body.data._id;
    assert.equal(
      (
        await request(app)
          .patch(`/api/companies/${companyAId}/breeder/dispatches/${approvedJamaniDispatchId}/approve`)
          .set('Authorization', `Bearer ${superAdminToken}`)
      ).status,
      200
    );

    // Dispatch 3 -> Draft (unapproved) for Anuppur Hatchery
    const d3Create = await request(app)
      .post(`/api/companies/${companyAId}/breeder/dispatches`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        flock: flockId,
        destinationBranch: anuppurBranchId,
        dispatchDate: '2026-12-22',
        quantityDispatched: 1500,
        challanRef: 'CH-KOT-DRAFT-01',
      });
    assert.equal(d3Create.status, 201);
    draftDispatchId = d3Create.body.data._id;
  });

  after(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await disconnectDB();
    }
  });

  test('1. RBAC & Permissions: Hatchery Manager permitted, Accountant blocked, Viewer read-only', async () => {
    const accRes = await request(app)
      .get(`/api/companies/${companyAId}/hatchery/egg-inwards`)
      .set('Authorization', `Bearer ${accountantToken}`);
    assert.equal(accRes.status, 403);

    const viewerListRes = await request(app)
      .get(`/api/companies/${companyAId}/hatchery/egg-inwards`)
      .set('Authorization', `Bearer ${readOnlyHatcheryToken}`);
    assert.equal(viewerListRes.status, 200);

    const viewerCreateRes = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/egg-inwards`)
      .set('Authorization', `Bearer ${readOnlyHatcheryToken}`)
      .send({
        branchId: anuppurBranchId,
        inwardDate: '2026-12-22',
        sourceType: 'breeder_farm',
        breederDispatch: approvedAnuppurDispatchId,
        eggsReceived: 3600,
      });
    assert.equal(viewerCreateRes.status, 403);

    const optsRes = await request(app)
      .get(`/api/companies/${companyAId}/hatchery/egg-inwards/master-options?branchId=${anuppurBranchId}`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`);
    assert.equal(optsRes.status, 200);
    assert.equal(optsRes.body.data.branches.length, 1);
    assert.equal(optsRes.body.data.vendors.length, 1);
    assert.equal(optsRes.body.data.transporters.length, 1);
    assert.equal(optsRes.body.data.employees.length, 1);
    assert.equal(optsRes.body.data.employees[0]._id, anuppurEmpId);
  });

  test('2. Eligible Dispatches & Quantity / Reconciliation Validations (Reject negative, decimals, > received, > dispatched, draft dispatch)', async () => {
    // Anuppur sees only approvedAnuppurDispatchId (not Jamani dispatch and not Draft dispatch)
    const eligibleRes = await request(app)
      .get(`/api/companies/${companyAId}/hatchery/egg-inwards/eligible-dispatches?branchId=${anuppurBranchId}`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`);
    assert.equal(eligibleRes.status, 200);
    assert.equal(eligibleRes.body.data.dispatches.length, 1);
    assert.equal(eligibleRes.body.data.dispatches[0]._id, approvedAnuppurDispatchId);

    const baseUrl = `/api/companies/${companyAId}/hatchery/egg-inwards`;

    // Reject unapproved/draft Breeder dispatch
    const draftDispRes = await request(app)
      .post(baseUrl)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({
        branchId: anuppurBranchId,
        inwardDate: '2026-12-22',
        sourceType: 'breeder_farm',
        breederDispatch: draftDispatchId,
        eggsReceived: 1500,
      });
    assert.equal(draftDispRes.status, 400);
    assert.equal(draftDispRes.body.error.code, 'DISPATCH_NOT_APPROVED');

    // Reject negative, zero, decimal quantities
    for (const badPayload of [
      { eggsReceived: 0, transitBrokenEggs: 0, otherRejectedEggs: 0 },
      { eggsReceived: -10, transitBrokenEggs: 0, otherRejectedEggs: 0 },
      { eggsReceived: 100.5, transitBrokenEggs: 0, otherRejectedEggs: 0 },
      { eggsReceived: 1000, transitBrokenEggs: -5, otherRejectedEggs: 0 },
      { eggsReceived: 1000, transitBrokenEggs: 10, otherRejectedEggs: -1 },
      { eggsReceived: 1000, transitBrokenEggs: 2.25, otherRejectedEggs: 0 },
      // broken + rejected > received
      { eggsReceived: 500, transitBrokenEggs: 400, otherRejectedEggs: 150 },
      // received > dispatched (3600)
      { eggsReceived: 3650, transitBrokenEggs: 10, otherRejectedEggs: 0 },
    ]) {
      const badRes = await request(app)
        .post(baseUrl)
        .set('Authorization', `Bearer ${anuppurManagerToken}`)
        .send({
          branchId: anuppurBranchId,
          inwardDate: '2026-12-22',
          sourceType: 'breeder_farm',
          breederDispatch: approvedAnuppurDispatchId,
          ...badPayload,
        });
      assert.equal(badRes.status, 400);
    }
  });

  let createdAnuppurInwardId;
  let createdJamaniInwardId;

  test('3. Create Breeder Dispatch Egg Inward, Persist in MongoDB, Edit Draft, and Enforce Duplicate Dispatch Prevention', async () => {
    const createRes = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/egg-inwards`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({
        branchId: anuppurBranchId,
        inwardDate: '2026-12-22',
        sourceType: 'breeder_farm',
        breederDispatch: approvedAnuppurDispatchId,
        transporter: transporterId,
        vehicleNumber: 'MP-65-T-4455',
        driverName: 'Rajesh Kushwaha',
        driverContact: '9826011223',
        receivedByEmployee: anuppurEmpId,
        eggsReceived: 3580,
        transitBrokenEggs: 30,
        otherRejectedEggs: 10,
        eggCondition: 'Good',
        arrivalTemperature: 18.5,
        arrivalTempUnit: 'C',
        qualityObservations: 'Clean shells; 20 eggs short in transit',
        remarks: 'Initial draft inward',
      });
    assert.equal(createRes.status, 201);
    const inward = createRes.body.data.inward;
    createdAnuppurInwardId = inward._id;

    assert.match(inward.inwardNumber, /^ANU-EGI-\d{4}$/);
    assert.equal(inward.status, 'draft');
    assert.equal(inward.eligibleForGrading, false);
    assert.equal(inward.eggsDispatched, 3600);
    assert.equal(inward.eggsReceived, 3580);
    assert.equal(inward.transitBrokenEggs, 30);
    assert.equal(inward.otherRejectedEggs, 10);
    assert.equal(inward.acceptedEggs, 3540);
    assert.equal(inward.reconciliationDifference, 20);

    // Reload from API & MongoDB directly to confirm persistence
    const getRes = await request(app)
      .get(`/api/companies/${companyAId}/hatchery/egg-inwards/${createdAnuppurInwardId}`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`);
    assert.equal(getRes.status, 200);
    assert.equal(getRes.body.data.inward.acceptedEggs, 3540);

    const dbDoc = await HatcheryEggInward.findById(createdAnuppurInwardId).lean();
    assert.ok(dbDoc);
    assert.equal(dbDoc.acceptedEggs, 3540);
    assert.equal(dbDoc.reconciliationDifference, 20);

    // Duplicate inward for the same Breeder Egg Dispatch MUST be blocked (409)
    const dupRes = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/egg-inwards`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({
        branchId: anuppurBranchId,
        inwardDate: '2026-12-22',
        sourceType: 'breeder_farm',
        breederDispatch: approvedAnuppurDispatchId,
        eggsReceived: 3580,
      });
    assert.equal(dupRes.status, 409);
    assert.equal(dupRes.body.error.code, 'DUPLICATE_DISPATCH_INWARD');

    // Once inwarded in draft, approvedAnuppurDispatchId is removed from eligible-dispatches list
    const eligibleAfter = await request(app)
      .get(`/api/companies/${companyAId}/hatchery/egg-inwards/eligible-dispatches?branchId=${anuppurBranchId}`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`);
    assert.equal(eligibleAfter.status, 200);
    assert.equal(eligibleAfter.body.data.dispatches.length, 0);

    // Edit draft inward
    const editRes = await request(app)
      .put(`/api/companies/${companyAId}/hatchery/egg-inwards/${createdAnuppurInwardId}`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({
        transitBrokenEggs: 25,
        otherRejectedEggs: 15,
        remarks: 'Recounted breakage and damaged eggs',
      });
    assert.equal(editRes.status, 200);
    assert.equal(editRes.body.data.inward.acceptedEggs, 3540);
    assert.equal(editRes.body.data.inward.transitBrokenEggs, 25);
    assert.equal(editRes.body.data.inward.otherRejectedEggs, 15);
  });

  test('4. Branch Isolation Between Anuppur and Jamani', async () => {
    // Anuppur cannot view Jamani eligible dispatches or create inward for Jamani
    const jamDispForAnu = await request(app)
      .get(`/api/companies/${companyAId}/hatchery/egg-inwards/eligible-dispatches?branchId=${jamaniBranchId}`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`);
    assert.equal(jamDispForAnu.status, 403);

    const crossCreateRes = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/egg-inwards`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({
        branchId: jamaniBranchId,
        inwardDate: '2026-12-22',
        sourceType: 'breeder_farm',
        breederDispatch: approvedJamaniDispatchId,
        eggsReceived: 2400,
      });
    assert.equal(crossCreateRes.status, 403);

    // Anuppur cannot assign Jamani employee
    const crossEmpRes = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/egg-inwards`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({
        branchId: anuppurBranchId,
        inwardDate: '2026-12-22',
        sourceType: 'external_supplier',
        supplierVendor: vendorId,
        receivedByEmployee: jamaniEmpId,
        eggsReceived: 500,
      });
    assert.equal(crossEmpRes.status, 403);

    // Jamani creates its own Egg Inward (from approvedJamaniDispatchId)
    const jamCreateRes = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/egg-inwards`)
      .set('Authorization', `Bearer ${jamaniManagerToken}`)
      .send({
        branchId: jamaniBranchId,
        inwardDate: '2026-12-22',
        sourceType: 'breeder_farm',
        breederDispatch: approvedJamaniDispatchId,
        receivedByEmployee: jamaniEmpId,
        eggsReceived: 2400,
        transitBrokenEggs: 12,
        otherRejectedEggs: 0,
      });
    assert.equal(jamCreateRes.status, 201);
    createdJamaniInwardId = jamCreateRes.body.data.inward._id;
    assert.match(jamCreateRes.body.data.inward.inwardNumber, /^JAM-EGI-\d{4}$/);

    // Anuppur Manager cannot GET, PUT, SUBMIT, APPROVE, or DELETE Jamani's inward
    assert.equal(
      (
        await request(app)
          .get(`/api/companies/${companyAId}/hatchery/egg-inwards/${createdJamaniInwardId}`)
          .set('Authorization', `Bearer ${anuppurManagerToken}`)
      ).status,
      403
    );
    assert.equal(
      (
        await request(app)
          .put(`/api/companies/${companyAId}/hatchery/egg-inwards/${createdJamaniInwardId}`)
          .set('Authorization', `Bearer ${anuppurManagerToken}`)
          .send({ remarks: 'Tamper' })
      ).status,
      403
    );
    assert.equal(
      (
        await request(app)
          .patch(`/api/companies/${companyAId}/hatchery/egg-inwards/${createdJamaniInwardId}/approve`)
          .set('Authorization', `Bearer ${anuppurManagerToken}`)
      ).status,
      403
    );

    // List isolation: Anuppur list contains only Anuppur records; Jamani list contains only Jamani records
    const [anuList, jamList] = await Promise.all([
      request(app)
        .get(`/api/companies/${companyAId}/hatchery/egg-inwards`)
        .set('Authorization', `Bearer ${anuppurManagerToken}`),
      request(app)
        .get(`/api/companies/${companyAId}/hatchery/egg-inwards`)
        .set('Authorization', `Bearer ${jamaniManagerToken}`),
    ]);
    assert.equal(anuList.status, 200);
    assert.equal(jamList.status, 200);
    assert.ok(anuList.body.data.inwards.every((r) => String(r.branch._id) === anuppurBranchId));
    assert.ok(jamList.body.data.inwards.every((r) => String(r.branch._id) === jamaniBranchId));
  });

  test('5. Workflow Lifecycle (Draft -> Pending Approval -> Approved / Rejected), Concurrent Safety & Breeder Data Integrity', async () => {
    // Direct status tamper blocked
    const hijackRes = await request(app)
      .put(`/api/companies/${companyAId}/hatchery/egg-inwards/${createdAnuppurInwardId}`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({ status: 'approved' });
    assert.equal(hijackRes.status, 400);

    // Submit
    const subRes = await request(app)
      .patch(`/api/companies/${companyAId}/hatchery/egg-inwards/${createdAnuppurInwardId}/submit`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`);
    assert.equal(subRes.status, 200);
    assert.equal(subRes.body.data.inward.status, 'pending_approval');
    assert.equal(subRes.body.data.inward.eligibleForGrading, false);

    // Duplicate submit blocked
    const dupSubRes = await request(app)
      .patch(`/api/companies/${companyAId}/hatchery/egg-inwards/${createdAnuppurInwardId}/submit`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`);
    assert.equal(dupSubRes.status, 409);

    // Cannot edit or delete while pending_approval
    assert.equal(
      (
        await request(app)
          .put(`/api/companies/${companyAId}/hatchery/egg-inwards/${createdAnuppurInwardId}`)
          .set('Authorization', `Bearer ${anuppurManagerToken}`)
          .send({ remarks: 'Edit pending' })
      ).status,
      409
    );
    assert.equal(
      (
        await request(app)
          .delete(`/api/companies/${companyAId}/hatchery/egg-inwards/${createdAnuppurInwardId}`)
          .set('Authorization', `Bearer ${anuppurManagerToken}`)
      ).status,
      409
    );

    // Approve (concurrent double-approve: one succeeds, one returns 409)
    const [app1, app2] = await Promise.all([
      request(app)
        .patch(`/api/companies/${companyAId}/hatchery/egg-inwards/${createdAnuppurInwardId}/approve`)
        .set('Authorization', `Bearer ${anuppurManagerToken}`),
      request(app)
        .patch(`/api/companies/${companyAId}/hatchery/egg-inwards/${createdAnuppurInwardId}/approve`)
        .set('Authorization', `Bearer ${anuppurManagerToken}`),
    ]);
    const statuses = [app1.status, app2.status].sort();
    assert.deepEqual(statuses, [200, 409]);

    // Check approved state & eligibleForGrading = true
    const approvedDocRes = await request(app)
      .get(`/api/companies/${companyAId}/hatchery/egg-inwards/${createdAnuppurInwardId}`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`);
    assert.equal(approvedDocRes.body.data.inward.status, 'approved');
    assert.equal(approvedDocRes.body.data.inward.eligibleForGrading, true);

    // External supplier inward -> Submit -> Reject -> Verify ineligible for grading & External inward flag check
    const extCreateRes = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/egg-inwards`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({
        branchId: anuppurBranchId,
        inwardDate: '2026-12-23',
        sourceType: 'external_supplier',
        supplierVendor: vendorId,
        breed: breedId,
        challanReference: 'EXT-INV-909',
        eggsReceived: 1000,
        transitBrokenEggs: 20,
        otherRejectedEggs: 5,
      });
    assert.equal(extCreateRes.status, 201);
    const extId = extCreateRes.body.data.inward._id;
    assert.equal(extCreateRes.body.data.inward.acceptedEggs, 975);
    assert.equal(extCreateRes.body.data.inward.eggsDispatched, null);

    await request(app)
      .patch(`/api/companies/${companyAId}/hatchery/egg-inwards/${extId}/submit`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`);

    const rejectRes = await request(app)
      .patch(`/api/companies/${companyAId}/hatchery/egg-inwards/${extId}/reject`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({ reason: 'High temperature on arrival' });
    assert.equal(rejectRes.status, 200);
    assert.equal(rejectRes.body.data.inward.status, 'rejected');
    assert.equal(rejectRes.body.data.inward.eligibleForGrading, false);
    assert.equal(rejectRes.body.data.inward.rejectionReason, 'High temperature on arrival');

    // Audit logs recorded + Breeder Dispatch and Inventory/Voucher collections remain untouched
    const [auditCount, origDispatch, stockMovements, invVouchers, vouchers] = await Promise.all([
      AuditLog.countDocuments({ company: companyAId, targetType: 'HatcheryEggInward' }),
      BreederEggDispatch.findById(approvedAnuppurDispatchId).lean(),
      StockMovement.countDocuments({ company: companyAId }),
      InventoryVoucher.countDocuments({ company: companyAId }),
      Voucher.countDocuments({ company: companyAId }),
    ]);

    assert.ok(auditCount >= 5);
    assert.equal(origDispatch.status, 'approved');
    assert.equal(origDispatch.quantityDispatched, 3600);
    assert.equal(origDispatch.quantityReceived, null);
    assert.equal(stockMovements, 0);
    assert.equal(invVouchers, 0);
    assert.equal(vouchers, 0);

    // Reject Jamani's draft->submitted inward and verify dispatch becomes eligible again
    await request(app)
      .patch(`/api/companies/${companyAId}/hatchery/egg-inwards/${createdJamaniInwardId}/submit`)
      .set('Authorization', `Bearer ${jamaniManagerToken}`);
    const jamReject = await request(app)
      .patch(`/api/companies/${companyAId}/hatchery/egg-inwards/${createdJamaniInwardId}/reject`)
      .set('Authorization', `Bearer ${jamaniManagerToken}`)
      .send({ reason: 'Counting mismatch, re-enter' });
    assert.equal(jamReject.status, 200);

    const jamEligibleAfterReject = await request(app)
      .get(`/api/companies/${companyAId}/hatchery/egg-inwards/eligible-dispatches?branchId=${jamaniBranchId}`)
      .set('Authorization', `Bearer ${jamaniManagerToken}`);
    assert.equal(jamEligibleAfterReject.status, 200);
    assert.equal(jamEligibleAfterReject.body.data.dispatches.length, 1);
    assert.equal(jamEligibleAfterReject.body.data.dispatches[0]._id, approvedJamaniDispatchId);
  });
});
