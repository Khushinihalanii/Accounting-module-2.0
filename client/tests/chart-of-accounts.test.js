import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as client from '../src/utils/chartOfAccounts.js';
import * as server from '../../server/src/utils/chartOfAccounts.js';

const { COA_COLUMNS, NO_VALUE, buildGlRows, describeGroup, filterGlRows, flattenGroups, glFilterOptions, expectedSign, signDiffers } = client;

const gl = (_id, code, name, extra = {}) => ({ _id, code, name, group: 'x', isActive: true, closingBalance: 0, ...extra });
const node = (_id, name, nature, parent, ledgers, subgroups, extra = {}) => ({ _id, name, nature, parent: parent ? { _id: parent } : null, ledgers, subgroups, ...extra });
const roots = [
  node('fa', 'Fixed Assets', 'Assets', null, [
    gl('1', '31100010', 'Depreciation Reserve', { normalBalance: 'Cr', scheduleSign: -1, previousCode: 'DUMMY-NEW', auditStatus: 'Verified & Linked' }),
    gl('2', '31100002', 'Land', { scheduleSign: -1 }),
  ], [node('cwip', 'Capital Work', 'Assets', 'fa', [gl('3', '', 'Shed in progress')], [])], { mainGroup: 'NON CURRENT ASSETS', subGroupCode: '3110', scheduleNumber: 'SCH-09 (Note 10A)' }),
  node('cap', 'Capital Account', 'Liabilities', null, [gl('4', '11100001', 'Share Capital', { scheduleNumber: 'SCH-01 (Note 2)' })], []),
  node('sales', 'Sales Accounts', 'Income', null, [gl('5', 'ACC-7', 'Broiler Sale')], []),
  node('loans', 'Loans (Liability)', 'Liabilities', null, [gl('6', 'ACC-2', 'Term Loan')], []),
];
const rows = buildGlRows(roots);
const row = (name) => rows.find((r) => r.glName === name);

test('the list has the 17 fields in the order of the client', () => {
  assert.deepEqual(COA_COLUMNS.map((c) => c.label), [
    'S.No.', 'Primary Group', 'Main Group (BS/P&L)', 'Sub-Group Code', 'Sub-Group (Schedule Title)', 'Schedule/Note ID', 'GL Code',
    'Previous GL Code', 'GL Account Name', 'Normal Balance', 'Sub Group Normal', 'Schedule Sign (-1 Contra)', 'Balance Alignment',
    'Subledger / Account Type', 'Audited Status', 'Remark / Balance Linkage Logic', 'Schedule Realignment Notes',
  ]);
});

test('the form asks for the same fields in the same order', () => {
  const source = fs.readFileSync(new URL('../src/pages/accounting/GlAccountFormModal.jsx', import.meta.url), 'utf8');
  const places = COA_COLUMNS.map((c) => source.indexOf(`label="${c.label}"`));
  assert.ok(places.every((place) => place > 0), JSON.stringify(places));
  assert.deepEqual(places, [...places].sort((a, b) => a - b));
});

test('the dropdown lists are the same in the app and on the server', () => {
  for (const name of ['MAIN_GROUP_NATURE', 'MAIN_GROUPS', 'BALANCE_ALIGNMENTS', 'SUBLEDGER_TYPES', 'AUDIT_STATUSES']) {
    assert.deepEqual(client[name], server[name], name);
  }
});

test('a GL takes the group values of its sub-group, and missing ones from the parent', () => {
  const land = row('Land');
  assert.deepEqual(
    [land.primaryGroup, land.mainGroup, land.statement, land.subGroupCode, land.subGroup, land.scheduleId, land.subGroupNormal],
    ['ASSETS', 'NON CURRENT ASSETS', 'BS', '3110', 'Fixed Assets', 'SCH-09 (Note 10A)', 'Dr']
  );
  const shed = row('Shed in progress');
  assert.deepEqual([shed.subGroup, shed.subGroupCode, shed.subGroupCodeFrom], ['Capital Work', '3110', 'Fixed Assets']);
  assert.equal(row('Share Capital').primaryGroup, 'EQUITY');
  assert.equal(row('Share Capital').scheduleId, 'SCH-01 (Note 2)');
  assert.equal(row('Share Capital').ownSchedule, true);
  assert.deepEqual([row('Term Loan').primaryGroup, row('Term Loan').mainGroup], ['LIABILITIES', '']);
  assert.equal(row('Broiler Sale').statement, 'P&L');
});

