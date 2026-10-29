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
import Ledger from '../src/models/Ledger.js';
import AccountingGroup from '../src/models/AccountingGroup.js';
import VoucherType from '../src/models/VoucherType.js';
import Voucher from '../src/models/Voucher.js';
import Transaction from '../src/models/Transaction.js';
import { generateToken } from '../src/utils/token.js';
import { seedCompanyPredefinedVoucherTypes } from '../src/services/voucherTypeService.js';
import { seedCompanyPredefinedLedgers } from '../src/services/ledgerService.js';
import { seedCompanyPredefinedGroups } from '../src/services/accountingGroupService.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_accounting_erp_test';

describe('Ledger Closing Balances & Movement Calculation Tests', () => {
  let superAdminToken;
  let companyAId;
  let companyBId;
  let paymentVoucherTypeA;
  let receiptVoucherTypeA;
  let journalVoucherTypeA;

  let rentLedgerA;
  let bankLedgerA;
  let customerLedgerA;
  let supplierLedgerA;
  let cashLedgerA;

  let rentLedgerB;

  before(async () => {
    if (mongoose.connection.readyState !== 1) {
      await connectDB(TEST_DB_URI);
    }

    // 1. Super Admin authentication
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

    // 2. Company A (Target company)
    const compARes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Closing Balances Corp A',
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
        currencyCode: 'INR',
        currencySymbol: '₹',
      });
    companyAId = compARes.body.data.company._id;

    // 3. Company B (Isolation company)
    const compBRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Closing Balances Corp B',
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
        currencyCode: 'INR',
        currencySymbol: '₹',
      });
    companyBId = compBRes.body.data.company._id;

    // Initialize groups, ledgers, voucher types for Company A
    await seedCompanyPredefinedGroups(companyAId);
    await seedCompanyPredefinedLedgers(companyAId);
    await seedCompanyPredefinedVoucherTypes(companyAId);

    // Initialize Company B
    await seedCompanyPredefinedGroups(companyBId);
    await seedCompanyPredefinedLedgers(companyBId);
    await seedCompanyPredefinedVoucherTypes(companyBId);

    // Retrieve seeded voucher types in Company A
    paymentVoucherTypeA = await VoucherType.findOne({ company: companyAId, name: 'Payment' });
    receiptVoucherTypeA = await VoucherType.findOne({ company: companyAId, name: 'Receipt' });
    journalVoucherTypeA = await VoucherType.findOne({ company: companyAId, name: 'Journal' });

    // Retrieve Cash in Company A
    cashLedgerA = await Ledger.findOne({ company: companyAId, name: 'Cash' });

    // Groups in Company A
    const expGroupA = await AccountingGroup.findOne({ company: companyAId, name: 'Indirect Expenses' });
    const bankGroupA = await AccountingGroup.findOne({ company: companyAId, name: 'Bank Accounts' });
    const debtorsGroupA = await AccountingGroup.findOne({ company: companyAId, name: 'Sundry Debtors' });
    const creditorsGroupA = await AccountingGroup.findOne({ company: companyAId, name: 'Sundry Creditors' });

    // Create Office Rent (opening 0 Dr)
    const rentResA = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Office Rent',
        group: expGroupA._id,
        openingBalance: 0,
        openingBalanceType: 'Dr',
      });
    rentLedgerA = rentResA.body.data.ledger;

    // Create Test HDFC Bank (opening 0 Dr)
    const bankResA = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Test HDFC Bank',
        group: bankGroupA._id,
        openingBalance: 0,
        openingBalanceType: 'Dr',
      });
    bankLedgerA = bankResA.body.data.ledger;

    // Create Customer Ledger (opening 5000 Dr)
    const custResA = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Acme Client Corp',
        group: debtorsGroupA._id,
        openingBalance: 5000,
        openingBalanceType: 'Dr',
      });
    customerLedgerA = custResA.body.data.ledger;

    // Create Supplier Ledger (opening 3000 Cr)
    const suppResA = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Global Vendor Ltd',
        group: creditorsGroupA._id,
        openingBalance: 3000,
        openingBalanceType: 'Cr',
      });
    supplierLedgerA = suppResA.body.data.ledger;

    // Create Office Rent in Company B (opening 0)
    const expGroupB = await AccountingGroup.findOne({ company: companyBId, name: 'Indirect Expenses' });
    const rentResB = await request(app)
      .post(`/api/companies/${companyBId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Office Rent',
        group: expGroupB._id,
        openingBalance: 0,
        openingBalanceType: 'Dr',
      });
    rentLedgerB = rentResB.body.data.ledger;
  });

  after(async () => {
    try {
      await Voucher.deleteMany({ company: { $in: [companyAId, companyBId] } });
      await Transaction.deleteMany({ company: { $in: [companyAId, companyBId] } });
      await Ledger.deleteMany({ company: { $in: [companyAId, companyBId] } });
      await VoucherType.deleteMany({ company: { $in: [companyAId, companyBId] } });
      await AccountingGroup.deleteMany({ company: { $in: [companyAId, companyBId] } });
      await Company.deleteMany({ _id: { $in: [companyAId, companyBId] } });
      await disconnectDB();
    } catch {
      // Ignored
    }
  });

  test('1. Core Scenario: Office Rent opening ₹0 + posted Dr ₹100 -> closing ₹100 Dr; Test HDFC Bank opening ₹0 + posted Cr ₹100 -> closing ₹100 Cr', async () => {
    // Post Payment Voucher #1: Office Rent Dr ₹100, Test HDFC Bank Cr ₹100
    const vRes = await request(app)
      .post(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: paymentVoucherTypeA._id,
        date: '2026-05-01',
        referenceNumber: 'REF-001',
        narration: 'Payment for office rent via HDFC Bank',
        status: 'posted',
        entries: [
          { ledger: rentLedgerA._id, type: 'Dr', amount: 100 },
          { ledger: bankLedgerA._id, type: 'Cr', amount: 100 },
        ],
      });

    assert.equal(vRes.status, 201);
    assert.equal(vRes.body.success, true);
    assert.equal(vRes.body.data.voucher.status, 'posted');

    // Query listLedgers
    const listRes = await request(app)
      .get(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(listRes.status, 200);
    assert.equal(listRes.body.success, true);

    const ledgers = listRes.body.data.ledgers;

    // Check Office Rent
    const rent = ledgers.find((l) => l._id.toString() === rentLedgerA._id.toString());
    assert.ok(rent);
    assert.equal(rent.openingBalance, 0);
    assert.equal(rent.totalDebit, 100);
    assert.equal(rent.totalCredit, 0);
    assert.equal(rent.closingBalance, 100);
    assert.equal(rent.closingBalanceType, 'Dr');

    // Check Test HDFC Bank
    const bank = ledgers.find((l) => l._id.toString() === bankLedgerA._id.toString());
    assert.ok(bank);
    assert.equal(bank.openingBalance, 0);
    assert.equal(bank.totalDebit, 0);
    assert.equal(bank.totalCredit, 100);
    assert.equal(bank.closingBalance, 100);
    assert.equal(bank.closingBalanceType, 'Cr');

    // Check getLedger single endpoint for Office Rent
    const singleRentRes = await request(app)
      .get(`/api/companies/${companyAId}/ledgers/${rentLedgerA._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(singleRentRes.status, 200);
    assert.equal(singleRentRes.body.data.ledger.closingBalance, 100);
    assert.equal(singleRentRes.body.data.ledger.closingBalanceType, 'Dr');
    assert.equal(singleRentRes.body.data.ledger.totalDebit, 100);

    // Check getLedger single endpoint for Test HDFC Bank
    const singleBankRes = await request(app)
      .get(`/api/companies/${companyAId}/ledgers/${bankLedgerA._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(singleBankRes.status, 200);
    assert.equal(singleBankRes.body.data.ledger.closingBalance, 100);
    assert.equal(singleBankRes.body.data.ledger.closingBalanceType, 'Cr');
    assert.equal(singleBankRes.body.data.ledger.totalCredit, 100);

    // Verify Chart of Accounts reflects identical closing balances for Office Rent and Bank Accounts
    const coaRes = await request(app)
      .get(`/api/companies/${companyAId}/ledgers/chart-of-accounts`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(coaRes.status, 200);
    assert.equal(coaRes.body.success, true);

    const findLedgerInHierarchy = (nodes, ledgerId) => {
      for (const node of nodes) {
        if (node.ledgers) {
          const found = node.ledgers.find((l) => l._id.toString() === ledgerId.toString());
          if (found) return { ledger: found, group: node };
        }
        if (node.subgroups && node.subgroups.length > 0) {
          const found = findLedgerInHierarchy(node.subgroups, ledgerId);
          if (found) return found;
        }
      }
      return null;
    };

    // 1. Office Rent in Chart of Accounts must match Ledger Master: 100 Dr
    const coaRent = findLedgerInHierarchy(coaRes.body.data.roots, rentLedgerA._id);
    assert.ok(coaRent, 'Office Rent must exist in Chart of Accounts tree');
    assert.equal(coaRent.ledger.openingBalance, 0);
    assert.equal(coaRent.ledger.closingBalance, 100);
    assert.equal(coaRent.ledger.closingBalanceType, 'Dr');
    assert.equal(coaRent.ledger.closingBalance, rent.closingBalance);
    assert.equal(coaRent.ledger.closingBalanceType, rent.closingBalanceType);

    // 2. Parent group (Indirect Expenses) must aggregate ₹100 Dr from Office Rent
    const indirectExpGroup = coaRent.group;
    assert.equal(indirectExpGroup.name, 'Indirect Expenses');
    assert.equal(indirectExpGroup.totalClosingDr, 100);
    assert.equal(indirectExpGroup.closingBalance, 100);
    assert.equal(indirectExpGroup.closingBalanceType, 'Dr');

    // 3. Test HDFC Bank in Chart of Accounts must match Ledger Master: 100 Cr
    const coaBank = findLedgerInHierarchy(coaRes.body.data.roots, bankLedgerA._id);
    assert.ok(coaBank, 'Bank ledger must exist in Chart of Accounts tree');
    assert.equal(coaBank.ledger.closingBalance, 100);
    assert.equal(coaBank.ledger.closingBalanceType, 'Cr');
    assert.equal(coaBank.ledger.closingBalance, bank.closingBalance);
    assert.equal(coaBank.ledger.closingBalanceType, bank.closingBalanceType);

    // 4. Bank Accounts group must aggregate ₹100 Cr from Test HDFC Bank
    const bankGroup = coaBank.group;
    assert.equal(bankGroup.name, 'Bank Accounts');
    assert.equal(bankGroup.totalClosingCr, 100);
    assert.equal(bankGroup.closingBalance, 100);
    assert.equal(bankGroup.closingBalanceType, 'Cr');

    // 5. Current Assets root group must aggregate nested Bank Accounts closing Cr
    const currentAssetsGroup = coaRes.body.data.roots.find((r) => r.name === 'Current Assets');
    assert.ok(currentAssetsGroup);
    assert.ok(currentAssetsGroup.totalClosingCr >= 100);
  });

  test('2. Opening balances with Dr and Cr types: Customer (Dr) and Supplier (Cr) movements', async () => {
    // Customer opening: ₹5000 Dr
    // Customer pays ₹2000 into Cash: Receipt voucher (Cash Dr ₹2000, Customer Cr ₹2000)
    const recRes = await request(app)
      .post(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: receiptVoucherTypeA._id,
        date: '2026-05-02',
        status: 'posted',
        entries: [
          { ledger: cashLedgerA._id, type: 'Dr', amount: 2000 },
          { ledger: customerLedgerA._id, type: 'Cr', amount: 2000 },
        ],
      });
    assert.equal(recRes.status, 201);

    // Supplier opening: ₹3000 Cr
    // We pay Supplier ₹1000 from Cash: Payment voucher (Supplier Dr ₹1000, Cash Cr ₹1000)
    const payRes = await request(app)
      .post(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: paymentVoucherTypeA._id,
        date: '2026-05-03',
        status: 'posted',
        entries: [
          { ledger: supplierLedgerA._id, type: 'Dr', amount: 1000 },
          { ledger: cashLedgerA._id, type: 'Cr', amount: 1000 },
        ],
      });
    assert.equal(payRes.status, 201);

    const listRes = await request(app)
      .get(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    const ledgers = listRes.body.data.ledgers;

    // Customer: Opening 5000 Dr + Dr 0 - Cr 2000 = Closing 3000 Dr
    const cust = ledgers.find((l) => l._id.toString() === customerLedgerA._id.toString());
    assert.equal(cust.openingBalance, 5000);
    assert.equal(cust.openingBalanceType, 'Dr');
    assert.equal(cust.totalDebit, 0);
    assert.equal(cust.totalCredit, 2000);
    assert.equal(cust.closingBalance, 3000);
    assert.equal(cust.closingBalanceType, 'Dr');

    // Supplier: Opening 3000 Cr (-3000) + Dr 1000 - Cr 0 = -2000 => Closing 2000 Cr
    const supp = ledgers.find((l) => l._id.toString() === supplierLedgerA._id.toString());
    assert.equal(supp.openingBalance, 3000);
    assert.equal(supp.openingBalanceType, 'Cr');
    assert.equal(supp.totalDebit, 1000);
    assert.equal(supp.totalCredit, 0);
    assert.equal(supp.closingBalance, 2000);
    assert.equal(supp.closingBalanceType, 'Cr');

    // Cash: Opening 0 Dr + Dr 2000 - Cr 1000 = Closing 1000 Dr
    const cash = ledgers.find((l) => l._id.toString() === cashLedgerA._id.toString());
    assert.equal(cash.totalDebit, 2000);
    assert.equal(cash.totalCredit, 1000);
    assert.equal(cash.closingBalance, 1000);
    assert.equal(cash.closingBalanceType, 'Dr');
  });

  test('3. Draft vouchers are strictly excluded from closing balances', async () => {
    // Create a draft voucher with Dr ₹9000 to Office Rent
    const draftRes = await request(app)
      .post(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: paymentVoucherTypeA._id,
        date: '2026-05-04',
        status: 'draft',
        entries: [
          { ledger: rentLedgerA._id, type: 'Dr', amount: 9000 },
          { ledger: cashLedgerA._id, type: 'Cr', amount: 9000 },
        ],
      });

    assert.equal(draftRes.status, 201);
    assert.equal(draftRes.body.data.voucher.status, 'draft');

    // Fetch ledgers and verify Office Rent closing balance is still 100 Dr (draft ignored)
    const listRes = await request(app)
      .get(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    const rent = listRes.body.data.ledgers.find((l) => l._id.toString() === rentLedgerA._id.toString());
    assert.equal(rent.totalDebit, 100);
    assert.equal(rent.closingBalance, 100);
    assert.equal(rent.closingBalanceType, 'Dr');
  });

  test('4. Cancelled vouchers are excluded and closing balances revert immediately', async () => {
    // Post a Journal voucher for Rent: Office Rent Dr ₹300, Cash Cr ₹300
    const jRes = await request(app)
      .post(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: journalVoucherTypeA._id,
        date: '2026-05-05',
        status: 'posted',
        entries: [
          { ledger: rentLedgerA._id, type: 'Dr', amount: 300 },
          { ledger: cashLedgerA._id, type: 'Cr', amount: 300 },
        ],
      });
    assert.equal(jRes.status, 201);
    const voucherId = jRes.body.data.voucher._id;

    // Verify Rent closing is now 400 Dr (100 + 300)
    let rentSingle = await request(app)
      .get(`/api/companies/${companyAId}/ledgers/${rentLedgerA._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(rentSingle.body.data.ledger.closingBalance, 400);

    // Cancel the voucher with audit reason
    const cancelRes = await request(app)
      .post(`/api/companies/${companyAId}/vouchers/${voucherId}/cancel`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ reason: 'Entry created in error, reversing' });
    assert.equal(cancelRes.status, 200);
    assert.equal(cancelRes.body.data.voucher.status, 'cancelled');

    // Fetch ledger again: closing balance must immediately revert to 100 Dr!
    rentSingle = await request(app)
      .get(`/api/companies/${companyAId}/ledgers/${rentLedgerA._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(rentSingle.body.data.ledger.totalDebit, 100);
    assert.equal(rentSingle.body.data.ledger.closingBalance, 100);
    assert.equal(rentSingle.body.data.ledger.closingBalanceType, 'Dr');
  });

  test('5. Multi-Company Isolation: Company B does not receive Company A voucher movements', async () => {
    // Fetch Company B's Office Rent ledger
    const listResB = await request(app)
      .get(`/api/companies/${companyBId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    const rentB = listResB.body.data.ledgers.find((l) => l._id.toString() === rentLedgerB._id.toString());
    assert.ok(rentB);
    assert.equal(rentB.totalDebit, 0, 'Company B must have 0 totalDebit');
    assert.equal(rentB.totalCredit, 0, 'Company B must have 0 totalCredit');
    assert.equal(rentB.closingBalance, 0, 'Company B must have 0 closingBalance');
  });

  test('6. Date boundaries: filtering by toDate excludes later voucher postings', async () => {
    // All vouchers above were posted on or before 2026-05-05.
    // Query with toDate = 2026-04-30 (before any voucher was posted)
    const listResPrior = await request(app)
      .get(`/api/companies/${companyAId}/ledgers?toDate=2026-04-30`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    const rentPrior = listResPrior.body.data.ledgers.find((l) => l._id.toString() === rentLedgerA._id.toString());
    assert.equal(rentPrior.totalDebit, 0);
    assert.equal(rentPrior.closingBalance, 0);

    // Query with fromDate = 2026-05-01 and toDate = 2026-05-31 (includes all posted vouchers)
    const listResInPeriod = await request(app)
      .get(`/api/companies/${companyAId}/ledgers?fromDate=2026-05-01&toDate=2026-05-31`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    const rentInPeriod = listResInPeriod.body.data.ledgers.find((l) => l._id.toString() === rentLedgerA._id.toString());
    assert.equal(rentInPeriod.totalDebit, 100);
    assert.equal(rentInPeriod.closingBalance, 100);
  });
});

