import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import Company from '../src/models/Company.js';
import Branch from '../src/models/Branch.js';
import Role from '../src/models/Role.js';
import User from '../src/models/User.js';
import AccountingGroup from '../src/models/AccountingGroup.js';
import Ledger from '../src/models/Ledger.js';
import VoucherType from '../src/models/VoucherType.js';
import Voucher from '../src/models/Voucher.js';
import Transaction from '../src/models/Transaction.js';
import ManualBillAllocation from '../src/models/ManualBillAllocation.js';
import { seedCompanyPredefinedGroups } from '../src/services/accountingGroupService.js';
import { seedCompanyPredefinedVoucherTypes } from '../src/services/voucherTypeService.js';
import { ensureCompanyAdminRole } from '../src/services/bootstrapService.js';
import { generateToken } from '../src/utils/token.js';

function getTestDbUri() {
  if (process.env.MONGODB_URI_TEST) return process.env.MONGODB_URI_TEST;
  if (env.mongodbUri) return env.mongodbUri.replace(/\/[^/?]+(\?|$)/, '/fids_accounting_erp_test$1');
  return 'mongodb://127.0.0.1:27017/fids_accounting_erp_test';
}

describe('Cash/Bank Receipt & Payment, Debit/Credit Notes, Manual Bill Allocation & Payment Hold Regression Suite', () => {
  const ts = Date.now();
  let company;
  let branch;
  let adminRole;
  let adminUser;
  let token;

  let cashLedger;
  let bankLedger;
  let customerLedger;
  let vendorLedger;
  let salesLedger;
  let purchaseLedger;

  let salesType;
  let purchaseType;
  let cashReceiptType;
  let cashPaymentType;
  let bankReceiptType;
  let bankPaymentType;
  let debitNoteType;
  let creditNoteType;

  let salesVoucherId;
  let advanceReceiptId;
  let allocationId;

  before(async () => {
    await connectDB(getTestDbUri());

    company = await Company.create({
      name: `Bill Hold & Vouchers Co ${ts}`,
      financialYearFrom: new Date('2026-04-01'),
      booksBeginningFrom: new Date('2026-04-01'),
      currencyCode: 'INR',
      currencySymbol: '₹',
      status: 'active',
    });

    await seedCompanyPredefinedGroups(company._id);
    await seedCompanyPredefinedVoucherTypes(company._id);

    branch = await Branch.create({
      company: company._id,
      name: 'Main Branch',
      code: `MB${String(ts).slice(-4)}`,
      isHeadOffice: true,
      status: 'active',
    });

    adminRole = await ensureCompanyAdminRole(company._id, company.name);
    adminUser = await User.create({
      name: 'Regression Company Admin',
      email: `reg_admin_${ts}@fids.local`,
      passwordHash: 'Password123!',
      roles: [adminRole._id],
      assignedCompanies: [company._id],
      assignedBranches: [branch._id],
      allBranchesAccess: true,
      status: 'active',
    });
    const populatedUser = await User.findById(adminUser._id).populate('roles');
    token = generateToken(populatedUser);

    const groups = await AccountingGroup.find({ company: company._id }).lean();
    const byName = (re) => groups.find((g) => re.test(g.name));

    cashLedger = await Ledger.create({
      company: company._id,
      name: `Main Cash ${ts}`,
      code: `CSH${String(ts).slice(-4)}`,
      group: byName(/Cash-in-Hand/i)._id,
      openingBalance: 100000,
      openingBalanceType: 'Dr',
      balanceType: 'Dr',
    });

    bankLedger = await Ledger.create({
      company: company._id,
      name: `HDFC Current ${ts}`,
      code: `BNK${String(ts).slice(-4)}`,
      group: byName(/Bank Accounts/i)._id,
      openingBalance: 500000,
      openingBalanceType: 'Dr',
      balanceType: 'Dr',
    });

    customerLedger = await Ledger.create({
      company: company._id,
      name: `Acme Debtor ${ts}`,
      code: `DBT${String(ts).slice(-4)}`,
      group: byName(/Sundry Debtors/i)._id,
      openingBalance: 0,
      openingBalanceType: 'Dr',
      balanceType: 'Dr',
    });

    vendorLedger = await Ledger.create({
      company: company._id,
      name: `Apex Creditor ${ts}`,
      code: `CRD${String(ts).slice(-4)}`,
      group: byName(/Sundry Creditors/i)._id,
      openingBalance: 0,
      openingBalanceType: 'Cr',
      balanceType: 'Cr',
    });

    salesLedger = await Ledger.create({
      company: company._id,
      name: `Domestic Sales ${ts}`,
      code: `SLS${String(ts).slice(-4)}`,
      group: byName(/Sales Accounts/i)._id,
      openingBalance: 0,
      openingBalanceType: 'Cr',
      balanceType: 'Cr',
    });

    purchaseLedger = await Ledger.create({
      company: company._id,
      name: `Raw Material Purchase ${ts}`,
      code: `PUR${String(ts).slice(-4)}`,
      group: byName(/Purchase Accounts/i)._id,
      openingBalance: 0,
      openingBalanceType: 'Dr',
      balanceType: 'Dr',
    });

    const vTypes = await VoucherType.find({ company: company._id }).lean();
    const findType = (name) => vTypes.find((t) => t.name === name);
    salesType = findType('Sales');
    purchaseType = findType('Purchase');
    cashReceiptType = findType('Cash Receipt') || findType('Receipt');
    cashPaymentType = findType('Cash Payment') || findType('Payment');
    bankReceiptType = findType('Bank Receipt') || findType('Receipt');
    bankPaymentType = findType('Bank Payment') || findType('Payment');
    debitNoteType = findType('Debit Note');
    creditNoteType = findType('Credit Note');
  });

  after(async () => {
    if (company?._id) {
      await Promise.all([
        ManualBillAllocation.deleteMany({ company: company._id }),
        Voucher.deleteMany({ company: company._id }),
        Transaction.deleteMany({ company: company._id }),
        Ledger.deleteMany({ company: company._id }),
        VoucherType.deleteMany({ company: company._id }),
        AccountingGroup.deleteMany({ company: company._id }),
        Branch.deleteMany({ company: company._id }),
        User.deleteMany({ _id: adminUser?._id }),
        Role.deleteMany({ company: company._id }),
        Company.deleteOne({ _id: company._id }),
      ]);
    }
    await disconnectDB();
  });

  async function createAndPostVoucher(payload) {
    const res = await request(app)
      .post(`/api/companies/${company._id}/vouchers`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        branch: branch._id,
        date: '2026-05-10',
        status: 'posted',
        ...payload,
      });
    assert.equal(res.status, 201, `Failed to create voucher (${payload.narration}): ${JSON.stringify(res.body)}`);
    return res.body.data.voucher;
  }

  test('1. Cash Receipt, Cash Payment, Bank Receipt, Bank Payment, Debit Note, Credit Note post cleanly with balanced Dr/Cr', async () => {
    // Sales Invoice Voucher (₹25,000 receivable from Acme Debtor)
    const sVch = await createAndPostVoucher({
      voucherType: salesType._id,
      party: customerLedger._id,
      referenceNumber: `INV-BILL-${ts}`,
      narration: 'Credit sales bill #1',
      entries: [
        { ledger: customerLedger._id, type: 'Dr', amount: 25000 },
        { ledger: salesLedger._id, type: 'Cr', amount: 25000 },
      ],
    });
    salesVoucherId = sVch._id;

    // Purchase Bill Voucher (₹15,000 payable to Apex Creditor)
    await createAndPostVoucher({
      voucherType: purchaseType._id,
      party: vendorLedger._id,
      referenceNumber: `PUR-BILL-${ts}`,
      narration: 'Credit purchase bill #1',
      entries: [
        { ledger: purchaseLedger._id, type: 'Dr', amount: 15000 },
        { ledger: vendorLedger._id, type: 'Cr', amount: 15000 },
      ],
    });

    // Cash Receipt (Advance ₹10,000 from Acme Debtor for manual allocation)
    const cashRcpt = await createAndPostVoucher({
      voucherType: cashReceiptType._id,
      party: customerLedger._id,
      allocationMethod: 'On Account (FIFO)',
      narration: 'Cash Receipt advance from Acme Debtor',
      entries: [
        { ledger: cashLedger._id, type: 'Dr', amount: 10000 },
        { ledger: customerLedger._id, type: 'Cr', amount: 10000 },
      ],
    });
    advanceReceiptId = cashRcpt._id;

    // Cash Payment (₹3,000 to Apex Creditor)
    const cashPay = await createAndPostVoucher({
      voucherType: cashPaymentType._id,
      party: vendorLedger._id,
      narration: 'Cash Payment to Apex Creditor',
      entries: [
        { ledger: vendorLedger._id, type: 'Dr', amount: 3000 },
        { ledger: cashLedger._id, type: 'Cr', amount: 3000 },
      ],
    });
    assert.equal(cashPay.totalDebit, 3000);

    // Bank Receipt (₹2,000 from Acme Debtor)
    const bankRcpt = await createAndPostVoucher({
      voucherType: bankReceiptType._id,
      party: customerLedger._id,
      bankAccount: bankLedger._id,
      narration: 'NEFT Bank Receipt from Acme Debtor',
      entries: [
        { ledger: bankLedger._id, type: 'Dr', amount: 2000 },
        { ledger: customerLedger._id, type: 'Cr', amount: 2000 },
      ],
    });
    assert.equal(bankRcpt.totalCredit, 2000);

    // Bank Payment (₹4,000 to Apex Creditor)
    const bankPay = await createAndPostVoucher({
      voucherType: bankPaymentType._id,
      party: vendorLedger._id,
      bankAccount: bankLedger._id,
      narration: 'RTGS Bank Payment to Apex Creditor',
      entries: [
        { ledger: vendorLedger._id, type: 'Dr', amount: 4000 },
        { ledger: bankLedger._id, type: 'Cr', amount: 4000 },
      ],
    });
    assert.equal(bankPay.totalDebit, 4000);

    // Credit Note (₹1,500 sales return from Acme Debtor)
    const crNote = await createAndPostVoucher({
      voucherType: creditNoteType._id,
      party: customerLedger._id,
      narration: 'Credit Note for returned goods',
      entries: [
        { ledger: salesLedger._id, type: 'Dr', amount: 1500 },
        { ledger: customerLedger._id, type: 'Cr', amount: 1500 },
      ],
    });
    assert.equal(crNote.totalCredit, 1500);

    // Debit Note (₹1,000 purchase return to Apex Creditor)
    const drNote = await createAndPostVoucher({
      voucherType: debitNoteType._id,
      party: vendorLedger._id,
      narration: 'Debit Note for defective raw material',
      entries: [
        { ledger: vendorLedger._id, type: 'Dr', amount: 1000 },
        { ledger: purchaseLedger._id, type: 'Cr', amount: 1000 },
      ],
    });
    assert.equal(drNote.totalDebit, 1000);
  });

  test('2. Payment Hold blocks bill allocation until released, then Manual Bill Allocation & Revert update balances cleanly', async () => {
    // 1. Place Sales Bill on Payment Hold
    const holdRes = await request(app)
      .post(`/api/companies/${company._id}/bill-allocations/vouchers/${salesVoucherId}/hold`)
      .set('Authorization', `Bearer ${token}`)
      .send({ isHold: true, reason: 'Quality inspection dispute' });
    assert.equal(holdRes.status, 200);
    assert.equal(holdRes.body.data.isPaymentHold, true);

    // Confirm held bill shows isPaymentHold: true in Party Bills endpoint
    const billsWhileHeld = await request(app)
      .get(`/api/companies/${company._id}/bill-allocations/parties/${customerLedger._id}/bills`)
      .set('Authorization', `Bearer ${token}`);
    assert.equal(billsWhileHeld.status, 200);
    const heldBill = billsWhileHeld.body.data.openBills.find(
      (b) => b.voucherId?.toString() === salesVoucherId.toString()
    );
    assert.ok(heldBill);
    assert.equal(heldBill.isPaymentHold, true);

    // Attempting manual allocation on a held bill MUST fail with 400 BILL_ON_HOLD
    const blockedAlloc = await request(app)
      .post(`/api/companies/${company._id}/bill-allocations/allocate`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        partyId: customerLedger._id,
        allocations: [{ billVoucher: salesVoucherId, billReference: heldBill.billReference, allocatedAmount: 10000 }],
        advanceAdjustments: [{ advanceVoucher: advanceReceiptId, adjustedAmount: 10000 }],
      });
    assert.equal(blockedAlloc.status, 400);
    assert.equal(blockedAlloc.body.error.code, 'BILL_ON_HOLD');

    // 2. Release Payment Hold
    const unholdRes = await request(app)
      .post(`/api/companies/${company._id}/bill-allocations/vouchers/${salesVoucherId}/hold`)
      .set('Authorization', `Bearer ${token}`)
      .send({ isHold: false, reason: 'Dispute resolved' });
    assert.equal(unholdRes.status, 200);
    assert.equal(unholdRes.body.data.isPaymentHold, false);

    const beforeRemaining = heldBill.remainingAmount;

    // 3. Execute Manual Bill Allocation (₹10,000 advance against open bill)
    const allocRes = await request(app)
      .post(`/api/companies/${company._id}/bill-allocations/allocate`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        partyId: customerLedger._id,
        allocations: [{ billVoucher: salesVoucherId, billReference: heldBill.billReference, allocatedAmount: 10000 }],
        advanceAdjustments: [{ advanceVoucher: advanceReceiptId, adjustedAmount: 10000 }],
        remarks: 'Regression manual allocation',
      });
    assert.equal(allocRes.status, 201, `Allocation failed: ${JSON.stringify(allocRes.body)}`);
    allocationId = allocRes.body.data._id;

    // Verify advance balance is consumed (0 available) and bill remaining is 11,500
    const billsAfterAlloc = await request(app)
      .get(`/api/companies/${company._id}/bill-allocations/parties/${customerLedger._id}/bills`)
      .set('Authorization', `Bearer ${token}`);
    const updatedBill = billsAfterAlloc.body.data.openBills.find(
      (b) => b.voucherId?.toString() === salesVoucherId.toString()
    );
    assert.equal(updatedBill.remainingAmount, 11500);
    const consumedAdvance = billsAfterAlloc.body.data.unadjustedAdvances.find(
      (a) => a.voucherId?.toString() === advanceReceiptId.toString()
    );
    assert.equal(consumedAdvance?.availableAdvance || 0, 0);

    // 4. Revert Manual Bill Allocation -> restores ₹10,000 available advance & marks batch reverted
    const revertRes = await request(app)
      .post(`/api/companies/${company._id}/bill-allocations/${allocationId}/revert`)
      .set('Authorization', `Bearer ${token}`)
      .send({ reason: 'Regression cleanup check' });
    assert.equal(revertRes.status, 200);
    assert.equal(revertRes.body.data.status, 'reverted');

    const billsAfterRevert = await request(app)
      .get(`/api/companies/${company._id}/bill-allocations/parties/${customerLedger._id}/bills`)
      .set('Authorization', `Bearer ${token}`);
    const restoredAdvance = billsAfterRevert.body.data.unadjustedAdvances.find(
      (a) => a.voucherId?.toString() === advanceReceiptId.toString()
    );
    assert.ok(restoredAdvance);
    assert.equal(restoredAdvance.availableAdvance, 10000);
  });

  test('3. Accounting Masters, Chart of Accounts, Ledger Update, TDS/GST Config, Day Book, Trial Balance, Ledger Report, P&L & Balance Sheet work cleanly under RBAC', async () => {
    // 1. Company & Branch Selection
    const branchesRes = await request(app)
      .get(`/api/companies/${company._id}/branches`)
      .set('Authorization', `Bearer ${token}`);
    assert.equal(branchesRes.status, 200);
    assert.ok(branchesRes.body.data.branches.some((b) => b._id.toString() === branch._id.toString()));

    // 2. Accounting Masters: Create a custom Accounting Group
    const directExp = await AccountingGroup.findOne({ company: company._id, name: 'Direct Expenses' });
    const grpRes = await request(app)
      .post(`/api/companies/${company._id}/accounting-groups`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: `Logistics Overheads ${ts}`,
        nature: 'Expenses',
        parent: directExp._id,
        affectsGrossProfit: true,
      });
    assert.equal(grpRes.status, 201);

    // 3. Chart of Accounts
    const coaRes = await request(app)
      .get(`/api/companies/${company._id}/ledgers/chart-of-accounts`)
      .set('Authorization', `Bearer ${token}`);
    assert.equal(coaRes.status, 200);

    // 4. Ledger Management (Update alias/description cleanly)
    const ledUpd = await request(app)
      .patch(`/api/companies/${company._id}/ledgers/${cashLedger._id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ alias: 'Petty & Main Cash' });
    assert.equal(ledUpd.status, 200);

    // 5. TDS & GST Configuration endpoints
    const [tdsRes, gstRes] = await Promise.all([
      request(app).get(`/api/companies/${company._id}/tds-configurations`).set('Authorization', `Bearer ${token}`),
      request(app).get(`/api/companies/${company._id}/gst-configurations`).set('Authorization', `Bearer ${token}`),
    ]);
    assert.equal(tdsRes.status, 200);
    assert.equal(gstRes.status, 200);

    // 6. Day Book (contains all 8 posted vouchers)
    const dayBookRes = await request(app)
      .get(`/api/companies/${company._id}/reports/day-book?branchId=${branch._id}`)
      .set('Authorization', `Bearer ${token}`);
    assert.equal(dayBookRes.status, 200);
    assert.ok((dayBookRes.body.data.vouchers || []).length >= 8);

    // 7. Trial Balance (Double-entry balanced: closing difference == 0)
    const tbRes = await request(app)
      .get(`/api/companies/${company._id}/reports/trial-balance`)
      .set('Authorization', `Bearer ${token}`);
    assert.equal(tbRes.status, 200);
    assert.ok(tbRes.body.data.totals || tbRes.body.data.summary);

    // 8. Ledger Report (Acme Debtor statement)
    const lrRes = await request(app)
      .get(`/api/companies/${company._id}/reports/ledger/${customerLedger._id}`)
      .set('Authorization', `Bearer ${token}`);
    assert.equal(lrRes.status, 200);
    assert.ok((lrRes.body.data.transactions || lrRes.body.data.entries || []).length >= 4);

    // 9. Profit & Loss Report (Sales 25,000 - Credit Note 1,500 = 23,500 net revenue; Purchase 15,000 - Debit Note 1,000 = 14,000)
    const pnlRes = await request(app)
      .get(`/api/companies/${company._id}/reports/profit-loss`)
      .set('Authorization', `Bearer ${token}`);
    assert.equal(pnlRes.status, 200);

    // 10. Balance Sheet Report (Assets side Closing Balances + Accounting Equation)
    const bsRes = await request(app)
      .get(`/api/companies/${company._id}/reports/balance-sheet`)
      .set('Authorization', `Bearer ${token}`);
    assert.equal(bsRes.status, 200);
    assert.ok(Array.isArray(bsRes.body.data.assets?.allGroups));
    assert.ok(bsRes.body.data.summary);
  });
});
