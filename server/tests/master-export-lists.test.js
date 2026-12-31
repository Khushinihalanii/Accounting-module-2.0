import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app.js';
import { disconnectDB } from '../src/config/db.js';
import Company from '../src/models/Company.js';
import Branch from '../src/models/Branch.js';
import User from '../src/models/User.js';
import Contractor from '../src/models/Contractor.js';
import Transporter from '../src/models/Transporter.js';
import Agent from '../src/models/Agent.js';
import Employee from '../src/models/Employee.js';
import EmployeeFinancialProfile from '../src/models/EmployeeFinancialProfile.js';
import Department from '../src/models/Department.js';
import Location from '../src/models/Location.js';
import PaymentTerm from '../src/models/PaymentTerm.js';
import GstConfiguration from '../src/models/GstConfiguration.js';
import Vendor from '../src/models/Vendor.js';
import Customer from '../src/models/Customer.js';
import ServiceProviderProfile from '../src/models/ServiceProviderProfile.js';
import SundryDebtorProfile from '../src/models/SundryDebtorProfile.js';
import SundryCreditorProfile from '../src/models/SundryCreditorProfile.js';
import { formatFpoListDto } from '../src/services/fpoService.js';
import { ensureCompanyAdminRole } from '../src/services/bootstrapService.js';
import { generateToken } from '../src/utils/token.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_master_export_lists_test?replicaSet=rs0';
const COUNT = 130;
const LIMIT = 50;
const pad = (i) => String(i).padStart(4, '0');
const pan = (letter, i) => `AB${letter}PE${pad(i)}F`;
const mobile = (i) => `98${String(10000000 + i)}`;

/** Every master the Export CSV button reads page by page: [path, model, record fields, records in the answer]. */
const MASTERS = [
  ['contractors', Contractor, (i) => ({ contractorCode: `CON-${pad(i)}`, contractorName: `Contractor ${i}`, status: 'Active' }), (b) => b.data.contractors],
  ['transporters', Transporter, (i) => ({ transporterCode: `TRN-${pad(i)}`, transporterName: `Transporter ${i}`, status: 'Active' }), (b) => b.data.transporters],
  ['agents', Agent, (i) => ({ agentCode: `AGT-${pad(i)}`, agentName: `Agent ${i}`, status: 'Active' }), (b) => b.data.agents],
  ['employees', Employee, (i) => ({ employeeCode: `EMP-${pad(i)}`, accountingCode: `ACC-EMP-${pad(i)}`, fullName: `Employee ${i}`, pan: pan('C', i), aadhaarNumber: `23456789${pad(i)}`, uan: `10020030${pad(i)}`, officialEmail: `e${i}@fids.local`, mobile: mobile(i), employmentStatus: 'Active' }), (b) => b.data.employees],
  ['employee-financial-profiles', EmployeeFinancialProfile, (i) => ({ profileCode: `EMP-FIN-${pad(i)}`, employeeId: new mongoose.Types.ObjectId(), bankName: i === 1 ? 'Bank (Main)' : 'SBI', salaryType: i % 2 ? 'Monthly' : 'Annual', status: 'Active' }), (b) => b.data.profiles],
  ['departments', Department, (i) => ({ departmentCode: `DEP-${pad(i)}`, departmentName: `Department ${i}`, status: 'Active' }), (b) => b.data],
  ['locations', Location, (i) => ({ locationCode: `LOC-${pad(i)}`, locationName: `Location ${i}`, status: 'Active' }), (b) => b.data],
  ['payment-terms', PaymentTerm, (i) => ({ termCode: `PT-${pad(i)}`, termName: `Term ${i}`, isDefault: false, status: 'Active' }), (b) => b.data],
  ['gst-configurations', GstConfiguration, (i) => ({ taxCode: `GST-${pad(i)}`, taxName: `Tax ${i}`, gstRate: 5, status: 'Active' }), (b) => b.data.gstConfigurations],
  ['vendors/supplier-profiles', Vendor, (i) => ({ vendorCode: `V-${pad(i)}`, accountingCode: `SUP-${pad(i)}`, vendorName: `Supplier ${i}`, supplierCategory: 'Feed', pan: pan('C', i), status: 'Active' }), (b) => b.data.suppliers],
  ['customers/buyer-profiles', Customer, (i) => ({ customerCode: `C-${pad(i)}`, accountingCode: `BUY-${pad(i)}`, customerName: `Buyer ${i}`, mappingType: 'FPO', pan: pan('C', i), status: 'Active' }), (b) => b.data.buyers],
  ['service-providers', ServiceProviderProfile, (i) => ({ accountCode: `SP-${pad(i)}`, accountName: `Provider ${i}`, serviceProviderName: `Provider ${i}`, spoCode: `SPO-${pad(i)}`, pan: pan('C', i), aadhaarNumber: `23456789${pad(i)}`, mobile: mobile(i), status: 'Active' }), (b) => b.data.serviceProviders],
  ['sundry-debtors', SundryDebtorProfile, (i) => ({ accountCode: `SD-${pad(i)}`, accountName: `Debtor ${i}`, pan: pan('C', i), aadhaarNumber: `23456789${pad(i)}`, gstin: `23${pan('C', i)}1Z5`, mobile: mobile(i), status: 'Active' }), (b) => b.data.items],
  ['sundry-creditors', SundryCreditorProfile, (i) => ({ accountCode: `SC-${pad(i)}`, accountName: `Creditor ${i}`, pan: pan('C', i), aadhaarNumber: `23456789${pad(i)}`, gstin: `23${pan('C', i)}1Z5`, mobile: mobile(i), status: 'Active' }), (b) => b.data.items],
];

