import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import Company from '../src/models/Company.js';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import AccountingGroup from '../src/models/AccountingGroup.js';
import Ledger from '../src/models/Ledger.js';
import VoucherType from '../src/models/VoucherType.js';
import Voucher from '../src/models/Voucher.js';
import BankReconciliation from '../src/models/BankReconciliation.js';
import BankStatement from '../src/models/BankStatement.js';
import BankStatementEntry from '../src/models/BankStatementEntry.js';
import { generateToken } from '../src/utils/token.js';
import * as bankingService from '../src/services/bankingService.js';

const TEST_DB_URI = process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/fids_accounting_erp_test';

describe('TallyPrime Banking & Bank Reconciliation Module Tests', () => {
  let authTokenA;
  let authTokenB;
  let companyA;
  let companyB;
  let bankLedgerA;
  let cashLedgerA;
  let partyLedgerA;
  let paymentVchTypeA;
  let receiptVchTypeA;
  let contraVchTypeA;

  before(async () => {
    if (mongoose.connection.readyState !== 1) {
      await connectDB(TEST_DB_URI);
    }

    // Clean test data
    await Promise.all([
      Company.deleteMany({ name: /^Banking Test Co/ }),
      User.deleteMany({ email: /^banking_admin/ }),
    ]);

    // Create Company A
    companyA = await Company.create({
      name: 'Banking Test Co A',
      legalName: 'Banking Test Co A Ltd',
      currency: 'INR',
      financialYearFrom: new Date('2026-04-01'),
      booksBeginningFrom: new Date('2026-04-01'),
    });

    // Create Company B for isolation tests
    companyB = await Company.create({
      name: 'Banking Test Co B',
      currency: 'INR',
      financialYearFrom: new Date('2026-04-01'),
      booksBeginningFrom: new Date('2026-04-01'),
    });

    // Clean collections for these companies
    await Promise.all([
      BankReconciliation.deleteMany({ company: { $in: [companyA._id, companyB._id] } }),
      BankStatement.deleteMany({ company: { $in: [companyA._id, companyB._id] } }),
      BankStatementEntry.deleteMany({ company: { $in: [companyA._id, companyB._id] } }),
      Voucher.deleteMany({ company: { $in: [companyA._id, companyB._id] } }),
      Ledger.deleteMany({ company: { $in: [companyA._id, companyB._id] } }),
      AccountingGroup.deleteMany({ company: { $in: [companyA._id, companyB._id] } }),
      VoucherType.deleteMany({ company: { $in: [companyA._id, companyB._id] } }),
    ]);

    // Create Super Admin Role if not exists
    let superAdminRole = await Role.findOne({ key: 'super_admin' });
    if (!superAdminRole) {
      superAdminRole = await Role.create({
        name: 'Super Administrator',
        key: 'super_admin',
        description: 'Full system access',
        permissions: ['*'],
        isSystem: true,
      });
    }

    // Create Admin User for Company A
    const adminA = await User.create({
      name: 'Banking Admin A',
      username: 'banking_admin_a_' + Date.now(),
      email: 'banking_admin_a_' + Date.now() + '@example.com',
      passwordHash: 'Password123!',
      roles: [superAdminRole._id],
      assignedCompanies: [companyA._id],
    });
    authTokenA = generateToken(adminA);

    // Create Accountant Role for Company B
    const accountantRole = await Role.create({
      name: 'Company B Accountant',
      key: 'accountant_b_' + Date.now(),
      description: 'Accountant access',
      permissions: ['banking.read', 'vouchers.read', 'reports.read', 'ledgers.read'],
      isSystem: false,
    });

    // Create Standard User for Company B (Not super admin)
    const userB = await User.create({
      name: 'Banking User B',
      username: 'banking_user_b_' + Date.now(),
      email: 'banking_user_b_' + Date.now() + '@example.com',
      passwordHash: 'Password123!',
      roles: [accountantRole._id],
      assignedCompanies: [companyB._id],
    });
    authTokenB = generateToken(userB);

    // Groups for Company A
    const bankGroupA = await AccountingGroup.create({
      name: 'Bank Accounts',
      code: 'BANK-GRP',
      nature: 'Assets',
      company: companyA._id,
    });

    const cashGroupA = await AccountingGroup.create({
      name: 'Cash-in-Hand',
      code: 'CASH-GRP',
      nature: 'Assets',
      company: companyA._id,
    });

    const creditorsGroupA = await AccountingGroup.create({
      name: 'Sundry Creditors',
      code: 'CRED-GRP',
      nature: 'Liabilities',
      company: companyA._id,
    });

    // Bank Ledger A (HDFC Bank)
    bankLedgerA = await Ledger.create({
      name: 'HDFC Current A/c',
      code: 'HDFC-001',
      group: bankGroupA._id,
      company: companyA._id,
      accountType: 'Bank',
      openingBalance: 100000, // ₹1,00,000 Dr
      openingBalanceType: 'Dr',
      bankingDetails: {
        accountHolderName: 'Banking Test Co A Ltd',
        accountNumber: '50200012345678',
        ifscCode: 'HDFC0001234',
        bankName: 'HDFC Bank',
        branchName: 'Nariman Point, Mumbai',
        bankAccountType: 'Current',
      },
    });

    // Cash Ledger A
    cashLedgerA = await Ledger.create({
      name: 'Petty Cash A/c',
      code: 'CASH-001',
      group: cashGroupA._id,
      company: companyA._id,
      accountType: 'Cash',
      openingBalance: 15000,
      openingBalanceType: 'Dr',
    });

    // Party Ledger A
    partyLedgerA = await Ledger.create({
      name: 'Supplier Zenith Ltd',
      code: 'SUP-001',
      group: creditorsGroupA._id,
      company: companyA._id,
      accountType: 'Vendor',
      openingBalance: 0,
      openingBalanceType: 'Cr',
    });

    // Voucher Types
    paymentVchTypeA = await VoucherType.create({
      name: 'Payment Voucher',
      category: 'Payment',
      code: 'PAY-VCH',
      company: companyA._id,
    });

    receiptVchTypeA = await VoucherType.create({
      name: 'Receipt Voucher',
      category: 'Receipt',
      code: 'REC-VCH',
      company: companyA._id,
    });

    contraVchTypeA = await VoucherType.create({
      name: 'Contra Voucher',
      category: 'Contra',
      code: 'CON-VCH',
      company: companyA._id,
    });
  });

  after(async () => {
    await Promise.all([
      BankReconciliation.deleteMany({ company: { $in: [companyA._id, companyB._id] } }),
      BankStatement.deleteMany({ company: { $in: [companyA._id, companyB._id] } }),
      BankStatementEntry.deleteMany({ company: { $in: [companyA._id, companyB._id] } }),
      Voucher.deleteMany({ company: { $in: [companyA._id, companyB._id] } }),
      Ledger.deleteMany({ company: { $in: [companyA._id, companyB._id] } }),
      AccountingGroup.deleteMany({ company: { $in: [companyA._id, companyB._id] } }),
      VoucherType.deleteMany({ company: { $in: [companyA._id, companyB._id] } }),
      Company.deleteMany({ name: /^Banking Test Co/ }),
      User.deleteMany({ email: /^banking_admin/ }),
    ]);
    await disconnectDB();
  });

  test('1. Bank Account Management: List accounts and verify dynamic balance & details', async () => {
    const res = await request(app)
      .get(`/api/companies/${companyA._id}/banking/accounts`)
      .set('Authorization', `Bearer ${authTokenA}`);

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.bankAccounts.length, 1);
    assert.equal(res.body.data.cashAccounts.length, 1);

    const bankAcc = res.body.data.bankAccounts[0];
    assert.equal(bankAcc.name, 'HDFC Current A/c');
    assert.equal(bankAcc.bankingDetails.accountNumber, '50200012345678');
    assert.equal(bankAcc.bankingDetails.ifscCode, 'HDFC0001234');
    assert.equal(bankAcc.currentBalance, 100000);
    assert.equal(bankAcc.isActive, true);
  });

  test('2. Bank Account Management: Create and update new Bank Ledger with banking details', async () => {
    // Create new bank account
    const createRes = await request(app)
      .post(`/api/companies/${companyA._id}/banking/accounts`)
      .set('Authorization', `Bearer ${authTokenA}`)
      .send({
        name: 'ICICI Overdraft A/c',
        accountNumber: '000405001234',
        ifscCode: 'ICIC0000004',
        bankName: 'ICICI Bank',
        branchName: 'Bandra, Mumbai',
        accountType: 'Overdraft',
        openingBalance: 50000,
        openingBalanceType: 'Cr',
        isOverdraft: true,
      });

    assert.equal(createRes.status, 201);
    assert.equal(createRes.body.success, true);
    assert.equal(createRes.body.data.ledger.name, 'ICICI Overdraft A/c');
    assert.equal(createRes.body.data.ledger.bankingDetails.accountNumber, '000405001234');

    const newLedgerId = createRes.body.data.ledger._id;

    // Update bank details
    const updateRes = await request(app)
      .put(`/api/companies/${companyA._id}/banking/accounts/${newLedgerId}`)
      .set('Authorization', `Bearer ${authTokenA}`)
      .send({
        branchName: 'BKC, Mumbai',
        openingBalance: 60000,
      });

    assert.equal(updateRes.status, 200);
    assert.equal(updateRes.body.data.ledger.bankingDetails.branchName, 'BKC, Mumbai');
    assert.equal(updateRes.body.data.ledger.openingBalance, 60000);
  });

  test('3. BRS Calculations: Accurately reflects cheques issued and deposits in transit', async () => {
    // Create Posted Payment: Cheque issued to Supplier ₹20,000 (Cr Bank)
    const paymentVch = await Voucher.create({
      company: companyA._id,
      voucherType: paymentVchTypeA._id,
      voucherNumber: 'PAY/2026/001',
      date: new Date('2026-05-10'),
      referenceNumber: 'CHQ-88001',
      referenceDate: new Date('2026-05-10'),
      status: 'posted',
      entries: [
        { ledger: partyLedgerA._id, type: 'Dr', amount: 20000 },
        { ledger: bankLedgerA._id, type: 'Cr', amount: 20000 },
      ],
      narration: 'Payment via cheque 88001',
    });

    // Create Posted Receipt: Customer deposit ₹35,000 (Dr Bank)
    const receiptVch = await Voucher.create({
      company: companyA._id,
      voucherType: receiptVchTypeA._id,
      voucherNumber: 'REC/2026/001',
      date: new Date('2026-05-12'),
      referenceNumber: 'DEP-1002',
      status: 'posted',
      entries: [
        { ledger: bankLedgerA._id, type: 'Dr', amount: 35000 },
        { ledger: partyLedgerA._id, type: 'Cr', amount: 35000 },
      ],
      narration: 'Customer transfer DEP-1002',
    });

    // Draft voucher should be excluded
    await Voucher.create({
      company: companyA._id,
      voucherType: paymentVchTypeA._id,
      voucherNumber: 'PAY/DRAFT/01',
      date: new Date('2026-05-13'),
      status: 'draft',
      entries: [
        { ledger: partyLedgerA._id, type: 'Dr', amount: 99999 },
        { ledger: bankLedgerA._id, type: 'Cr', amount: 99999 },
      ],
    });

    // Fetch BRS for HDFC Bank
    const res = await request(app)
      .get(`/api/companies/${companyA._id}/banking/reconciliation?bankLedgerId=${bankLedgerA._id}&asOfDate=2026-05-31`)
      .set('Authorization', `Bearer ${authTokenA}`);

    assert.equal(res.status, 200);
    const { summary, transactions } = res.body.data;

    // Book balance = 1,00,000 + 35,000 (Dr) - 20,000 (Cr) = 1,15,000
    assert.equal(summary.bookBalance, 115000);
    // Cheques issued not presented = 20,000
    assert.equal(summary.chequesIssuedNotPresented, 20000);
    assert.equal(summary.chequesIssuedCount, 1);
    // Deposits not yet credited = 35,000
    assert.equal(summary.depositsNotCredited, 35000);
    assert.equal(summary.depositsCount, 1);
    // Calculated Bank Statement Balance = Book Balance (1,15,000) + Cheques (20,000) - Deposits (35,000) = 1,00,000
    assert.equal(summary.bankStatementBalanceCalculated, 100000);

    // Verify draft voucher was completely excluded
    assert.equal(transactions.length, 2);
    assert.ok(transactions.every((t) => t.status === 'unreconciled'));
  });

  test('4. Mark Transactions Reconciled with Bank Date and audit record', async () => {
    // Reconcile the payment voucher with Bank Date 2026-05-15
    const vch = await Voucher.findOne({ company: companyA._id, voucherNumber: 'PAY/2026/001' }).lean();
    const bankEntry = vch.entries.find((e) => e.ledger.toString() === bankLedgerA._id.toString());

    const recRes = await request(app)
      .post(`/api/companies/${companyA._id}/banking/reconciliation/reconcile`)
      .set('Authorization', `Bearer ${authTokenA}`)
      .send({
        items: [
          {
            voucherId: vch._id,
            voucherEntryId: bankEntry._id,
            bankDate: '2026-05-15',
            remarks: 'Cleared in statement page 1',
          },
        ],
      });

    assert.equal(recRes.status, 200);
    assert.equal(recRes.body.data.count, 1);

    // Verify in BRS query
    const res = await request(app)
      .get(`/api/companies/${companyA._id}/banking/reconciliation?bankLedgerId=${bankLedgerA._id}`)
      .set('Authorization', `Bearer ${authTokenA}`);

    assert.equal(res.status, 200);
    // Now Cheques issued not presented should be 0 because PAY/2026/001 is cleared!
    assert.equal(res.body.data.summary.chequesIssuedNotPresented, 0);
    assert.equal(res.body.data.summary.reconciledCount, 1);
    assert.equal(res.body.data.summary.unreconciledCount, 1);

    const reconciledTx = res.body.data.transactions.find((t) => t.voucherNumber === 'PAY/2026/001');
    assert.equal(reconciledTx.status, 'reconciled');
    assert.equal(reconciledTx.bankDate.slice(0, 10), '2026-05-15');
    assert.equal(reconciledTx.remarks, 'Cleared in statement page 1');
    assert.equal(reconciledTx.auditTrail.length, 1);
    assert.equal(reconciledTx.auditTrail[0].action, 'reconciled');
  });

  test('5. Reconciliation Reversal (Unmatch): Safely unmatches with audit reason', async () => {
    const vch = await Voucher.findOne({ company: companyA._id, voucherNumber: 'PAY/2026/001' }).lean();
    const bankEntry = vch.entries.find((e) => e.ledger.toString() === bankLedgerA._id.toString());

    const unmatchRes = await request(app)
      .post(`/api/companies/${companyA._id}/banking/reconciliation/unmatch`)
      .set('Authorization', `Bearer ${authTokenA}`)
      .send({
        voucherId: vch._id,
        voucherEntryId: bankEntry._id,
        reason: 'Cheque was actually dishonoured',
      });

    assert.equal(unmatchRes.status, 200);
    assert.equal(unmatchRes.body.data.reconciliation.status, 'unreconciled');
    assert.equal(unmatchRes.body.data.reconciliation.bankDate, null);

    // Verify audit trail recorded both reconciled and unreconciled actions
    const auditRes = await request(app)
      .get(`/api/companies/${companyA._id}/banking/audit-trail?bankLedgerId=${bankLedgerA._id}`)
      .set('Authorization', `Bearer ${authTokenA}`);

    assert.equal(auditRes.status, 200);
    const unrecEvent = auditRes.body.data.events.find((e) => e.action === 'unreconciled');
    assert.ok(unrecEvent);
    assert.equal(unrecEvent.remarks, 'Cheque was actually dishonoured');
  });

  test('6. Bank Statement Import: Parses CSV, validates rows & detects duplicates', async () => {
    const csvContent = `Date,Description,Reference,Debit,Credit,Balance
2026-05-12,TRANSFER FROM CUSTOMER,DEP-1002,,35000,135000
2026-05-18,ONLINE PURCHASE PAYMENT,TXN-9901,5000,,130000
2026-05-20,BANK SERVICE CHARGES,CHG-440,250,,129750`;

    // 1. Preview
    const previewRes = await request(app)
      .post(`/api/companies/${companyA._id}/banking/statements/parse-preview`)
      .set('Authorization', `Bearer ${authTokenA}`)
      .send({ csvContent });

    assert.equal(previewRes.status, 200);
    assert.equal(previewRes.body.data.totalDetectedRows, 3);
    assert.ok(previewRes.body.data.headers.includes('Debit'));

    // 2. Import
    const { rows } = bankingService.parseCsvRows(csvContent);
    const importRes = await request(app)
      .post(`/api/companies/${companyA._id}/banking/statements/import`)
      .set('Authorization', `Bearer ${authTokenA}`)
      .send({
        bankLedgerId: bankLedgerA._id,
        fileName: 'hdfc_statement_may.csv',
        rows,
        columnMapping: {
          date: 'Date',
          narration: 'Description',
          referenceNumber: 'Reference',
          withdrawal: 'Debit',
          deposit: 'Credit',
          balance: 'Balance',
        },
        duplicateCheck: true,
      });

    assert.equal(importRes.status, 201);
    assert.equal(importRes.body.data.importedCount, 3);
    assert.equal(importRes.body.data.skippedDuplicatesCount, 0);

    // 3. Duplicate Prevention: Attempt to import identical CSV again
    await assert.rejects(
      async () => {
        await bankingService.importBankStatement(companyA._id, {
          bankLedgerId: bankLedgerA._id,
          fileName: 'hdfc_statement_may.csv',
          rows,
          columnMapping: {
            date: 'Date',
            narration: 'Description',
            referenceNumber: 'Reference',
            withdrawal: 'Debit',
            deposit: 'Credit',
            balance: 'Balance',
          },
          duplicateCheck: true,
        });
      },
      (err) => {
        assert.equal(err.code, 'NO_VALID_ROWS');
        assert.ok(err.message.includes('skipped as duplicates'));
        return true;
      }
    );
  });

  test('7. Auto-Matching: Matches exact statement entry with unreconciled voucher', async () => {
    // Statement has DEP-1002 of ₹35,000 on 2026-05-12
    // Book has REC/2026/001 of ₹35,000 ref DEP-1002 on 2026-05-12
    const autoMatchRes = await request(app)
      .post(`/api/companies/${companyA._id}/banking/reconciliation/auto-match`)
      .set('Authorization', `Bearer ${authTokenA}`)
      .send({
        bankLedgerId: bankLedgerA._id,
        maxDaysDiff: 15,
      });

    assert.equal(autoMatchRes.status, 200);
    assert.equal(autoMatchRes.body.data.matchedCount, 1);
    assert.equal(autoMatchRes.body.data.matchedPairs[0].voucherNumber, 'REC/2026/001');
    assert.equal(autoMatchRes.body.data.matchedPairs[0].amount, 35000);

    // Verify BRS updated with statement clearing date
    const res = await request(app)
      .get(`/api/companies/${companyA._id}/banking/reconciliation?bankLedgerId=${bankLedgerA._id}`)
      .set('Authorization', `Bearer ${authTokenA}`);

    const recTx = res.body.data.transactions.find((t) => t.voucherNumber === 'REC/2026/001');
    assert.equal(recTx.status, 'reconciled');
    assert.equal(recTx.matchType, 'statement_exact');
  });

  test('8. Bank Book and Cash Book Registers: Chronological register with running balances', async () => {
    // 1. Bank Book
    const bankBookRes = await request(app)
      .get(`/api/companies/${companyA._id}/banking/reports/bank-book?ledgerId=${bankLedgerA._id}`)
      .set('Authorization', `Bearer ${authTokenA}`);

    assert.equal(bankBookRes.status, 200);
    assert.equal(bankBookRes.body.data.bookType, 'Bank Book');
    assert.equal(bankBookRes.body.data.openingBalance, 100000);
    assert.equal(bankBookRes.body.data.totalDebit, 35000);
    assert.equal(bankBookRes.body.data.totalCredit, 20000);
    assert.equal(bankBookRes.body.data.closingBalance, 115000);
    assert.equal(bankBookRes.body.data.entries.length, 2);

    // 2. Cash Book
    const cashBookRes = await request(app)
      .get(`/api/companies/${companyA._id}/banking/reports/cash-book?ledgerId=${cashLedgerA._id}`)
      .set('Authorization', `Bearer ${authTokenA}`);

    assert.equal(cashBookRes.status, 200);
    assert.equal(cashBookRes.body.data.bookType, 'Cash Book');
    assert.equal(cashBookRes.body.data.openingBalance, 15000);
    assert.equal(cashBookRes.body.data.closingBalance, 15000);
  });

  test('9. Multi-Company Isolation: Company B cannot access Company A banking records', async () => {
    // Attempt to access Company A BRS using Company B token
    const res = await request(app)
      .get(`/api/companies/${companyA._id}/banking/reconciliation?bankLedgerId=${bankLedgerA._id}`)
      .set('Authorization', `Bearer ${authTokenB}`);

    assert.equal(res.status, 403);
  });

  test('10. Date Boundaries: BRS respects fromDate and toDate boundaries', async () => {
    // Querying with date range before the vouchers were posted (e.g. April 2026)
    const res = await request(app)
      .get(`/api/companies/${companyA._id}/banking/reconciliation?bankLedgerId=${bankLedgerA._id}&fromDate=2026-04-01&toDate=2026-04-30`)
      .set('Authorization', `Bearer ${authTokenA}`);

    assert.equal(res.status, 200);
    // No vouchers were posted in April, only opening balance of ₹1,00,000 exists
    assert.equal(res.body.data.transactions.length, 0);
    assert.equal(res.body.data.summary.bookBalance, 100000);
    assert.equal(res.body.data.summary.chequesIssuedNotPresented, 0);
    assert.equal(res.body.data.summary.depositsNotCredited, 0);
  });

  test('11. Official BRS Report: Provides itemized pending cheques and uncleared deposits', async () => {
    const res = await request(app)
      .get(`/api/companies/${companyA._id}/banking/reports/brs?bankLedgerId=${bankLedgerA._id}&asOfDate=2026-05-31`)
      .set('Authorization', `Bearer ${authTokenA}`);

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.ok(res.body.data.summary);
    assert.ok(Array.isArray(res.body.data.pendingPayments));
    assert.ok(Array.isArray(res.body.data.pendingReceipts));
  });

  test('12. Audit Trail: Full traceability of reconciliation and unreconciliation actions', async () => {
    const res = await request(app)
      .get(`/api/companies/${companyA._id}/banking/audit-trail?bankLedgerId=${bankLedgerA._id}`)
      .set('Authorization', `Bearer ${authTokenA}`);

    assert.equal(res.status, 200);
    assert.ok(Array.isArray(res.body.data.events));
    assert.ok(res.body.data.events.length >= 2);
    const actions = res.body.data.events.map((e) => e.action);
    assert.ok(actions.includes('reconciled') || actions.includes('statement_matched'));
    assert.ok(actions.includes('unreconciled'));
  });

  test('13. Statement Pre-Import Validation: Returns detected duplicates, valid rows, and invalid rows before persisting', async () => {
    const valRes = await request(app)
      .post(`/api/companies/${companyA._id}/banking/statements/validate`)
      .set('Authorization', `Bearer ${authTokenA}`)
      .send({
        bankLedgerId: bankLedgerA._id,
        rows: [
          // 1. Duplicate of DEP-1002 (₹35,000 Cr on 2026-05-12, already imported in test 6)
          { Date: '2026-05-12', Description: 'TRANSFER FROM CUSTOMER', Reference: 'DEP-1002', Debit: '', Credit: '35000', Balance: '135000' },
          // 2. Fresh valid row
          { Date: '2026-05-25', Description: 'OFFICE SUPPLIES PAYMENT', Reference: 'CHQ-5501', Debit: '3200', Credit: '', Balance: '126550' },
          // 3. Row with invalid date
          { Date: 'invalid-date-string', Description: 'CORRUPTED ROW', Reference: 'ERR-1', Debit: '100', Credit: '', Balance: '126450' },
          // 4. Row with zero amount
          { Date: '2026-05-26', Description: 'ZERO AMOUNT ROW', Reference: 'ERR-2', Debit: '', Credit: '', Balance: '126450' },
        ],
        columnMapping: {
          date: 'Date',
          narration: 'Description',
          referenceNumber: 'Reference',
          withdrawal: 'Debit',
          deposit: 'Credit',
          balance: 'Balance',
        },
      });

    assert.equal(valRes.status, 200);
    const data = valRes.body.data;
    assert.equal(data.totalRows, 4);
    assert.equal(data.validCount, 1);
    assert.equal(data.duplicateCount, 1);
    assert.equal(data.invalidCount, 2);
    assert.equal(data.duplicates.length, 1);
    assert.equal(data.duplicates[0].referenceNumber, 'DEP-1002');
    assert.ok(data.warnings.length >= 2);
  });

  test('14. Batch History & Statement Entries API: Lists batches and queries entries with filters and counts', async () => {
    // 1. Batch History List
    const batchesRes = await request(app)
      .get(`/api/companies/${companyA._id}/banking/statements?bankLedgerId=${bankLedgerA._id}`)
      .set('Authorization', `Bearer ${authTokenA}`);

    assert.equal(batchesRes.status, 200);
    assert.ok(batchesRes.body.data.statements.length >= 1);
    const batch = batchesRes.body.data.statements[0];
    assert.equal(batch.fileName, 'hdfc_statement_may.csv');
    assert.equal(batch.totalRows, 3);
    assert.equal(batch.matchedRows, 1); // 1 row was auto-matched in test 7
    assert.equal(batch.unreconciledRows, 2);

    // 2. Query Statement Entries with status filter
    const entriesRes = await request(app)
      .get(`/api/companies/${companyA._id}/banking/statements/entries?bankLedgerId=${bankLedgerA._id}&status=unmatched`)
      .set('Authorization', `Bearer ${authTokenA}`);

    assert.equal(entriesRes.status, 200);
    assert.equal(entriesRes.body.data.entries.length, 2);
    assert.equal(entriesRes.body.data.summary.totalCount, 3);
    assert.equal(entriesRes.body.data.summary.matchedCount, 1);
    assert.equal(entriesRes.body.data.summary.unmatchedCount, 2);
  });

  test('15. Candidate Vouchers & Manual Match: Finds eligible candidates by direction and matches successfully', async () => {
    // Statement has an unmatched withdrawal of ₹5,000 on 2026-05-18 (TXN-9901)
    const unmatchedEntry = await BankStatementEntry.findOne({
      company: companyA._id,
      bankLedger: bankLedgerA._id,
      status: 'unmatched',
      referenceNumber: 'TXN-9901',
    });
    assert.ok(unmatchedEntry);
    assert.equal(unmatchedEntry.amount, 5000);
    assert.equal(unmatchedEntry.type, 'Dr'); // Withdrawal

    // Create posted payment voucher in books for ₹5,000 on 2026-05-17 (Cr Bank)
    const bookPayment = await Voucher.create({
      company: companyA._id,
      voucherType: paymentVchTypeA._id,
      voucherNumber: 'PAY/2026/002',
      date: new Date('2026-05-17'),
      referenceNumber: 'TXN-9901',
      status: 'posted',
      entries: [
        { ledger: partyLedgerA._id, type: 'Dr', amount: 5000 },
        { ledger: bankLedgerA._id, type: 'Cr', amount: 5000 },
      ],
      narration: 'Online purchase equipment',
    });

    const bookBankEntry = bookPayment.entries.find((e) => e.ledger.toString() === bankLedgerA._id.toString());

    // 1. Fetch Candidates: Polarity check ensures payment (Cr Bank) is proposed for statement withdrawal (Dr)
    const candRes = await request(app)
      .get(`/api/companies/${companyA._id}/banking/statements/entries/${unmatchedEntry._id}/candidate-vouchers`)
      .set('Authorization', `Bearer ${authTokenA}`);

    assert.equal(candRes.status, 200);
    assert.ok(candRes.body.data.candidates.length >= 1);
    const topCandidate = candRes.body.data.candidates[0];
    assert.equal(topCandidate.voucherNumber, 'PAY/2026/002');
    assert.equal(topCandidate.isExactAmount, true);
    assert.equal(topCandidate.isExactRef, true);

    // 2. Perform Manual Match
    const matchRes = await request(app)
      .post(`/api/companies/${companyA._id}/banking/statements/manual-match`)
      .set('Authorization', `Bearer ${authTokenA}`)
      .send({
        statementEntryId: unmatchedEntry._id,
        voucherId: bookPayment._id,
        voucherEntryId: bookBankEntry._id,
        matchRemarks: 'Manually verified with invoice',
        markReconciled: true,
      });

    assert.equal(matchRes.status, 200);
    assert.equal(matchRes.body.data.statementEntry.status, 'matched');
    assert.equal(matchRes.body.data.statementEntry.matchedVoucher.toString(), bookPayment._id.toString());
    assert.equal(matchRes.body.data.reconciliation.status, 'reconciled');
  });

  test('16. Double Match Prevention: Rejects matching the same voucher entry multiple times', async () => {
    // Statement has another unmatched entry (e.g. ₹250 bank service charges)
    const otherEntry = await BankStatementEntry.findOne({
      company: companyA._id,
      bankLedger: bankLedgerA._id,
      status: 'unmatched',
      referenceNumber: 'CHG-440',
    });
    assert.ok(otherEntry);

    // Attempt to match this other entry with the SAME payment voucher (PAY/2026/002) that is already matched
    const alreadyMatchedVch = await Voucher.findOne({ company: companyA._id, voucherNumber: 'PAY/2026/002' });
    const bankEntry = alreadyMatchedVch.entries.find((e) => e.ledger.toString() === bankLedgerA._id.toString());

    const dupMatchRes = await request(app)
      .post(`/api/companies/${companyA._id}/banking/statements/manual-match`)
      .set('Authorization', `Bearer ${authTokenA}`)
      .send({
        statementEntryId: otherEntry._id,
        voucherId: alreadyMatchedVch._id,
        voucherEntryId: bankEntry._id,
      });

    assert.equal(dupMatchRes.status, 400);
    assert.equal(dupMatchRes.body.error.code, 'VOUCHER_ALREADY_MATCHED');
  });

  test('17. Polarity Enforcement: Rejects matching a statement withdrawal with a book receipt', async () => {
    const withdrawalEntry = await BankStatementEntry.findOne({
      company: companyA._id,
      bankLedger: bankLedgerA._id,
      status: 'unmatched',
      referenceNumber: 'CHG-440',
    });

    // Create a receipt voucher (Dr Bank)
    const receiptVch = await Voucher.create({
      company: companyA._id,
      voucherType: receiptVchTypeA._id,
      voucherNumber: 'REC/2026/MISMATCH',
      date: new Date('2026-05-20'),
      status: 'posted',
      entries: [
        { ledger: bankLedgerA._id, type: 'Dr', amount: 250 },
        { ledger: partyLedgerA._id, type: 'Cr', amount: 250 },
      ],
    });
    const receiptBankEntry = receiptVch.entries.find((e) => e.ledger.toString() === bankLedgerA._id.toString());

    // Attempt to match statement withdrawal (Dr) with receipt (Dr)
    const mismatchRes = await request(app)
      .post(`/api/companies/${companyA._id}/banking/statements/manual-match`)
      .set('Authorization', `Bearer ${authTokenA}`)
      .send({
        statementEntryId: withdrawalEntry._id,
        voucherId: receiptVch._id,
        voucherEntryId: receiptBankEntry._id,
      });

    assert.equal(mismatchRes.status, 400);
    assert.equal(mismatchRes.body.error.code, 'DIRECTION_MISMATCH');
  });

  test('18. Manual Unmatch: Safely unlinks statement entry and records audit event', async () => {
    // Unmatch the entry matched in Test 15 (TXN-9901)
    const matchedEntry = await BankStatementEntry.findOne({
      company: companyA._id,
      bankLedger: bankLedgerA._id,
      referenceNumber: 'TXN-9901',
      status: 'matched',
    });
    assert.ok(matchedEntry);

    const unmatchRes = await request(app)
      .post(`/api/companies/${companyA._id}/banking/statements/entries/${matchedEntry._id}/unmatch`)
      .set('Authorization', `Bearer ${authTokenA}`)
      .send({ reason: 'Matched by mistake with wrong expense' });

    assert.equal(unmatchRes.status, 200);
    assert.equal(unmatchRes.body.data.statementEntry.status, 'unmatched');
    assert.equal(unmatchRes.body.data.statementEntry.matchedVoucher, null);

    // Verify candidate vouchers can be fetched again now that it is unmatched
    const candRes = await request(app)
      .get(`/api/companies/${companyA._id}/banking/statements/entries/${matchedEntry._id}/candidate-vouchers`)
      .set('Authorization', `Bearer ${authTokenA}`);

    assert.equal(candRes.status, 200);
    assert.ok(candRes.body.data.candidates.some((c) => c.voucherNumber === 'PAY/2026/002'));
  });

  test('19. Non-Destructive Invariant & Safe Batch Deletion', async () => {
    // 1. Non-destructive Invariant: Verify imported statements NEVER created accounting vouchers
    const vouchersCount = await Voucher.countDocuments({ company: companyA._id });
    // Exactly the vouchers created by tests (PAY/2026/001, REC/2026/001, PAY/DRAFT/01, PAY/2026/002, REC/2026/MISMATCH)
    assert.equal(vouchersCount, 5);

    // 2. Import a temporary batch
    const tempCsv = `Date,Description,Reference,Debit,Credit,Balance\n2026-05-28,TEMP TXN,TEMP-01,100,,120000`;
    const { rows } = bankingService.parseCsvRows(tempCsv);
    const tempImport = await bankingService.importBankStatement(companyA._id, {
      bankLedgerId: bankLedgerA._id,
      fileName: 'temp_batch.csv',
      rows,
      duplicateCheck: false,
    });

    const tempStatementId = tempImport.statement._id;
    const entriesCountBefore = await BankStatementEntry.countDocuments({ statement: tempStatementId });
    assert.equal(entriesCountBefore, 1);

    // 3. Delete temporary batch
    const delRes = await request(app)
      .delete(`/api/companies/${companyA._id}/banking/statements/${tempStatementId}`)
      .set('Authorization', `Bearer ${authTokenA}`);

    assert.equal(delRes.status, 200);

    // Entries and batch document must be removed
    const batchExists = await BankStatement.findById(tempStatementId);
    assert.equal(batchExists, null);
    const entriesCountAfter = await BankStatementEntry.countDocuments({ statement: tempStatementId });
    assert.equal(entriesCountAfter, 0);

    // Posted vouchers in system remain untouched
    const vouchersCountAfter = await Voucher.countDocuments({ company: companyA._id });
    assert.equal(vouchersCountAfter, vouchersCount);
  });
});
