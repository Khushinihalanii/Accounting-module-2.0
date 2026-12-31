import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import Company from '../src/models/Company.js';
import Branch from '../src/models/Branch.js';
import Fpo from '../src/models/Fpo.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { generateToken } from '../src/utils/token.js';

const TEST_DB_URI = process.env.MONGODB_URI_TEST || 'mongodb://127.0.0.1:27017/fids_accounting_erp_test';

const fpoInput = (n, extra = {}) => ({
  fpoName: `Link Test FPO ${n}`,
  registeredUnder: 'Cooperative Society Act',
  dateOfIncorporation: '2021-06-15',
  cinOrRegNo: `LINK/COOP/2021/${n}`,
  faceValuePerShare: 10,
  pan: `AALCT${1000 + n}F`,
  tan: `BPLT${10000 + n}E`,
  registeredAddress: `Registered Road ${n}, Bhopal`,
  officeAddress: `Office Road ${n}, Bhopal`,
  communicationAddress: `Post Road ${n}, Bhopal`,
  country: 'India',
  state: 'Madhya Pradesh',
  district: 'Sehore',
  pinCode: '466001',
  mobile: `98765${40000 + n}`,
  officialEmail: `fpo${n}@linktest.org`,
  ...extra,
});

const branchInput = (fpoId, extra = {}) => ({
  strictProfileValidation: true,
  codeFormat: 'BRN',
  autoGenerateCode: true,
  fpoId,
  name: 'Linked Branch',
  officeAddress: 'Main Road, Sehore',
  communicationAddress: 'Main Road, Sehore',
  country: 'India',
  state: 'Madhya Pradesh',
  district: 'Sehore',
  pinCode: '466001',
  mobile: '9876543210',
  email: 'branch@linktest.org',
  hasSeparateGstin: false,
  ...extra,
});

