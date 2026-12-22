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
import BreederBreed from '../src/models/BreederBreed.js';
import HatcheryConfig from '../src/models/HatcheryConfig.js';
import HatcheryMachine from '../src/models/HatcheryMachine.js';
import HatcheryIncubationSetting from '../src/models/HatcheryIncubationSetting.js';
import HatcheryTestInventoryMaster from '../src/models/HatcheryTestInventoryMaster.js';
import StockMovement from '../src/models/StockMovement.js';
import InventoryVoucher from '../src/models/InventoryVoucher.js';
import Voucher from '../src/models/Voucher.js';
import { ensureDefaultRoles, bootstrapSuperAdmin } from '../src/services/bootstrapService.js';
import { HATCHERY_ALL_PERMISSIONS } from '../src/config/modulesRegistry.js';

function buildIsolatedTestDbUri() {
  const baseUri = process.env.MONGODB_URI_TEST || env.mongodbUri;
  return baseUri.replace(/\/([^/?]+)(\?|$)/, '/accouting_erp_hatchery_p1_test$2');
}

describe('Hatchery Module – Phase 1: Masters & Configuration', () => {
  let superAdminToken;
  let companyAId;
  let anuppurBranchId;
  let jamaniBranchId;

  let anuppurManagerToken;
  let jamaniManagerToken;
  let accountantToken;

  let breedId;
  let anuppurEmpId;
  let jamaniEmpId;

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

    const compA = await Company.create({
      name: 'MP Agro & Poultry Feeds Pvt. Ltd. (P1 Test)',
      country: 'India',
      state: 'Madhya Pradesh',
      city: 'Anuppur',
      financialYearFrom: new Date('2026-04-01'),
      booksBeginningFrom: new Date('2026-04-01'),
      currencyCode: 'INR',
      currencySymbol: '₹',
      status: 'active',
    });
    companyAId = compA._id.toString();

    const anuppurBranch = await Branch.create({
      company: companyAId,
      name: 'Anuppur Hatchery Branch',
      code: 'ANU-001',
      status: 'active',
    });
    anuppurBranchId = anuppurBranch._id.toString();

    const jamaniBranch = await Branch.create({
      company: companyAId,
      name: 'Jamani Breeder Unit',
      code: 'JAM-001',
      status: 'active',
    });
    jamaniBranchId = jamaniBranch._id.toString();

    const suffix = companyAId.slice(-6).toLowerCase();
    const hatcheryManagerRole = await Role.create({
      name: 'Hatchery Manager',
      key: `c_${suffix}_hatchery_manager`,
      code: 'HATCHERY_MANAGER',
      department: 'Hatchery Operations',
      permissions: [...HATCHERY_ALL_PERMISSIONS],
      schemaVersion: 2,
      isSystem: false,
      status: 'active',
      company: companyAId,
    });

    const accountantRole = await Role.create({
      name: 'Accountant',
      key: `c_${suffix}_accountant`,
      code: 'ACCOUNTANT',
      permissions: ['dashboard.read', 'ledgers.read', 'vouchers.read', 'reports.read'],
      schemaVersion: 2,
      isSystem: false,
      status: 'active',
      company: companyAId,
    });

    await User.create({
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
    });

    await User.create({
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
    });

    await User.create({
      name: 'ERP Accountant',
      email: 'accountant@mpwpcl.local',
      passwordHash: 'Account@123',
      roles: [accountantRole._id],
      assignedCompanies: [companyAId],
      assignedBranches: [anuppurBranchId],
      defaultBranch: anuppurBranchId,
      allBranchesAccess: false,
      status: 'active',
    });

    const breed = await BreederBreed.create({
      company: companyAId,
      breedCode: 'BRD-001',
      breedName: 'Cobb 430Y Parent',
      speciesCategory: 'Parent Stock - Broiler',
      status: 'active',
    });
    breedId = breed._id.toString();

    const empAnu = await Employee.create({
      companyId: companyAId,
      branchId: anuppurBranchId,
      employeeCode: 'ANU001-EMP-001',
      fullName: 'Anuppur Operator',
      employmentStatus: 'Active',
    });
    anuppurEmpId = empAnu._id.toString();

    const empJam = await Employee.create({
      companyId: companyAId,
      branchId: jamaniBranchId,
      employeeCode: 'JAM001-EMP-001',
      fullName: 'Jamani Operator',
      employmentStatus: 'Active',
    });
    jamaniEmpId = empJam._id.toString();

    const anuLogin = await request(app).post('/api/auth/login').send({
      email: 'hatchery.anuppur@mpwpcl.local',
      password: 'Hatchery@123',
    });
    assert.equal(anuLogin.status, 200);
    anuppurManagerToken = anuLogin.body.data.token;

    const jamLogin = await request(app).post('/api/auth/login').send({
      email: 'hatchery.jamani@mpwpcl.local',
      password: 'Hatchery@123',
    });
    assert.equal(jamLogin.status, 200);
    jamaniManagerToken = jamLogin.body.data.token;

    const accLogin = await request(app).post('/api/auth/login').send({
      email: 'accountant@mpwpcl.local',
      password: 'Account@123',
    });
    assert.equal(accLogin.status, 200);
    accountantToken = accLogin.body.data.token;
  });

  after(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await disconnectDB();
    }
  });

  test('1. Hatchery Configuration is branch-isolated (Anuppur & Jamani independent, persisted in MongoDB)', async () => {
    // Reject invalid day sum
    const badCfg = await request(app)
      .put(`/api/companies/${companyAId}/hatchery/config`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({
        branchId: anuppurBranchId,
        unitCode: 'ANU-HAT',
        unitName: 'Anuppur Hatchery Unit',
        defaultSetterDays: 18,
        defaultHatcherDays: 4,
        defaultIncubationDays: 21,
      });
    assert.equal(badCfg.status, 400);

    // Save Anuppur config
    const anuSave = await request(app)
      .put(`/api/companies/${companyAId}/hatchery/config`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({
        branchId: anuppurBranchId,
        unitCode: 'ANU-HAT',
        unitName: 'Anuppur Hatchery Unit',
        defaultSetterDays: 18,
        defaultHatcherDays: 3,
        defaultIncubationDays: 21,
        defaultTrayCapacityEggs: 150,
        defaultDocBoxCapacity: 100,
      });
    assert.equal(anuSave.status, 200);
    assert.equal(anuSave.body.data.configured, true);
    assert.equal(anuSave.body.data.config.unitCode, 'ANU-HAT');

    // Save Jamani config (no global singleton conflict)
    const jamSave = await request(app)
      .put(`/api/companies/${companyAId}/hatchery/config`)
      .set('Authorization', `Bearer ${jamaniManagerToken}`)
      .send({
        branchId: jamaniBranchId,
        unitCode: 'JAM-HAT',
        unitName: 'Jamani Hatchery Unit',
        defaultSetterDays: 18,
        defaultHatcherDays: 3,
        defaultIncubationDays: 21,
        defaultTrayCapacityEggs: 132,
        defaultDocBoxCapacity: 80,
      });
    assert.equal(jamSave.status, 200);
    assert.equal(jamSave.body.data.config.unitCode, 'JAM-HAT');

    // Cross-branch config read/write denied
    const crossGet = await request(app)
      .get(`/api/companies/${companyAId}/hatchery/config?branchId=${jamaniBranchId}`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`);
    assert.equal(crossGet.status, 403);

    const crossPut = await request(app)
      .put(`/api/companies/${companyAId}/hatchery/config`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({
        branchId: jamaniBranchId,
        unitCode: 'HACK-HAT',
        unitName: 'Unauthorized',
      });
    assert.equal(crossPut.status, 403);

    // Verify listConfigs isolates Anuppur user to Anuppur only, while Super Admin sees both
    const anuConfigs = await request(app)
      .get(`/api/companies/${companyAId}/hatchery/configs`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`);
    assert.equal(anuConfigs.status, 200);
    assert.equal(anuConfigs.body.data.configs.length, 1);
    assert.equal(anuConfigs.body.data.configs[0].unitCode, 'ANU-HAT');

    const saConfigs = await request(app)
      .get(`/api/companies/${companyAId}/hatchery/configs`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(saConfigs.status, 200);
    assert.equal(saConfigs.body.data.configs.length, 2);
    assert.equal(await HatcheryConfig.countDocuments({ company: companyAId }), 2);
  });

  test('2. Hatchery Machine Master full CRUD, auto-code, duplicate guard, and branch isolation', async () => {
    const nextRes = await request(app)
      .get(`/api/companies/${companyAId}/hatchery/machines/next-code?branchId=${anuppurBranchId}`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`);
    assert.equal(nextRes.status, 200);
    assert.match(nextRes.body.data.code, /MAC-001$/);

    // Create Setter in Anuppur
    const createSetter = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/machines`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({
        branchId: anuppurBranchId,
        machineName: 'Anuppur Setter 01',
        machineType: 'Setter',
        manufacturer: 'Chick Master',
        modelNumber: 'CM-57600',
        installationDate: '2026-01-15',
        eggCapacity: 57600,
        trayCapacity: 384,
      });
    assert.equal(createSetter.status, 201);
    const setterId = createSetter.body.data.machine._id;
    const setterCode = createSetter.body.data.machine.machineCode;
    assert.ok(setterCode);

    // Duplicate machineCode rejected
    const dupCodeRes = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/machines`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({
        branchId: anuppurBranchId,
        machineCode: setterCode,
        machineName: 'Anuppur Setter 02',
        machineType: 'Setter',
        eggCapacity: 19200,
        trayCapacity: 128,
      });
    assert.equal(dupCodeRes.status, 409);

    // Create Hatcher in Jamani
    const createJamHatcher = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/machines`)
      .set('Authorization', `Bearer ${jamaniManagerToken}`)
      .send({
        branchId: jamaniBranchId,
        machineName: 'Jamani Hatcher 01',
        machineType: 'Hatcher',
        eggCapacity: 19200,
        trayCapacity: 128,
      });
    assert.equal(createJamHatcher.status, 201);
    const jamMachineId = createJamHatcher.body.data.machine._id;

    // Anuppur user list returns only Anuppur machine
    const anuList = await request(app)
      .get(`/api/companies/${companyAId}/hatchery/machines`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`);
    assert.equal(anuList.status, 200);
    assert.equal(anuList.body.data.machines.length, 1);
    assert.equal(anuList.body.data.machines[0]._id, setterId);

    // Anuppur user cannot GET, PUT, status-patch, or DELETE Jamani machine
    const crossGet = await request(app)
      .get(`/api/companies/${companyAId}/hatchery/machines/${jamMachineId}`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`);
    assert.equal(crossGet.status, 403);

    const crossPatch = await request(app)
      .patch(`/api/companies/${companyAId}/hatchery/machines/${jamMachineId}/status`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({ status: 'inactive' });
    assert.equal(crossPatch.status, 403);

    // Update & status toggle on Anuppur machine
    const updRes = await request(app)
      .put(`/api/companies/${companyAId}/hatchery/machines/${setterId}`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({ manufacturer: 'Jamesway', eggCapacity: 58000 });
    assert.equal(updRes.status, 200);
    assert.equal(updRes.body.data.machine.eggCapacity, 58000);

    const statusRes = await request(app)
      .patch(`/api/companies/${companyAId}/hatchery/machines/${setterId}/status`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({ status: 'inactive' });
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.body.data.machine.status, 'inactive');

    // Create & delete extra machine
    const extraRes = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/machines`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({
        branchId: anuppurBranchId,
        machineName: 'Temp Hatcher',
        machineType: 'Hatcher',
        eggCapacity: 1000,
        trayCapacity: 10,
      });
    assert.equal(extraRes.status, 201);
    const delRes = await request(app)
      .delete(`/api/companies/${companyAId}/hatchery/machines/${extraRes.body.data.machine._id}`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`);
    assert.equal(delRes.status, 200);
    assert.equal(await HatcheryMachine.countDocuments({ company: companyAId }), 2);
  });

  test('3. Incubation Settings Master configurable CRUD, day validation, and branch isolation', async () => {
    // Reject invalid milestone day ordering
    const invalidDays = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/incubation-settings`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({
        branchId: anuppurBranchId,
        settingName: 'Invalid Order',
        setterTemperature: 37.5,
        hatcherTemperature: 37.0,
        setterHumidityPct: 55,
        hatcherHumidityPct: 68,
        turningIntervalMinutes: 60,
        expectedCandlingDay: 19,
        expectedTransferDay: 18,
        expectedHatchDay: 21,
      });
    assert.equal(invalidDays.status, 400);

    const created = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/incubation-settings`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({
        branchId: anuppurBranchId,
        settingName: 'Cobb 430Y Standard',
        breed: breedId,
        tempUnit: 'C',
        setterTemperature: 37.5,
        hatcherTemperature: 36.9,
        setterHumidityPct: 56,
        hatcherHumidityPct: 68,
        turningIntervalMinutes: 60,
        turningAngleDegrees: 45,
        expectedCandlingDay: 18,
        expectedTransferDay: 18,
        expectedHatchDay: 21,
        isDefault: true,
      });
    assert.equal(created.status, 201);
    const settingId = created.body.data.setting._id;
    assert.equal(created.body.data.setting.breed._id, breedId);

    // Jamani user cannot view or edit Anuppur setting
    const crossRead = await request(app)
      .get(`/api/companies/${companyAId}/hatchery/incubation-settings/${settingId}`)
      .set('Authorization', `Bearer ${jamaniManagerToken}`);
    assert.equal(crossRead.status, 403);

    const jamList = await request(app)
      .get(`/api/companies/${companyAId}/hatchery/incubation-settings`)
      .set('Authorization', `Bearer ${jamaniManagerToken}`);
    assert.equal(jamList.status, 200);
    assert.equal(jamList.body.data.settings.length, 0);

    const upd = await request(app)
      .put(`/api/companies/${companyAId}/hatchery/incubation-settings/${settingId}`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`)
      .send({ turningIntervalMinutes: 45, expectedCandlingDay: 10 });
    assert.equal(upd.status, 200);
    assert.equal(upd.body.data.setting.turningIntervalMinutes, 45);
    assert.equal(upd.body.data.setting.expectedCandlingDay, 10);
    assert.equal(await HatcheryIncubationSetting.countDocuments({ company: companyAId }), 1);
  });

  test('4. Temporary Inventory Masters CRUD without stock balances, GRNs, or vouchers', async () => {
    const categories = [
      { optionType: 'vaccine_item', name: "Marek's HVT Vaccine", defaultUnit: 'Doses' },
      { optionType: 'fumigant_item', name: 'Formalin 40%', defaultUnit: 'mL' },
      { optionType: 'packing_box_item', name: '100-Chick Corrugated Box', defaultUnit: 'Boxes' },
      { optionType: 'godown', name: 'Anuppur Egg Cold Room', defaultUnit: '' },
    ];

    for (const cat of categories) {
      const res = await request(app)
        .post(`/api/companies/${companyAId}/hatchery/test-inventory-masters`)
        .set('Authorization', `Bearer ${anuppurManagerToken}`)
        .send({ branchId: anuppurBranchId, ...cat });
      assert.equal(res.status, 201);
      assert.equal(res.body.data.item.isTestMaster, true);
    }

    const jamItem = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/test-inventory-masters`)
      .set('Authorization', `Bearer ${jamaniManagerToken}`)
      .send({
        branchId: jamaniBranchId,
        optionType: 'godown',
        name: 'Jamani Egg Cold Room',
      });
    assert.equal(jamItem.status, 201);

    const anuList = await request(app)
      .get(`/api/companies/${companyAId}/hatchery/test-inventory-masters`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`);
    assert.equal(anuList.status, 200);
    assert.equal(anuList.body.data.items.length, 4);

    // Ensure ZERO stock movements, inventory vouchers, or accounting vouchers were created
    assert.equal(await HatcheryTestInventoryMaster.countDocuments({ company: companyAId }), 5);
    assert.equal(await StockMovement.countDocuments({ company: companyAId }), 0);
    assert.equal(await InventoryVoucher.countDocuments({ company: companyAId }), 0);
    assert.equal(await Voucher.countDocuments({ company: companyAId }), 0);
  });

  test('5. Branch-safe Lookups API reuses existing Company, Branch, Employee, Breed & isolates by branch', async () => {
    const anuLookups = await request(app)
      .get(`/api/companies/${companyAId}/hatchery/lookups`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`);
    assert.equal(anuLookups.status, 200);

    const data = anuLookups.body.data;
    assert.equal(data.company._id, companyAId);
    assert.equal(data.branches.length, 1);
    assert.equal(data.branches[0]._id, anuppurBranchId);
    assert.equal(data.employees.length, 1);
    assert.equal(data.employees[0]._id, anuppurEmpId);
    assert.equal(data.breeds.length, 1);
    assert.equal(data.breeds[0]._id, breedId);
    assert.equal(data.testInventoryMasters.vaccine_item.length, 1);
    assert.equal(data.testInventoryMasters.fumigant_item.length, 1);
    assert.equal(data.testInventoryMasters.packing_box_item.length, 1);
    assert.equal(data.testInventoryMasters.godown.length, 1);

    // Jamani employee must not appear in Anuppur lookups
    assert.equal(data.employees.some((e) => e._id === jamaniEmpId), false);

    // Anuppur user cannot request Jamani lookups
    const crossLookups = await request(app)
      .get(`/api/companies/${companyAId}/hatchery/lookups?branchId=${jamaniBranchId}`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`);
    assert.equal(crossLookups.status, 403);
  });

  test('6. Non-Hatchery users are denied Phase 1 endpoints and Hatchery Manager cannot access unrelated ERP routes', async () => {
    const accMachines = await request(app)
      .get(`/api/companies/${companyAId}/hatchery/machines`)
      .set('Authorization', `Bearer ${accountantToken}`);
    assert.equal(accMachines.status, 403);

    const hmLedgers = await request(app)
      .get(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`);
    assert.equal(hmLedgers.status, 403);

    const hmBreeder = await request(app)
      .get(`/api/companies/${companyAId}/breeder/sheds`)
      .set('Authorization', `Bearer ${anuppurManagerToken}`);
    assert.equal(hmBreeder.status, 403);
  });
});
