import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import request from 'supertest';
import mongoose from 'mongoose';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { ensureDefaultRoles } from '../src/services/bootstrapService.js';
import { generateToken } from '../src/utils/token.js';
import { createCompanyAdminToken } from './helpers/companyAdminToken.js';

import Company from '../src/models/Company.js';
import Branch from '../src/models/Branch.js';
import Fpo from '../src/models/Fpo.js';
import FpoBranchMapping from '../src/models/FpoBranchMapping.js';
import Warehouse from '../src/models/Warehouse.js';
import BreederUnitConfig from '../src/models/BreederUnitConfig.js';
import HatcheryConfig from '../src/models/HatcheryConfig.js';
import Role from '../src/models/Role.js';
import User from '../src/models/User.js';

const SAMPLE_PDF_DATA_URL = `data:application/pdf;base64,${Buffer.from('%PDF-1.4 sample rent agreement').toString('base64')}`;

describe('Godown Master – Client Excel Specification (13 Fields & GDN-0001)', () => {
  let companyA;
  let companyB;
  let adminToken;
  let inventoryRoleToken;
  let restrictedBranchToken;

  let branchFpo1;
  let branchFpo2;
  let branchDirectFpo1;
  let branchNoFpo;
  let branchOtherCo;

  let fpo1;
  let fpo2;
  let legacyCentralWarehouse;

  before(async () => {
    const isolatedUri = env.mongodbUri
      ? env.mongodbUri.replace(/(\/[^/?]+)(\?|$)/, '/fids_godown_k1_test$2')
      : 'mongodb://127.0.0.1:27017/fids_godown_k1_test';

    if (mongoose.connection.readyState === 1) {
      await disconnectDB();
    }
    await connectDB(isolatedUri);
    await mongoose.connection.dropDatabase();
    await ensureDefaultRoles();

    [companyA, companyB] = await Promise.all([
      Company.create({
        name: `Godown Spec Co A ${Date.now()}`,
        code: `GSA${String(Date.now()).slice(-4)}`,
        country: 'India',
        state: 'Madhya Pradesh',
        city: 'Bhopal',
        pinCode: '462001',
        address: 'Alpha Rd',
        email: 'gsa@test.local',
        mobile: '9876543210',
        financialYearFrom: new Date('2026-04-01'),
        booksBeginningFrom: new Date('2026-04-01'),
        currency: 'INR',
        currencySymbol: '₹',
        status: 'active',
      }),
      Company.create({
        name: `Godown Spec Co B ${Date.now()}`,
        code: `GSB${String(Date.now()).slice(-4)}`,
        country: 'India',
        state: 'Madhya Pradesh',
        city: 'Indore',
        pinCode: '452001',
        address: 'Beta Rd',
        email: 'gsb@test.local',
        mobile: '9876543211',
        financialYearFrom: new Date('2026-04-01'),
        booksBeginningFrom: new Date('2026-04-01'),
        currency: 'INR',
        currencySymbol: '₹',
        status: 'active',
      }),
    ]);

    adminToken = await createCompanyAdminToken([companyA, companyB]);

    [fpo1, fpo2] = await Promise.all([
      Fpo.create({
        fpoCode: 'FPO-001',
        fpoName: 'Narmada Poultry FPO Ltd',
        registeredUnder: 'Companies Act 2013',
        dateOfIncorporation: new Date('2021-01-10'),
        cinOrRegNo: 'U01110MP2021PTC000001',
        faceValuePerShare: 10,
        pan: 'ABCDE1234F',
        tan: 'BPLN00001A',
        registeredAddress: 'Itarsi FPO Complex',
        officeAddress: 'Itarsi Office',
        communicationAddress: 'Itarsi Comm',
        mobile: '9876543201',
        officialEmail: 'fpo1@test.local',
        company: companyA._id,
        status: 'active',
      }),
      Fpo.create({
        fpoCode: 'FPO-002',
        fpoName: 'Satpura Farmers FPO Ltd',
        registeredUnder: 'Companies Act 2013',
        dateOfIncorporation: new Date('2022-03-15'),
        cinOrRegNo: 'U01110MP2022PTC000002',
        faceValuePerShare: 10,
        pan: 'ABCDE5678G',
        tan: 'BPLN00002B',
        registeredAddress: 'Betul FPO Complex',
        officeAddress: 'Betul Office',
        communicationAddress: 'Betul Comm',
        mobile: '9876543202',
        officialEmail: 'fpo2@test.local',
        company: companyA._id,
        status: 'active',
      }),
    ]);

    [branchFpo1, branchFpo2, branchDirectFpo1, branchNoFpo, branchOtherCo] = await Promise.all([
      Branch.create({
        company: companyA._id,
        name: 'Itarsi Feed Mill',
        code: 'ITS-001',
        officeAddress: 'Plot 12, Industrial Area, Itarsi',
        address: 'Plot 12, Industrial Area, Itarsi',
        country: 'India',
        state: 'Madhya Pradesh',
        district: 'Narmadapuram',
        city: 'Narmadapuram',
        pinCode: '461111',
        status: 'active',
      }),
      Branch.create({
        company: companyA._id,
        name: 'Betul Cold Hub',
        code: 'BET-001',
        officeAddress: 'Station Road, Betul',
        address: 'Station Road, Betul',
        country: 'India',
        state: 'Madhya Pradesh',
        district: 'Betul',
        city: 'Betul',
        pinCode: '460001',
        status: 'active',
      }),
      Branch.create({
        company: companyA._id,
        name: 'Sohagpur Sub Unit',
        code: 'SOH-001',
        fpoId: fpo1._id,
        fpoCode: fpo1.fpoCode,
        fpoName: fpo1.fpoName,
        officeAddress: 'NH-46, Sohagpur',
        address: 'NH-46, Sohagpur',
        country: 'India',
        state: 'Madhya Pradesh',
        district: 'Narmadapuram',
        pinCode: '461771',
        status: 'active',
      }),
      Branch.create({
        company: companyA._id,
        name: 'Jamani Legacy Unit',
        code: 'JAM-001',
        fpoId: companyA._id, // Legacy Company ID stored on Branch
        fpoCode: 'FPO-LEG',
        fpoName: 'Legacy Co Fallback',
        officeAddress: 'Jamani Rd',
        address: 'Jamani Rd',
        country: 'India',
        state: 'Madhya Pradesh',
        district: 'Narmadapuram',
        pinCode: '461115',
        status: 'active',
      }),
      Branch.create({
        company: companyB._id,
        name: 'Indore Unit',
        code: 'IND-001',
        status: 'active',
      }),
    ]);

    await Promise.all([
      FpoBranchMapping.create({
        mapping_id: 'FBM-001',
        fpo_id: fpo1._id,
        company_id: companyA._id,
        branch_id: branchFpo1._id,
        is_primary: true,
        status: 'active',
        effective_from: new Date('2026-04-01'),
      }),
      FpoBranchMapping.create({
        mapping_id: 'FBM-002',
        fpo_id: fpo2._id,
        company_id: companyA._id,
        branch_id: branchFpo2._id,
        is_primary: true,
        status: 'active',
        effective_from: new Date('2026-04-01'),
      }),
    ]);

    // Legacy branch:null Warehouse preserved as WH-001
    legacyCentralWarehouse = await Warehouse.create({
      company: companyA._id,
      branch: null,
      name: 'Main Central Godown',
      code: 'WH-001',
      address: 'Central Warehouse Depot',
      isDefault: true,
      status: 'active',
    });

    const [invRole, brRole] = await Promise.all([
      Role.create({
        name: 'Inventory Keeper',
        key: 'inventory_keeper_test',
        code: 'INV_TEST',
        company: companyA._id,
        permissions: [
          'inventory_management.read',
          'inventory_management.create',
          'inventory_management.update',
          'inventory_management.delete',
        ],
        status: 'active',
      }),
      Role.create({
        name: 'Itarsi Godown User',
        key: 'itarsi_godown_user',
        code: 'ITS_WH_USER',
        company: companyA._id,
        permissions: [
          'inventory_management.read',
          'inventory_management.create',
          'inventory_management.update',
        ],
        dataAccessScope: 'selected_branches',
        assignedBranches: [branchFpo1._id],
        status: 'active',
      }),
    ]);

    const [invUser, brUser] = await Promise.all([
      User.create({
        name: 'Inventory Manager',
        email: `inv.spec.${companyA._id}@test.local`,
        passwordHash: 'Password@123',
        roles: [invRole._id],
        assignedCompanies: [companyA._id],
        allBranchesAccess: true,
        status: 'active',
      }),
      User.create({
        name: 'Itarsi Operator',
        email: `its.spec.${companyA._id}@test.local`,
        passwordHash: 'Password@123',
        roles: [brRole._id],
        assignedCompanies: [companyA._id],
        allBranchesAccess: false,
        assignedBranches: [branchFpo1._id],
        defaultBranch: branchFpo1._id,
        status: 'active',
      }),
    ]);

    await invUser.populate('roles');
    await brUser.populate('roles');
    inventoryRoleToken = generateToken(invUser);
    restrictedBranchToken = generateToken(brUser);
  });

  after(async () => {
    await mongoose.connection.dropDatabase().catch(() => {});
    await disconnectDB();
  });

  test('1. Auto-generates GDN-0001 code preview and minimal API create works', async () => {
    const nextRes = await request(app)
      .get(`/api/companies/${companyA._id}/inventory/warehouses/next-code`)
      .set('Authorization', `Bearer ${inventoryRoleToken}`);

    assert.equal(nextRes.status, 200);
    assert.equal(nextRes.body.data.nextCode, 'GDN-0001');

    const minRes = await request(app)
      .post(`/api/companies/${companyA._id}/inventory/warehouses`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Minimal Compatibility Store', branch: branchFpo1._id });

    assert.equal(minRes.status, 201);
    assert.equal(minRes.body.data.warehouse.code, 'GDN-0001');
  });

  test('2. FPO lookups exclude Company IDs and filter Branches strictly by selected FPO', async () => {
    const optRes = await request(app)
      .get(`/api/companies/${companyA._id}/inventory/warehouses/fpo-options`)
      .set('Authorization', `Bearer ${inventoryRoleToken}`);

    assert.equal(optRes.status, 200);
    const { fpos, branchesByFpo } = optRes.body.data;
    assert.equal(fpos.length, 2);
    assert.ok(!fpos.some((f) => String(f._id) === String(companyA._id)));

    const fpo1BranchCodes = (branchesByFpo[String(fpo1._id)] || []).map((b) => b.code).sort();
    const fpo2BranchCodes = (branchesByFpo[String(fpo2._id)] || []).map((b) => b.code).sort();
    assert.deepEqual(fpo1BranchCodes, ['ITS-001', 'SOH-001']);
    assert.deepEqual(fpo2BranchCodes, ['BET-001']);

    // Mismatched FPO -> Branch rejected under strictGodownValidation
    const mismatchRes = await request(app)
      .post(`/api/companies/${companyA._id}/inventory/warehouses`)
      .set('Authorization', `Bearer ${inventoryRoleToken}`)
      .send({
        strictGodownValidation: true,
        name: 'Mismatched FPO Branch Godown',
        godownType: 'Main Godown',
        fpoId: fpo1._id,
        branch: branchFpo2._id,
        address: 'Station Road',
        country: 'India',
        state: 'Madhya Pradesh',
        district: 'Betul',
        pinCode: '460001',
        isRented: false,
      });

    assert.equal(mismatchRes.status, 400);
    assert.match(
      mismatchRes.body.error.message,
      /does not belong to the selected FPO|not actively mapped to the selected Branch/i
    );

    const unmappedMismatchRes = await request(app)
      .post(`/api/companies/${companyA._id}/inventory/warehouses`)
      .set('Authorization', `Bearer ${inventoryRoleToken}`)
      .send({
        strictGodownValidation: true,
        name: 'Unlinked FPO Branch Godown',
        godownType: 'Main Godown',
        fpoId: fpo1._id,
        branch: branchNoFpo._id,
        address: 'Jamani Rd',
        country: 'India',
        state: 'Madhya Pradesh',
        district: 'Narmadapuram',
        pinCode: '461115',
        isRented: false,
      });

    assert.equal(unmappedMismatchRes.status, 400);
    assert.match(unmappedMismatchRes.body.error.message, /does not belong to the selected FPO/i);

    // Company ID passed as fpoId rejected
    const companyAsFpoRes = await request(app)
      .post(`/api/companies/${companyA._id}/inventory/warehouses`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        strictGodownValidation: true,
        name: 'Company ID Rejection Test',
        godownType: 'Main Godown',
        fpoId: companyA._id,
        branch: branchNoFpo._id,
        address: 'Jamani Rd',
        country: 'India',
        state: 'Madhya Pradesh',
        district: 'Narmadapuram',
        pinCode: '461115',
        isRented: false,
      });

    assert.equal(companyAsFpoRes.status, 400);
    assert.match(companyAsFpoRes.body.error.message, /Company ID cannot be stored as fpoId/i);
  });

  test('3. Supports all three Godown Types and rejects unlisted Godown Type values', async () => {
    const invalidTypeRes = await request(app)
      .post(`/api/companies/${companyA._id}/inventory/warehouses`)
      .set('Authorization', `Bearer ${inventoryRoleToken}`)
      .send({
        strictGodownValidation: true,
        name: 'Invalid Type Godown',
        godownType: 'Cold Storage Hub',
        fpoId: fpo1._id,
        branch: branchFpo1._id,
        address: 'Plot 1',
        country: 'India',
        state: 'Madhya Pradesh',
        district: 'Narmadapuram',
        pinCode: '461111',
        isRented: false,
      });
    assert.equal(invalidTypeRes.status, 400);

    const expectedTypes = [
      { type: 'Main Godown', expectedCode: 'GDN-0002', branch: branchFpo1._id, fpo: fpo1._id },
      { type: 'Sub Godown', expectedCode: 'GDN-0003', branch: branchDirectFpo1._id, fpo: fpo1._id },
      { type: 'Village Godown', expectedCode: 'GDN-0004', branch: branchFpo2._id, fpo: fpo2._id },
    ];

    for (const row of expectedTypes) {
      const res = await request(app)
        .post(`/api/companies/${companyA._id}/inventory/warehouses`)
        .set('Authorization', `Bearer ${inventoryRoleToken}`)
        .send({
          strictGodownValidation: true,
          name: `${row.type} Alpha`,
          godownType: row.type,
          fpoId: row.fpo,
          branch: row.branch,
          address: `100 ${row.type} Lane`,
          country: 'India',
          state: 'Madhya Pradesh',
          district: 'Narmadapuram',
          pinCode: '461111',
          isRented: false,
        });

      assert.equal(res.status, 201);
      const wh = res.body.data.warehouse;
      assert.equal(wh.code, row.expectedCode);
      assert.equal(wh.godownType, row.type);
      assert.equal(wh.fpoId._id, String(row.fpo));
      assert.equal(wh.branch._id, String(row.branch));
      assert.equal(wh.isRented, false);
      assert.equal(wh.rentAgreement, null);
    }
  });

  test('4. Enforces mandatory address, cascading geo fields, and exact 6-digit PIN', async () => {
    const missingDistrictRes = await request(app)
      .post(`/api/companies/${companyA._id}/inventory/warehouses`)
      .set('Authorization', `Bearer ${inventoryRoleToken}`)
      .send({
        strictGodownValidation: true,
        name: 'Missing Geo Field Godown',
        godownType: 'Main Godown',
        fpoId: fpo1._id,
        branch: branchFpo1._id,
        address: 'Plot 5',
        country: 'India',
        state: 'Madhya Pradesh',
        district: '',
        pinCode: '461111',
        isRented: false,
      });
    assert.equal(missingDistrictRes.status, 400);
    assert.match(missingDistrictRes.body.error.message, /District is required/i);

    const badPinRes = await request(app)
      .post(`/api/companies/${companyA._id}/inventory/warehouses`)
      .set('Authorization', `Bearer ${inventoryRoleToken}`)
      .send({
        strictGodownValidation: true,
        name: 'Bad PIN Godown',
        godownType: 'Main Godown',
        fpoId: fpo1._id,
        branch: branchFpo1._id,
        address: 'Plot 5',
        country: 'India',
        state: 'Madhya Pradesh',
        district: 'Narmadapuram',
        pinCode: '4611',
        isRented: false,
      });
    assert.equal(badPinRes.status, 400);
    assert.match(badPinRes.body.error.message, /6 numeric digits/i);
  });

  test('5. Godown Rent Agreement is mandatory only when rented and clears when un-rented', async () => {
    const missingAgreementRes = await request(app)
      .post(`/api/companies/${companyA._id}/inventory/warehouses`)
      .set('Authorization', `Bearer ${inventoryRoleToken}`)
      .send({
        strictGodownValidation: true,
        name: 'Rented Without Agreement',
        godownType: 'Sub Godown',
        fpoId: fpo1._id,
        branch: branchFpo1._id,
        address: 'Main Market',
        country: 'India',
        state: 'Madhya Pradesh',
        district: 'Narmadapuram',
        pinCode: '461111',
        isRented: true,
        rentAgreement: null,
      });

    assert.equal(missingAgreementRes.status, 400);
    assert.match(missingAgreementRes.body.error.message, /Godown Rent Agreement is mandatory when the Godown is rented/i);

    const rentedRes = await request(app)
      .post(`/api/companies/${companyA._id}/inventory/warehouses`)
      .set('Authorization', `Bearer ${inventoryRoleToken}`)
      .send({
        strictGodownValidation: true,
        name: 'Rented With Agreement',
        godownType: 'Sub Godown',
        fpoId: fpo1._id,
        branch: branchFpo1._id,
        address: 'Main Market',
        country: 'India',
        state: 'Madhya Pradesh',
        district: 'Narmadapuram',
        pinCode: '461111',
        isRented: true,
        rentAgreement: {
          fileName: 'lease-2026.pdf',
          mimeType: 'application/pdf',
          dataUrl: SAMPLE_PDF_DATA_URL,
        },
      });

    assert.equal(rentedRes.status, 201);
    const created = rentedRes.body.data.warehouse;
    assert.equal(created.code, 'GDN-0005');
    assert.equal(created.isRented, true);
    assert.equal(created.rentAgreement.fileName, 'lease-2026.pdf');

    // Editing code is rejected
    const immutableRes = await request(app)
      .put(`/api/companies/${companyA._id}/inventory/warehouses/${created._id}`)
      .set('Authorization', `Bearer ${inventoryRoleToken}`)
      .send({
        strictGodownValidation: true,
        code: 'GDN-9999',
        name: created.name,
        godownType: created.godownType,
        fpoId: fpo1._id,
        branch: branchFpo1._id,
        address: created.address,
        country: 'India',
        state: 'Madhya Pradesh',
        district: 'Narmadapuram',
        pinCode: '461111',
        isRented: true,
        rentAgreement: created.rentAgreement,
      });
    assert.equal(immutableRes.status, 400);
    assert.equal(immutableRes.body.error.code, 'CODE_IMMUTABLE');

    // Switching isRented to false clears rentAgreement and preserves GDN-0005
    const unrentedRes = await request(app)
      .put(`/api/companies/${companyA._id}/inventory/warehouses/${created._id}`)
      .set('Authorization', `Bearer ${inventoryRoleToken}`)
      .send({
        strictGodownValidation: true,
        name: 'Converted Owned Godown',
        godownType: 'Main Godown',
        fpoId: fpo1._id,
        branch: branchFpo1._id,
        address: created.address,
        country: 'India',
        state: 'Madhya Pradesh',
        district: 'Narmadapuram',
        pinCode: '461111',
        isRented: false,
        rentAgreement: null,
      });
    assert.equal(unrentedRes.status, 200);
    assert.equal(unrentedRes.body.data.warehouse.code, 'GDN-0005');
    assert.equal(unrentedRes.body.data.warehouse.isRented, false);
    assert.equal(unrentedRes.body.data.warehouse.rentAgreement, null);
  });

  test('6. Legacy branch:null WH-001 record remains editable and compatible with Breeder/Hatchery configs', async () => {
    const updateRes = await request(app)
      .put(`/api/companies/${companyA._id}/inventory/warehouses/${legacyCentralWarehouse._id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        strictGodownValidation: true,
        name: 'Main Central Godown Updated',
        branch: null,
        fpoId: null,
        address: 'Central Depot Block C',
      });

    assert.equal(updateRes.status, 200);
    assert.equal(updateRes.body.data.warehouse._id, String(legacyCentralWarehouse._id));
    assert.equal(updateRes.body.data.warehouse.code, 'WH-001');
    assert.equal(updateRes.body.data.warehouse.branch, null);

    const gdn = await Warehouse.findOne({ company: companyA._id, code: 'GDN-0002' }).lean();
    await BreederUnitConfig.create({
      company: companyA._id,
      warehouses: { rawMaterial: gdn._id },
    });
    await HatcheryConfig.create({
      company: companyA._id,
      branch: branchFpo1._id,
      unitCode: 'HT-001',
      unitName: 'Test Hatchery Unit',
      warehouses: { eggColdRoom: legacyCentralWarehouse._id },
    });

    const breederCfg = await BreederUnitConfig.findOne({ company: companyA._id })
      .populate('warehouses.rawMaterial', 'name code status')
      .lean();
    const hatcheryCfg = await HatcheryConfig.findOne({ company: companyA._id })
      .populate('warehouses.eggColdRoom', 'name code status')
      .lean();

    assert.equal(breederCfg.warehouses.rawMaterial.code, 'GDN-0002');
    assert.equal(hatcheryCfg.warehouses.eggColdRoom.code, 'WH-001');
  });

  test('7. Branch-restricted user isolation and cross-company rejection', async () => {
    const listRes = await request(app)
      .get(`/api/companies/${companyA._id}/inventory/warehouses`)
      .set('Authorization', `Bearer ${restrictedBranchToken}`)
      .set('X-Branch-Id', String(branchFpo1._id));

    assert.equal(listRes.status, 200);
    assert.ok(listRes.body.data.warehouses.every((w) => w.branch && String(w.branch._id) === String(branchFpo1._id)));

    const forbiddenCreate = await request(app)
      .post(`/api/companies/${companyA._id}/inventory/warehouses`)
      .set('Authorization', `Bearer ${restrictedBranchToken}`)
      .send({
        strictGodownValidation: true,
        name: 'Forbidden Betul Godown',
        godownType: 'Main Godown',
        fpoId: fpo2._id,
        branch: branchFpo2._id,
        address: 'Betul Rd',
        country: 'India',
        state: 'Madhya Pradesh',
        district: 'Betul',
        pinCode: '460001',
        isRented: false,
      });
    assert.equal(forbiddenCreate.status, 403);

    const crossCompanyCreate = await request(app)
      .post(`/api/companies/${companyA._id}/inventory/warehouses`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Cross Company Store',
        branch: branchOtherCo._id,
      });
    assert.equal(crossCompanyCreate.status, 400);
    assert.equal(crossCompanyCreate.body.error.code, 'INVALID_BRANCH_COMPANY');
  });
});
