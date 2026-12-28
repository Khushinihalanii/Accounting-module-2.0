import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildCsvText, downloadCsvBlob, safeCsvCell } from '../src/utils/urlSanitizer.js';
import { buildMasterCsv, exportDate, fetchAllPages, maskPan, maskTail } from '../src/utils/masterExport.js';
import * as columnSets from '../src/config/masterExportColumns.js';

const makeRecords = (n) => Array.from({ length: n }, (_, i) => ({ _id: `id-${i + 1}`, name: `Record ${i + 1}` }));
const serve = (all, calls = []) => async ({ page, limit }) => {
  calls.push(page);
  return { items: all.slice((page - 1) * limit, page * limit), pagination: { total: all.length } };
};

test('every page is read, not only the first one', async () => {
  const calls = [];
  const rows = await fetchAllPages(serve(makeRecords(250), calls), (r) => r.items);
  assert.equal(rows.length, 250);
  assert.deepEqual(calls, [1, 2, 3]);
  assert.equal(rows[249].name, 'Record 250');
});

test('exactly one full page and an empty list both stop after one request', async () => {
  for (const size of [100, 0]) {
    const calls = [];
    const rows = await fetchAllPages(serve(makeRecords(size), calls), (r) => r.items);
    assert.equal(rows.length, size);
    assert.deepEqual(calls, [1]);
  }
});

test('totals next to the records are understood too (departments, employees)', async () => {
  const all = makeRecords(130);
  const rows = await fetchAllPages(
    async ({ page, limit }) => ({ data: all.slice((page - 1) * limit, page * limit), total: all.length }),
    (r) => r.data
  );
  assert.equal(rows.length, 130);
});

test('a list that changed between two pages is read again; a short file is never returned', async () => {
  const all = makeRecords(150);
  let reads = 0;
  const shifting = async ({ page, limit }) => {
    reads += 1;
    // During the first reading a new record pushed one entry from page 1 to page 2 (seen twice, another missed)
    const start = (page - 1) * limit - (reads === 2 ? 1 : 0);
    return { items: all.slice(start, start + (reads === 2 ? 50 : limit)), pagination: { total: 150 } };
  };
  assert.equal((await fetchAllPages(shifting, (r) => r.items)).length, 150);

  await assert.rejects(
    fetchAllPages(async () => ({ items: makeRecords(100), pagination: { total: 150 } }), (r) => r.items),
    /export again/
  );
});

test('an API failure reaches the caller', async () => {
  await assert.rejects(fetchAllPages(async () => { throw new Error('Network down'); }, (r) => r.items), /Network down/);
});

test('CSV cells: commas, quotes, line breaks, Hindi, numbers and formulas', () => {
  assert.equal(safeCsvCell('Shop 4, "Main" Road\nBhopal'), '"Shop 4, ""Main"" Road\nBhopal"');
  assert.equal(safeCsvCell('रामपुर ₹'), '"रामपुर ₹"');
  assert.equal(safeCsvCell(1234.5), '"1234.5"');
  assert.equal(safeCsvCell(-500), '"-500"');
  assert.equal(safeCsvCell('-12.75'), '"-12.75"');
  assert.equal(safeCsvCell('=1+1'), `"'=1+1"`);
  assert.equal(safeCsvCell('-1+cmd'), `"'-1+cmd"`);
  assert.equal(safeCsvCell('@SUM(A1)'), `"'@SUM(A1)"`);
  assert.equal(safeCsvCell(undefined), '""');
  assert.equal(buildCsvText(['A'], [[0]]), '"A"\r\n"0"');
});

test('master files keep leading zeros and long numbers as text in Excel', () => {
  const csv = buildMasterCsv([['Code', (r) => r.code], ['Amount', (r) => r.amount]], [
    { code: '0407', amount: 0 },
    { code: '123456789012', amount: 407 },
    { code: '462001', amount: -5 },
    { code: '0407+1', amount: 1 },
  ]);
  assert.equal(csv, [
    '"Code","Amount"', '"=""0407""","0"', '"=""123456789012""","407"', '"462001","-5"', '"0407+1","1"',
  ].join('\r\n'));
});

