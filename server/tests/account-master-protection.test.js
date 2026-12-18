import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import Company from '../src/models/Company.js';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import AccountingGroup from '../src/models/AccountingGroup.js';
import Ledger from '../src/models/Ledger.js';
import Voucher from '../src/models/Voucher.js';
import VoucherType from '../src/models/VoucherType.js';
import ReceivableInvoice from '../src/models/ReceivableInvoice.js';
import MasterSequence from '../src/models/MasterSequence.js';
import { generateToken } from '../src/utils/token.js';
import { seedCompanyPredefinedGroups } from '../src/services/accountingGroupService.js';
import { seedCompanyPredefinedLedgers } from '../src/services/ledgerService.js';
import { seedCompanyPredefinedVoucherTypes } from '../src/services/voucherTypeService.js';

function getTestDbUri() {
  if (process.env.MONGODB_URI_TEST) return process.env.MONGODB_URI_TEST;
  if (env.mongodbUri) {
    return env.mongodbUri.replace(/\/[^/?]+(\?|$)/, '/fids_accounting_erp_test$1');
  }
  return 'mongodb://127.0.0.1:27017/fids_accounting_erp_test';
}

describe('Account / Ledger Master Protection, Uniformity & Dependency Checks', () => {
  let adminToken;
  let restrictedToken;
  let companyAdminUser;
  let restrictedUser;
  let companyAdminRole;
  let readOnlyRole;
  let companyAId;
  let companyBId;
  let debtorsGroupId;
  let salesGroupId;
  let bankGroupId;

  let customLedgerId;
  let referencedLedgerId;
  let cashLedgerId;
  let salesLedgerId;

  before(async () => {
    const uri = getTestDbUri();
    if (mongoose.connection.readyState !== 1) {
      await connectDB(uri);
    }

    companyAId = (
      await Company.create({
        name: `AccMaster_CoA_${Date.now()}`,
        state: 'Madhya Pradesh',
        financialYearFrom: new Date('2026-04-01'),
        booksBeginningFrom: new Date('2026-04-01'),
      })
    )._id;

    companyBId = (
      await Company.create({
        name: `AccMaster_CoB_${Date.now()}`,
        state: 'Maharashtra',
        financialYearFrom: new Date('2026-04-01'),
        booksBeginningFrom: new Date('2026-04-01'),
      })
    )._id;

    await Promise.all([
      seedCompanyPredefinedGroups(companyAId),
      seedCompanyPredefinedGroups(companyBId),
    ]);
    await Promise.all([
      seedCompanyPredefinedLedgers(companyAId),
      seedCompanyPredefinedLedgers(companyBId),
    ]);
    await Promise.all([
      seedCompanyPredefinedVoucherTypes(companyAId),
      seedCompanyPredefinedVoucherTypes(companyBId),
    ]);

    companyAdminRole = await Role.create({
      company: companyAId,
      name: `CoAdmin_Acc_${Date.now()}`,
      key: `coadmin_acc_${Date.now()}`,
      permissions: ['ledgers.read', 'ledgers.create', 'ledgers.update', 'ledgers.delete', 'accounting_groups.read'],
      status: 'active',
    });

    readOnlyRole = await Role.create({
      company: companyAId,
      name: `Viewer_Acc_${Date.now()}`,
      key: `viewer_acc_${Date.now()}`,
      permissions: ['ledgers.read'],
      status: 'active',
    });

    companyAdminUser = await User.create({
      name: 'Company Admin Account Manager',
      email: `coadmin_acc_${Date.now()}@fids.local`,
      passwordHash: 'hashed_dummy_pw_12345',
      roles: [companyAdminRole._id],
      assignedCompanies: [companyAId, companyBId],
      allBranchesAccess: true,
      status: 'active',
    });
    adminToken = generateToken(companyAdminUser);

    restrictedUser = await User.create({
      name: 'ReadOnly Account Viewer',
      email: `viewer_acc_${Date.now()}@fids.local`,
      passwordHash: 'hashed_dummy_pw_12345',
      roles: [readOnlyRole._id],
      assignedCompanies: [companyAId],
      allBranchesAccess: true,
      status: 'active',
    });
    restrictedToken = generateToken(restrictedUser);

    const groups = await AccountingGroup.find({ company: companyAId }).lean();
    debtorsGroupId = groups.find((g) => /sundry debtors/i.test(g.name))._id.toString();
    salesGroupId = groups.find((g) => /sales accounts/i.test(g.name))._id.toString();
    bankGroupId = groups.find((g) => /bank accounts/i.test(g.name))._id.toString();

    const cashLedger = await Ledger.findOne({ company: companyAId, name: 'Cash' }).lean();
    cashLedgerId = cashLedger._id.toString();
  });

  after(async () => {
    for (const cId of [companyAId, companyBId]) {
      if (!cId) continue;
      await ReceivableInvoice.deleteMany({ company: cId });
      await Voucher.deleteMany({ company: cId });
      await VoucherType.deleteMany({ company: cId });
      await Ledger.deleteMany({ company: cId });
      await AccountingGroup.deleteMany({ company: cId });
      await MasterSequence.deleteMany({ company: cId });
      await Company.deleteOne({ _id: cId });
    }
    if (companyAdminUser) await User.deleteOne({ _id: companyAdminUser._id });
    if (restrictedUser) await User.deleteOne({ _id: restrictedUser._id });
    if (companyAdminRole) await Role.deleteOne({ _id: companyAdminRole._id });
    if (readOnlyRole) await Role.deleteOne({ _id: readOnlyRole._id });
    await disconnectDB();
  });

  test('1. Authorized Company Admin lists all accounts uniformly & RBAC blocks unauthorized mutations', async () => {
    const listRes = await request(app)
      .get(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(listRes.status, 200);
    assert.ok(listRes.body.data.ledgers.length >= 2);

    const roCreate = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${restrictedToken}`)
      .send({ name: 'Unauthorized Ledger', group: debtorsGroupId });
    assert.equal(roCreate.status, 403);
  });

  test('2. Account Codes are strictly unique within a company but isolated across companies', async () => {
    const res1 = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Alpha Distributors',
        code: 'ACC-UNIQ-100',
        accountType: 'Customer',
        group: debtorsGroupId,
        openingBalance: 5000,
        openingBalanceType: 'Dr',
      });
    assert.equal(res1.status, 201);
    customLedgerId = res1.body.data.ledger._id;
    assert.equal(res1.body.data.ledger.code, 'ACC-UNIQ-100');

    // Duplicate code in SAME company rejected
    const dupCodeSameCo = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Beta Distributors',
        code: 'acc-uniq-100',
        accountType: 'Customer',
        group: debtorsGroupId,
      });
    assert.equal(dupCodeSameCo.status, 400);
    assert.equal(dupCodeSameCo.body.error.code, 'DUPLICATE_LEDGER_CODE');

    // Same code in DIFFERENT company is allowed
    const groupsB = await AccountingGroup.find({ company: companyBId }).lean();
    const debtorsB = groupsB.find((g) => /sundry debtors/i.test(g.name))._id.toString();
    const sameCodeCoB = await request(app)
      .post(`/api/companies/${companyBId}/ledgers`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Company B Alpha Account',
        code: 'ACC-UNIQ-100',
        accountType: 'Customer',
        group: debtorsB,
      });
    assert.equal(sameCodeCoB.status, 201);
  });

  test('3. Critical default accounts (Cash, P&L) stay protected internally on rename, group change, deactivation & deletion', async () => {
    const renameRes = await request(app)
      .patch(`/api/companies/${companyAId}/ledgers/${cashLedgerId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Petty Till Cash' });
    assert.equal(renameRes.status, 403);
    assert.equal(renameRes.body.error.code, 'CANNOT_RENAME_SYSTEM_LEDGER');

    const changeGroupRes = await request(app)
      .patch(`/api/companies/${companyAId}/ledgers/${cashLedgerId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ group: bankGroupId });
    assert.equal(changeGroupRes.status, 403);
    assert.equal(changeGroupRes.body.error.code, 'CANNOT_CHANGE_DEFAULT_GROUP');

    const deactivateRes = await request(app)
      .patch(`/api/companies/${companyAId}/ledgers/${cashLedgerId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isActive: false });
    assert.equal(deactivateRes.status, 400);
    assert.equal(deactivateRes.body.error.code, 'CANNOT_DEACTIVATE_DEFAULT_LEDGER');

    const deleteCashRes = await request(app)
      .delete(`/api/companies/${companyAId}/ledgers/${cashLedgerId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(deleteCashRes.status, 403);
    assert.equal(deleteCashRes.body.error.code, 'SYSTEM_LEDGER_PROTECTED');
  });

  test('4. Accounts referenced by Vouchers or Receivable Invoices cannot be deleted; unreferenced accounts can be deleted', async () => {
    const custRes = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Linked Transactional Customer',
        accountType: 'Customer',
        group: debtorsGroupId,
      });
    assert.equal(custRes.status, 201);
    referencedLedgerId = custRes.body.data.ledger._id;

    const saleRes = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Linked Sales Revenue',
        accountType: 'General Ledger',
        group: salesGroupId,
      });
    assert.equal(saleRes.status, 201);
    salesLedgerId = saleRes.body.data.ledger._id;

    // Create a Draft ReceivableInvoice referencing referencedLedgerId & salesLedgerId
    await ReceivableInvoice.create({
      company: companyAId,
      invoiceNumber: 'INV-DEP-001',
      invoiceDate: new Date('2026-06-01'),
      dueDate: new Date('2026-06-30'),
      customerLedger: referencedLedgerId,
      customerName: 'Linked Transactional Customer',
      salesLedger: salesLedgerId,
      items: [{ itemName: 'Service', description: 'Service', quantity: 1, rate: 1000, taxableAmount: 1000, totalAmount: 1000 }],
      totalAmount: 1000,
      status: 'draft',
    });

    const delRefCustomer = await request(app)
      .delete(`/api/companies/${companyAId}/ledgers/${referencedLedgerId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(delRefCustomer.status, 400);
    assert.equal(delRefCustomer.body.error.code, 'LEDGER_REFERENCED_IN_TRANSACTIONS');

    const delRefSales = await request(app)
      .delete(`/api/companies/${companyAId}/ledgers/${salesLedgerId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(delRefSales.status, 400);
    assert.equal(delRefSales.body.error.code, 'LEDGER_REFERENCED_IN_TRANSACTIONS');

    // Also test Voucher reference directly on a custom ledger
    const receiptVt = await VoucherType.findOne({ company: companyAId, category: 'Receipt' }).lean();
    await Voucher.create({
      company: companyAId,
      voucherType: receiptVt._id,
      voucherNumber: 'RCT-DEP-001',
      date: new Date('2026-06-02'),
      status: 'posted',
      entries: [
        { ledger: cashLedgerId, type: 'Dr', amount: 500 },
        { ledger: customLedgerId, type: 'Cr', amount: 500 },
      ],
      totalDebit: 500,
      totalCredit: 500,
    });

    const delVoucherRef = await request(app)
      .delete(`/api/companies/${companyAId}/ledgers/${customLedgerId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(delVoucherRef.status, 400);
    assert.equal(delVoucherRef.body.error.code, 'LEDGER_REFERENCED_IN_TRANSACTIONS');

    // Unused custom ledger deletes cleanly
    const unusedRes = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Unused Temporary Ledger',
        accountType: 'Customer',
        group: debtorsGroupId,
      });
    assert.equal(unusedRes.status, 201);
    const delUnusedRes = await request(app)
      .delete(`/api/companies/${companyAId}/ledgers/${unusedRes.body.data.ledger._id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(delUnusedRes.status, 200);
  });
});
