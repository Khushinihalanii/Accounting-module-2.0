import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import AccountingGroup from '../src/models/AccountingGroup.js';
import Company from '../src/models/Company.js';
import Ledger from '../src/models/Ledger.js';
import Role from '../src/models/Role.js';
import User from '../src/models/User.js';
import Voucher from '../src/models/Voucher.js';
import VoucherType from '../src/models/VoucherType.js';
import { seedCompanyPredefinedGroups } from '../src/services/accountingGroupService.js';
import { seedCompanyPredefinedLedgers } from '../src/services/ledgerService.js';
import { seedCompanyPredefinedVoucherTypes } from '../src/services/voucherTypeService.js';
import { generateToken } from '../src/utils/token.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_accounting_erp_test';
const stamp = `${Date.now()}`;
const NEW_LEDGER_FIELDS = [
  'previousCode', 'scheduleSign', 'balanceAlignment', 'subledgerType', 'auditStatus', 'linkageRemark', 'realignmentNotes',
];

describe('Chart of Accounts fields', () => {
  const companies = [];
  let company;
  let token;
  let role;
  let user;

  const api = (method, path, companyId = company._id) =>
    request(app)[method](`/api/companies/${companyId}${path}`).set('Authorization', `Bearer ${token}`);
  const groupNamed = (name) => AccountingGroup.findOne({ company: company._id, name });
  const ok = (res, status = 200) => {
    assert.equal(res.status, status, JSON.stringify(res.body));
    return res.body.data;
  };
  const refused = (res, code) => {
    assert.equal(res.status, 400, JSON.stringify(res.body));
    assert.equal(res.body.error.code, code);
  };
  const newCompany = async (name) => {
    const doc = await Company.create({
      name: `${name} ${stamp}`,
      financialYearFrom: new Date('2025-04-01'),
      booksBeginningFrom: new Date('2025-04-01'),
    });
    companies.push(doc._id);
    await seedCompanyPredefinedGroups(doc._id);
    await seedCompanyPredefinedLedgers(doc._id);
    await seedCompanyPredefinedVoucherTypes(doc._id);
    return doc;
  };

  before(async () => {
    if (mongoose.connection.readyState !== 1) await connectDB(TEST_DB_URI);
    company = await newCompany('COA Fields Co');
    const second = await newCompany('COA Fields Other Co');
    role = await Role.create({
      name: `COA ${stamp}`,
      key: `coa_${stamp}`,
      company: company._id,
      permissions: [
        'companies.read', 'ledgers.read', 'ledgers.create', 'ledgers.update', 'reports.read',
        'accounting_groups.read', 'accounting_groups.create', 'accounting_groups.update',
      ],
    });
    user = await User.create({
      name: 'COA User',
      email: `coa_${stamp}@fids.local`,
      passwordHash: 'Password123!',
      assignedCompanies: [company._id, second._id],
      allBranchesAccess: true,
      dataAccessScope: 'all_branches',
      status: 'active',
      roles: [role._id],
    });
    token = generateToken(await user.populate('roles'));
  });

  after(async () => {
    try {
      await Promise.all([Voucher, Ledger, AccountingGroup, VoucherType].map((M) => M.deleteMany({ company: { $in: companies } })));
      await User.deleteOne({ _id: user?._id });
      await Role.deleteOne({ _id: role?._id });
      await Company.deleteMany({ _id: { $in: companies } });
    } finally {
      await disconnectDB();
    }
  });

  test('1. A GL saves every new field and gives it back in the single, list and tree reads', async () => {
    const assets = await groupNamed('Fixed Assets');
    const fields = {
      previousCode: 'DUMMY-NEW',
      scheduleSign: -1,
      balanceAlignment: 'NEGATIVE / CONTRA BALANCE (-1)',
      subledgerType: 'GL CONTROL',
      auditStatus: 'Verified & Linked',
      linkageRemark: 'Shown as a deduction from fixed assets',
      realignmentNotes: 'Moved from SCH-10 to SCH-09',
    };
    const { ledger } = ok(
      await api('post', '/ledgers').send({ name: 'Depreciation Reserve', group: assets._id, code: '31100010', normalBalance: 'Cr', ...fields }),
      201
    );
    assert.equal(ledger.code, '31100010');

    const same = (record) => NEW_LEDGER_FIELDS.forEach((f) => assert.equal(record[f], fields[f], f));
    same(ok(await api('get', `/ledgers/${ledger._id}`)).ledger);
    same(ok(await api('get', '/ledgers')).ledgers.find((l) => l._id === ledger._id));
    const node = ok(await api('get', '/ledgers/chart-of-accounts')).roots.find((g) => g.name === 'Fixed Assets');
    same(node.ledgers.find((l) => l._id === ledger._id));
  });

  test('2. Without the new fields a GL still saves, with an automatic code', async () => {
    const group = await groupNamed('Indirect Expenses');
    const { ledger } = ok(await api('post', '/ledgers').send({ name: 'Office Tea', group: group._id }), 201);
    assert.match(ledger.code, /ACC-\d+$/);
    assert.equal(ledger.scheduleSign, null);
    NEW_LEDGER_FIELDS.filter((f) => f !== 'scheduleSign').forEach((f) => assert.equal(ledger[f], '', f));

    // A workbook code never moves the automatic numbering
    const before = ok(await api('get', '/ledgers/next-code')).nextCode;
    ok(await api('post', '/ledgers').send({ name: 'Coffee', group: group._id, code: '52100099' }), 201);
    assert.equal(ok(await api('get', '/ledgers/next-code')).nextCode, before);
  });

  test('3. The GL code stays unique and cannot be changed later', async () => {
    const group = await groupNamed('Indirect Expenses');
    refused(await api('post', '/ledgers').send({ name: 'Another', group: group._id, code: '31100010' }), 'DUPLICATE_LEDGER_CODE');
    const coffee = await Ledger.findOne({ company: company._id, name: 'Coffee' });
    refused(await api('patch', `/ledgers/${coffee._id}`).send({ code: '52100100' }), 'CODE_IMMUTABLE');
    assert.equal((await Ledger.findById(coffee._id)).code, '52100099');
    // The previous code is a note, so two GLs may carry the same one
    ok(await api('patch', `/ledgers/${coffee._id}`).send({ previousCode: 'DUMMY-NEW' }));
  });

  test('4. An edit changes only what was sent', async () => {
    const saved = await Ledger.findOne({ company: company._id, name: 'Depreciation Reserve' }).lean();
    ok(await api('patch', `/ledgers/${saved._id}`).send({ linkageRemark: 'New remark' }));
    let now = await Ledger.findById(saved._id).lean();
    for (const key of Object.keys(saved).filter((k) => !['updatedAt', 'linkageRemark', '__v'].includes(k))) {
      assert.deepEqual(now[key], saved[key], key);
    }
    assert.equal(now.linkageRemark, 'New remark');

    ok(await api('patch', `/ledgers/${saved._id}`).send({ scheduleSign: null, auditStatus: 'Not Reviewed', balanceAlignment: '' }));
    now = await Ledger.findById(saved._id).lean();
    assert.deepEqual([now.scheduleSign, now.auditStatus, now.balanceAlignment, now.subledgerType], [null, '', '', 'GL CONTROL']);
    ok(await api('patch', `/ledgers/${saved._id}`).send({ scheduleSign: -1 }));
  });

  test('5. Values outside the lists are refused and nothing is saved', async () => {
    const group = await groupNamed('Indirect Expenses');
    const bad = [
      [{ scheduleSign: 2 }, 'INVALID_SCHEDULE_SIGN'],
      [{ scheduleSign: 'minus' }, 'INVALID_SCHEDULE_SIGN'],
      [{ balanceAlignment: 'OTHER' }, 'INVALID_BALANCE_ALIGNMENT'],
      [{ subledgerType: 'VENDOR' }, 'INVALID_SUBLEDGER_TYPE'],
      [{ auditStatus: 'Done' }, 'INVALID_AUDIT_STATUS'],
      [{ previousCode: '9'.repeat(31) }, 'INVALID_PREVIOUS_CODE'],
      [{ linkageRemark: 'x'.repeat(501) }, 'INVALID_LINKAGE_REMARK'],
      [{ realignmentNotes: 'x'.repeat(501) }, 'INVALID_REALIGNMENT_NOTES'],
    ];
    for (const [fields, code] of bad) {
      refused(await api('post', '/ledgers').send({ name: 'Bad values', group: group._id, ...fields }), code);
    }
    assert.equal(await Ledger.countDocuments({ company: company._id, name: 'Bad values' }), 0);
  });

  test('6. Main Group and Sub-Group Code are saved on the group, also on a predefined primary group', async () => {
    const assets = await groupNamed('Fixed Assets');
    // The form sends the unchanged parent of a primary group as null
    ok(await api('patch', `/accounting-groups/${assets._id}`).send({
      name: 'Fixed Assets', parent: null, nature: 'Assets', mainGroup: 'NON CURRENT ASSETS', subGroupCode: '3110',
      scheduleRequired: true, scheduleNumber: 'SCH-09 (Note 10A)',
    }));
    const node = ok(await api('get', '/ledgers/chart-of-accounts')).roots.find((g) => g.name === 'Fixed Assets');
    assert.deepEqual(
      [node.mainGroup, node.subGroupCode, node.scheduleNumber, node.scheduleRequired, node.status],
      ['NON CURRENT ASSETS', '3110', 'SCH-09 (Note 10A)', true, 'active']
    );

    const created = ok(await api('post', '/accounting-groups').send({
      name: 'Capital Work in Progress', parent: assets._id, mainGroup: 'NON CURRENT ASSETS', subGroupCode: '3120',
    }), 201).group;
    assert.equal(created.subGroupCode, '3120');
    // Not sent: kept
    ok(await api('patch', `/accounting-groups/${created._id}`).send({ description: 'CWIP' }));
    const kept = await AccountingGroup.findById(created._id);
    assert.deepEqual([kept.subGroupCode, kept.mainGroup], ['3120', 'NON CURRENT ASSETS']);

    // A protected group still cannot be moved
    const capital = await groupNamed('Capital Account');
    refused(await api('patch', `/accounting-groups/${assets._id}`).send({ parent: capital._id }), 'PROTECTED_SYSTEM_GROUP');
  });

  test('7. A sub-group code is used once in a company and a main group must fit the nature', async () => {
    const assets = await groupNamed('Fixed Assets');
    const loans = await groupNamed('Secured Loans');
    refused(await api('patch', `/accounting-groups/${loans._id}`).send({ subGroupCode: '3110' }), 'DUPLICATE_SUB_GROUP_CODE');
    refused(await api('post', '/accounting-groups').send({ name: 'Twice', parent: assets._id, subGroupCode: '3120' }), 'DUPLICATE_SUB_GROUP_CODE');
    refused(await api('patch', `/accounting-groups/${loans._id}`).send({ mainGroup: 'CURRENT ASSETS' }), 'MAIN_GROUP_MISMATCH');
    refused(await api('patch', `/accounting-groups/${loans._id}`).send({ mainGroup: 'SOMETHING' }), 'INVALID_MAIN_GROUP');
    assert.equal((await groupNamed('Secured Loans')).mainGroup, '');

    // Moving a group to another nature must not leave a wrong main group behind, on it or below it
    const top = ok(await api('post', '/accounting-groups').send({ name: 'Movable', nature: 'Assets' }), 201).group;
    const child = ok(await api('post', '/accounting-groups').send({ name: 'Movable child', parent: top._id, mainGroup: 'CURRENT ASSETS' }), 201).group;
    refused(await api('patch', `/accounting-groups/${top._id}`).send({ nature: 'Liabilities' }), 'MAIN_GROUP_MISMATCH');
    assert.equal((await AccountingGroup.findById(top._id)).nature, 'Assets');
    ok(await api('patch', `/accounting-groups/${child._id}`).send({ mainGroup: '' }));
    ok(await api('patch', `/accounting-groups/${top._id}`).send({ nature: 'Liabilities' }));
  });

  test('8. Copying a group to another company takes the new fields along', async () => {
    const source = await groupNamed('Capital Work in Progress');
    const copied = ok(
      await api('post', '/accounting-groups/copy-single', companies[1]).send({ sourceCompanyId: company._id, sourceGroupId: source._id }),
      201
    ).group;
    assert.deepEqual([copied.subGroupCode, copied.mainGroup], ['3120', 'NON CURRENT ASSETS']);
  });

  test('9. Records saved before this change, without the new fields, read and save as before', async () => {
    const group = await groupNamed('Bank Accounts');
    const { insertedId } = await Ledger.collection.insertOne({
      company: company._id, name: 'Old Bank', code: 'OLD-1', group: group._id, accountType: 'Bank',
      openingBalance: 500, openingBalanceType: 'Dr', isActive: true, isSystem: false,
    });
    const found = ok(await api('get', '/ledgers')).ledgers.find((l) => l.name === 'Old Bank');
    assert.equal(found.closingBalance, 500);
    ok(await api('patch', `/ledgers/${insertedId}`).send({ description: 'Still fine' }));
    const now = await Ledger.findById(insertedId).lean();
    assert.deepEqual([now.code, now.openingBalance, now.description], ['OLD-1', 500, 'Still fine']);
  });

  test('10. The new fields change no amount in any report', async () => {
    const ids = Object.fromEntries((await Ledger.find({ company: company._id })).map((l) => [l.name, l._id]));
    const type = await VoucherType.findOne({ company: company._id, category: 'Journal' });
    const post = (date, entries) => Voucher.create({
      company: company._id, branch: null, voucherType: type._id, voucherNumber: `COA-${date}-${entries[0][1]}`, date: new Date(date),
      status: 'posted', entries: entries.map(([side, name, amount]) => ({ ledger: ids[name], type: side, amount })), totalAmount: entries[0][2],
    });
    await post('2025-05-01', [['Dr', 'Office Tea', 120], ['Cr', 'Old Bank', 120]]);
    await post('2025-05-02', [['Dr', 'Coffee', 80], ['Cr', 'Depreciation Reserve', 80]]);

    const query = { fromDate: '2025-04-01', toDate: '2026-03-31', date: '2026-03-31', asOfDate: '2026-03-31' };
    const clean = (value) => JSON.stringify(value, (key, v) => (['generatedAt', 'updatedAt', ...NEW_LEDGER_FIELDS, 'mainGroup', 'subGroupCode'].includes(key) ? undefined : v));
    const readAll = async () => {
      const result = {};
      for (const path of ['/reports/trial-balance', '/reports/balance-sheet', '/reports/profit-loss', `/reports/ledger/${ids['Depreciation Reserve']}`, '/ledgers/stats']) {
        result[path] = clean(ok(await api('get', path).query(query)));
      }
      return result;
    };
    const before = await readAll();
    assert.match(before['/reports/trial-balance'], /Depreciation Reserve/);

    // Every new field on every GL and group, with both signs
    for (const [i, name] of Object.keys(ids).entries()) {
      ok(await api('patch', `/ledgers/${ids[name]}`).send({
        previousCode: `P${i}`, scheduleSign: i % 2 ? 1 : -1, balanceAlignment: 'NEGATIVE / CONTRA BALANCE (-1)',
        subledgerType: 'CREDITORS CONTRA', auditStatus: 'Dummy GL Added & Serial GL', linkageRemark: 'r', realignmentNotes: 'n',
      }));
    }
    const mains = { Assets: 'CURRENT ASSETS', Liabilities: "SHARE HOLDER'S FUND", Income: 'DIRECT INCOME', Expenses: 'DIRECT EXPENSES' };
    for (const [i, group] of (await AccountingGroup.find({ company: company._id })).entries()) {
      ok(await api('patch', `/accounting-groups/${group._id}`).send({ mainGroup: mains[group.nature], subGroupCode: `9${i}` }));
    }
    const after = await readAll();
    Object.keys(before).forEach((path) => assert.equal(after[path], before[path], path));
  });
});