test('dates are plain calendar dates and masks show only the last digits', () => {
  assert.equal(exportDate('2026-04-01T00:00:00.000Z'), '2026-04-01');
  assert.equal(exportDate(null), '');
  assert.equal(exportDate('not a date'), '');
  assert.equal(maskTail('123456789012'), '••••9012');
  assert.equal(maskTail(''), '');
  assert.equal(maskPan('ABCDE1234F'), 'AB••••••4F');
});

test('the downloaded file starts with a UTF-8 byte order mark', async () => {
  const saved = { document: globalThis.document, create: URL.createObjectURL, revoke: URL.revokeObjectURL, setTimeout: globalThis.setTimeout };
  let blob; let revoked = false; let clicked = '';
  const link = { setAttribute(k, v) { this[k] = v; }, click() { clicked = this.download; assert.equal(revoked, false); } };
  globalThis.document = { createElement: () => link, body: { appendChild() {}, removeChild() {} } };
  URL.createObjectURL = (b) => { blob = b; return 'blob:test'; };
  URL.revokeObjectURL = () => { revoked = true; };
  globalThis.setTimeout = (fn) => { link.later = fn; };
  try {
    downloadCsvBlob('Supplier_Master_Export.csv', '"A"');
    assert.equal(clicked, 'Supplier_Master_Export.csv');
    assert.equal(revoked, false, 'the file must stay available until the browser has started the download');
    link.later();
    assert.equal(revoked, true);
    assert.deepEqual([...new Uint8Array(await blob.arrayBuffer())].slice(0, 4), [0xef, 0xbb, 0xbf, 0x22]);
  } finally {
    globalThis.document = saved.document;
    URL.createObjectURL = saved.create;
    URL.revokeObjectURL = saved.revoke;
    globalThis.setTimeout = saved.setTimeout;
  }
});

test('every master: unique headings, works on an empty record, never leaks sensitive or internal fields', () => {
  const secret = '987654321098';
  const pan = 'QWERT1234Y';
  const record = {
    _id: 'internal-id', companyId: 'internal-id', createdBy: 'internal-id', password: 'internal-id', photoUrl: 'internal-id',
    accountNumber: secret, bankAccountNumber: secret, aadhaarNumber: secret, uan: secret, pfNumber: secret, esicNumber: secret,
    bankingDetails: { accountNumber: secret },
    nomineeDetails: { name: 'Family Person', aadhaarNumber: secret, bankAccountNumber: secret },
    familyDetails: { motherName: 'Family Person' },
    pan, panMasked: 'QW••••4Y', taxDetails: { panNumber: pan },
  };
  const sets = Object.entries(columnSets);
  assert.equal(sets.length, 20);
  const panInFull = ['CONTRACTOR_COLUMNS', 'TRANSPORTER_COLUMNS', 'AGENT_COLUMNS'];
  for (const [name, columns] of sets) {
    const headings = columns.map(([h]) => h);
    assert.equal(new Set(headings).size, headings.length, `${name} has a repeated heading`);
    const empty = buildMasterCsv(columns, [{ _id: '1' }]);
    assert.doesNotMatch(empty, /undefined|null|NaN|\[object/, name);
    const csv = buildMasterCsv(columns, [record]);
    assert.ok(!csv.includes(secret), `${name} shows a full account, Aadhaar or UAN number`);
    assert.doesNotMatch(csv, /internal-id|Family Person/, name);
    if (!panInFull.includes(name)) assert.ok(!csv.includes(pan), `${name} shows a full PAN`);
  }
});

test('the PIN code of an agent is exported', () => {
  assert.match(buildMasterCsv(columnSets.AGENT_COLUMNS, [{ _id: '1', pinCode: '462001' }]), /"462001"/);
});