describe('Branch creation uses the FPO Master', () => {
  let companyA;
  let companyB;
  let adminA;
  let branchManager;
  let viewer;
  const created = { users: [], roles: [] };

  const as = (token) => ({
    get: (url) => request(app).get(url).set('Authorization', `Bearer ${token}`),
    post: (url, body) => request(app).post(url).set('Authorization', `Bearer ${token}`).send(body),
    patch: (url, body) => request(app).patch(url).set('Authorization', `Bearer ${token}`).send(body),
  });
  const makeUser = async (name, permissions, companyIds) => {
    const role = await Role.create({
      name: `${name} role`,
      key: `link_${name}`,
      company: companyIds[0],
      permissions,
      status: 'active',
    });
    const user = await User.create({
      name,
      email: `${name}@linktest.org`,
      passwordHash: 'TestPass123!',
      roles: [role._id],
      assignedCompanies: companyIds,
      allBranchesAccess: true,
      status: 'active',
    });
    created.roles.push(role._id);
    created.users.push(user._id);
    return as(generateToken(user));
  };
  const createFpo = async (n, extra = {}, company = companyA) => {
    const res = await adminA.post('/api/fpos', { ...fpoInput(n, extra), companyId: company._id.toString() });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return res.body.data.fpo;
  };
  const createBranch = (fpoId, extra) => adminA.post(`/api/companies/${companyA._id}/branches`, branchInput(fpoId, extra));

  before(async () => {
    if (mongoose.connection.readyState !== 1) await connectDB(TEST_DB_URI);
    const base = { mailingName: 'Link', state: 'Madhya Pradesh', country: 'India', financialYearFrom: '2026-04-01', booksBeginningFrom: '2026-04-01', status: 'active' };
    await User.deleteMany({ email: /@linktest\.org$/ });
    await Role.deleteMany({ key: /^link_/ });
    await Fpo.deleteMany({ cinOrRegNo: /^LINK\/COOP/ });
    companyA = await Company.create({ ...base, name: 'Link Company A', fpoCode: 'FPO-991' });
    companyB = await Company.create({ ...base, name: 'Link Company B', fpoCode: 'FPO-992' });
    const manage = ['companies.read', 'branches.read', 'branches.manage', 'fpo.read', 'fpo.create', 'fpo.update', 'fpo.disable'];
    adminA = await makeUser('admin_a', manage, [companyA._id, companyB._id]);
    branchManager = await makeUser('branch_manager', ['branches.manage'], [companyA._id]);
    viewer = await makeUser('viewer', ['ledgers.read'], [companyA._id]);
  });

  after(async () => {
    const ids = [companyA?._id, companyB?._id].filter(Boolean);
    await Branch.deleteMany({ company: { $in: ids } });
    await Fpo.deleteMany({ cinOrRegNo: /^LINK\/COOP/ });
    await User.deleteMany({ _id: { $in: created.users } });
    await Role.deleteMany({ _id: { $in: created.roles } });
    await Company.deleteMany({ _id: { $in: ids } });
    await disconnectDB();
  });

  test('a new FPO is listed at once, only for its own company, and only while active', async () => {
    const own = await createFpo(1);
    const other = await createFpo(2, {}, companyB);
    const central = await Fpo.create({ ...fpoInput(3), fpoCode: 'FPO-LINK3', company: null });

    const list = async (companyId) => {
      const res = await branchManager.get(`/api/fpos?status=active&limit=100&companyId=${companyId}`);
      return { status: res.status, ids: (res.body.data?.fpos || []).map((f) => String(f._id)) };
    };
    const listed = await list(companyA._id);
    assert.equal(listed.status, 200);
    assert.ok(listed.ids.includes(String(own._id)));
    assert.ok(listed.ids.includes(String(central._id)), 'central FPOs are usable by every company');
    assert.ok(!listed.ids.includes(String(other._id)));

    // adminA is assigned to both companies: the list still follows the selected company
    const forB = await adminA.get(`/api/fpos?status=active&limit=100&companyId=${companyB._id}`);
    const forBIds = forB.body.data.fpos.map((f) => String(f._id));
    assert.ok(forBIds.includes(String(other._id)) && !forBIds.includes(String(own._id)));

    await adminA.patch(`/api/fpos/${own._id}/status`, { status: 'inactive' });
    assert.ok(!(await list(companyA._id)).ids.includes(String(own._id)));

    assert.equal((await list(companyB._id)).status, 403);
    assert.equal((await list('not-an-id')).status, 400);
    assert.equal((await viewer.get('/api/fpos')).status, 403);
  });

  test('a branch stores the FPO reference and all its details, and empty fields stay empty', async () => {
    const full = await createFpo(11, {
      gstin: '23AALCT1011F1Z5',
      pfRegistrationCode: 'MPBPL0011',
      esicRegistrationCode: 'ESIC0011',
      professionalTaxNo: 'PT0011',
    });
    const res = await createBranch(full._id);
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const saved = await Branch.findById(res.body.data.branch._id).lean();
    assert.equal(String(saved.fpoId), String(full._id));
    assert.equal(String(saved.company), String(companyA._id));
    assert.deepEqual(
      [saved.fpoCode, saved.fpoName, saved.registeredUnder, saved.dateOfIncorporation.toISOString().slice(0, 10), saved.cinNumber],
      [full.fpoCode, 'Link Test FPO 11', 'Cooperative Society Act', '2021-06-15', 'LINK/COOP/2021/11']
    );
    assert.deepEqual(
      [saved.pan, saved.tanNumber, saved.gstin, saved.gstRegistrationType, saved.stateCode],
      ['AALCT1011F', 'BPLT10011E', '23AALCT1011F1Z5', 'Regular', '23']
    );
    assert.deepEqual(
      [saved.pfRegistrationCode, saved.esicRegistrationCode, saved.ptOrganizationNo, saved.ptEmployerNo],
      ['MPBPL0011', 'ESIC0011', 'PT0011', '']
    );

    const minimal = await createFpo(12);
    const min = (await createBranch(minimal._id)).body.data.branch;
    assert.deepEqual(
      [min.gstin, min.gstRegistrationType, min.pfRegistrationCode, min.esicRegistrationCode, min.ptOrganizationNo, min.ptEmployerNo],
      ['', 'Unregistered', '', '', '', '']
    );
    assert.equal(min.pan, 'AALCT1012F');

    const before = await Fpo.findById(full._id).lean();
    assert.equal(String(before.updatedAt), String(new Date(full.updatedAt)), 'the FPO record itself is not changed');
  });

  test('invalid, unrelated, inactive or missing FPOs are refused', async () => {
    const other = await createFpo(21, {}, companyB);
    const inactive = await createFpo(22);
    await adminA.patch(`/api/fpos/${inactive._id}/status`, { status: 'inactive' });
    const count = await Branch.countDocuments({ company: companyA._id });

    assert.equal((await createBranch('not-an-id')).status, 400);
    assert.equal((await createBranch({ $ne: null })).status, 400);
    assert.equal((await createBranch(new mongoose.Types.ObjectId().toString())).status, 404);
    assert.equal((await createBranch(companyA._id.toString())).status, 404, 'a company is not an FPO');
    assert.equal((await createBranch(other._id)).status, 403);
    assert.equal((await createBranch(inactive._id)).status, 400);
    assert.equal((await createBranch('')).status, 400);
    assert.equal((await createBranch(undefined)).status, 400);
    assert.equal(await Branch.countDocuments({ company: companyA._id }), count);
  });

  test('changing the FPO replaces every inherited field', async () => {
    const first = await createFpo(31, {
      gstin: '23AALCT1031F1Z5',
      pfRegistrationCode: 'PF0031',
      esicRegistrationCode: 'ESIC0031',
      professionalTaxNo: 'PT0031',
    });
    const second = await createFpo(32);
    const branch = (await createBranch(first._id)).body.data.branch;

    const res = await adminA.patch(`/api/branches/${branch._id}`, branchInput(second._id));
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const b = res.body.data.branch;
    assert.equal(b.fpoId, String(second._id));
    assert.deepEqual([b.fpoName, b.pan, b.tanNumber, b.cinNumber], ['Link Test FPO 32', 'AALCT1032F', 'BPLT10032E', 'LINK/COOP/2021/32']);
    assert.deepEqual(
      [b.gstin, b.pfRegistrationCode, b.esicRegistrationCode, b.ptOrganizationNo, b.registeredAddress],
      ['', '', '', '', 'Registered Road 32, Bhopal']
    );

    const other = await createFpo(33, {}, companyB);
    assert.equal((await adminA.patch(`/api/branches/${branch._id}`, branchInput(other._id))).status, 403);
    assert.equal((await adminA.patch(`/api/branches/${branch._id}`, branchInput(''))).status, 400);
  });

  test('a branch keeps an FPO that was made inactive later, and re-sync picks up new details', async () => {
    const fpo = await createFpo(41);
    const branch = (await createBranch(fpo._id)).body.data.branch;
    await adminA.patch(`/api/fpos/${fpo._id}`, { pfRegistrationCode: 'PF-NEW-41' });
    await adminA.patch(`/api/fpos/${fpo._id}/status`, { status: 'inactive' });

    const res = await adminA.patch(`/api/branches/${branch._id}`, branchInput(fpo._id, { name: 'Renamed', reSyncFpo: true }));
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.branch.name, 'Renamed');
    assert.equal(res.body.data.branch.fpoId, String(fpo._id));
    assert.equal(res.body.data.branch.fpoStatus, 'inactive');
    assert.equal(res.body.data.branch.pfRegistrationCode, 'PF-NEW-41');
  });

  test('Separate State GSTIN still works and must match the FPO PAN', async () => {
    const fpo = await createFpo(51, { gstin: '23AALCT1051F1Z5' });
    const own = { state: 'Maharashtra', district: 'Pune', pinCode: '411004', hasSeparateGstin: true };
    const ok = await createBranch(fpo._id, { ...own, gstin: '27AALCT1051F1Z7' });
    assert.equal(ok.status, 201, JSON.stringify(ok.body));
    assert.deepEqual([ok.body.data.branch.gstin, ok.body.data.branch.stateCode], ['27AALCT1051F1Z7', '27']);
    assert.equal(ok.body.data.branch.fpoGstin, '23AALCT1051F1Z5');
    assert.equal((await createBranch(fpo._id, { ...own, gstin: '27AABCN1234F1Z7' })).status, 400);
    assert.equal((await createBranch(fpo._id, { ...own, gstin: '' })).status, 400);
  });

  test('branches saved before the FPO Master link keep their old reference until an FPO is chosen', async () => {
    const old = await Branch.create({
      company: companyA._id,
      fpoId: companyA._id,
      fpoCode: 'FPO-991',
      fpoName: 'Link Company A',
      name: 'Old Branch',
      code: 'OLD-001',
      status: 'active',
    });
    const list = await adminA.get(`/api/companies/${companyA._id}/branches`);
    const row = list.body.data.branches.find((b) => b._id === String(old._id));
    assert.deepEqual([row.fpoId, row.fpoSource, row.fpoCode], [String(companyA._id), 'company', 'FPO-991']);

    const same = await adminA.patch(`/api/branches/${old._id}`, branchInput(companyA._id.toString(), { name: 'Old Branch 2' }));
    assert.equal(same.status, 200, JSON.stringify(same.body));
    assert.equal(String((await Branch.findById(old._id).lean()).fpoId), String(companyA._id));

    const fpo = await createFpo(61);
    const moved = await adminA.patch(`/api/branches/${old._id}`, branchInput(fpo._id));
    assert.equal(moved.status, 200);
    assert.deepEqual([moved.body.data.branch.fpoSource, moved.body.data.branch.fpoCode], ['fpo_master', fpo.fpoCode]);

    const opened = await adminA.get(`/api/branches/${old._id}`);
    assert.equal(opened.body.data.branch.fpoId, String(fpo._id));
    assert.equal(opened.body.data.branch.pan, 'AALCT1061F');
  });
});
