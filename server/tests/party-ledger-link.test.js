import { describe, it, before, after, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import mongoose from 'mongoose';

import app from '../src/app.js';
import { disconnectDB } from '../src/config/db.js';
import AccountingGroup from '../src/models/AccountingGroup.js';
import AuditLog from '../src/models/AuditLog.js';
import Company from '../src/models/Company.js';
import Customer from '../src/models/Customer.js';
import ItemCategory from '../src/models/ItemCategory.js';
import Ledger from '../src/models/Ledger.js';
import Role from '../src/models/Role.js';
import StockItem from '../src/models/StockItem.js';
import User from '../src/models/User.js';
import Vendor from '../src/models/Vendor.js';
import Voucher from '../src/models/Voucher.js';
import { approveBuyerCreditLimit, createBuyerProfile, getBuyerProfileDropdownData, updateBuyerProfile } from '../src/services/buyerProfileService.js';
import { createCustomer, deleteCustomer, toggleCustomerStatus, updateCustomer } from '../src/services/customerService.js';
import { buildChartOfAccountsHierarchy, seedCompanyPredefinedLedgers } from '../src/services/ledgerService.js';
import { reconcilePartyLedgers } from '../src/services/partyLedgerService.js';
import { reconcileExistingPartyAccounts, syncLedgerToPartyMaster, syncPartyToLinkedLedger } from '../src/services/partySyncService.js';
import { isBankLedger } from '../src/services/bankingService.js';
import { isCashOrBankLedger } from '../src/services/voucherService.js';
import { createSupplierProfile, getSupplierProfileDropdownData, toggleSupplierProfileStatus, updateSupplierProfile } from '../src/services/supplierProfileService.js';
import { createVendor, deleteVendor, toggleVendorStatus, updateVendor } from '../src/services/vendorService.js';
import { generateToken } from '../src/utils/token.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_party_ledger_link_test?replicaSet=rs0';

describe('Suppliers and buyers have one ledger each in the Chart of Accounts', () => {
  let company;
  let purchase;
  let category;
  let item;
  let n = 0;

  const newCompany = async () => {
    n++;
    const doc = await Company.create({
      name: `Party Link Co ${n}`, code: `PL${n}`, address: 'Bhopal', country: 'India', state: 'Madhya Pradesh', city: 'Bhopal',
      pincode: '462001', financialYearFrom: new Date('2026-04-01'), booksBeginningFrom: new Date('2026-04-01'), status: 'active',
    });
    await seedCompanyPredefinedLedgers(doc._id);
    return doc;
  };
  const group = (name, companyId = company._id) => AccountingGroup.findOne({ company: companyId, name }).lean();
  const addLedger = async (name, groupName, extra = {}) =>
    Ledger.create({ company: company._id, name, group: (await group(groupName))._id, code: `T-${++n}`, ...extra });
  const ledgerOf = (party) => Ledger.findById(party.linkedLedgerId?._id || party.linkedLedgerId).lean();
  const ledgerCount = () => Ledger.countDocuments({ company: company._id });

  const profile = (extra = {}) => ({
    address: 'Main road', country: 'India', state: 'Madhya Pradesh', district: 'Bhopal', pinCode: '462001',
    contactPerson: 'Asha', mobile: '9876543210', accountHolderName: 'Asha Traders', accountNumber: '123456789012',
    ifscCode: 'SBIN0001234', bankName: 'State Bank of India', tdsApplicable: false, billAllocationMethod: 'Agst Ref',
    mappedLedgerIds: [String(purchase._id)], mappedStockCategoryIds: [String(category._id)], mappedStockItemIds: [String(item._id)],
    ...extra,
  });
  const supplierProfile = (extra = {}) =>
    profile({ supplierCategory: 'Feed Supplier', vendorName: 'Asha Feeds', pan: 'ABCPS1234D', gstRegistrationType: 'Unregistered', msmeRegistered: false, ...extra });
  const buyerProfile = (extra = {}) =>
    profile({
      accountSubType: 'Regular', mappingType: 'Trader', customerName: 'Asha Poultry', pan: 'ABCPB1234D', creditLimitProvided: false,
      agreementSigned: false, securityChequeCollected: false, tcsApplicable: false, ...extra,
    });

  before(async () => {
    await mongoose.connect(TEST_DB_URI);
    await mongoose.connection.db.dropDatabase();
    await Promise.all([Ledger, Vendor, Customer, AccountingGroup, AuditLog, Voucher].map((M) => M.syncIndexes()));
  });
  after(async () => {
    await mongoose.connection.db.dropDatabase();
    await disconnectDB();
  });
  beforeEach(async () => {
    company = await newCompany();
    purchase = await addLedger('Purchase A/c', 'Purchase Accounts');
    category = await ItemCategory.create({ company: company._id, name: 'Feed', code: `FD${n}`, status: 'active' });
    item = await StockItem.create({ company: company._id, name: 'Starter Feed', code: `SF${n}`, category: category._id, status: 'active' });
  });
  afterEach(() => mock.restoreAll());

  it('a new supplier gets a ledger under Sundry Creditors, visible in the Chart of Accounts', async () => {
    const vendor = await createVendor(company._id, { vendorName: 'Narmada Feeds', mobile: '9811111111', gstRegistrationType: 'Regular', gstin: '23ABCPS1234D1Z5', openingBalance: 500 });
    const ledger = await ledgerOf(vendor);
    assert.equal(ledger.name, 'Narmada Feeds');
    assert.equal(ledger.accountType, 'Vendor');
    assert.match(ledger.code, /^VEND-\d{3}$/);
    assert.equal(String(ledger.group), String((await group('Sundry Creditors'))._id));
    assert.equal(ledger.taxDetails.gstin, '23ABCPS1234D1Z5');
    assert.equal(ledger.openingBalance, 500);
    assert.equal(ledger.openingBalanceType, 'Cr');
    assert.equal(ledger.isActive, true);

    const flat = [];
    const walk = (nodes) => nodes.forEach((g) => { flat.push(g); walk(g.subgroups); });
    walk((await buildChartOfAccountsHierarchy(company._id)).roots);
    const creditors = flat.find((g) => g.name === 'Sundry Creditors');
    assert.deepEqual(creditors.ledgers.map((l) => l.name), ['Narmada Feeds']);
    assert.equal(await AuditLog.countDocuments({ company: company._id, action: 'PARTY_LEDGER_CREATED', targetId: ledger._id }), 1);
  });

  it('a new customer gets a ledger under Sundry Debtors', async () => {
    const customer = await createCustomer(company._id, { customerName: 'Satpura Chicken' });
    const ledger = await ledgerOf(customer);
    assert.equal(ledger.accountType, 'Customer');
    assert.match(ledger.code, /^CUST-\d{3}$/);
    assert.equal(ledger.openingBalanceType, 'Dr');
    assert.equal(String(ledger.group), String((await group('Sundry Debtors'))._id));
  });

  it('profiles link to their own ledger, never to the mapped general ledger', async () => {
    // Older screens sent the first general ledger as the linked one
    const supplier = await createSupplierProfile(company._id, supplierProfile({ linkedLedgerId: String(purchase._id) }));
    const buyer = await createBuyerProfile(company._id, buyerProfile());
    assert.equal((await ledgerOf(supplier)).name, 'Asha Feeds');
    assert.equal((await ledgerOf(buyer)).name, 'Asha Poultry');
    assert.deepEqual(supplier.mappedLedgerIds.map((l) => l.name), ['Purchase A/c']);

    await updateSupplierProfile(company._id, supplier._id, { vendorName: 'Asha Feeds Pvt Ltd', linkedLedgerId: String(purchase._id) });
    await updateBuyerProfile(company._id, buyer._id, { mobile: '9822222222' });
    assert.equal((await ledgerOf(supplier)).name, 'Asha Feeds Pvt Ltd');
    assert.equal((await ledgerOf(buyer)).mailingDetails.mobile, '9822222222');
    const general = await Ledger.findById(purchase._id).lean();
    assert.equal(general.name, 'Purchase A/c');
    assert.equal(general.isActive, true);
  });

  it('links an existing free ledger by GSTIN or name instead of creating another', async () => {
    const byGstin = await addLedger('Old Feed Account', 'Sundry Creditors', { accountType: 'Vendor', openingBalance: 900, openingBalanceType: 'Cr', taxDetails: { gstin: '23ABCPS1234D1Z5' }, mailingDetails: { city: 'Indore' } });
    const byName = await addLedger('sundar  Eggs', 'Sundry Debtors'); // general type, right group
    const before = await ledgerCount();

    const vendor = await createVendor(company._id, { vendorName: 'New Feed Name', gstRegistrationType: 'Regular', gstin: '23ABCPS1234D1Z5', city: 'Bhopal', mobile: '9800000000' });
    const customer = await createCustomer(company._id, { customerName: 'Sundar Eggs' });
    assert.equal(String(vendor.linkedLedgerId._id), String(byGstin._id));
    assert.equal(vendor.openingBalance, 900);
    assert.equal(String(customer.linkedLedgerId._id), String(byName._id));
    assert.equal(await ledgerCount(), before);

    const kept = await Ledger.findById(byGstin._id).lean();
    assert.equal(kept.name, 'Old Feed Account');
    assert.equal(kept.mailingDetails.city, 'Indore'); // filled details stay
    assert.equal(kept.mailingDetails.mobile, '9800000000'); // empty details are filled
  });

  it('refuses the same party twice, also when both requests arrive together', async () => {
    const results = await Promise.allSettled([1, 2, 3].map(() => createVendor(company._id, { vendorName: 'Twin Supplies' })));
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
    assert.ok(results.filter((r) => r.status === 'rejected').every((r) => r.reason.code === 'DUPLICATE_PARTY'));
    assert.equal(await Vendor.countDocuments({ companyId: company._id }), 1);
    assert.equal(await Ledger.countDocuments({ company: company._id, accountType: 'Vendor' }), 1);

    await createSupplierProfile(company._id, supplierProfile());
    await assert.rejects(createSupplierProfile(company._id, supplierProfile()), { code: 'DUPLICATE_SUPPLIER_PAN' });
  });

  it('two different parties with one name get separate ledgers', async () => {
    const first = await createSupplierProfile(company._id, supplierProfile());
    const second = await createSupplierProfile(company._id, supplierProfile({ pan: 'ZZZPS1234Z' }));
    const buyer = await createCustomer(company._id, { customerName: 'Asha Feeds' });
    assert.equal((await ledgerOf(first)).name, 'Asha Feeds');
    assert.equal((await ledgerOf(second)).name, `Asha Feeds (${second.vendorCode})`);
    assert.equal((await ledgerOf(buyer)).name, `Asha Feeds (${buyer.customerCode})`);

    // Editing the ledger must not push the added code back into the party name
    await syncLedgerToPartyMaster(await Ledger.findById(second.linkedLedgerId._id), {});
    assert.equal((await Vendor.findById(second._id).lean()).vendorName, 'Asha Feeds');
  });

  it('honours the chosen ledger and rejects wrong or used ones', async () => {
    const free = await addLedger('Chosen Account', 'Sundry Creditors', { accountType: 'Vendor' });
    const vendor = await createVendor(company._id, { vendorName: 'Choice Vendor', linkedLedgerId: String(free._id) });
    assert.equal(String(vendor.linkedLedgerId._id), String(free._id));

    const other = await newCompany();
    const foreign = await Ledger.create({ company: other._id, name: 'Foreign', accountType: 'Vendor', group: (await group('Sundry Creditors', other._id))._id });
    await assert.rejects(createVendor(company._id, { vendorName: 'V2', linkedLedgerId: String(free._id) }), { code: 'LEDGER_ALREADY_LINKED' });
    await assert.rejects(createVendor(company._id, { vendorName: 'V3', linkedLedgerId: String(purchase._id) }), { code: 'INVALID_PARTY_LEDGER' });
    await assert.rejects(createVendor(company._id, { vendorName: 'V4', linkedLedgerId: String(foreign._id) }), { code: 'LINKED_LEDGER_NOT_FOUND' });
    const spare = await addLedger('Spare Account', 'Sundry Creditors', { accountType: 'Vendor' });
    await assert.rejects(updateVendor(company._id, vendor._id, { linkedLedgerId: String(spare._id) }), { code: 'PARTY_LEDGER_LOCKED' });
    assert.equal(await Vendor.countDocuments({ companyId: company._id }), 1);

    const options = await getSupplierProfileDropdownData(company._id);
    assert.deepEqual(options.partyLedgers.map((l) => l.name), ['Spare Account']);
    assert.deepEqual((await getBuyerProfileDropdownData(company._id)).partyLedgers, []);
  });

  it('saves the party and the ledger together or not at all', async () => {
    const before = await ledgerCount();
    mock.method(Vendor.prototype, 'save', async () => { throw new Error('disk full'); });
    await assert.rejects(createVendor(company._id, { vendorName: 'Half Saved' }), /disk full/);
    assert.equal(await ledgerCount(), before);
    assert.equal(await AuditLog.countDocuments({ company: company._id }), 0);
    mock.restoreAll();

    mock.method(Ledger.prototype, 'save', async () => { throw new Error('ledger refused'); });
    await assert.rejects(createCustomer(company._id, { customerName: 'Half Saved' }), /ledger refused/);
    assert.equal(await Customer.countDocuments({ companyId: company._id }), 0);
  });

  it('status follows to the ledger; deleting keeps the ledger as inactive and reuses it later', async () => {
    const vendor = await createVendor(company._id, { vendorName: 'Come And Go' });
    const ledgerId = vendor.linkedLedgerId._id;
    await toggleVendorStatus(company._id, vendor._id);
    assert.equal((await Ledger.findById(ledgerId)).isActive, false);
    await toggleVendorStatus(company._id, vendor._id);
    assert.equal((await Ledger.findById(ledgerId)).isActive, true);

    const supplier = await createSupplierProfile(company._id, supplierProfile());
    await toggleSupplierProfileStatus(company._id, supplier._id);
    assert.equal((await ledgerOf(supplier)).isActive, false);

    await deleteVendor(company._id, vendor._id);
    assert.equal((await Ledger.findById(ledgerId)).isActive, false);
    // The start-up sync must not bring the deleted party back
    const boot = await reconcileExistingPartyAccounts(company._id);
    assert.equal(boot.createdVendors, 0);
    assert.equal(await Vendor.countDocuments({ companyId: company._id }), 1);

    const again = await createVendor(company._id, { vendorName: 'Come And Go' });
    assert.equal(String(again.linkedLedgerId._id), String(ledgerId));
    assert.equal((await Ledger.findById(ledgerId)).isActive, true);
  });

  it('a party with entries can be closed but not deleted, and its entries stay', async () => {
    const customer = await createCustomer(company._id, { customerName: 'Busy Buyer' });
    const ledgerId = customer.linkedLedgerId._id;
    await Voucher.collection.insertOne({ company: company._id, status: 'posted', date: new Date(), voucherNumber: 'S-1', entries: [{ ledger: ledgerId, type: 'Dr', amount: 10 }] });
    await assert.rejects(deleteCustomer(company._id, customer._id), { code: 'PARTY_IN_USE' });
    await toggleCustomerStatus(company._id, customer._id);
    assert.equal((await Ledger.findById(ledgerId)).isActive, false);
    assert.equal(await Voucher.countDocuments({ company: company._id, 'entries.ledger': ledgerId }), 1);
  });

  it('a party never renames, closes or is blocked by a general ledger it was wrongly linked to', async () => {
    await Voucher.collection.insertOne({ company: company._id, status: 'posted', date: new Date(), voucherNumber: 'P-1', entries: [{ ledger: purchase._id, type: 'Dr', amount: 10 }] });
    const raw = { companyId: company._id, vendorCode: 'PTY-900', vendorName: 'Wrong Link', linkedLedgerId: purchase._id };
    const vendor = await Vendor.create(raw);
    assert.equal(await syncPartyToLinkedLedger(company._id, { ...raw, status: 'Inactive' }, 'Vendor'), null);
    await toggleVendorStatus(company._id, vendor._id); // Active -> Inactive
    assert.equal((await Ledger.findById(purchase._id)).isActive, true);

    const active = await toggleVendorStatus(company._id, vendor._id); // Inactive -> Active adds the ledger
    assert.equal(active.linkedLedgerId.name, 'Wrong Link');
    const stored = await Vendor.findById(vendor._id).lean();
    assert.deepEqual(stored.mappedLedgerIds.map(String), [String(purchase._id)]);
    assert.equal((await Ledger.findById(purchase._id)).name, 'Purchase A/c');

    const second = await Vendor.create({ ...raw, vendorCode: 'PTY-901', vendorName: 'Wrong Link 2' });
    await deleteVendor(company._id, second._id);
    assert.equal((await Ledger.findById(purchase._id)).isActive, true);
  });

  it('the bank details of a party do not turn its ledger into a bank account', async () => {
    const supplier = await createSupplierProfile(company._id, supplierProfile());
    const ledger = await ledgerOf(supplier);
    assert.equal(ledger.bankingDetails.accountNumber, '123456789012');
    const groups = new Map((await AccountingGroup.find({ company: company._id }).lean()).map((g) => [String(g._id), g]));
    assert.equal(isCashOrBankLedger(ledger, groups), false);
    assert.equal(await isBankLedger(company._id, ledger), false);

    // The same for a ledger without a party type under Sundry Creditors; a real bank account still counts
    const untyped = await addLedger('Untyped Creditor', 'Sundry Creditors', { bankingDetails: { accountNumber: '99887766' } });
    assert.equal(isCashOrBankLedger(untyped.toObject(), groups), false);
    assert.equal(await isBankLedger(company._id, untyped), false);
    const bank = await addLedger('SBI Current', 'Bank Accounts', { bankingDetails: { accountNumber: '11223344' } });
    assert.equal(isCashOrBankLedger(bank.toObject(), groups), true);
    assert.equal(await isBankLedger(company._id, bank), true);
  });

  it('a buyer without an agreement can be saved from the form', async () => {
    const buyer = await createBuyerProfile(company._id, buyerProfile({ agreementDate: null, agreementPeriodMonths: null }));
    assert.equal(buyer.agreementPeriodMonths ?? null, null);
    assert.equal((await ledgerOf(buyer)).name, 'Asha Poultry');
  });

  it('a requested credit limit reaches the ledger only after approval', async () => {
    const buyer = await createBuyerProfile(company._id, buyerProfile({ creditLimitProvided: true, creditLimit: 50000 }));
    assert.equal((await ledgerOf(buyer)).creditLimit, 0);
    await syncLedgerToPartyMaster(await Ledger.findById(buyer.linkedLedgerId._id), {});
    assert.equal((await Customer.findById(buyer._id)).creditLimit, 50000);
    await approveBuyerCreditLimit(company._id, buyer._id, 'Approved', null);
    assert.equal((await ledgerOf(buyer)).creditLimit, 50000);
  });

  it('an opening balance needs the right to change ledgers', async () => {
    await assert.rejects(createVendor(company._id, { vendorName: 'No Right', openingBalance: 10 }, null, { canEditOpeningBalance: false }), { code: 'FORBIDDEN' });
    const vendor = await createVendor(company._id, { vendorName: 'No Right' }, null, { canEditOpeningBalance: false });
    assert.ok(vendor.linkedLedgerId);
  });

  it('long names are shortened on the ledger and kept in full on the party', async () => {
    const longName = `${'Long Name '.repeat(14)}End`;
    const customer = await createCustomer(company._id, { customerName: longName });
    const ledger = await Ledger.findById(customer.linkedLedgerId._id);
    assert.ok(ledger.name.length <= 120);
    await syncLedgerToPartyMaster(ledger, {});
    assert.equal((await Customer.findById(customer._id)).customerName, longName);
  });

  it('the start-up sync does not add a second party for one linked to a general ledger', async () => {
    await Vendor.create({ companyId: company._id, vendorCode: 'PTY-900', vendorName: 'Misplaced', linkedLedgerId: purchase._id });
    await addLedger('Misplaced', 'Sundry Creditors', { accountType: 'Vendor' });
    const boot = await reconcileExistingPartyAccounts(company._id);
    assert.equal(boot.createdVendors, 0);
    assert.equal(boot.skippedConflicts.length, 1);
    assert.equal(await Vendor.countDocuments({ companyId: company._id }), 1);
  });

  it('reconciliation reports first, then links or creates, and leaves doubtful cases alone', async () => {
    const add = (code, vendorName, extra = {}) => Vendor.create({ companyId: company._id, vendorCode: code, vendorName, ...extra });
    const matching = await addLedger('Match By Name', 'Sundry Creditors', { accountType: 'Vendor', openingBalance: 70, openingBalanceType: 'Cr', mailingDetails: { city: 'Indore' } });
    const linkedLedger = await addLedger('Fine Already', 'Sundry Creditors', { accountType: 'Vendor' });
    await addLedger('Name Clash', 'Indirect Expenses');
    await addLedger('Closed Ledger', 'Sundry Creditors', { accountType: 'Vendor', isActive: false });
    await add('P-1', 'Fine Already', { linkedLedgerId: linkedLedger._id });
    const p2 = await add('P-2', 'Match By Name', { openingBalance: 50, city: 'Bhopal' });
    const p3 = await add('P-3', 'Needs Ledger', { openingBalance: 25, linkedLedgerId: purchase._id });
    await add('P-4', 'Name Clash');
    await add('P-5', 'Closed Ledger');
    await add('P-6', 'Same Same');
    await add('P-7', 'same  same');
    await add('P-8', 'Sleeping', { status: 'Inactive' });
    await add('P-9', 'Buyer Only', { partyRole: 'Customer' });
    await Customer.create({ companyId: company._id, customerCode: 'C-1', customerName: 'Needs Ledger' });

    const shape = (r) => ({
      checked: r.checked, alreadyLinked: r.alreadyLinked, linked: r.linked.map((x) => x.code), created: r.created.map((x) => [x.code, x.ledgerName]),
      inactive: r.skippedInactive.map((x) => x.code), review: r.review.map((x) => x.code), errors: r.errors, openings: r.openingBalancesAdded,
    });
    const before = JSON.stringify([await Ledger.find({ company: company._id }).lean(), await Vendor.find({ companyId: company._id }).lean()]);
    const dry = await reconcilePartyLedgers(company._id);
    assert.equal(JSON.stringify([await Ledger.find({ company: company._id }).lean(), await Vendor.find({ companyId: company._id }).lean()]), before);
    assert.deepEqual(shape(dry), {
      checked: 10, alreadyLinked: 1, linked: ['P-2'], created: [['P-3', 'Needs Ledger'], ['C-1', 'Needs Ledger (C-1)']],
      inactive: ['P-8'], review: ['P-4', 'P-5', 'P-6', 'P-7', 'P-9'], errors: [], openings: { Dr: 0, Cr: 25 },
    });
    assert.match(dry.linked[0].openingDiffers, /Party 50 Cr, ledger 70 Cr/);

    const applied = await reconcilePartyLedgers(company._id, { dryRun: false });
    assert.deepEqual(shape(applied), shape(dry));
    assert.equal(String((await Vendor.findById(p2._id)).linkedLedgerId), String(matching._id));
    const untouched = await Ledger.findById(matching._id).lean();
    assert.equal(untouched.openingBalance, 70);
    assert.equal(untouched.mailingDetails.city, 'Indore');
    const fixed = await Vendor.findById(p3._id).lean();
    assert.equal((await ledgerOf(fixed)).openingBalance, 25);
    assert.deepEqual(fixed.mappedLedgerIds.map(String), [String(purchase._id)]);

    const count = await ledgerCount();
    const again = await reconcilePartyLedgers(company._id, { dryRun: false });
    assert.equal(again.alreadyLinked, 4);
    assert.equal(again.linked.length + again.created.length, 0);
    assert.equal(await ledgerCount(), count);
  });

  it('the API returns the ledger with the new supplier and keeps companies apart', async () => {
    const role = await Role.create({ key: `party_link_${n}`, name: `PARTY_LINK_${n}`, permissions: ['suppliers.read', 'suppliers.create', 'suppliers.update', 'ledgers.read'], isSystem: false, status: 'active' });
    const user = await User.create({ name: 'Party Link', email: `party.link${n}@example.com`, passwordHash: 'x'.repeat(60), roles: [role._id], assignedCompanies: [company._id], status: 'active' });
    const token = generateToken({ ...user.toObject(), roles: [role] });
    const other = await newCompany();
    const server = await new Promise((resolve) => { const s = http.createServer(app).listen(0, '127.0.0.1', () => resolve(s)); });
    try {
      const call = async (path, options = {}) => {
        const res = await fetch(`http://127.0.0.1:${server.address().port}/api/companies/${path}`, {
          ...options, headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        });
        return { status: res.status, body: await res.json() };
      };
      const created = await call(`${company._id}/vendors`, { method: 'POST', body: JSON.stringify({ vendorName: 'Api Vendor' }) });
      assert.equal(created.status, 201);
      assert.equal(created.body.data.linkedLedgerId.name, 'Api Vendor');
      const withOpening = await call(`${company._id}/vendors`, { method: 'POST', body: JSON.stringify({ vendorName: 'Api Vendor 2', openingBalance: 5 }) });
      assert.equal(withOpening.status, 403);
      const listed = await call(`${company._id}/ledgers?isActive=true&search=Api`);
      assert.deepEqual(listed.body.data.ledgers.map((l) => l.group.name), ['Sundry Creditors']);
      const blocked = await call(`${other._id}/vendors`, { method: 'POST', body: JSON.stringify({ vendorName: 'Api Vendor' }) });
      assert.equal(blocked.status, 403);
      assert.equal(await Ledger.countDocuments({ company: other._id, accountType: 'Vendor' }), 0);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
