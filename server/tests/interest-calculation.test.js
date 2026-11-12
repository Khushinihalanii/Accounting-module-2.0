import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import User from '../src/models/User.js';
import Company from '../src/models/Company.js';
import AccountingGroup from '../src/models/AccountingGroup.js';
import Ledger from '../src/models/Ledger.js';
import VoucherType from '../src/models/VoucherType.js';
import Voucher from '../src/models/Voucher.js';
import InterestRule from '../src/models/InterestRule.js';
import InterestPosting from '../src/models/InterestPosting.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { generateToken } from '../src/utils/token.js';
import { env } from '../src/config/env.js';
import { ensureDefaultRoles } from '../src/services/bootstrapService.js';
import { seedCompanyPredefinedVoucherTypes } from '../src/services/voucherTypeService.js';
import { seedCompanyPredefinedLedgers } from '../src/services/ledgerService.js';
import { seedCompanyPredefinedGroups } from '../src/services/accountingGroupService.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_accounting_erp_test';

describe('TallyPrime Interest Calculation Feature Integration Tests', () => {
  let superAdminToken;
  let testCompanyA;
  let testCompanyB;
  let salesVoucherTypeA;
  let receiptVoucherTypeA;
  let purchaseVoucherTypeA;
  let paymentVoucherTypeA;
  let debitNoteVoucherTypeA;
  let creditNoteVoucherTypeA;
  let customerLedgerA;
  let vendorLedgerA;
  let salesIncomeLedgerA;
  let purchaseExpenseLedgerA;
  let bankLedgerA;
  let interestReceivedLedgerA;
  let interestPaidLedgerA;

  before(async () => {
    if (mongoose.connection.readyState !== 1) {
      await connectDB(TEST_DB_URI);
    }
    await ensureDefaultRoles();

    let superAdminUser = await User.findOne({ email: 'admin@fids.local' }).populate('roles');
    if (!superAdminUser) {
      await request(app)
        .post('/api/auth/setup-admin')
        .send({
          name: 'Super Administrator',
          email: 'admin@fids.local',
          password: 'AdminPassword123!',
          setupKey: env.superAdminSetupKey,
        });
      superAdminUser = await User.findOne({ email: 'admin@fids.local' }).populate('roles');
    }
    superAdminToken = generateToken(superAdminUser);

    const ts = Date.now();

    // Create Test Company A
    testCompanyA = await Company.create({
      name: `Interest Test Corp A ${ts}`,
      financialYearFrom: new Date('2026-04-01'),
      booksBeginningFrom: new Date('2026-04-01'),
      currencyCode: 'INR',
      currencySymbol: '₹',
      status: 'active',
    });

    await seedCompanyPredefinedGroups(testCompanyA._id);
    await seedCompanyPredefinedLedgers(testCompanyA._id);
    await seedCompanyPredefinedVoucherTypes(testCompanyA._id);

    // Create Test Company B for isolation verification
    testCompanyB = await Company.create({
      name: `Interest Test Corp B ${ts}`,
      financialYearFrom: new Date('2026-04-01'),
      booksBeginningFrom: new Date('2026-04-01'),
      currencyCode: 'INR',
      currencySymbol: '₹',
      status: 'active',
    });

    await seedCompanyPredefinedGroups(testCompanyB._id);
    await seedCompanyPredefinedLedgers(testCompanyB._id);

    // Fetch Groups
    const debtorsGroupA = await AccountingGroup.findOne({ company: testCompanyA._id, name: 'Sundry Debtors' });
    const creditorsGroupA = await AccountingGroup.findOne({ company: testCompanyA._id, name: 'Sundry Creditors' });
    const salesGroupA = await AccountingGroup.findOne({ company: testCompanyA._id, name: 'Sales Accounts' });
    const purchaseGroupA = await AccountingGroup.findOne({ company: testCompanyA._id, name: 'Purchase Accounts' });
    const bankGroupA = await AccountingGroup.findOne({ company: testCompanyA._id, name: 'Bank Accounts' });
    const indirectIncomeGroupA = await AccountingGroup.findOne({ company: testCompanyA._id, name: 'Indirect Incomes' });
    const indirectExpenseGroupA = await AccountingGroup.findOne({ company: testCompanyA._id, name: 'Indirect Expenses' });

    // Fetch Voucher Types
    salesVoucherTypeA = await VoucherType.findOne({ company: testCompanyA._id, category: 'Sales' });
    receiptVoucherTypeA = await VoucherType.findOne({ company: testCompanyA._id, category: 'Receipt' });
    purchaseVoucherTypeA = await VoucherType.findOne({ company: testCompanyA._id, category: 'Purchase' });
    paymentVoucherTypeA = await VoucherType.findOne({ company: testCompanyA._id, category: 'Payment' });
    debitNoteVoucherTypeA = await VoucherType.findOne({ company: testCompanyA._id, category: 'Debit Note' });
    creditNoteVoucherTypeA = await VoucherType.findOne({ company: testCompanyA._id, category: 'Credit Note' });

    // Create Customer Ledger (Debtor with 30-day credit period)
    customerLedgerA = await Ledger.create({
      company: testCompanyA._id,
      name: `Acme Retailers Pvt Ltd ${ts}`,
      group: debtorsGroupA._id,
      accountType: 'Customer',
      defaultCreditPeriod: 30,
      maintainBalancesBillByBill: true,
    });

    // Create Vendor Ledger (Creditor with 15-day credit period)
    vendorLedgerA = await Ledger.create({
      company: testCompanyA._id,
      name: `Apex Raw Materials Ltd ${ts}`,
      group: creditorsGroupA._id,
      accountType: 'Vendor',
      defaultCreditPeriod: 15,
      maintainBalancesBillByBill: true,
    });

    // Create Sales & Purchase Ledgers
    salesIncomeLedgerA = await Ledger.create({
      company: testCompanyA._id,
      name: `Domestic Product Sales ${ts}`,
      group: salesGroupA._id,
      accountType: 'General Ledger',
    });

    purchaseExpenseLedgerA = await Ledger.create({
      company: testCompanyA._id,
      name: `Factory Inventory Purchases ${ts}`,
      group: purchaseGroupA._id,
      accountType: 'General Ledger',
    });

    // Create Bank Ledger
    bankLedgerA = await Ledger.create({
      company: testCompanyA._id,
      name: `Corporate Bank A/c ${ts}`,
      group: bankGroupA._id,
      accountType: 'Bank',
      openingBalance: 5000000,
      openingBalanceType: 'Dr',
    });

    // Create Interest Received & Interest Paid Ledgers
    interestReceivedLedgerA = await Ledger.create({
      company: testCompanyA._id,
      name: `Interest Received Income ${ts}`,
      group: indirectIncomeGroupA._id,
      accountType: 'General Ledger',
    });

    interestPaidLedgerA = await Ledger.create({
      company: testCompanyA._id,
      name: `Interest Paid Expense ${ts}`,
      group: indirectExpenseGroupA._id,
      accountType: 'General Ledger',
    });
  });

  after(async () => {
    if (testCompanyA) {
      await Company.deleteOne({ _id: testCompanyA._id });
      await AccountingGroup.deleteMany({ company: testCompanyA._id });
      await Ledger.deleteMany({ company: testCompanyA._id });
      await VoucherType.deleteMany({ company: testCompanyA._id });
      await Voucher.deleteMany({ company: testCompanyA._id });
      await InterestRule.deleteMany({ company: testCompanyA._id });
      await InterestPosting.deleteMany({ company: testCompanyA._id });
    }
    if (testCompanyB) {
      await Company.deleteOne({ _id: testCompanyB._id });
      await AccountingGroup.deleteMany({ company: testCompanyB._id });
      await Ledger.deleteMany({ company: testCompanyB._id });
    }
    await disconnectDB();
  });

  test('1. Configure Interest Rules for Receivables & Payables (Yearly, Monthly, Daily rates)', async () => {
    // 1a. Create Receivable Interest Rule (18% p.a., 5 days grace period, deduct_grace_period)
    const resA = await request(app)
      .post(`/api/companies/${testCompanyA._id}/interest/rules`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Debtors Standard 18% p.a.',
        interestType: 'receivable',
        ledger: customerLedgerA._id,
        rate: 18,
        ratePeriod: 'yearly',
        calculationMethod: 'simple',
        gracePeriod: 5,
        gracePeriodTreatment: 'deduct_grace_period',
        defaultCreditPeriod: 30,
        effectiveFrom: '2026-04-01',
        interestLedger: interestReceivedLedgerA._id,
        status: 'active',
        description: 'Standard 18% annual penalty for overdue customer receivables',
      });

    assert.equal(resA.status, 201, `Failed to create receivable interest rule: ${JSON.stringify(resA.body)}`);
    assert.equal(resA.body.success, true);
    assert.equal(resA.body.data.rule.rate, 18);
    assert.equal(resA.body.data.rule.ratePeriod, 'yearly');
    assert.equal(resA.body.data.rule.gracePeriod, 5);

    // 1b. Create Payable Interest Rule (2% per month, 0 grace period, charge_from_due_date)
    const resB = await request(app)
      .post(`/api/companies/${testCompanyA._id}/interest/rules`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Vendor Monthly Overdue 2%',
        interestType: 'payable',
        ledger: vendorLedgerA._id,
        rate: 2,
        ratePeriod: 'monthly',
        calculationMethod: 'simple',
        gracePeriod: 0,
        gracePeriodTreatment: 'charge_from_due_date',
        defaultCreditPeriod: 15,
        effectiveFrom: '2026-04-01',
        interestLedger: interestPaidLedgerA._id,
        status: 'active',
      });

    assert.equal(resB.status, 201);
    assert.equal(resB.body.data.rule.ratePeriod, 'monthly');

    // 1c. List Rules
    const listRes = await request(app)
      .get(`/api/companies/${testCompanyA._id}/interest/rules`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(listRes.status, 200);
    assert.equal(listRes.body.data.rules.length >= 2, true);
    assert.equal(listRes.body.data.summary.receivableRules >= 1, true);
    assert.equal(listRes.body.data.summary.payableRules >= 1, true);
  });

  test('2. Bill-wise Overdue Interest Calculation on Posted Invoices', async () => {
    // Post a Sales Invoice on 2026-05-01 for ₹1,00,000 against customerLedgerA
    // Due Date = 2026-05-01 + 30 days = 2026-05-31
    // Grace period = 5 days (Overdue threshold = 2026-06-05)
    const salesRes = await request(app)
      .post(`/api/companies/${testCompanyA._id}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherTypeId: salesVoucherTypeA._id,
        voucherNumber: 'INV-2026-001',
        date: '2026-05-01',
        referenceNumber: 'BILL-1001',
        referenceDate: '2026-05-01',
        narration: 'Sales of manufactured products',
        status: 'posted',
        entries: [
          { ledger: customerLedgerA._id, type: 'Dr', amount: 100000, narration: 'Party debit' },
          { ledger: salesIncomeLedgerA._id, type: 'Cr', amount: 100000, narration: 'Sales income' },
        ],
      });

    assert.equal(salesRes.status, 201, `Failed to post sales voucher: ${JSON.stringify(salesRes.body)}`);

    // Case 2a: Calculation as on 2026-06-03 (Within Grace Period: Due 2026-05-31, 3 days overdue, grace=5)
    // Overdue days = 0, Interest = 0
    const calcWithinGrace = await request(app)
      .get(`/api/companies/${testCompanyA._id}/interest/calculate`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .query({
        asOfDate: '2026-06-03',
        interestType: 'receivable',
        partyLedgerId: customerLedgerA._id.toString(),
      });

    assert.equal(calcWithinGrace.status, 200);
    const itemGrace = calcWithinGrace.body.data.reportItems.find((i) => i.billReference === 'BILL-1001');
    assert.ok(itemGrace, 'Bill item should be found');
    assert.equal(itemGrace.status, 'In Grace Period');
    assert.equal(itemGrace.interestAmount, 0);

    // Case 2b: Calculation as on 2026-06-25 (Past Grace Period)
    // Days past due = 25 days (from 2026-05-31 to 2026-06-25)
    // With deduct_grace_period (5 days): Effective overdue days = 25 - 5 = 20 days.
    // Interest = 100,000 * (18 / 100) / 365 * 20 = 986.30
    const calcOverdue = await request(app)
      .get(`/api/companies/${testCompanyA._id}/interest/calculate`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .query({
        asOfDate: '2026-06-25',
        interestType: 'receivable',
        partyLedgerId: customerLedgerA._id.toString(),
      });

    assert.equal(calcOverdue.status, 200);
    const itemOverdue = calcOverdue.body.data.reportItems.find((i) => i.billReference === 'BILL-1001');
    assert.ok(itemOverdue);
    assert.equal(itemOverdue.status, 'Overdue');
    assert.equal(itemOverdue.effectiveOverdueDays, 20);
    assert.equal(itemOverdue.outstandingPrincipal, 100000);
    // 100000 * (0.18 / 365) * 20 = 986.30
    assert.equal(itemOverdue.interestAmount, 986.3);
  });

  test('3. Partial Payment & Settled Bills reduce principal and interest correctly', async () => {
    // Post a partial receipt of ₹40,000 against customerLedgerA for BILL-1001 on 2026-06-10
    const receiptRes = await request(app)
      .post(`/api/companies/${testCompanyA._id}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherTypeId: receiptVoucherTypeA._id,
        voucherNumber: 'REC-2026-001',
        date: '2026-06-10',
        referenceNumber: 'BILL-1001',
        narration: 'Partial settlement for BILL-1001',
        status: 'posted',
        entries: [
          { ledger: bankLedgerA._id, type: 'Dr', amount: 40000 },
          { ledger: customerLedgerA._id, type: 'Cr', amount: 40000 },
        ],
      });

    assert.equal(receiptRes.status, 201);

    // Calculate as on 2026-06-25:
    // Remaining Principal = 100,000 - 40,000 = ₹60,000
    // Overdue days = 20 days
    // Interest = 60,000 * (18 / 100) / 365 * 20 = 591.78
    const calcPartial = await request(app)
      .get(`/api/companies/${testCompanyA._id}/interest/calculate`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .query({
        asOfDate: '2026-06-25',
        interestType: 'receivable',
        partyLedgerId: customerLedgerA._id.toString(),
      });

    assert.equal(calcPartial.status, 200);
    const item = calcPartial.body.data.reportItems.find((i) => i.billReference === 'BILL-1001');
    assert.equal(item.outstandingPrincipal, 60000);
    assert.equal(item.settledAmount, 40000);
    assert.equal(item.interestAmount, 591.78);
  });

  test('4. Exclude Draft and Cancelled Vouchers from Interest Calculation', async () => {
    // Post a Draft sales voucher of ₹50,000
    const draftRes = await request(app)
      .post(`/api/companies/${testCompanyA._id}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherTypeId: salesVoucherTypeA._id,
        voucherNumber: 'DRAFT-INV-001',
        date: '2026-04-01',
        referenceNumber: 'DRAFT-BILL',
        status: 'draft',
        entries: [
          { ledger: customerLedgerA._id, type: 'Dr', amount: 50000 },
          { ledger: salesIncomeLedgerA._id, type: 'Cr', amount: 50000 },
        ],
      });

    assert.equal(draftRes.status, 201);

    // Calculate interest - DRAFT-BILL must NOT be present in calculations
    const res = await request(app)
      .get(`/api/companies/${testCompanyA._id}/interest/calculate`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .query({
        asOfDate: '2026-06-25',
        partyLedgerId: customerLedgerA._id.toString(),
      });

    const draftItem = res.body.data.reportItems.find((i) => i.billReference === 'DRAFT-BILL');
    assert.equal(draftItem, undefined, 'Draft voucher must be excluded from calculation');
  });

  test('5. Multi-Company Isolation: Company B cannot see or calculate Company A interest', async () => {
    // Attempt calculation under Company B
    const compBRes = await request(app)
      .get(`/api/companies/${testCompanyB._id}/interest/calculate`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .query({ asOfDate: '2026-06-25' });

    assert.equal(compBRes.status, 200);
    assert.equal(compBRes.body.data.reportItems.length, 0, 'Company B should have 0 items');
    assert.equal(compBRes.body.data.summary.totalInterest, 0);

    // Attempt rule access for Company A under Company B route -> 404
    const crossRes = await request(app)
      .get(`/api/companies/${testCompanyB._id}/interest/rules`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(crossRes.status, 200);
    assert.equal(crossRes.body.data.rules.length, 0);
  });

  test('6. Accounting Integration: Review and Post Balanced Debit Note for Interest', async () => {
    // Retrieve current calculation for customerLedgerA as of 2026-06-25
    const calcRes = await request(app)
      .get(`/api/companies/${testCompanyA._id}/interest/calculate`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .query({
        asOfDate: '2026-06-25',
        partyLedgerId: customerLedgerA._id.toString(),
      });

    const billItem = calcRes.body.data.reportItems.find((i) => i.billReference === 'BILL-1001');
    assert.ok(billItem);
    assert.equal(billItem.interestAmount > 0, true);

    // Post Interest Voucher
    const postRes = await request(app)
      .post(`/api/companies/${testCompanyA._id}/interest/post-voucher`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherTypeId: debitNoteVoucherTypeA._id,
        interestLedgerId: interestReceivedLedgerA._id,
        voucherDate: '2026-06-25',
        narration: 'Q1 Overdue interest charged for Acme Retailers',
        items: [
          {
            partyId: customerLedgerA._id,
            billReference: billItem.billReference,
            billDate: billItem.billDate,
            dueDate: billItem.dueDate,
            voucherId: billItem.voucherId,
            outstandingPrincipal: billItem.outstandingPrincipal,
            rate: billItem.rate,
            ratePeriod: billItem.ratePeriod,
            effectiveOverdueDays: billItem.effectiveOverdueDays,
            interestAmount: billItem.interestAmount,
            interestType: 'receivable',
            rule: billItem.rule,
          },
        ],
      });

    assert.equal(postRes.status, 201, `Failed to post voucher: ${JSON.stringify(postRes.body)}`);
    assert.equal(postRes.body.success, true);
    assert.equal(postRes.body.data.vouchers.length, 1);
    assert.equal(postRes.body.data.postingsCount, 1);

    const createdVoucher = postRes.body.data.vouchers[0];
    assert.equal(createdVoucher.status, 'posted');
    // Verify double-entry balancing: Dr Customer, Cr Interest Income
    assert.equal(createdVoucher.totalDebit, createdVoucher.totalCredit);
    assert.equal(createdVoucher.totalDebit, billItem.interestAmount);

    const customerEntry = createdVoucher.entries.find((e) => (e.ledger?._id || e.ledger).toString() === customerLedgerA._id.toString());
    const interestEntry = createdVoucher.entries.find((e) => (e.ledger?._id || e.ledger).toString() === interestReceivedLedgerA._id.toString());

    assert.equal(customerEntry.type, 'Dr');
    assert.equal(interestEntry.type, 'Cr');
  });

  test('7. Duplicate Prevention: Verify already-posted bills are not double-charged for the same period', async () => {
    // Re-run calculation as of 2026-06-25
    const reCalc = await request(app)
      .get(`/api/companies/${testCompanyA._id}/interest/calculate`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .query({
        asOfDate: '2026-06-25',
        partyLedgerId: customerLedgerA._id.toString(),
      });

    const item = reCalc.body.data.reportItems.find((i) => i.billReference === 'BILL-1001');
    assert.ok(item);
    assert.equal(item.status, 'Already Posted', 'Bill interest already posted up to 2026-06-25');
    assert.equal(item.interestAmount, 0, 'Interest must be zero to prevent duplicate charging');
  });

  test('8. Audit History: Traceability between interest postings and created vouchers', async () => {
    const historyRes = await request(app)
      .get(`/api/companies/${testCompanyA._id}/interest/history`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .query({ partyLedgerId: customerLedgerA._id.toString() });

    assert.equal(historyRes.status, 200);
    assert.equal(historyRes.body.data.postings.length >= 1, true);

    const record = historyRes.body.data.postings[0];
    assert.equal(record.billReference, 'BILL-1001');
    assert.ok(record.voucher);
    assert.ok(record.voucher.voucherNumber);
    assert.equal(record.interestAmount, 591.78);
  });
});
