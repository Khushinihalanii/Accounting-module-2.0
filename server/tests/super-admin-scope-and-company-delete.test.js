import { test, describe, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import request from 'supertest';
import mongoose from 'mongoose';

import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import {
  bootstrapSuperAdmin,
  ensureCompanyAdminRole,
  ensureDefaultRoles,
  CANONICAL_SUPER_ADMIN_EMAIL,
} from '../src/services/bootstrapService.js';
import { ensureDefaultCurrencies } from '../src/services/currencyService.js';
import { generateToken } from '../src/utils/token.js';
import AccountingGroup from '../src/models/AccountingGroup.js';
import AuditLog from '../src/models/AuditLog.js';
import Branch from '../src/models/Branch.js';
import Company from '../src/models/Company.js';
import Customer from '../src/models/Customer.js';
import Division from '../src/models/Division.js';
import Fpo from '../src/models/Fpo.js';
import Group from '../src/models/Group.js';
import Ledger from '../src/models/Ledger.js';
import Role from '../src/models/Role.js';
import User from '../src/models/User.js';
import Voucher from '../src/models/Voucher.js';
import Zone from '../src/models/Zone.js';

const TEST_DB_URI = process.env.MONGODB_URI_TEST
  ? process.env.MONGODB_URI_TEST.replace(/\/[^/?]+(\?|$)/, '/fids_super_scope_test$1')
  : 'mongodb://127.0.0.1:27017/fids_super_scope_test';
const PASSWORD = 'Scope@Test123';

const PLATFORM_PERMISSIONS = [
  'companies.read', 'companies.create', 'companies.update', 'companies.archive', 'companies.close_fy',
  'groups.read', 'groups.manage',
  'users.read', 'users.create', 'users.update', 'users.disable', 'users.manage_settings',
  'roles.read', 'roles.create', 'roles.update', 'roles.delete',
  'system_settings.read', 'system_settings.update', 'system_settings.manage',
];

let superToken;
let company;
let companyAdminToken;
let accountantToken;
let supervisorToken;
let uniqueNo = 0;

const as = (token, method, url, body, headers = {}) => {
  const req = request(app)[method](url).set(headers);
  if (token) req.set('Authorization', `Bearer ${token}`);
  return body ? req.send(body) : req;
};

const companyPayload = (overrides = {}) => {
  uniqueNo += 1;
  return {
    name: `Scope Test Company ${uniqueNo}`,
    address: 'Plot 15, Sector A, Sehore',
    country: 'India',
    state: 'Madhya Pradesh',
    city: 'Sehore',
    pinCode: '466554',
    mobileCountryCode: '+91',
    mobile: '9876543210',
    email: `scope.company${uniqueNo}@gmail.com`,
    financialYearFrom: '2026-04-01',
    booksBeginningFrom: '2026-04-01',
    currencyCode: 'INR',
    currencySymbol: '₹',
    currencyFormalName: 'Indian Rupee',
    gstRegistrationType: 'Unregistered',
    gstin: '',
    pan: '',
    ...overrides,
  };
};

async function createCompany(overrides) {
  const res = await as(superToken, 'post', '/api/companies', companyPayload(overrides));
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.data.company;
}

async function createUser(email, roleId, companyIds) {
  const user = await User.create({
    name: email.split('@')[0],
    email,
    passwordHash: PASSWORD,
    roles: [roleId],
    assignedCompanies: companyIds,
    allBranchesAccess: true,
    dataAccessScope: 'all_branches',
    status: 'active',
  });
  await user.populate('roles');
  return { user, token: generateToken(user) };
}

before(async () => {
  if (mongoose.connection.readyState === 1) await disconnectDB();
  await connectDB(TEST_DB_URI);
  await mongoose.connection.dropDatabase();
  await ensureDefaultRoles();
  await ensureDefaultCurrencies();
  await Company.syncIndexes();

  await bootstrapSuperAdmin({
    name: 'Super Administrator',
    email: CANONICAL_SUPER_ADMIN_EMAIL,
    password: 'superadmin',
    setupKey: env.superAdminSetupKey,
  });
  superToken = generateToken(await User.findOne({ email: CANONICAL_SUPER_ADMIN_EMAIL }).populate('roles'));

  company = await createCompany({ name: 'Scope Main Company' });
  const adminRole = await ensureCompanyAdminRole(company._id, company.name);
  const [accountantRole, supervisorRole] = await Promise.all([
    Role.create({
      key: 'scope_accountant', code: 'SCOPE_ACC', name: 'Accountant', company: company._id,
      permissions: ['dashboard.read', 'ledgers.read', 'vouchers.read', 'reports.read'],
    }),
    Role.create({
      key: 'scope_supervisor', code: 'SUPERVISOR', name: 'Supervisor', company: company._id,
      permissions: ['breeder_masters.read', 'breeder_sheds.read'],
    }),
  ]);
  companyAdminToken = (await createUser('scope.admin@test.local', adminRole._id, [company._id])).token;
  accountantToken = (await createUser('scope.accountant@test.local', accountantRole._id, [company._id])).token;
  supervisorToken = (await createUser('scope.supervisor@test.local', supervisorRole._id, [company._id])).token;
});

after(async () => {
  await mongoose.connection.dropDatabase().catch(() => {});
  await disconnectDB();
});

describe('Super Admin is limited to platform administration', () => {
  test('receives exactly the platform permissions and no operational module', async () => {
    const res = await as(superToken, 'get', '/api/auth/me');
    assert.equal(res.status, 200);
    const me = res.body.data.user;
    assert.equal(me.isSuperAdmin, true);
    assert.deepEqual([...me.permissions].sort(), [...PLATFORM_PERMISSIONS].sort());
    for (const [moduleId, access] of Object.entries(me.moduleAccess)) {
      assert.equal(access.visible, moduleId === 'system_settings', `${moduleId} visibility`);
    }
  });

  test('can use company, group, user, role and system settings APIs', async () => {
    for (const url of [
      '/api/auth/me',
      '/api/companies',
      '/api/companies/',
      '/api/companies/currencies',
      `/api/companies/${company._id}`,
      `/api/companies/${company._id}/deletion-check`,
      '/api/groups',
      '/api/users',
      '/api/roles',
      `/api/roles/permissions-registry?companyId=${company._id}`,
      '/api/system-settings',
    ]) {
      const res = await as(superToken, 'get', url);
      assert.equal(res.status, 200, `${url} -> ${res.status} ${JSON.stringify(res.body.error || {})}`);
    }
  });

  test('can still create a user and assign the Company Admin role', async () => {
    // Created directly: the API gives every new company its Company Admin, and only one is allowed
    const bare = await Company.create({
      ...companyPayload(),
      financialYearFrom: new Date('2026-04-01'),
      booksBeginningFrom: new Date('2026-04-01'),
    });
    const role = await ensureCompanyAdminRole(bare._id, bare.name);
    const res = await as(superToken, 'post', '/api/users', {
      name: 'Created By Super',
      email: 'created.by.super@test.local',
      password: PASSWORD,
      roles: [role._id],
      assignedCompanies: [bare._id],
      allBranchesAccess: true,
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const saved = await User.findOne({ email: 'created.by.super@test.local' });
    assert.deepEqual(saved.roles.map(String), [String(role._id)]);
  });

  test('gets 403 from every operational API that is mounted, for reads and writes', async () => {
    const source = fs.readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
    const mounts = [...source.matchAll(/app\.use\('(\/api\/[^']+)'/g)].map((m) => m[1]);
    const platform = ['/api/auth', '/api/users', '/api/roles', '/api/groups', '/api/companies', '/api/system-settings'];
    const operational = mounts.filter((mount) => !platform.includes(mount));
    assert.ok(operational.length > 50);
    for (const part of ['/breeder', '/hatchery', '/vouchers', '/ledgers', '/reports', '/fpos', '/villages', '/village-masters']) {
      assert.ok(operational.some((mount) => mount.endsWith(part)), `${part} must be covered`);
    }
    for (const mount of operational) {
      const url = mount.replace(':companyId', company._id);
      for (const method of ['get', 'post', 'delete']) {
        const res = await as(superToken, method, url);
        assert.equal(res.status, 403, `${method} ${url} -> ${res.status}`);
        assert.equal(res.body.error.code, 'FORBIDDEN');
      }
    }
  });

  test('gets 403 from specific operational endpoints and from modules that do not exist yet', async () => {
    const base = `/api/companies/${company._id}`;
    for (const url of [
      `${base}/breeder/dashboard`,
      `${base}/breeder/sheds`,
      `${base}/hatchery/context`,
      `${base}/reports/trial-balance`,
      `${base}/branches`,
      `${base}/branches/validate-access`,
      `${base}/branch-groups`,
      `${base}/last-entry`,
      `${base}/broiler/batches`,
      `${base}/commercial-broiler`,
      `${base}/crm/leads`,
      '/api/crm',
      '/api/fpos/next-code',
      '/api/village-masters/lookups',
      `/API/Companies/${company._id}/Breeder/dashboard`,
      `${base}/breeder/dashboard?x=/api/users`,
    ]) {
      const res = await as(superToken, 'get', url);
      // An address with no route at all may answer 404; it must never answer with data
      const unknown = /broiler|\/crm/.test(url);
      assert.ok(res.status === 403 || (unknown && res.status === 404), `${url} -> ${res.status}`);
    }
  });

  test('an old role document, a user override or a role-context header does not open operational APIs', async () => {
    const extra = ['breeder_sheds.read', 'hatchery_masters.read', 'vouchers.read', 'ledgers.read', 'fpo.read', 'crm.read'];
    const role = await Role.findOne({ key: 'super_admin' }).lean();
    const superUser = await User.findOne({ email: CANONICAL_SUPER_ADMIN_EMAIL }).lean();
    await Role.collection.updateOne({ _id: role._id }, { $set: { permissions: [...role.permissions, ...extra] } });
    await User.collection.updateOne(
      { _id: superUser._id },
      { $set: { permissionOverrides: extra, assignedCompanies: [new mongoose.Types.ObjectId(company._id)] } }
    );
    try {
      const token = generateToken(await User.findById(superUser._id).populate('roles'));
      const me = await as(token, 'get', '/api/auth/me');
      assert.equal(me.status, 200);
      assert.deepEqual([...me.body.data.user.permissions].sort(), [...PLATFORM_PERMISSIONS].sort());
      for (const context of [undefined, 'erp', 'supervisor', 'super_admin']) {
        const headers = { 'x-company-id': company._id, ...(context ? { 'x-active-role-context': context } : {}) };
        for (const path of ['breeder/sheds', 'hatchery/context', 'vouchers', 'ledgers']) {
          const res = await as(token, 'get', `/api/companies/${company._id}/${path}`, null, headers);
          assert.equal(res.status, 403, `${path} as ${context}`);
        }
        assert.equal((await as(token, 'get', '/api/fpos', null, headers)).status, 403);
      }
    } finally {
      await Role.collection.updateOne({ _id: role._id }, { $set: { permissions: role.permissions } });
      await User.collection.updateOne(
        { _id: superUser._id },
        { $set: { permissionOverrides: superUser.permissionOverrides || [], assignedCompanies: superUser.assignedCompanies } }
      );
    }
  });

  test('other roles keep their access', async () => {
    const base = `/api/companies/${company._id}`;
    const expected = [
      [companyAdminToken, `${base}/ledgers`, 200],
      [companyAdminToken, `${base}/vouchers`, 200],
      [companyAdminToken, `${base}/branches`, 200],
      [companyAdminToken, `${base}/breeder/sheds`, 200],
      [companyAdminToken, `${base}/hatchery/context`, 200],
      [companyAdminToken, '/api/fpos', 200],
      [companyAdminToken, '/api/village-masters', 200],
      [companyAdminToken, '/api/villages', 200],
      [companyAdminToken, '/api/villages/lookups', 200],
      [accountantToken, `${base}/ledgers`, 200],
      [accountantToken, `${base}/vouchers`, 200],
      [accountantToken, `${base}/breeder/sheds`, 403],
      [accountantToken, `${base}/hatchery/context`, 403],
      [supervisorToken, `${base}/breeder/sheds`, 200],
      [accountantToken, '/api/villages', 403],
      [supervisorToken, `${base}/ledgers`, 403],
      [supervisorToken, '/api/villages', 403],
    ];
    for (const [token, url, status] of expected) {
      const res = await as(token, 'get', url);
      assert.equal(res.status, status, `${url} -> ${res.status} ${JSON.stringify(res.body.error || {})}`);
    }
  });
});

describe('Company deletion', () => {
  test('only a Super Admin may check or delete', async () => {
    const target = await createCompany();
    for (const [token, status] of [[null, 401], [companyAdminToken, 403], [accountantToken, 403], [supervisorToken, 403]]) {
      assert.equal((await as(token, 'delete', `/api/companies/${target._id}`)).status, status);
      assert.equal((await as(token, 'get', `/api/companies/${target._id}/deletion-check`)).status, status);
    }
    assert.equal((await Company.findById(target._id)).status, 'active');
  });

  test('a new company created without any FPO field can be deleted; its records stay in the database', async () => {
    const group = await Group.create({ name: 'Scope Group', members: [] });
    const payload = companyPayload({
      name: 'Reusable Name Company',
      pan: 'AAACR1234A',
      gstRegistrationType: 'Regular',
      gstin: '23AAACR1234A1Z5',
      group: group._id,
      initialAdmin: { name: 'Only Admin', email: 'only.admin@test.local', password: PASSWORD, mustChangePassword: false },
    });
    const created = await as(superToken, 'post', '/api/companies', payload);
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const id = created.body.data.company._id;
    const login = { email: 'only.admin@test.local', password: PASSWORD };
    const signedIn = await as(null, 'post', '/api/auth/login', login);
    assert.equal(signedIn.status, 200);

    // A second user of the same company who also works in another company
    const adminRole = await Role.findOne({ company: id, code: 'COMP_ADMIN' });
    const shared = await createUser('two.companies@test.local', adminRole._id, [id, company._id]);

    const ledgersBefore = await Ledger.countDocuments({ company: id });
    assert.ok(ledgersBefore > 0);

    const check = await as(superToken, 'get', `/api/companies/${id}/deletion-check`);
    assert.equal(check.status, 200);
    assert.deepEqual(check.body.data.dependencies, []);
    assert.equal(check.body.data.canDelete, true);

    const res = await as(superToken, 'delete', `/api/companies/${id}`);
    assert.equal(res.status, 200, JSON.stringify(res.body));

    // Hidden everywhere
    assert.equal((await as(superToken, 'get', `/api/companies/${id}`)).status, 404);
    const list = await as(superToken, 'get', '/api/companies');
    assert.ok(!list.body.data.companies.some((c) => c._id === id));
    const roles = await as(superToken, 'get', '/api/roles');
    assert.ok(!roles.body.data.roles.some((r) => r._id === String(adminRole._id)));
    assert.equal((await as(superToken, 'patch', `/api/companies/${id}/status`, { status: 'active' })).status, 404);

    // Kept in the database
    const kept = await Company.findById(id).setOptions({ withDeleted: true }).lean();
    assert.equal(kept.name, 'Reusable Name Company');
    assert.equal(kept.status, 'archived');
    assert.ok(kept.deletedAt);
    assert.equal(kept.deletedIdentity.pan, 'AAACR1234A');
    assert.equal(await Ledger.countDocuments({ company: id }), ledgersBefore);
    assert.ok(!(await Group.findById(group._id)).members.map(String).includes(id));

    // Recorded once in the audit log
    const logs = await AuditLog.find({ action: 'COMPANY_DELETED', targetId: id }).lean();
    assert.equal(logs.length, 1);
    assert.equal(logs[0].targetName, 'Reusable Name Company');
    assert.ok(logs[0].performedBy);

    // Its admin is out; the user with another company can sign in and only sees that company
    assert.notEqual((await as(signedIn.body.data.token, 'get', '/api/auth/me')).status, 200);
    assert.equal((await as(null, 'post', '/api/auth/login', login)).status, 403);
    assert.deepEqual((await User.findById(shared.user._id)).assignedCompanies.map(String), [company._id]);

    // The same details can be used again, and a second delete finds nothing
    assert.equal((await as(superToken, 'delete', `/api/companies/${id}`)).status, 404);
    const again = await as(superToken, 'post', '/api/companies', { ...payload, initialAdmin: undefined });
    assert.equal(again.status, 201, JSON.stringify(again.body));
    assert.notEqual(again.body.data.company.fpoCode, kept.fpoCode);
  });

  test('is blocked by each kind of linked record and changes nothing', async () => {
    const adds = {
      Voucher: (id) => Voucher.collection.insertOne({ company: id, voucherNumber: 'V-1', status: 'posted' }),
      Customer: (id) => Customer.collection.insertOne({ companyId: id, customerCode: 'LNK-C1', customerName: 'Linked Customer' }),
      Fpo: (id) => Fpo.collection.insertOne({ company: id, fpoCode: 'FPO-900', fpoName: 'Linked FPO' }),
      User: async (id) => {
        const role = await Role.findOne({ key: 'scope_accountant' });
        await createUser('linked.user@test.local', role._id, [id]);
      },
      Role: (id) => Role.create({ key: 'linked_role', code: 'LINKED', name: 'Linked Role', company: id, permissions: ['ledgers.read'] }),
    };
    for (const [key, add] of Object.entries(adds)) {
      const target = await createCompany();
      await add(new mongoose.Types.ObjectId(target._id));
      const res = await as(superToken, 'delete', `/api/companies/${target._id}`);
      assert.equal(res.status, 409, `${key}: ${JSON.stringify(res.body)}`);
      assert.equal(res.body.error.code, 'COMPANY_HAS_DEPENDENCIES');
      assert.deepEqual(res.body.error.details.dependencies.map((d) => [d.key, d.count]), [[key, 1]]);
      assert.match(res.body.error.message, /cannot be deleted because it has linked records/);

      const after = await Company.findById(target._id).lean();
      assert.equal(after.status, 'active');
      assert.equal(after.deletedAt, null);
      assert.equal(await AuditLog.countDocuments({ action: 'COMPANY_DELETED', targetId: target._id }), 0);
      // Archiving stays available
      const archive = await as(superToken, 'patch', `/api/companies/${target._id}/status`, { status: 'archived' });
      assert.equal(archive.status, 200, JSON.stringify(archive.body));
    }
  });

  test('setup records are listed, do not block, and stay in the database', async () => {
    const target = await createCompany();
    const id = new mongoose.Types.ObjectId(target._id);
    const branch = await Branch.create({ company: id, name: 'Setup Branch', code: 'SET-1' });
    await Division.collection.insertMany([1, 2].map((n) => ({ company: id, name: `Division ${n}`, code: `D${n}` })));
    await Zone.collection.insertOne({ company: id, name: 'Zone 1', code: 'Z1' });
    await AccountingGroup.collection.insertOne({ company: id, name: 'Own Group', isSystem: false });
    await Ledger.collection.insertMany([
      { company: id, name: 'Own Ledger', code: 'OWN-1', openingBalance: 0 },
      { company: id, name: 'Own Opening', code: 'OWN-2', openingBalance: 750 },
    ]);
    const adminRole = await ensureCompanyAdminRole(target._id, target.name);
    const shared = await createUser('shared.branch@test.local', adminRole._id, [target._id, company._id]);
    await User.collection.updateOne(
      { _id: shared.user._id },
      { $set: { assignedBranches: [branch._id], defaultBranch: branch._id } }
    );
    const ledgersBefore = await Ledger.countDocuments({ company: id });

    const expected = { AccountingGroup: 1, Branch: 1, Division: 2, Ledger: 1, LedgerOpeningBalance: 1, Zone: 1 };
    const check = (await as(superToken, 'get', `/api/companies/${id}/deletion-check`)).body.data;
    assert.equal(check.canDelete, true, JSON.stringify(check));
    assert.deepEqual(Object.fromEntries(check.setupRecords.map((r) => [r.key, r.count])), expected);
    assert.equal(check.setupRecords[0].key, 'LedgerOpeningBalance');

    // An archived company can be deleted as well
    await as(superToken, 'patch', `/api/companies/${id}/status`, { status: 'archived' });
    const res = await as(superToken, 'delete', `/api/companies/${id}`);
    assert.equal(res.status, 200, JSON.stringify(res.body));

    assert.equal(await Ledger.countDocuments({ company: id }), ledgersBefore);
    assert.equal(await Branch.countDocuments({ company: id }), 1);
    assert.equal(await Division.countDocuments({ company: id }), 2);
    const log = await AuditLog.findOne({ action: 'COMPANY_DELETED', targetId: id }).lean();
    assert.deepEqual(log.details.setupRecords, expected);
    const user = await User.findById(shared.user._id).lean();
    assert.deepEqual(user.assignedCompanies.map(String), [company._id]);
    assert.deepEqual(user.assignedBranches, []);
    assert.equal(user.defaultBranch, null);
  });

  test('one voucher blocks even when everything else is setup', async () => {
    const target = await createCompany();
    const id = new mongoose.Types.ObjectId(target._id);
    await Branch.create({ company: id, name: 'Busy Branch', code: 'BSY-1' });
    await Voucher.collection.insertOne({ company: id, voucherNumber: 'V-2', status: 'draft' });
    const res = await as(superToken, 'delete', `/api/companies/${id}`);
    assert.equal(res.status, 409);
    assert.deepEqual(res.body.error.details.dependencies.map((d) => d.key), ['Voucher']);
    assert.equal((await Company.findById(id)).deletedAt, null);
  });

  test('two requests at the same time delete once', async () => {
    const target = await createCompany();
    const results = await Promise.all([1, 2, 3].map(() => as(superToken, 'delete', `/api/companies/${target._id}`)));
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 404, 404]);
    assert.equal(await AuditLog.countDocuments({ action: 'COMPANY_DELETED', targetId: target._id }), 1);
  });

  test('is undone when the audit record cannot be written', async () => {
    const target = await createCompany({ pan: 'AAACU1234B' });
    const failing = mock.method(AuditLog, 'create', async () => {
      throw new Error('audit store unavailable');
    });
    try {
      assert.equal((await as(superToken, 'delete', `/api/companies/${target._id}`)).status, 500);
    } finally {
      failing.mock.restore();
    }
    const after = await Company.findById(target._id).lean();
    assert.equal(after.status, 'active');
    assert.equal(after.deletedAt, null);
    assert.equal(after.pan, 'AAACU1234B');
    assert.equal(after.normalizedName, target.name.toLowerCase());
    assert.equal((await as(superToken, 'delete', `/api/companies/${target._id}`)).status, 200);
  });

  test('answers 404 for an unknown or malformed id', async () => {
    assert.equal((await as(superToken, 'delete', `/api/companies/${new mongoose.Types.ObjectId()}`)).status, 404);
    assert.equal((await as(superToken, 'delete', '/api/companies/not-an-id')).status, 404);
  });
});
