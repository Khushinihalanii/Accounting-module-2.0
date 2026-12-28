import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app.js';
import { disconnectDB } from '../src/config/db.js';
import Company from '../src/models/Company.js';
import Branch from '../src/models/Branch.js';
import User from '../src/models/User.js';
import AccountingGroup from '../src/models/AccountingGroup.js';
import Ledger from '../src/models/Ledger.js';
import VoucherType from '../src/models/VoucherType.js';
import Voucher from '../src/models/Voucher.js';
import Customer from '../src/models/Customer.js';
import { seedCompanyPredefinedGroups } from '../src/services/accountingGroupService.js';
import { seedCompanyPredefinedVoucherTypes } from '../src/services/voucherTypeService.js';
import { ensureCompanyAdminRole } from '../src/services/bootstrapService.js';
import { generateToken } from '../src/utils/token.js';
import {
  BILL_ALLOCATION_METHODS,
  LEGACY_BILL_ALLOCATION,
  STORED_BILL_ALLOCATION_VALUES,
  normalizeBillAllocationMethod,
  resolveInvoiceAllocation,
} from '../src/config/billAllocation.js';
import * as clientConstants from '../../client/src/utils/billAllocation.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_bill_allocation_standard_test?replicaSet=rs0';
const AS_OF = '2026-12-31';

describe('Bill Allocation constants', () => {
  test('frontend and backend offer the same three options and read the same old names', () => {
    assert.deepEqual([...BILL_ALLOCATION_METHODS], ['Against Bill', 'Advance', 'On Account']);
    assert.deepEqual([...clientConstants.BILL_ALLOCATION_METHODS], [...BILL_ALLOCATION_METHODS]);
    assert.deepEqual({ ...clientConstants.LEGACY_BILL_ALLOCATION }, { ...LEGACY_BILL_ALLOCATION });
    for (const stored of STORED_BILL_ALLOCATION_VALUES) {
      assert.ok(BILL_ALLOCATION_METHODS.includes(clientConstants.billAllocationLabel(stored)), stored);
    }
  });

  test('old names map to a standard option and unknown names are refused', () => {
    assert.equal(normalizeBillAllocationMethod('New Ref'), 'Against Bill');
    assert.equal(normalizeBillAllocationMethod('Agst Ref'), 'Against Bill');
    assert.equal(normalizeBillAllocationMethod('Bill-to-Bill'), 'Against Bill');
    assert.equal(normalizeBillAllocationMethod('On Account (FIFO)'), 'On Account');
    assert.equal(normalizeBillAllocationMethod(undefined), '');
    assert.equal(resolveInvoiceAllocation(''), 'Against Bill');
    assert.throws(() => resolveInvoiceAllocation('Something'), { code: 'INVALID_ALLOCATION_METHOD', statusCode: 400 });
  });

  test('party masters and vouchers can still read every old value', () => {
    const allowed = Customer.schema.path('billAllocationMethod').enumValues;
    for (const old of ['New Ref', 'Agst Ref']) assert.ok(allowed.includes(old), old);
    const voucherValues = Voucher.schema.path('allocationMethod').enumValues;
    for (const old of ['None', 'Bill-to-Bill', 'On Account (FIFO)', 'Auto (FIFO)']) {
      assert.ok(voucherValues.includes(old), old);
    }
  });
});

