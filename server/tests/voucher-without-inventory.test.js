import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import Company from '../src/models/Company.js';
import Branch from '../src/models/Branch.js';
import User from '../src/models/User.js';
import Ledger from '../src/models/Ledger.js';
import AccountingGroup from '../src/models/AccountingGroup.js';
import VoucherType from '../src/models/VoucherType.js';
import Voucher from '../src/models/Voucher.js';
import Transaction from '../src/models/Transaction.js';
import StockItem from '../src/models/StockItem.js';
import StockMovement from '../src/models/StockMovement.js';
import ItemCategory from '../src/models/ItemCategory.js';
import UnitOfMeasurement from '../src/models/UnitOfMeasurement.js';
import Warehouse from '../src/models/Warehouse.js';
import { generateToken } from '../src/utils/token.js';
import { seedCompanyPredefinedGroups } from '../src/services/accountingGroupService.js';
import { seedCompanyPredefinedLedgers, seedCompanyGstLedgers } from '../src/services/ledgerService.js';
import { seedCompanyPredefinedVoucherTypes } from '../src/services/voucherTypeService.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_accounting_erp_test';

describe('Payment & Sales Vouchers Without Inventory (Inventory On Hold)', () => {
  let superAdminToken;
  let companyId;
  let branchId;
  let paymentVoucherType;
  let salesVoucherType;
  let bankLedger;
  let cashLedger;
  let rentLedger;
  let customerLedger;
  let salesLedger;
  let outputCgstLedger;
  let outputSgstLedger;

  before(async () => {
    if (mongoose.connection.readyState !== 1) {
      await connectDB(TEST_DB_URI);
    }

    let superAdmin = await User.findOne({ email: 'admin@fids.local' }).populate('roles');
    if (!superAdmin) {
      await request(app)
        .post('/api/auth/setup-admin')
        .send({
          name: 'Super Administrator',
          email: 'admin@fids.local',
          password: 'AdminPassword123!',
          setupKey: env.superAdminSetupKey,
        });
      superAdmin = await User.findOne({ email: 'admin@fids.local' }).populate('roles');
    }
    superAdminToken = generateToken(superAdmin);

    const compRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: `No Inventory Vouchers Corp ${Date.now()}`,
        state: 'Madhya Pradesh',
        country: 'India',
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
        currencyCode: 'INR',
        currencySymbol: '₹',
      });
    assert.equal(compRes.status, 201);
    companyId = compRes.body.data.company._id;

    const branchRes = await request(app)
      .post(`/api/companies/${companyId}/branches`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Head Office Branch',
        code: 'HO-01',
        city: 'Indore',
        state: 'Madhya Pradesh',
        stateCode: '23',
        status: 'active',
        isPrimary: true,
      });
    assert.equal(branchRes.status, 201);
    branchId = branchRes.body.data.branch._id;

    await seedCompanyPredefinedGroups(companyId);
    await seedCompanyPredefinedLedgers(companyId);
    await seedCompanyGstLedgers(companyId);
    await seedCompanyPredefinedVoucherTypes(companyId);

    paymentVoucherType = await VoucherType.findOne({ company: companyId, category: 'Payment' });
    salesVoucherType = await VoucherType.findOne({ company: companyId, category: 'Sales' });
    assert.ok(paymentVoucherType);
    assert.ok(salesVoucherType);

    cashLedger = await Ledger.findOne({ company: companyId, name: 'Cash' });
    outputCgstLedger = await Ledger.findOne({ company: companyId, name: 'Output CGST' });
    outputSgstLedger = await Ledger.findOne({ company: companyId, name: 'Output SGST' });

    const bankGroup = await AccountingGroup.findOne({ company: companyId, name: 'Bank Accounts' });
    const capitalGroup = await AccountingGroup.findOne({ company: companyId, name: 'Capital Account' });
    const expGroup = await AccountingGroup.findOne({ company: companyId, name: 'Indirect Expenses' });
    const debtorsGroup = await AccountingGroup.findOne({ company: companyId, name: 'Sundry Debtors' });
    const salesGroup = await AccountingGroup.findOne({ company: companyId, name: 'Sales Accounts' });

    await request(app)
      .post(`/api/companies/${companyId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ name: 'Owner Capital A/c', group: capitalGroup._id, openingBalance: 50000, openingBalanceType: 'Cr' });

    const bankRes = await request(app)
      .post(`/api/companies/${companyId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ name: 'HDFC Bank A/c', group: bankGroup._id, openingBalance: 50000, openingBalanceType: 'Dr' });
    bankLedger = bankRes.body.data.ledger;

    const rentRes = await request(app)
      .post(`/api/companies/${companyId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ name: 'Office Rent A/c', group: expGroup._id, openingBalance: 0, openingBalanceType: 'Dr' });
    rentLedger = rentRes.body.data.ledger;

    const custRes = await request(app)
      .post(`/api/companies/${companyId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Acme Enterprise Customer',
        group: debtorsGroup._id,
        accountType: 'Customer',
        openingBalance: 0,
        openingBalanceType: 'Dr',
      });
    customerLedger = custRes.body.data.ledger;

    const salesRes = await request(app)
      .post(`/api/companies/${companyId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ name: 'Consulting Revenue A/c', group: salesGroup._id, openingBalance: 0, openingBalanceType: 'Cr' });
    salesLedger = salesRes.body.data.ledger;
  });

  after(async () => {
    if (companyId) {
      await StockMovement.deleteMany({ company: companyId });
      await StockItem.deleteMany({ company: companyId });
      await ItemCategory.deleteMany({ company: companyId });
      await UnitOfMeasurement.deleteMany({ company: companyId });
      await Warehouse.deleteMany({ company: companyId });
      await Voucher.deleteMany({ company: companyId });
      await Transaction.deleteMany({ company: companyId });
      await Ledger.deleteMany({ company: companyId });
      await VoucherType.deleteMany({ company: companyId });
      await AccountingGroup.deleteMany({ company: companyId });
      await Branch.deleteMany({ company: companyId });
      await Company.deleteOne({ _id: companyId });
    }
    await disconnectDB();
  });

  test('1. GET /inventory/masters does not re-seed demo Shoes/Sneakers stock items', async () => {
    const res = await request(app)
      .get(`/api/companies/${companyId}/inventory/masters`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(res.status, 200);
    const items = res.body.data?.items || res.body.items || [];
    assert.equal(items.length, 0, 'Demo stock items must not be auto-seeded');

    const dbCount = await StockItem.countDocuments({ company: companyId });
    assert.equal(dbCount, 0);
  });

  test('2. Payment voucher saves as draft and posts without any inventory details, with correct Dr/Cr & ledger impact', async () => {
    // Save as draft first
    const draftRes = await request(app)
      .post(`/api/companies/${companyId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: paymentVoucherType._id,
        branch: branchId,
        date: '2026-05-10',
        referenceNumber: 'PAY-REF-001',
        narration: 'Office rent payment draft',
        status: 'draft',
        entries: [
          { ledger: rentLedger._id, type: 'Dr', amount: 15000 },
          { ledger: bankLedger._id, type: 'Cr', amount: 15000 },
        ],
      });

    assert.equal(draftRes.status, 201);
    const draftVoucher = draftRes.body.data.voucher;
    assert.equal(draftVoucher.status, 'draft');
    assert.equal(draftVoucher.isIntegrated, false);
    assert.equal(draftVoucher.inventoryItems.length, 0);
    assert.equal(draftVoucher.totalDebit, 15000);
    assert.equal(draftVoucher.totalCredit, 15000);

    // Post the draft Payment voucher
    const postRes = await request(app)
      .post(`/api/companies/${companyId}/vouchers/${draftVoucher._id}/post`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({});

    assert.equal(postRes.status, 200);
    const postedVoucher = postRes.body.data.voucher;
    assert.equal(postedVoucher.status, 'posted');
    assert.equal(postedVoucher.totalDebit, 15000);
    assert.equal(postedVoucher.totalCredit, 15000);
    assert.equal(postedVoucher.difference, 0);
    assert.equal(postedVoucher.isIntegrated, false);
    assert.equal(postedVoucher.inventoryItems.length, 0);

    // Verify ledger closing balances after posting
    const ledgersRes = await request(app)
      .get(`/api/companies/${companyId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(ledgersRes.status, 200);
    const ledgerList = ledgersRes.body.data.ledgers;

    const rentAfter = ledgerList.find((l) => l._id === rentLedger._id.toString());
    assert.equal(rentAfter.totalDebit, 15000);
    assert.equal(rentAfter.totalCredit, 0);
    assert.equal(rentAfter.closingBalance, 15000);
    assert.equal(rentAfter.closingBalanceType, 'Dr');

    const bankAfter = ledgerList.find((l) => l._id === bankLedger._id.toString());
    assert.equal(bankAfter.openingBalance, 50000);
    assert.equal(bankAfter.totalCredit, 15000);
    assert.equal(bankAfter.closingBalance, 35000);
    assert.equal(bankAfter.closingBalanceType, 'Dr');

    // Ensure no stock movements were created
    const movCount = await StockMovement.countDocuments({ company: companyId });
    assert.equal(movCount, 0);
  });

  test('3. Payment voucher accounting validations remain enforced (reject unbalanced & invalid Dr/Cr ledgers)', async () => {
    const unbalancedRes = await request(app)
      .post(`/api/companies/${companyId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: paymentVoucherType._id,
        branch: branchId,
        date: '2026-05-11',
        status: 'posted',
        entries: [
          { ledger: rentLedger._id, type: 'Dr', amount: 5000 },
          { ledger: bankLedger._id, type: 'Cr', amount: 4000 },
        ],
      });
    assert.equal(unbalancedRes.status, 400);
    assert.equal(unbalancedRes.body.error.code, 'UNBALANCED_VOUCHER');

    const invalidDrRes = await request(app)
      .post(`/api/companies/${companyId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: paymentVoucherType._id,
        branch: branchId,
        date: '2026-05-11',
        status: 'posted',
        entries: [
          { ledger: cashLedger._id, type: 'Dr', amount: 5000 },
          { ledger: bankLedger._id, type: 'Cr', amount: 5000 },
        ],
      });
    assert.equal(invalidDrRes.status, 400);
    assert.equal(invalidDrRes.body.error.code, 'INVALID_LEDGER_FOR_VOUCHER_TYPE');
  });

  test('4. Sales voucher saves and posts without inventory details (no stock items, qty, rate, warehouse) with GST & ledger impact', async () => {
    const salesRes = await request(app)
      .post(`/api/companies/${companyId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: salesVoucherType._id,
        branch: branchId,
        date: '2026-05-15',
        referenceNumber: 'INV-2026-001',
        narration: 'Consulting services invoice without inventory',
        status: 'posted',
        inventoryItems: [],
        entries: [
          { ledger: customerLedger._id, type: 'Dr', amount: 11800, narration: 'Invoice to Acme' },
          { ledger: salesLedger._id, type: 'Cr', amount: 10000, narration: 'Consulting revenue' },
          { ledger: outputCgstLedger._id, type: 'Cr', amount: 900, narration: 'Output CGST 9%' },
          { ledger: outputSgstLedger._id, type: 'Cr', amount: 900, narration: 'Output SGST 9%' },
        ],
      });

    assert.equal(salesRes.status, 201, `Sales voucher failed: ${JSON.stringify(salesRes.body)}`);
    const salesVoucher = salesRes.body.data.voucher;
    assert.equal(salesVoucher.status, 'posted');
    assert.equal(salesVoucher.totalDebit, 11800);
    assert.equal(salesVoucher.totalCredit, 11800);
    assert.equal(salesVoucher.difference, 0);
    assert.equal(salesVoucher.isIntegrated, false);
    assert.equal(salesVoucher.inventoryItems.length, 0);
    assert.equal(salesVoucher.inventoryGrandTotal, 0);

    // Verify ledger impact after posting Sales voucher
    const ledgersRes = await request(app)
      .get(`/api/companies/${companyId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(ledgersRes.status, 200);
    const ledgerList = ledgersRes.body.data.ledgers;

    const customerAfter = ledgerList.find((l) => l._id === customerLedger._id.toString());
    assert.equal(customerAfter.totalDebit, 11800);
    assert.equal(customerAfter.closingBalance, 11800);
    assert.equal(customerAfter.closingBalanceType, 'Dr');

    const salesAfter = ledgerList.find((l) => l._id === salesLedger._id.toString());
    assert.equal(salesAfter.totalCredit, 10000);
    assert.equal(salesAfter.closingBalance, 10000);
    assert.equal(salesAfter.closingBalanceType, 'Cr');

    const cgstAfter = ledgerList.find((l) => l._id === outputCgstLedger._id.toString());
    assert.equal(cgstAfter.totalCredit, 900);
    assert.equal(cgstAfter.closingBalance, 900);
    assert.equal(cgstAfter.closingBalanceType, 'Cr');

    const sgstAfter = ledgerList.find((l) => l._id === outputSgstLedger._id.toString());
    assert.equal(sgstAfter.totalCredit, 900);
    assert.equal(sgstAfter.closingBalance, 900);
    assert.equal(sgstAfter.closingBalanceType, 'Cr');

    // Verify Transaction audit record exists
    const tx = await Transaction.findOne({ company: companyId, referenceNumber: salesVoucher.voucherNumber });
    assert.ok(tx);
    assert.equal(tx.type, 'sales');
    assert.equal(tx.status, 'posted');
  });

  test('5. Sales voucher accounting validation still rejects unbalanced entries', async () => {
    const res = await request(app)
      .post(`/api/companies/${companyId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: salesVoucherType._id,
        branch: branchId,
        date: '2026-05-16',
        status: 'posted',
        entries: [
          { ledger: customerLedger._id, type: 'Dr', amount: 5000 },
          { ledger: salesLedger._id, type: 'Cr', amount: 4500 },
        ],
      });

    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'UNBALANCED_VOUCHER');
  });

  test('6. Financial Reports (Trial Balance & Profit/Loss) reflect posted Payment and Sales vouchers accurately', async () => {
    const tbRes = await request(app)
      .get(`/api/companies/${companyId}/reports/trial-balance`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(tbRes.status, 200);
    const tbData = tbRes.body.data;
    assert.equal(tbData.summary.totalDebit, tbData.summary.totalCredit);
    assert.equal(tbData.summary.difference, 0);

    // Bank (35000 Dr) + Rent (15000 Dr) + Customer (11800 Dr) = 61800 Dr; Sales (10000 Cr) + CGST (900 Cr) + SGST (900 Cr) = 11800 Cr (diff 50000 from opening bank balance without capital)
    const rentRow = tbData.flatLedgers.find((l) => l._id.toString() === rentLedger._id.toString());
    const customerRow = tbData.flatLedgers.find((l) => l._id.toString() === customerLedger._id.toString());
    const salesRow = tbData.flatLedgers.find((l) => l._id.toString() === salesLedger._id.toString());
    assert.equal(rentRow.debitBalance, 15000);
    assert.equal(customerRow.debitBalance, 11800);
    assert.equal(salesRow.creditBalance, 10000);

    const plRes = await request(app)
      .get(`/api/companies/${companyId}/reports/profit-loss`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(plRes.status, 200);
    const plData = plRes.body.data;
    assert.equal(plData.summary.totalIncome, 10000);
    assert.equal(plData.summary.totalExpenses, 15000);
    assert.equal(plData.summary.netProfit, 0);
    assert.equal(plData.summary.netLoss, 5000);
  });
});
