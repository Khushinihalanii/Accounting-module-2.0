import { describe, it, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';

import Ledger from '../src/models/Ledger.js';
import Customer from '../src/models/Customer.js';
import Vendor from '../src/models/Vendor.js';
import Branch from '../src/models/Branch.js';
import MasterSequence from '../src/models/MasterSequence.js';
import AccountingGroup from '../src/models/AccountingGroup.js';
import Transaction from '../src/models/Transaction.js';
import Voucher from '../src/models/Voucher.js';
import ReceivableInvoice from '../src/models/ReceivableInvoice.js';
import VendorBill from '../src/models/VendorBill.js';

import {
  createLedger,
  updateLedger,
  deleteLedger,
} from '../src/controllers/ledgerController.js';
import {
  syncLedgerToPartyMaster,
  syncPartyToLinkedLedger,
  validatePartyLedgerConflicts,
  buildPartyFieldsFromLedger,
  reconcileExistingPartyAccounts,
} from '../src/services/partySyncService.js';

function makeId() {
  return new mongoose.Types.ObjectId();
}

function sameVal(a, b) {
  if (a === b) return true;
  if (a && b && (mongoose.isValidObjectId(a) || mongoose.isValidObjectId(b))) {
    return String(a) === String(b);
  }
  return false;
}

function getByPath(obj, path) {
  return path.split('.').reduce((acc, part) => (acc == null ? undefined : acc[part]), obj);
}

function matchesFilter(doc, filter = {}) {
  for (const [key, cond] of Object.entries(filter)) {
    if (key === '$or') {
      if (!cond.some((sub) => matchesFilter(doc, sub))) return false;
      continue;
    }
    const val = getByPath(doc, key);
    if (cond && typeof cond === 'object' && !(cond instanceof mongoose.Types.ObjectId) && !(cond instanceof RegExp)) {
      if ('$ne' in cond && sameVal(val, cond.$ne)) return false;
      if ('$exists' in cond) {
        const exists = val !== undefined;
        if (cond.$exists !== exists) return false;
      }
      if ('$in' in cond && !cond.$in.some((item) => sameVal(val, item))) return false;
      if ('$regex' in cond) {
        const rx = cond.$regex instanceof RegExp
          ? cond.$regex
          : new RegExp(cond.$regex, cond.$options || '');
        if (!rx.test(String(val ?? ''))) return false;
      }
    } else if (cond instanceof RegExp) {
      if (!cond.test(String(val ?? ''))) return false;
    } else if (!sameVal(val, cond)) {
      return false;
    }
  }
  return true;
}

function makeQuery(resultPromiseOrValue) {
  const wrap = (doc) => {
    if (Array.isArray(doc)) return doc.map(wrap);
    if (!doc || typeof doc !== 'object') return doc;
    if (typeof doc.toObject === 'function') return doc;
    return {
      ...doc,
      toObject() {
        return { ...doc };
      },
    };
  };
  const q = {
    select() { return q; },
    collation() { return q; },
    populate() { return q; },
    lean() { return q; },
    then(resolve, reject) {
      return Promise.resolve(resultPromiseOrValue).then((res) => resolve(wrap(res)), reject);
    },
  };
  return q;
}

function setupInMemoryStore() {
  const store = {
    ledgers: [],
    customers: [],
    vendors: [],
    branches: [],
    sequences: [],
    groups: [],
  };

  const wrapSaveable = (collection, doc) => {
    const instance = { ...doc };
    Object.defineProperty(instance, 'toObject', {
      enumerable: false,
      value: () => ({ ...instance }),
    });
    Object.defineProperty(instance, 'save', {
      enumerable: false,
      value: async () => {
        if (!instance._id) instance._id = makeId();
        const idx = collection.findIndex((d) => String(d._id) === String(instance._id));
        const clean = { ...instance };
        if (idx >= 0) {
          collection[idx] = clean;
        } else {
          collection.push(clean);
        }
        return wrapSaveable(collection, clean);
      },
    });
    return instance;
  };

  const patchModel = (Model, collection) => {
    mock.method(Model, 'findOne', (filter = {}) => {
      const found = collection.find((d) => matchesFilter(d, filter)) || null;
      return makeQuery(found ? wrapSaveable(collection, found) : null);
    });
    mock.method(Model, 'find', (filter = {}) => {
      const list = collection.filter((d) => matchesFilter(d, filter)).map((d) => wrapSaveable(collection, d));
      return makeQuery(list);
    });
    mock.method(Model, 'countDocuments', async (filter = {}) => {
      return collection.filter((d) => matchesFilter(d, filter)).length;
    });
    mock.method(Model, 'create', async (payload) => {
      const doc = { _id: makeId(), ...payload };
      collection.push(doc);
      return wrapSaveable(collection, doc);
    });
    mock.method(Model, 'updateOne', async (filter = {}, update = {}) => {
      const found = collection.find((d) => matchesFilter(d, filter));
      if (!found) {
        return { matchedCount: 0, modifiedCount: 0 };
      }
      if (update.$set) Object.assign(found, update.$set);
      return { matchedCount: 1, modifiedCount: 1 };
    });
    mock.method(Model, 'updateMany', async (filter = {}, update = {}) => {
      let count = 0;
      for (const d of collection) {
        if (matchesFilter(d, filter)) {
          if (update.$set) Object.assign(d, update.$set);
          count++;
        }
      }
      return { matchedCount: count, modifiedCount: count };
    });
    mock.method(Model, 'deleteOne', async (filter = {}) => {
      const idx = collection.findIndex((d) => matchesFilter(d, filter));
      if (idx >= 0) {
        collection.splice(idx, 1);
        return { deletedCount: 1 };
      }
      return { deletedCount: 0 };
    });
  };

  patchModel(Ledger, store.ledgers);
  patchModel(Customer, store.customers);
  patchModel(Vendor, store.vendors);
  patchModel(Branch, store.branches);
  patchModel(AccountingGroup, store.groups);

  // Stub prototype save for `new Customer(...)` / `new Vendor(...)`
  mock.method(Customer.prototype, 'save', async function () {
    const plain = this.toObject({ virtuals: false });
    if (!plain._id) plain._id = makeId();
    // Enforce unique (companyId, customerCode)
    if (store.customers.some((c) => sameVal(c.companyId, plain.companyId) && c.customerCode === plain.customerCode && !sameVal(c._id, plain._id))) {
      const err = new Error('Duplicate customerCode');
      err.code = 11000;
      err.keyPattern = { customerCode: 1 };
      throw err;
    }
    const idx = store.customers.findIndex((c) => sameVal(c._id, plain._id));
    if (idx >= 0) store.customers[idx] = plain;
    else store.customers.push(plain);
    return wrapSaveable(store.customers, plain);
  });

  mock.method(Vendor.prototype, 'save', async function () {
    const plain = this.toObject({ virtuals: false });
    if (!plain._id) plain._id = makeId();
    if (store.vendors.some((v) => sameVal(v.companyId, plain.companyId) && v.vendorCode === plain.vendorCode && !sameVal(v._id, plain._id))) {
      const err = new Error('Duplicate vendorCode');
      err.code = 11000;
      err.keyPattern = { vendorCode: 1 };
      throw err;
    }
    const idx = store.vendors.findIndex((v) => sameVal(v._id, plain._id));
    if (idx >= 0) store.vendors[idx] = plain;
    else store.vendors.push(plain);
    return wrapSaveable(store.vendors, plain);
  });

  mock.method(MasterSequence, 'findOne', (filter = {}) => {
    const found = store.sequences.find((s) => matchesFilter(s, filter)) || null;
    return makeQuery(found ? { ...found } : null);
  });
  mock.method(MasterSequence, 'updateOne', async (filter = {}, update = {}, opts = {}) => {
    let found = store.sequences.find((s) => matchesFilter(s, filter));
    if (!found && opts.upsert) {
      found = { _id: makeId(), ...filter, ...(update.$setOnInsert || {}), currentSequence: update.$setOnInsert?.currentSequence || 0 };
      store.sequences.push(found);
    }
    if (found && update.$set) Object.assign(found, update.$set);
    return { matchedCount: found ? 1 : 0, modifiedCount: found ? 1 : 0 };
  });
  mock.method(MasterSequence, 'findOneAndUpdate', async (filter = {}, update = {}, opts = {}) => {
    let found = store.sequences.find((s) => matchesFilter(s, filter));
    if (!found && opts.upsert) {
      found = { _id: makeId(), ...filter, ...(update.$setOnInsert || {}), currentSequence: 0 };
      store.sequences.push(found);
    }
    if (!found) return null;
    if (update.$set) Object.assign(found, update.$set);
    if (update.$inc) {
      for (const [k, v] of Object.entries(update.$inc)) {
        found[k] = (found[k] || 0) + v;
      }
    }
    return { ...found };
  });

  // No transactions blocking deletion by default
  mock.method(Transaction, 'findOne', () => makeQuery(null));
  mock.method(Voucher, 'findOne', () => makeQuery(null));
  mock.method(ReceivableInvoice, 'findOne', () => makeQuery(null));
  mock.method(VendorBill, 'findOne', () => makeQuery(null));

  return store;
}

function makeMockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

describe('Accounts Master <-> Customer & Vendor Party Synchronization', () => {
  let store;
  let companyId;
  let otherCompanyId;
  let debtorsGroupId;
  let creditorsGroupId;
  let generalGroupId;
  let branchId;
  let userId;

  beforeEach(() => {
    store = setupInMemoryStore();
    companyId = makeId();
    otherCompanyId = makeId();
    debtorsGroupId = makeId();
    creditorsGroupId = makeId();
    generalGroupId = makeId();
    branchId = makeId();
    userId = makeId();

    store.groups.push(
      { _id: debtorsGroupId, company: companyId, name: 'Sundry Debtors', nature: 'Assets', status: 'active' },
      { _id: creditorsGroupId, company: companyId, name: 'Sundry Creditors', nature: 'Liabilities', status: 'active' },
      { _id: generalGroupId, company: companyId, name: 'Indirect Expenses', nature: 'Expenses', status: 'active' }
    );
    store.branches.push({ _id: branchId, company: companyId, name: 'Pune Unit', code: 'PUN', isActive: true });
    // Pre-seed system ledger so createLedger doesn't try to seed predefined ledgers
    store.ledgers.push({ _id: makeId(), company: companyId, name: 'Cash', isSystem: true, isActive: true });
    store.ledgers.push({ _id: makeId(), company: otherCompanyId, name: 'Cash', isSystem: true, isActive: true });
  });

  afterEach(() => {
    mock.restoreAll();
  });

  it('Scenario 1: Creating a Customer account from Accounts Master creates and links a Customer Master record', async () => {
    const req = {
      params: { companyId },
      user: { _id: userId },
      body: {
        name: 'Gujarat Vet Care Distributors',
        alias: 'GVC Dist',
        accountType: 'Customer',
        group: debtorsGroupId,
        branch: branchId,
        openingBalance: 15000,
        openingBalanceType: 'Dr',
        creditLimit: 100000,
        defaultCreditPeriod: 45,
        paymentTerms: '45 Days Credit',
        mailingDetails: {
          contactPerson: 'Ramesh Patel',
          mobile: '9898012345',
          email: 'accounts@gvc.example.com',
          address: 'SG Highway',
          city: 'Ahmedabad',
          state: 'Gujarat',
          pincode: '380015',
          country: 'India',
        },
        taxDetails: {
          legalName: 'Gujarat Vet Care Distributors Pvt Ltd',
          gstRegistrationType: 'Regular',
          gstin: '24AABCG1234F1Z5',
        },
        bankingDetails: {
          bankName: 'HDFC Bank',
          accountNumber: '123456789012',
          ifscCode: 'HDFC0000123',
          branchName: 'Navrangpura',
        },
        isActive: true,
      },
    };
    const res = makeMockRes();
    let nextErr = null;

    await createLedger(req, res, (e) => { nextErr = e; });
    assert.equal(nextErr, null);
    assert.equal(res.statusCode, 201);
    assert.equal(store.customers.length, 1);

    const createdLedger = res.body.data.ledger;
    const customer = store.customers[0];

    assert.equal(String(customer.linkedLedgerId), String(createdLedger._id));
    assert.equal(String(customer.companyId), String(companyId));
    assert.equal(String(customer.branchId), String(branchId));
    assert.equal(customer.customerCode, 'CUST-0001');
    assert.equal(customer.customerName, 'Gujarat Vet Care Distributors');
    assert.equal(customer.legalName, 'Gujarat Vet Care Distributors Pvt Ltd');
    assert.equal(customer.gstin, '24AABCG1234F1Z5');
    assert.equal(customer.pan, 'AABCG1234F');
    assert.equal(customer.state, 'Gujarat');
    assert.equal(customer.stateCode, '24');
    assert.equal(customer.openingBalance, 15000);
    assert.equal(customer.creditLimit, 100000);
    assert.equal(customer.creditPeriod, 45);
    assert.equal(customer.bankName, 'HDFC Bank');
    assert.equal(customer.status, 'Active');
    assert.equal(store.vendors.length, 0);
  });

  it('Scenario 2: Creating a Vendor account from Accounts Master creates and links a Vendor Master record with unit code', async () => {
    const req = {
      params: { companyId },
      user: { _id: userId },
      body: {
        name: 'Gujarat Vet Pharma Ltd',
        accountType: 'Vendor',
        group: creditorsGroupId,
        branch: branchId,
        openingBalance: 42000,
        openingBalanceType: 'Cr',
        creditLimit: 250000,
        defaultCreditPeriod: 30,
        mailingDetails: {
          contactPerson: 'Suresh Shah',
          mobile: '9825098250',
          email: 'billing@gvpharma.example.com',
          city: 'Vadodara',
          state: 'Gujarat',
          pincode: '390007',
        },
        taxDetails: {
          gstRegistrationType: 'Regular',
          gstin: '24AABCV5678G1Z9',
          isTdsApplicable: true,
          tdsSection: '194C',
        },
        isActive: true,
      },
    };
    const res = makeMockRes();
    let nextErr = null;

    await createLedger(req, res, (e) => { nextErr = e; });
    assert.equal(nextErr, null);
    assert.equal(res.statusCode, 201);
    assert.equal(store.vendors.length, 1);
    assert.equal(store.customers.length, 0);

    const createdLedger = res.body.data.ledger;
    const vendor = store.vendors[0];

    assert.equal(String(vendor.linkedLedgerId), String(createdLedger._id));
    assert.equal(String(vendor.branchId), String(branchId));
    assert.match(vendor.vendorCode, /^PUN-PTY-001$/);
    assert.equal(vendor.vendorName, 'Gujarat Vet Pharma Ltd');
    assert.equal(vendor.gstin, '24AABCV5678G1Z9');
    assert.equal(vendor.pan, 'AABCV5678G');
    assert.equal(vendor.tdsApplicable, true);
    assert.equal(vendor.tdsSection, '194C');
    assert.equal(vendor.openingBalance, 42000);
    assert.equal(vendor.openingBalanceType, 'Cr');
    assert.equal(vendor.status, 'Active');
  });

  it('Scenarios 3 & 4: Editing Customer and Vendor accounts updates linked party records without duplicating', async () => {
    // Seed a Customer ledger and sync
    const custLedgerId = makeId();
    store.ledgers.push({
      _id: custLedgerId,
      company: companyId,
      name: 'Alpha Dairy Farm',
      code: 'CUST-001',
      accountType: 'Customer',
      group: debtorsGroupId,
      openingBalance: 5000,
      openingBalanceType: 'Dr',
      mailingDetails: { city: 'Anand', state: 'Gujarat' },
      taxDetails: { gstRegistrationType: 'Unregistered', gstin: '' },
      bankingDetails: {},
      isActive: true,
    });
    await syncLedgerToPartyMaster(store.ledgers[store.ledgers.length - 1], { userId });
    assert.equal(store.customers.length, 1);
    const originalCustomerCode = store.customers[0].customerCode;

    // Update via updateLedger controller
    const req = {
      params: { companyId, id: custLedgerId },
      user: { _id: userId },
      body: {
        name: 'Alpha Dairy Farm Pvt Ltd',
        openingBalance: 8500,
        creditLimit: 75000,
        mailingDetails: { mobile: '9900112233', city: 'Surat', state: 'Gujarat' },
        taxDetails: { gstRegistrationType: 'Regular', gstin: '24AABCA9999K1Z1' },
        isActive: false,
      },
    };
    const res = makeMockRes();
    let nextErr = null;
    await updateLedger(req, res, (e) => { nextErr = e; });
    assert.equal(nextErr, null);
    assert.equal(res.statusCode, 200);
    assert.equal(store.customers.length, 1);

    const updatedCustomer = store.customers[0];
    assert.equal(updatedCustomer.customerCode, originalCustomerCode);
    assert.equal(updatedCustomer.customerName, 'Alpha Dairy Farm Pvt Ltd');
    assert.equal(updatedCustomer.openingBalance, 8500);
    assert.equal(updatedCustomer.creditLimit, 75000);
    assert.equal(updatedCustomer.city, 'Surat');
    assert.equal(updatedCustomer.gstin, '24AABCA9999K1Z1');
    assert.equal(updatedCustomer.status, 'Inactive');

    // Reverse sync from Party Master back to Ledger
    updatedCustomer.status = 'Active';
    updatedCustomer.customerName = 'Alpha Dairy Enterprises';
    await syncPartyToLinkedLedger(companyId, updatedCustomer, 'Customer');
    const syncedLedger = store.ledgers.find((l) => String(l._id) === String(custLedgerId));
    assert.equal(syncedLedger.name, 'Alpha Dairy Enterprises');
    assert.equal(syncedLedger.isActive, true);

    // Vendor edit via updateLedger & reverse sync via syncPartyToLinkedLedger
    const vendLedgerId = makeId();
    store.ledgers.push({
      _id: vendLedgerId,
      company: companyId,
      name: 'Beta Vet Logistics',
      code: 'VEND-001',
      accountType: 'Vendor',
      group: creditorsGroupId,
      openingBalance: 12000,
      openingBalanceType: 'Cr',
      mailingDetails: { city: 'Vadodara', state: 'Gujarat' },
      taxDetails: { gstRegistrationType: 'Unregistered', gstin: '', isTdsApplicable: false },
      bankingDetails: {},
      isActive: true,
    });
    await syncLedgerToPartyMaster(store.ledgers[store.ledgers.length - 1], { userId });
    const vendIndex = store.vendors.findIndex((v) => sameVal(v.linkedLedgerId, vendLedgerId));
    assert.ok(vendIndex >= 0);
    const originalVendorCode = store.vendors[vendIndex].vendorCode;

    const vendUpdateRes = makeMockRes();
    let vendUpdateErr = null;
    await updateLedger(
      {
        params: { companyId, id: vendLedgerId },
        user: { _id: userId },
        body: {
          name: 'Beta Vet Logistics LLP',
          openingBalance: 18500,
          creditLimit: 90000,
          mailingDetails: { mobile: '9712345678', city: 'Ahmedabad', state: 'Gujarat' },
          taxDetails: { gstRegistrationType: 'Regular', gstin: '24AABCB2222L1Z4', isTdsApplicable: true, tdsSection: '194J' },
          isActive: false,
        },
      },
      vendUpdateRes,
      (e) => { vendUpdateErr = e; }
    );
    assert.equal(vendUpdateErr, null);
    assert.equal(vendUpdateRes.statusCode, 200);
    assert.equal(store.vendors.filter((v) => sameVal(v.linkedLedgerId, vendLedgerId)).length, 1);

    const updatedVendor = store.vendors[vendIndex];
    assert.equal(updatedVendor.vendorCode, originalVendorCode);
    assert.equal(updatedVendor.vendorName, 'Beta Vet Logistics LLP');
    assert.equal(updatedVendor.openingBalance, 18500);
    assert.equal(updatedVendor.tdsApplicable, true);
    assert.equal(updatedVendor.tdsSection, '194J');
    assert.equal(updatedVendor.status, 'Inactive');

    updatedVendor.status = 'Active';
    updatedVendor.vendorName = 'Beta Vet Pharma Supply LLP';
    await syncPartyToLinkedLedger(companyId, updatedVendor, 'Vendor');
    const syncedVendLedger = store.ledgers.find((l) => sameVal(l._id, vendLedgerId));
    assert.equal(syncedVendLedger.name, 'Beta Vet Pharma Supply LLP');
    assert.equal(syncedVendLedger.isActive, true);
  });

  it('Scenario 5: Links existing unlinked party without duplicating and rejects conflicting GSTINs', async () => {
    // Existing unlinked Customer with preserved territory/customerType/phone
    const existingCustId = makeId();
    store.customers.push({
      _id: existingCustId,
      companyId,
      customerCode: 'CUST-0001',
      customerName: 'Khushi Agro',
      customerType: 'Wholesale',
      territory: 'West Zone',
      mobile: '9876543210',
      city: 'Indore',
      state: 'Madhya Pradesh',
      linkedLedgerId: null,
      status: 'Active',
    });

    // Creating matching Customer ledger links CUST-0001 instead of creating CUST-0002
    const req = {
      params: { companyId },
      user: { _id: userId },
      body: {
        name: 'khushi agro',
        accountType: 'Customer',
        group: debtorsGroupId,
        openingBalance: 1200,
        openingBalanceType: 'Dr',
        taxDetails: { gstRegistrationType: 'Regular', gstin: '23AABCK1234F1Z2' },
        isActive: true,
      },
    };
    const res = makeMockRes();
    let nextErr = null;
    await createLedger(req, res, (e) => { nextErr = e; });

    assert.equal(nextErr, null);
    assert.equal(res.statusCode, 201);
    assert.equal(store.customers.length, 1);
    assert.equal(String(store.customers[0]._id), String(existingCustId));
    assert.equal(String(store.customers[0].linkedLedgerId), String(res.body.data.ledger._id));
    assert.equal(store.customers[0].mobile, '9876543210'); // Pre-existing mobile preserved
    assert.equal(store.customers[0].customerType, 'Wholesale'); // Party-specific field preserved
    assert.equal(store.customers[0].gstin, '23AABCK1234F1Z2');

    // Second ledger with same GSTIN must fail conflict validation BEFORE creating duplicate Ledger
    const beforeLedgerCount = store.ledgers.length;
    await assert.rejects(
      () =>
        validatePartyLedgerConflicts(companyId, {
          accountType: 'Customer',
          gstin: '23AABCK1234F1Z2',
        }),
      (err) => err.statusCode === 409 && err.code === 'DUPLICATE_GSTIN'
    );
    assert.equal(store.ledgers.length, beforeLedgerCount);
  });

  it('Scenario 6: Classification switches Customer <-> Vendor and Customer -> General Ledger safely', async () => {
    const ledgerId = makeId();
    store.ledgers.push({
      _id: ledgerId,
      company: companyId,
      name: 'Dual Role Agro Partner',
      code: 'ACC-050',
      accountType: 'Customer',
      group: debtorsGroupId,
      openingBalance: 2000,
      openingBalanceType: 'Dr',
      mailingDetails: { city: 'Rajkot', state: 'Gujarat' },
      taxDetails: { gstRegistrationType: 'Unregistered', gstin: '' },
      bankingDetails: {},
      isActive: true,
    });
    await syncLedgerToPartyMaster(store.ledgers[store.ledgers.length - 1], { userId });
    assert.equal(store.customers.length, 1);
    assert.equal(store.customers[0].status, 'Active');

    // Switch classification Customer -> Vendor
    const resSwitchVendor = makeMockRes();
    await updateLedger(
      {
        params: { companyId, id: ledgerId },
        user: { _id: userId },
        body: { accountType: 'Vendor', group: creditorsGroupId },
      },
      resSwitchVendor,
      (err) => { if (err) throw err; }
    );

    assert.equal(resSwitchVendor.statusCode, 200);
    assert.equal(store.customers.length, 1);
    assert.equal(store.customers[0].status, 'Inactive'); // Historical customer preserved & deactivated
    assert.equal(store.vendors.length, 1);
    assert.equal(store.vendors[0].status, 'Active');
    assert.equal(String(store.vendors[0].linkedLedgerId), String(ledgerId));

    // Switch back Vendor -> Customer re-activates existing linked Customer instead of duplicating
    const resSwitchCust = makeMockRes();
    await updateLedger(
      {
        params: { companyId, id: ledgerId },
        user: { _id: userId },
        body: { accountType: 'Customer', group: debtorsGroupId },
      },
      resSwitchCust,
      (err) => { if (err) throw err; }
    );

    assert.equal(store.customers.length, 1);
    assert.equal(store.customers[0].status, 'Active');
    assert.equal(store.vendors.length, 1);
    assert.equal(store.vendors[0].status, 'Inactive');

    // Switch to non-party General Ledger deactivates linked Customer & deletes unreferenced ledger unlinks safely
    await updateLedger(
      {
        params: { companyId, id: ledgerId },
        user: { _id: userId },
        body: { accountType: 'General Ledger', group: generalGroupId },
      },
      makeMockRes(),
      (err) => { if (err) throw err; }
    );
    assert.equal(store.customers[0].status, 'Inactive');

    // An account with an opening balance is kept until that balance is cleared
    let deleteError = null;
    await deleteLedger({ params: { companyId, id: ledgerId }, user: { _id: userId } }, makeMockRes(), (err) => { deleteError = err; });
    assert.equal(deleteError?.code, 'LEDGER_HAS_OPENING_BALANCE');
    store.ledgers.find((l) => String(l._id) === String(ledgerId)).openingBalance = 0;

    await deleteLedger({ params: { companyId, id: ledgerId }, user: { _id: userId } }, makeMockRes(), (err) => { if (err) throw err; });
    assert.equal(store.customers[0].linkedLedgerId, null);
    assert.equal(store.vendors[0].linkedLedgerId, null);
  });

  it('Scenario 7: Enforces strict company isolation and GST state normalization', async () => {
    const compALedger = {
      _id: makeId(),
      company: companyId,
      name: 'Shared Trade Name',
      accountType: 'Vendor',
      mailingDetails: { state: 'MH' },
      taxDetails: { gstRegistrationType: 'Regular', gstin: '27AABCS1111F1Z3' },
      isActive: true,
    };
    const compBLedger = {
      _id: makeId(),
      company: otherCompanyId,
      name: 'Shared Trade Name',
      accountType: 'Vendor',
      mailingDetails: { state: 'MH' },
      taxDetails: { gstRegistrationType: 'Regular', gstin: '27AABCS1111F1Z3' },
      isActive: true,
    };

    const builtA = buildPartyFieldsFromLedger(compALedger, 'Vendor');
    assert.equal(builtA.state, 'Maharashtra');
    assert.equal(builtA.stateCode, '27');

    await syncLedgerToPartyMaster(compALedger, { userId });
    await syncLedgerToPartyMaster(compBLedger, { userId });

    assert.equal(store.vendors.length, 2);
    assert.equal(String(store.vendors[0].companyId), String(companyId));
    assert.equal(String(store.vendors[1].companyId), String(otherCompanyId));
  });

  it('Scenario 8: Reconciles existing Customer/Vendor accounts idempotently without overwriting or duplicating', async () => {
    const preCustLedgerId = makeId();
    const unlinkedMatchLedgerId = makeId();
    const newCustLedgerId = makeId();
    const newVendLedgerId = makeId();

    store.ledgers.push(
      {
        _id: preCustLedgerId,
        company: companyId,
        name: 'Already Linked Customer',
        accountType: 'Customer',
        group: debtorsGroupId,
        taxDetails: { gstRegistrationType: 'Unregistered', gstin: '' },
        isActive: true,
      },
      {
        _id: unlinkedMatchLedgerId,
        company: companyId,
        name: 'Unlinked Matching Customer',
        accountType: 'Customer',
        group: debtorsGroupId,
        taxDetails: { gstRegistrationType: 'Regular', gstin: '24AABCU1234F1Z7' },
        isActive: true,
      },
      {
        _id: newCustLedgerId,
        company: companyId,
        name: 'Missing Customer Ledger',
        accountType: 'Customer',
        group: debtorsGroupId,
        branch: branchId,
        taxDetails: { gstRegistrationType: 'Unregistered', gstin: '' },
        isActive: true,
      },
      {
        _id: newVendLedgerId,
        company: companyId,
        name: 'Missing Vendor Ledger',
        accountType: 'Vendor',
        group: creditorsGroupId,
        branch: branchId,
        taxDetails: { gstRegistrationType: 'Unregistered', gstin: '' },
        isActive: true,
      }
    );

    // Pre-existing already-linked customer with custom phone/territory that must NOT be overwritten
    store.customers.push(
      {
        _id: makeId(),
        companyId,
        customerCode: 'CUST-0001',
        customerName: 'Already Linked Customer',
        territory: 'Custom Territory',
        mobile: '9111111111',
        linkedLedgerId: preCustLedgerId,
        status: 'Active',
      },
      {
        _id: makeId(),
        companyId,
        customerCode: 'CUST-0002',
        customerName: 'Unlinked Matching Customer',
        mobile: '9222222222',
        customerType: 'Distributor',
        linkedLedgerId: null,
        status: 'Active',
      },
      // Standalone Customer without a Ledger (should stay untouched)
      {
        _id: makeId(),
        companyId,
        customerCode: 'CUST-0003',
        customerName: 'khushi',
        linkedLedgerId: null,
        status: 'Active',
      }
    );

    const drySummary = await reconcileExistingPartyAccounts(companyId, { dryRun: true });
    assert.equal(drySummary.totalInspected, 4);
    assert.equal(drySummary.alreadyLinked, 1);
    assert.equal(drySummary.linkedExistingCustomers, 1);
    assert.equal(drySummary.createdCustomers, 1);
    assert.equal(drySummary.createdVendors, 1);
    assert.equal(store.customers.length, 3);
    assert.equal(store.vendors.length, 0);

    const applySummary = await reconcileExistingPartyAccounts(companyId, { dryRun: false });
    assert.equal(applySummary.alreadyLinked, 1);
    assert.equal(applySummary.linkedExistingCustomers, 1);
    assert.equal(applySummary.createdCustomers, 1);
    assert.equal(applySummary.createdVendors, 1);
    assert.equal(store.customers.length, 4); // 3 original + 1 Missing Customer Ledger
    assert.equal(store.vendors.length, 1);

    // Preserved custom fields on existing linked & unlinked customers
    const cust1 = store.customers.find((c) => c.customerCode === 'CUST-0001');
    assert.equal(cust1.territory, 'Custom Territory');
    assert.equal(cust1.mobile, '9111111111');

    const cust2 = store.customers.find((c) => c.customerCode === 'CUST-0002');
    assert.equal(String(cust2.linkedLedgerId), String(unlinkedMatchLedgerId));
    assert.equal(cust2.mobile, '9222222222');
    assert.equal(cust2.customerType, 'Distributor');
    assert.equal(cust2.gstin, '24AABCU1234F1Z7');

    const custNew = store.customers.find((c) => c.customerName === 'Missing Customer Ledger');
    assert.equal(custNew.customerCode, 'CUST-0004');
    assert.equal(String(custNew.linkedLedgerId), String(newCustLedgerId));

    // Re-running is strictly idempotent with 0 new records created
    const rerunSummary = await reconcileExistingPartyAccounts(companyId, { dryRun: false });
    assert.equal(rerunSummary.alreadyLinked, 4);
    assert.equal(rerunSummary.createdCustomers, 0);
    assert.equal(rerunSummary.createdVendors, 0);
    assert.equal(rerunSummary.linkedExistingCustomers, 0);
    assert.equal(rerunSummary.linkedExistingVendors, 0);
  });
});