describe('Bill Allocation on vouchers', () => {
  let company;
  let branch;
  let token;
  let types;
  let groups;
  let bank;
  let sales;
  let purchase;
  let serial = 0;

  const ledger = (name, group, extra = {}) =>
    Ledger.create({ company: company._id, name, code: `L${++serial}`, group: groups[group], openingBalance: 0, ...extra });
  const api = (method, path, body) =>
    request(app)[method](`/api/companies/${company._id}${path}`).set('Authorization', `Bearer ${token}`).send(body);
  const voucher = (type, party, entries, extra = {}) =>
    api('post', '/vouchers', {
      voucherType: types[type],
      branch: branch._id,
      date: '2026-06-01',
      status: 'posted',
      narration: 'Allocation test',
      party: party._id,
      entries: entries.map(([side, acc, amount]) => ({ type: side, ledger: acc._id, amount })),
      ...extra,
    });
  const posted = async (...args) => {
    const res = await voucher(...args);
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return res.body.data.voucher;
  };
  const invoice = (customer, amount, extra) =>
    posted('Sales', customer, [['Dr', customer, amount], ['Cr', sales, amount]], extra);
  const receipt = (customer, amount, extra, date = '2026-06-10') =>
    voucher('Receipt', customer, [['Dr', bank, amount], ['Cr', customer, amount]], { date, ...extra });
  const against = (...pairs) => ({
    allocationMethod: 'Against Bill',
    billAllocations: pairs.map(([bill, allocatedAmount]) => ({
      billVoucher: bill._id,
      billReference: bill.referenceNumber || bill.voucherNumber,
      allocatedAmount,
    })),
  });
  const position = async (party) => {
    const res = await api('get', `/outstanding/parties/${party._id}?asOfDate=${AS_OF}`);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    return res.body.data;
  };
  const remaining = (pos, bill) =>
    pos.openBills.find((b) => String(b.voucherId) === String(bill._id))?.remainingAmount ?? 0;
  const refused = (res, code) => {
    assert.equal(res.status, 400, JSON.stringify(res.body));
    assert.equal(res.body.error.code, code);
  };

  before(async () => {
    await mongoose.connect(TEST_DB_URI);
    await mongoose.connection.db.dropDatabase();
    company = await Company.create({
      name: 'Allocation Co',
      financialYearFrom: new Date('2026-04-01'),
      booksBeginningFrom: new Date('2026-04-01'),
      status: 'active',
    });
    await seedCompanyPredefinedGroups(company._id);
    await seedCompanyPredefinedVoucherTypes(company._id);
    branch = await Branch.create({ company: company._id, name: 'Main', code: 'MAIN', isHeadOffice: true, status: 'active' });
    const role = await ensureCompanyAdminRole(company._id, company.name);
    const user = await User.create({
      name: 'Allocation Admin',
      email: 'allocation@fids.local',
      passwordHash: 'Password123!',
      roles: [role._id],
      assignedCompanies: [company._id],
      assignedBranches: [branch._id],
      allBranchesAccess: true,
      status: 'active',
    });
    token = generateToken(await User.findById(user._id).populate('roles'));
    groups = Object.fromEntries((await AccountingGroup.find({ company: company._id }).lean()).map((g) => [g.name, g._id]));
    types = Object.fromEntries((await VoucherType.find({ company: company._id }).lean()).map((t) => [t.name, t._id]));
    bank = await ledger('HDFC Bank', 'Bank Accounts');
    sales = await ledger('Egg Sales', 'Sales Accounts');
    purchase = await ledger('Feed Purchase', 'Purchase Accounts');
  });

  after(async () => {
    await mongoose.connection.db.dropDatabase();
    await disconnectDB();
  });

  test('Against Bill reduces the chosen bill only; the rest of the receipt stays on account', async () => {
    const customer = await ledger('Bill Customer', 'Sundry Debtors');
    const older = await invoice(customer, 1000);
    const newer = await invoice(customer, 500, { date: '2026-06-05' });
    const res = await receipt(customer, 600, against([newer, 500]));
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const saved = await Voucher.findById(res.body.data.voucher._id).lean();
    assert.equal(saved.allocationMethod, 'Against Bill');
    assert.equal(String(saved.billAllocations[0].billVoucher), String(newer._id));
    assert.equal(saved.advanceRemaining, 100);

    const pos = await position(customer);
    assert.equal(remaining(pos, older), 1000);
    assert.equal(remaining(pos, newer), 0);
    assert.equal(pos.totalAdvances, 100);
    assert.equal(pos.unadjustedAdvances[0].allocationType, 'On Account');
  });

  test('over-allocation, duplicate bills and a missing bill are refused', async () => {
    const customer = await ledger('Strict Customer', 'Sundry Debtors');
    const bill = await invoice(customer, 1000);
    refused(await receipt(customer, 2000, against([bill, 1500])), 'ALLOCATION_EXCEEDS_BALANCE');
    refused(await receipt(customer, 100, against([bill, 400])), 'ALLOCATION_EXCEEDS_VOUCHER');
    refused(await receipt(customer, 1000, against([bill, 500], [bill, 500])), 'DUPLICATE_BILL_IN_BATCH');
    refused(await receipt(customer, 100, { allocationMethod: 'Against Bill', billAllocations: [] }), 'BILL_SELECTION_REQUIRED');
    refused(await receipt(customer, 100, { allocationMethod: 'Adhoc' }), 'INVALID_ALLOCATION_METHOD');
    assert.equal(remaining(await position(customer), bill), 1000);
    assert.equal(await Voucher.countDocuments({ party: customer._id }), 1);

    assert.equal((await receipt(customer, 1000, against([bill, 1000]))).status, 201);
    const again = await receipt(customer, 1000, against([bill, 1000]));
    assert.ok(again.status >= 400 && again.status < 500, 'a settled bill cannot be settled twice');
  });

  test('two receipts sent together cannot both settle the same bill', async () => {
    const customer = await ledger('Fast Customer', 'Sundry Debtors');
    const bill = await invoice(customer, 1000);
    const results = await Promise.all([receipt(customer, 1000, against([bill, 1000])), receipt(customer, 1000, against([bill, 1000]))]);
    assert.equal(results.filter((r) => r.status === 201).length, 1);
    assert.equal((await position(customer)).totalOutstanding, 0);
  });

  test('Advance stays an advance until it is adjusted from Manual Bill Allocation', async () => {
    const vendor = await ledger('Advance Vendor', 'Sundry Creditors');
    const advance = await posted('Payment', vendor, [['Dr', vendor, 700], ['Cr', bank, 700]], { allocationMethod: 'Advance' });
    let pos = await position(vendor);
    assert.equal(pos.totalAdvances, 700);
    assert.equal(pos.unadjustedAdvances[0].allocationType, 'Advance');
    assert.equal(pos.unadjustedAdvances[0].reference, 'Advance', 'without a reference an advance does not read On Account');

    const bill = await posted('Purchase', vendor, [['Dr', purchase, 1000], ['Cr', vendor, 1000]], { date: '2026-06-15' });
    pos = await position(vendor);
    assert.equal(remaining(pos, bill), 1000, 'an advance is not set against a bill by itself');

    const adjust = (amount) =>
      api('post', '/bill-allocations/allocate', {
        partyId: vendor._id,
        allocations: [{ billVoucher: bill._id, billReference: bill.voucherNumber, allocatedAmount: amount }],
        advanceAdjustments: [{ advanceVoucher: advance._id, adjustedAmount: amount }],
      });
    assert.ok((await adjust(800)).status >= 400, 'more than the advance is refused');
    const res = await adjust(400);
    assert.ok(res.status < 300, JSON.stringify(res.body));
    pos = await position(vendor);
    assert.equal(remaining(pos, bill), 600);
    assert.equal(pos.totalAdvances, 300);
    assert.equal(pos.unadjustedAdvances[0].allocationType, 'Advance');
  });

  test('On Account stays unadjusted even when its reference matches a bill, and the ledger agrees', async () => {
    const customer = await ledger('Account Customer', 'Sundry Debtors');
    const bill = await invoice(customer, 1000, { referenceNumber: 'INV-77' });
    const res = await receipt(customer, 250, { allocationMethod: 'On Account', referenceNumber: 'INV-77' });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const pos = await position(customer);
    assert.equal(remaining(pos, bill), 1000);
    assert.equal(pos.totalAdvances, 250);
    assert.equal(pos.unadjustedAdvances[0].allocationType, 'On Account');
    assert.equal(pos.totalOutstanding - pos.totalAdvances, 750);
  });

  test('credit note, debit note and journal can be set against a bill', async () => {
    const customer = await ledger('Return Customer', 'Sundry Debtors');
    const vendor = await ledger('Return Vendor', 'Sundry Creditors');
    const invoiceVoucher = await invoice(customer, 1000);
    const bill = await posted('Purchase', vendor, [['Dr', purchase, 900], ['Cr', vendor, 900]]);
    await posted('Credit Note', customer, [['Dr', sales, 200], ['Cr', customer, 200]], against([invoiceVoucher, 200]));
    await posted('Debit Note', vendor, [['Dr', vendor, 100], ['Cr', purchase, 100]], against([bill, 100]));
    await posted('Journal', vendor, [['Dr', vendor, 50], ['Cr', purchase, 50]], against([bill, 50]));
    assert.equal(remaining(await position(customer), invoiceVoucher), 800);
    assert.equal(remaining(await position(vendor), bill), 750);
    // Only the party's own amount counts, not the whole voucher
    refused(
      await voucher('Journal', vendor, [['Dr', vendor, 50], ['Dr', purchase, 500], ['Cr', bank, 550]], against([bill, 300])),
      'ALLOCATION_EXCEEDS_VOUCHER'
    );
  });

  test('a draft may wait for its bills but cannot be posted without one', async () => {
    const customer = await ledger('Draft Customer', 'Sundry Debtors');
    await invoice(customer, 1000);
    const res = await receipt(customer, 300, { allocationMethod: 'Against Bill', billAllocations: [], status: 'draft' });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const draftId = res.body.data.voucher._id;
    refused(await api('post', `/vouchers/${draftId}/post`, {}), 'BILL_SELECTION_REQUIRED');
    const update = await api('patch', `/vouchers/${draftId}`, { allocationMethod: 'On Account', billAllocations: [] });
    assert.equal(update.status, 200, JSON.stringify(update.body));
    assert.equal((await api('post', `/vouchers/${draftId}/post`, {})).status, 200);
    assert.equal((await position(customer)).totalAdvances, 300);
  });

  test('old names are accepted from older callers and stored as the standard option', async () => {
    const customer = await ledger('Legacy Caller', 'Sundry Debtors');
    const bill = await invoice(customer, 1000);
    const oldAgainst = await receipt(customer, 100, { ...against([bill, 100]), allocationMethod: 'Bill-to-Bill' });
    assert.equal(oldAgainst.body.data.voucher.allocationMethod, 'Against Bill');
    const oldOnAccount = await receipt(customer, 100, { allocationMethod: 'On Account (FIFO)' });
    assert.equal(oldOnAccount.body.data.voucher.allocationMethod, 'On Account');
    const fifo = await receipt(customer, 100, { allocationMethod: 'Auto (FIFO)' });
    assert.equal(fifo.body.data.voucher.allocationMethod, 'Against Bill');
    assert.equal(remaining(await position(customer), bill), 800);
  });

  test('a payment set against the opening balance clears it in both reports', async () => {
    const vendor = await ledger('Opening Vendor', 'Sundry Creditors', { openingBalance: 800, openingBalanceType: 'Cr' });
    const opening = (await position(vendor)).openBills[0];
    assert.equal(opening.remainingAmount, 800);
    await posted('Payment', vendor, [['Dr', vendor, 500], ['Cr', bank, 500]], {
      date: '2026-06-12',
      allocationMethod: 'Against Bill',
      billAllocations: [{ billVoucher: null, billReference: opening.billReference, allocatedAmount: 500 }],
    });
    const pos = await position(vendor);
    assert.deepEqual([pos.totalOutstanding, pos.totalAdvances], [300, 0]);
    const res = await api('get', `/reports/ageing?ageingType=payable&asOfDate=${AS_OF}&partyId=${vendor._id}`);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const totals = res.body.data.grandTotals;
    assert.deepEqual([totals.totalPending, totals.totalAdvances], [300, 0]);
  });

  test('the ageing report opens, agrees with the outstanding and names the kind of unadjusted money', async () => {
    const vendor = await ledger('Ageing Vendor', 'Sundry Creditors');
    await posted('Purchase', vendor, [['Dr', purchase, 900], ['Cr', vendor, 900]], { referenceNumber: 'PUR-9' });
    const pay = (amount, extra) =>
      posted('Payment', vendor, [['Dr', vendor, amount], ['Cr', bank, amount]], { date: '2026-06-12', ...extra });
    await pay(70, { allocationMethod: 'Advance', referenceNumber: 'PUR-9' });
    await pay(30, { allocationMethod: 'On Account' });
    const res = await api('get', `/reports/ageing?ageingType=payable&asOfDate=${AS_OF}&partyId=${vendor._id}`);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const report = res.body.data;
    assert.equal(report.grandTotals.totalAdvances, 100);
    const kinds = report.advances.filter((a) => a.partyName === 'Ageing Vendor').map((a) => [a.allocationType, a.amount]);
    assert.deepEqual(kinds.sort(), [['Advance', 70], ['On Account', 30]]);
    const pos = await position(vendor);
    assert.deepEqual([pos.totalOutstanding, pos.totalAdvances], [900, 100]);
  });

  test('a historical voucher keeps its stored name and its effect on the reports', async () => {
    const customer = await ledger('History Customer', 'Sundry Debtors');
    const bill = await invoice(customer, 1000, { referenceNumber: 'OLD-1' });
    const res = await receipt(customer, 400, { allocationMethod: 'On Account', referenceNumber: 'OLD-1' });
    const id = new mongoose.Types.ObjectId(res.body.data.voucher._id);
    // As an older release stored it: no advance left, settled through its reference number
    await Voucher.collection.updateOne({ _id: id }, { $set: { allocationMethod: 'None', isAdvance: false, advanceRemaining: 0 } });
    assert.equal(remaining(await position(customer), bill), 600);
    const read = await api('get', `/vouchers/${id}`);
    assert.equal(read.status, 200);
    assert.equal((await Voucher.findById(id).lean()).allocationMethod, 'None');
  });
});