describe('Master lists read page by page for Export CSV', () => {
  let company;
  let other;
  let token;

  const get = (path, bearer = token) => {
    const req = request(app).get(`/api/companies/${path}`);
    return bearer ? req.set('Authorization', `Bearer ${bearer}`) : req;
  };

  before(async () => {
    await mongoose.connect(TEST_DB_URI);
    await mongoose.connection.db.dropDatabase();
    const make = (name) =>
      Company.create({ name, financialYearFrom: new Date('2026-04-01'), booksBeginningFrom: new Date('2026-04-01'), status: 'active' });
    company = await make('Export Co');
    other = await make('Other Co');
    const branch = await Branch.create({ company: company._id, name: 'Main', code: 'MAIN', isHeadOffice: true, status: 'active' });
    const role = await ensureCompanyAdminRole(company._id, company.name);
    const user = await User.create({
      name: 'Export Admin',
      email: 'export@fids.local',
      passwordHash: 'Password123!',
      roles: [role._id],
      assignedCompanies: [company._id],
      assignedBranches: [branch._id],
      allBranchesAccess: true,
      status: 'active',
    });
    token = generateToken(await User.findById(user._id).populate('roles'));

    // One shared creation time, as after an import: only a second sort key keeps the pages apart
    const createdAt = new Date('2026-06-01T10:00:00.000Z');
    for (const [, Model, fields] of MASTERS) {
      const rows = (companyId, from, count) =>
        Array.from({ length: count }, (_, k) => ({ companyId, ...fields(from + k), createdAt, updatedAt: createdAt }));
      await Model.collection.insertMany([...rows(company._id, 1, COUNT), ...rows(other._id, 1, 5)]);
    }
  });

  after(async () => {
    await mongoose.connection.db.dropDatabase();
    await disconnectDB();
  });

  for (const [path, Model, , pick] of MASTERS) {
    test(`${path}: all pages together give every record of the company exactly once`, async () => {
      const seen = [];
      for (let page = 1; page <= Math.ceil(COUNT / LIMIT); page += 1) {
        const res = await get(`${company._id}/${path}?page=${page}&limit=${LIMIT}`);
        assert.equal(res.status, 200, JSON.stringify(res.body).slice(0, 300));
        assert.equal(res.body.data.pagination?.total ?? res.body.data.total ?? res.body.total, COUNT);
        seen.push(...pick(res.body).map((r) => String(r._id)));
      }
      assert.equal(seen.length, COUNT);
      assert.equal(new Set(seen).size, COUNT, 'a record was repeated on two pages, so another one was missed');
      const own = await Model.countDocuments({ _id: { $in: seen }, companyId: company._id });
      assert.equal(own, COUNT, 'records of another company were returned');
    });

    test(`${path}: another company and callers without login are refused`, async () => {
      assert.equal((await get(`${other._id}/${path}`)).status, 403);
      assert.equal((await get(`${company._id}/${path}`, null)).status, 401);
    });
  }

  test('Employee Financial Profile: the Salary Type filter is applied', async () => {
    const list = async (qs) => (await get(`${company._id}/employee-financial-profiles?limit=100&${qs}`)).body.data;
    for (const type of ['Monthly', 'Annual']) {
      const { profiles, total } = await list(`salaryType=${type}`);
      assert.equal(total, COUNT / 2);
      assert.ok(profiles.every((p) => p.salaryType === type));
    }
    assert.equal((await list('salaryType=All')).total, COUNT);
    assert.equal((await list('')).total, COUNT);
  });

  test('Employee Financial Profile: brackets in the search text are ordinary characters', async () => {
    const res = await get(`${company._id}/employee-financial-profiles?search=${encodeURIComponent('Bank (Main')}`);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.total, 1);
  });

  test('the FPO list carries the exported fields and keeps the PAN masked', () => {
    const dto = formatFpoListDto({
      fpoCode: 'FPO-001', fpoName: 'Test FPO', pan: 'AAACV1001A', pfRegistrationCode: 'PF1', esicRegistrationCode: 'ES1',
      professionalTaxNo: 'PT1', registeredAddress: 'R', officeAddress: 'O', communicationAddress: 'C',
      country: 'India', state: 'Madhya Pradesh', district: 'Sehore', pinCode: '466001',
    });
    assert.deepEqual(
      [dto.pfRegistrationCode, dto.esicRegistrationCode, dto.professionalTaxNo, dto.registeredAddress, dto.officeAddress, dto.communicationAddress],
      ['PF1', 'ES1', 'PT1', 'R', 'O', 'C']
    );
    assert.deepEqual([dto.country, dto.state, dto.district, dto.pinCode], ['India', 'Madhya Pradesh', 'Sehore', '466001']);
    assert.equal(dto.pan, undefined);
    assert.ok(!JSON.stringify(dto).includes('AAACV1001A'));
  });
});
