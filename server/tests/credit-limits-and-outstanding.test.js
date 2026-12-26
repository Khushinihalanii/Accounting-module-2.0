import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { connectDB, disconnectDB } from '../src/config/db.js';
import Company from '../src/models/Company.js';
import AccountingGroup from '../src/models/AccountingGroup.js';
import Ledger from '../src/models/Ledger.js';
import VoucherType from '../src/models/VoucherType.js';
import Voucher from '../src/models/Voucher.js';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import CreditLimitOverride from '../src/models/CreditLimitOverride.js';
import * as outstandingService from '../src/services/outstandingService.js';
import * as voucherService from '../src/services/voucherService.js';

describe('TallyPrime Credit Limits & Outstanding Management Integration Tests', () => {
  let companyA;
  let companyB;
  let adminUser;
  let salesVoucherTypeA;
  let receiptVoucherTypeA;
  let customerLedgerA;
  let salesIncomeLedgerA;
  let bankLedgerA;
  let debtorsGroupA;

  before(async () => {
    const TEST_DB_URI =
      process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/fids_accounting_erp_test';
    await connectDB(TEST_DB_URI);

    // Clean test collections
    await Promise.all([
      CreditLimitOverride.deleteMany({}),
      Voucher.deleteMany({}),
      Ledger.deleteMany({}),
      VoucherType.deleteMany({}),
      AccountingGroup.deleteMany({}),
      Company.deleteMany({ name: /^Test CreditCo/ }),
      User.deleteMany({ email: /^creditadmin/ }),
    ]);

    // Create Company A
    companyA = await Company.create({
      name: 'Test CreditCo A',
      legalName: 'Test CreditCo A Pvt Ltd',
      currency: 'INR',
      financialYearFrom: new Date('2026-04-01'),
      booksBeginningFrom: new Date('2026-04-01'),
    });

    // Create Company B for isolation tests
    companyB = await Company.create({
      name: 'Test CreditCo B',
      legalName: 'Test CreditCo B Pvt Ltd',
      currency: 'INR',
      financialYearFrom: new Date('2026-04-01'),
      booksBeginningFrom: new Date('2026-04-01'),
    });

    // Create Admin User
    adminUser = await User.create({
      name: 'Credit Admin',
      username: 'creditadmin_' + Date.now(),
      email: 'creditadmin_' + Date.now() + '@example.com',
      passwordHash: 'Password123!',
      isSuperAdmin: true,
    });

    // Seed Groups for Company A
    debtorsGroupA = await AccountingGroup.create({
      company: companyA._id,
      name: 'Sundry Debtors',
      code: 'SD-A',
      nature: 'Assets',
    });

    const salesGroupA = await AccountingGroup.create({
      company: companyA._id,
      name: 'Sales Accounts',
      code: 'SA-A',
      nature: 'Income',
    });

    const bankGroupA = await AccountingGroup.create({
      company: companyA._id,
      name: 'Bank Accounts',
      code: 'BA-A',
      nature: 'Assets',
    });

    // Seed Voucher Types for Company A
    salesVoucherTypeA = await VoucherType.create({
      company: companyA._id,
      name: 'Sales Invoice',
      category: 'Sales',
      numberingMethod: 'Automatic',
    });

    receiptVoucherTypeA = await VoucherType.create({
      company: companyA._id,
      name: 'Bank Receipt',
      category: 'Receipt',
      numberingMethod: 'Automatic',
    });

    // Seed Sales & Bank Ledgers
    salesIncomeLedgerA = await Ledger.create({
      company: companyA._id,
      name: 'Sales Domestic',
      group: salesGroupA._id,
      accountType: 'Other',
    });

    bankLedgerA = await Ledger.create({
      company: companyA._id,
      name: 'HDFC Bank A/c',
      group: bankGroupA._id,
      accountType: 'Bank',
      bankingDetails: { accountNumber: 'HDFC123456789' },
    });
  });

  after(async () => {
    await Promise.all([
      CreditLimitOverride.deleteMany({}),
      Voucher.deleteMany({}),
      Ledger.deleteMany({}),
      VoucherType.deleteMany({}),
      AccountingGroup.deleteMany({}),
      Company.deleteMany({ name: /^Test CreditCo/ }),
      User.deleteMany({ email: /^creditadmin/ }),
    ]);
    await disconnectDB();
  });

  it('1. Ledger Credit Configuration: Configure credit limit, credit period & enforcement mode', async () => {
    customerLedgerA = await Ledger.create({
      company: companyA._id,
      name: 'Acme Traders',
      code: 'CUST-ACME',
      group: debtorsGroupA._id,
      accountType: 'Customer',
      maintainBalancesBillByBill: true,
      defaultCreditPeriod: 30, // 30 days
      creditLimit: 100000, // ₹1,00,000 credit limit
      creditLimitAction: 'block', // Hard blocking mode
      allowCreditOverride: true,
      creditLimitEffectiveDate: new Date('2026-04-01'),
    });

    assert.equal(customerLedgerA.creditLimit, 100000);
    assert.equal(customerLedgerA.creditLimitAction, 'block');
    assert.equal(customerLedgerA.defaultCreditPeriod, 30);
    assert.equal(customerLedgerA.allowCreditOverride, true);
  });

  it('2. Credit Limit Monitoring (Blocking Mode): Reject Sales voucher exceeding credit limit without override', async () => {
    // Attempt to post Sales Voucher of ₹1,50,000 (exceeds ₹1,00,000 limit)
    await assert.rejects(
      async () => {
        await voucherService.createVoucher(
          companyA._id,
          {
            voucherType: salesVoucherTypeA._id,
            voucherNumber: 'INV/2026/001',
            date: new Date('2026-04-10'),
            referenceNumber: 'BILL-001',
            status: 'posted',
            entries: [
              { ledger: customerLedgerA._id, type: 'Dr', amount: 150000 },
              { ledger: salesIncomeLedgerA._id, type: 'Cr', amount: 150000 },
            ],
            narration: 'Exceeding sales invoice',
          },
          adminUser._id
        );
      },
      (err) => {
        assert.equal(err.code, 'CREDIT_LIMIT_EXCEEDED');
        assert.equal(err.creditLimitDetails.creditLimit, 100000);
        assert.equal(err.creditLimitDetails.projectedOutstanding, 150000);
        assert.equal(err.creditLimitDetails.exceededAmount, 50000);
        return true;
      }
    );
  });

  it('3. Credit Limit Authorized Override: Post Sales voucher when override and reason are provided', async () => {
    const voucher = await voucherService.createVoucher(
      companyA._id,
      {
        voucherType: salesVoucherTypeA._id,
        voucherNumber: 'INV/2026/001',
        date: new Date('2026-04-10'),
        referenceNumber: 'BILL-001',
        status: 'posted',
        overrideCreditLimit: true,
        canOverrideCreditLimit: true, // set by the controller for users with credit_limits.override
        overrideReason: 'Approved by CFO for festive order',
        entries: [
          { ledger: customerLedgerA._id, type: 'Dr', amount: 150000 },
          { ledger: salesIncomeLedgerA._id, type: 'Cr', amount: 150000 },
        ],
        narration: 'Overridden sales invoice',
      },
      adminUser._id
    );

    assert.ok(voucher._id);
    assert.equal(voucher.status, 'posted');

    // Verify audit record was created in CreditLimitOverride
    const overrideRecord = await CreditLimitOverride.findOne({
      company: companyA._id,
      ledger: customerLedgerA._id,
    });

    assert.ok(overrideRecord);
    assert.equal(overrideRecord.overrideReason, 'Approved by CFO for festive order');
    assert.equal(overrideRecord.creditLimit, 100000);
    assert.equal(overrideRecord.projectedOutstanding, 150000);
    assert.equal(overrideRecord.exceededAmount, 50000);
    assert.equal(overrideRecord.overriddenBy.toString(), adminUser._id.toString());
  });

  it('4. Never Block Unrelated Voucher Types: Receipt vouchers are never blocked even with exceeded limit', async () => {
    // Current outstanding is ₹1,50,000 (credit limit ₹1,00,000 is breached).
    // Customer makes a payment of ₹60,000 via Bank Receipt.
    const receiptVoucher = await voucherService.createVoucher(
      companyA._id,
      {
        voucherType: receiptVoucherTypeA._id,
        voucherNumber: 'RCP/2026/001',
        date: new Date('2026-04-20'),
        referenceNumber: 'BILL-001',
        status: 'posted',
        entries: [
          { ledger: bankLedgerA._id, type: 'Dr', amount: 60000 },
          { ledger: customerLedgerA._id, type: 'Cr', amount: 60000 },
        ],
        narration: 'Part payment towards BILL-001',
      },
      adminUser._id
    );

    assert.ok(receiptVoucher._id);
    assert.equal(receiptVoucher.status, 'posted');
  });

  it('5. Bill-wise Outstanding Calculation: Partial payment reduces outstanding balance correctly', async () => {
    const summary = await outstandingService.getPartyOutstanding(
      companyA._id,
      customerLedgerA._id,
      new Date('2026-04-25')
    );

    // Original Bill: ₹1,50,000
    // Settled: ₹60,000
    // Net Outstanding: ₹90,000 (Now back within ₹1,00,000 limit!)
    assert.equal(summary.totalBilled, 150000);
    assert.equal(summary.totalSettled, 60000);
    assert.equal(summary.netOutstanding, 90000);
    assert.equal(summary.openBills.length, 1);
    assert.equal(summary.openBills[0].billReference, 'BILL-001');
    assert.equal(summary.openBills[0].remainingAmount, 90000);
    assert.equal(summary.availableCredit, 10000); // 100,000 - 90,000
    assert.equal(summary.isExceeded, false);
  });

  it('6. Credit Limit Monitoring (Warning Mode): Returns warning when preference is warning', async () => {
    // Change customer credit limit action to 'warning'
    await Ledger.findByIdAndUpdate(customerLedgerA._id, { creditLimitAction: 'warning' });

    // Post an invoice for ₹30,000. Outstanding becomes 90,000 + 30,000 = 1,20,000 (exceeds 1,00,000 by 20,000)
    const voucher = await voucherService.createVoucher(
      companyA._id,
      {
        voucherType: salesVoucherTypeA._id,
        voucherNumber: 'INV/2026/002',
        date: new Date('2026-04-26'),
        referenceNumber: 'BILL-002',
        status: 'posted',
        entries: [
          { ledger: customerLedgerA._id, type: 'Dr', amount: 30000 },
          { ledger: salesIncomeLedgerA._id, type: 'Cr', amount: 30000 },
        ],
        narration: 'Sales invoice in warning mode',
      },
      adminUser._id
    );

    assert.ok(voucher._id);
    assert.ok(voucher.creditLimitWarnings);
    assert.equal(voucher.creditLimitWarnings.length, 1);
    assert.equal(voucher.creditLimitWarnings[0].creditLimit, 100000);
    assert.equal(voucher.creditLimitWarnings[0].projectedOutstanding, 120000);
    assert.equal(voucher.creditLimitWarnings[0].exceededAmount, 20000);
  });

  it('7. Unadjusted Advances: Extra payment creates unadjusted advance balance', async () => {
    // Current outstanding is 90,000 (BILL-001) + 30,000 (BILL-002) = 1,20,000
    // Customer pays ₹1,50,000. All bills settled and ₹30,000 becomes unadjusted advance!
    await voucherService.createVoucher(
      companyA._id,
      {
        voucherType: receiptVoucherTypeA._id,
        voucherNumber: 'RCP/2026/002',
        date: new Date('2026-04-28'),
        status: 'posted',
        entries: [
          { ledger: bankLedgerA._id, type: 'Dr', amount: 150000 },
          { ledger: customerLedgerA._id, type: 'Cr', amount: 150000 },
        ],
        narration: 'Lump-sum payment clearing all bills plus advance',
      },
      adminUser._id
    );

    const summary = await outstandingService.getPartyOutstanding(
      companyA._id,
      customerLedgerA._id,
      new Date('2026-04-29')
    );

    assert.equal(summary.openBills.length, 0); // Both bills fully settled
    assert.equal(summary.unadjustedAdvances.length, 1);
    assert.equal(summary.unadjustedAdvances[0].amount, 30000);
    assert.equal(summary.totalAdvances, 30000);
    assert.equal(summary.netOutstanding, 0);
  });

  it('8. Ageing Analysis & Boundaries: Correctly categorizes bills across ageing buckets', async () => {
    // Create new party with bills across various historical dates
    const ageingCustomer = await Ledger.create({
      company: companyA._id,
      name: 'Ageing Test Debtor',
      group: debtorsGroupA._id,
      accountType: 'Customer',
      maintainBalancesBillByBill: true,
      defaultCreditPeriod: 15, // 15 days credit period
    });

    const refDate = new Date('2026-09-01');

    // 1. Not Due (Billed on 2026-08-25 with 15 days credit, due on 2026-09-09, so Not Due on 2026-09-01)
    await voucherService.createVoucher(
      companyA._id,
      {
        voucherType: salesVoucherTypeA._id,
        voucherNumber: 'AGE-01',
        date: new Date('2026-08-25'),
        referenceNumber: 'BILL-NOTDUE',
        status: 'posted',
        entries: [
          { ledger: ageingCustomer._id, type: 'Dr', amount: 10000 },
          { ledger: salesIncomeLedgerA._id, type: 'Cr', amount: 10000 },
        ],
      },
      adminUser._id
    );

    // 2. 0-30 Days Overdue (dated 2026-08-02, due 2026-08-17 -> 15 days overdue on 2026-09-01)
    await voucherService.createVoucher(
      companyA._id,
      {
        voucherType: salesVoucherTypeA._id,
        voucherNumber: 'AGE-02',
        date: new Date('2026-08-02'),
        referenceNumber: 'BILL-15DAYS',
        status: 'posted',
        entries: [
          { ledger: ageingCustomer._id, type: 'Dr', amount: 20000 },
          { ledger: salesIncomeLedgerA._id, type: 'Cr', amount: 20000 },
        ],
      },
      adminUser._id
    );

    // 3. 31-60 Days Overdue (dated 2026-07-03, due 2026-07-18 -> 45 days overdue on 2026-09-01)
    await voucherService.createVoucher(
      companyA._id,
      {
        voucherType: salesVoucherTypeA._id,
        voucherNumber: 'AGE-03',
        date: new Date('2026-07-03'),
        referenceNumber: 'BILL-45DAYS',
        status: 'posted',
        entries: [
          { ledger: ageingCustomer._id, type: 'Dr', amount: 30000 },
          { ledger: salesIncomeLedgerA._id, type: 'Cr', amount: 30000 },
        ],
      },
      adminUser._id
    );

    // 4. Above 90 Days Overdue (dated 2026-04-19, due 2026-05-04 -> 120 days overdue on 2026-09-01)
    await voucherService.createVoucher(
      companyA._id,
      {
        voucherType: salesVoucherTypeA._id,
        voucherNumber: 'AGE-04',
        date: new Date('2026-04-19'),
        referenceNumber: 'BILL-120DAYS',
        status: 'posted',
        entries: [
          { ledger: ageingCustomer._id, type: 'Dr', amount: 40000 },
          { ledger: salesIncomeLedgerA._id, type: 'Cr', amount: 40000 },
        ],
      },
      adminUser._id
    );

    const ageingData = await outstandingService.getAgeingAnalysis(companyA._id, {
      partyLedgerId: ageingCustomer._id.toString(),
      asOfDate: refDate.toISOString().slice(0, 10),
    });

    const partyRow = ageingData.rows.find((r) => r.party._id.toString() === ageingCustomer._id.toString());
    assert.ok(partyRow);
    assert.equal(partyRow.notDue, 10000);
    assert.equal(partyRow.days0to30, 20000);
    assert.equal(partyRow.days31to60, 30000);
    assert.equal(partyRow.above90, 40000);
    assert.equal(partyRow.totalOutstanding, 100000);
  });

  it('9. Draft & Cancelled Exclusion: Drafts and cancelled vouchers do not affect outstanding balance', async () => {
    const summaryBefore = await outstandingService.getPartyOutstanding(
      companyA._id,
      customerLedgerA._id,
      new Date('2026-05-01')
    );

    // Create Draft voucher
    const draftVoucher = await voucherService.createVoucher(
      companyA._id,
      {
        voucherType: salesVoucherTypeA._id,
        date: new Date('2026-05-02'),
        status: 'draft',
        entries: [
          { ledger: customerLedgerA._id, type: 'Dr', amount: 77777 },
          { ledger: salesIncomeLedgerA._id, type: 'Cr', amount: 77777 },
        ],
      },
      adminUser._id
    );

    // Create Posted Voucher then cancel it
    const cancelTarget = await voucherService.createVoucher(
      companyA._id,
      {
        voucherType: salesVoucherTypeA._id,
        date: new Date('2026-05-02'),
        status: 'posted',
        overrideCreditLimit: true,
        overrideReason: 'Temporary testing',
        entries: [
          { ledger: customerLedgerA._id, type: 'Dr', amount: 88888 },
          { ledger: salesIncomeLedgerA._id, type: 'Cr', amount: 88888 },
        ],
      },
      adminUser._id
    );
    await voucherService.cancelVoucher(companyA._id, cancelTarget._id, 'Testing cancellation', adminUser._id);

    const summaryAfter = await outstandingService.getPartyOutstanding(
      companyA._id,
      customerLedgerA._id,
      new Date('2026-05-03')
    );

    assert.equal(summaryAfter.totalBilled, summaryBefore.totalBilled);
    assert.equal(summaryAfter.netOutstanding, summaryBefore.netOutstanding);
  });

  it('10. Multi-Company Isolation: Company B cannot access Company A outstanding or credit records', async () => {
    // Attempt to query Company A customer using Company B context
    await assert.rejects(
      async () => {
        await outstandingService.getPartyOutstanding(
          companyB._id,
          customerLedgerA._id,
          new Date()
        );
      },
      (err) => {
        assert.equal(err.code, 'PARTY_NOT_FOUND');
        return true;
      }
    );

    // Company B report should be completely empty
    const repB = await outstandingService.getOutstandingReport(companyB._id, {});
    assert.equal(repB.partySummaries.length, 0);
    assert.equal(repB.reportItems.length, 0);
    assert.equal(repB.summary.totalOutstanding, 0);
  });
});