test('a broken or circular parent never stops the list', () => {
  const groups = [{ _id: 'a', name: 'A', nature: 'Assets', parent: 'b' }, { _id: 'b', name: 'B', nature: 'Assets', parent: 'a' }];
  assert.equal(describeGroup(new Map(groups.map((g) => [g._id, g])), 'a').primaryGroup, 'ASSETS');
  assert.equal(describeGroup(new Map(), 'missing'), null);
  assert.deepEqual(buildGlRows(undefined), []);
  assert.equal(flattenGroups(roots).length, 5);
});

test('rows are in statement order and S.No. is only the place in the list', () => {
  assert.deepEqual(rows.map((r) => r.glName), ['Share Capital', 'Term Loan', 'Shed in progress', 'Land', 'Depreciation Reserve', 'Broiler Sale']);
  assert.equal(COA_COLUMNS[0].value(rows[3], 4), 4);
  assert.equal(rows.some((r) => 'serial' in r), false);
});

test('an empty status is shown as Not Reviewed and the sign as +1 or -1', () => {
  const value = (key, name) => COA_COLUMNS.find((c) => c.key === key).value(row(name));
  assert.equal(value('auditStatus', 'Land'), 'Not Reviewed');
  assert.equal(value('auditStatus', 'Depreciation Reserve'), 'Verified & Linked');
  assert.equal(value('scheduleSign', 'Land'), '-1');
  assert.equal(value('scheduleSign', 'Term Loan'), '');
  assert.equal(value('mainGroup', 'Broiler Sale'), 'Not set (P&L)');
});

test('the warning compares the saved sign with the expected sign', () => {
  assert.equal(expectedSign('', 'Dr'), 1);
  assert.equal(expectedSign('Cr', 'Dr'), -1);
  assert.equal(signDiffers(row('Depreciation Reserve')), false);
  assert.equal(signDiffers(row('Land')), true);
  assert.equal(signDiffers(row('Term Loan')), false);
});

test('search and the six filters work alone and together', () => {
  const names = (filters, search) => filterGlRows(rows, filters, search).map((r) => r.glName);
  assert.deepEqual(names({ glCode: '3110' }), ['Land', 'Depreciation Reserve']);
  assert.deepEqual(names({ glName: 'share' }), ['Share Capital']);
  assert.deepEqual(names({ primaryGroup: 'EQUITY' }), ['Share Capital']);
  assert.deepEqual(names({ mainGroup: 'NON CURRENT ASSETS' }), ['Shed in progress', 'Land', 'Depreciation Reserve']);
  assert.deepEqual(names({ mainGroup: 'P&L' }), ['Broiler Sale']);
  assert.deepEqual(names({ mainGroup: NO_VALUE }), ['Share Capital', 'Term Loan', 'Broiler Sale']);
  assert.deepEqual(names({ subGroup: 'cwip' }), ['Shed in progress']);
  assert.deepEqual(names({ scheduleId: 'SCH-01 (Note 2)' }), ['Share Capital']);
  assert.deepEqual(names({ scheduleId: NO_VALUE }), ['Term Loan', 'Broiler Sale']);
  assert.deepEqual(names({ glCode: '3110', glName: 'reserve', primaryGroup: 'ASSETS' }), ['Depreciation Reserve']);
  assert.deepEqual(names({}, 'dummy-new'), ['Depreciation Reserve']);
  assert.equal(names({}, '').length, rows.length);
  assert.deepEqual(glFilterOptions(rows).schedules, ['SCH-01 (Note 2)', 'SCH-09 (Note 10A)']);
  assert.ok(glFilterOptions(rows).subGroups.some((g) => g.label === '3110 - Fixed Assets'));
});
