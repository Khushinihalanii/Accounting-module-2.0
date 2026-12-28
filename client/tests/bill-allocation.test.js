import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import React from 'react';
import { renderToString } from 'react-dom/server';
import {
  BILL_ALLOCATION_METHODS,
  billAllocationLabel,
  buildAllocation,
  fillOldestFirst,
} from '../src/utils/billAllocation.js';
import {
  parentName,
  providerName,
  providerNameDetail,
  providerNamePayload,
} from '../src/utils/serviceProviderNames.js';

const CLIENT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OPTIONS = ['Against Bill', 'Advance', 'On Account'];

const bills = [
  { id: 'b2', voucherId: 'v2', billReference: 'INV-2', billDate: '2026-06-05', originalAmount: 500, remainingAmount: 500 },
  { id: 'b1', voucherId: 'v1', billReference: 'INV-1', billDate: '2026-06-01', originalAmount: 1000, remainingAmount: 300.1 },
  { id: 'b3', voucherId: 'v3', billReference: 'INV-3', billDate: '2026-05-01', originalAmount: 900, remainingAmount: 900, isPaymentHold: true },
];

describe('Bill allocation rules on the form', () => {
  test('the three options, and old saved names shown as one of them', () => {
    assert.deepEqual([...BILL_ALLOCATION_METHODS], OPTIONS);
    for (const old of ['New Ref', 'Agst Ref', 'Bill-to-Bill']) assert.equal(billAllocationLabel(old), 'Against Bill');
    assert.equal(billAllocationLabel('On Account (FIFO)'), 'On Account');
    assert.equal(billAllocationLabel('Auto (FIFO)', true), 'Against Bill');
    assert.equal(billAllocationLabel('Auto (FIFO)'), 'On Account');
    for (const blank of ['None', '', null, undefined, 'Other']) assert.equal(billAllocationLabel(blank), '');
  });

  test('oldest bills are filled first; held and later bills are left out', () => {
    assert.deepEqual(fillOldestFirst(bills, 400), { b1: 300.1, b2: 99.9 });
    assert.deepEqual(fillOldestFirst(bills, 400, '2026-06-02'), { b1: 300.1 });
    assert.deepEqual(fillOldestFirst(bills, 0), {});
  });

  test('Against Bill keeps the bill identity and reports what is wrong', () => {
    const ok = buildAllocation({ method: 'Against Bill', bills, amounts: { b2: '100' }, voucherAmount: 250 });
    assert.equal(ok.blockReason, '');
    assert.equal(ok.billAllocations[0].billVoucher, 'v2');
    assert.equal(ok.billAllocations[0].remainingOutstanding, 400);
    assert.equal(ok.unallocatedAmount, 150);
    const reason = (amounts, voucherAmount) =>
      buildAllocation({ method: 'Against Bill', bills, amounts, voucherAmount }).blockReason;
    assert.match(reason({}, 100), /Select at least one outstanding bill/);
    assert.match(reason({ b2: 501 }, 1000), /INV-2 is more than its outstanding/);
    assert.match(reason({ b1: 300, b2: 300 }, 500), /more than the voucher amount/);
  });

  test('Advance and On Account carry no bill', () => {
    for (const method of ['Advance', 'On Account']) {
      const built = buildAllocation({ method, bills, amounts: { b2: 100 }, voucherAmount: 250 });
      assert.deepEqual([built.allocationMethod, built.billAllocations, built.unallocatedAmount, built.blockReason], [method, [], 250, '']);
    }
  });
});

describe('Service provider names', () => {
  const legacy = { accountName: 'Kavita Y', serviceProviderName: 'Kavita Yadav', fatherName: 'Ramesh', husbandName: 'Mohan' };

  test('a new profile stores the one name in both columns and one parent name', () => {
    assert.deepEqual(providerNamePayload({ name: ' Kavita ', parent: ' Ramesh ' }), {
      accountName: 'Kavita',
      serviceProviderName: 'Kavita',
      fatherName: 'Ramesh',
      husbandName: '',
    });
  });

  test('an older profile shows both values and keeps them until the field is changed', () => {
    assert.equal(providerName(legacy), 'Kavita Yadav');
    assert.equal(providerNameDetail(legacy), 'Kavita Y / Kavita Yadav');
    assert.equal(parentName(legacy), 'Ramesh / Mohan');
    assert.deepEqual(providerNamePayload({ name: providerName(legacy), parent: parentName(legacy) }, legacy), {});
    assert.deepEqual(providerNamePayload({ name: 'Kavita Devi', parent: parentName(legacy) }, legacy), {
      accountName: 'Kavita Devi',
      serviceProviderName: 'Kavita Devi',
    });
  });
});

describe('Bill allocation dropdown on screens', () => {
  let vite;
  let previousStorage;
  const load = (file) => vite.ssrLoadModule(file).then((m) => m.default);

  before(async () => {
    previousStorage = globalThis.localStorage;
    globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {}, clear: () => {} };
    vite = await createServer({ root: CLIENT_ROOT, server: { middlewareMode: true, hmr: false }, appType: 'custom' });
  });
  after(async () => {
    await vite.close();
    globalThis.localStorage = previousStorage;
  });

  test('the shared dropdown shows exactly the three options and selects the match of an old value', async () => {
    const Select = await load('/src/components/common/BillAllocationMethodSelect.jsx');
    const html = renderToString(React.createElement(Select, { value: 'Agst Ref', onChange: () => {} }));
    assert.deepEqual([...html.matchAll(/<option[^>]*>([^<]*)<\/option>/g)].map((m) => m[1]), OPTIONS);
    assert.match(html, /selected=""[^>]*>Against Bill</);
  });

  test('the Service Provider form asks for each name once', async () => {
    const Form = await load('/src/pages/masters/ServiceProviderFormModal.jsx');
    const { AuthProvider } = await vite.ssrLoadModule('/src/context/AuthContext.jsx');
    const { CompanyProvider } = await vite.ssrLoadModule('/src/context/CompanyContext.jsx');
    const { NotificationProvider } = await vite.ssrLoadModule('/src/context/NotificationContext.jsx');
    const form = React.createElement(Form, { isOpen: true, onClose: () => {}, companyId: '507f1f77bcf86cd799439011' });
    const html = renderToString(
      React.createElement(AuthProvider, null, React.createElement(CompanyProvider, null, React.createElement(NotificationProvider, null, form)))
    );
    const labels = [...html.matchAll(/<label[^>]*>(.*?)<\/label>/g)].map((m) => m[1].replace(/<[^>]+>/g, '').replace(/&#x27;/g, "'").trim());
    assert.equal(labels.filter((l) => l === 'Account Name / Service Provider Name *').length, 1);
    assert.equal(labels.filter((l) => l === "Father's / Husband's Name *").length, 1);
    assert.equal(labels.filter((l) => /^(Account Name|Service Provider Name|Father's Name|Husband's Name) \*$/.test(l)).length, 0);
  });

  test('no screen keeps its own list or an old option name', () => {
    const walk = (dir) =>
      fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const full = path.join(dir, entry.name);
        return entry.isDirectory() ? walk(full) : /\.jsx?$/.test(entry.name) ? [full] : [];
      });
    const offenders = walk(path.join(CLIENT_ROOT, 'src'))
      .filter((file) => path.basename(file) !== 'billAllocation.js')
      .filter((file) => /New Ref|Agst Ref|Bill-to-Bill|On Account \(FIFO\)|Auto \(FIFO\)/.test(fs.readFileSync(file, 'utf8')));
    assert.deepEqual(offenders.map((f) => path.basename(f)), []);
  });
});
