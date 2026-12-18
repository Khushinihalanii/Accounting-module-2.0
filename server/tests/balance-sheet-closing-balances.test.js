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
import AccountingGroup from '../src/models/AccountingGroup.js';
import VoucherType from '../src/models/VoucherType.js';
import { generateToken } from '../src/utils/token.js';
import { seedCompanyPredefinedGroups } from '../src/services/accountingGroupService.js';
import { seedCompanyPredefinedLedgers } from '../src/services/ledgerService.js';
import { seedCompanyPredefinedVoucherTypes } from '../src/services/voucherTypeService.js';
import { getBalanceSheet } from '../src/services/balanceSheetService.js';
import { getTrialBalance } from '../src/services/trialBalanceService.js';
import { getLedgerReport } from '../src/services/ledgerReportService.js';

function getTestDbUri() {
  if (process.env.MONGODB_URI_TEST) return process.env.MONGODB_URI_TEST;
  if (env.mongodbUri) {
    return env.mongodbUri.replace(/\/[^/?]+(\?|$)/, '/fids_accounting_erp_test$1');
  }
  return 'mongodb://127.0.0.1:27017/fids_accounting_erp_test';
}

function findGroupByName(groups = [], name) {
  for (const g of groups) {
    if (g.name === name) return g;
    if (g.subgroups && g.subgroups.length > 0) {
      const found = findGroupByName(g.subgroups, name);
      if (found) return found;
    }
  }
  return null;
}

function flattenLedgersFromGroups(groups = []) {
  const result = [];
  for (const g of groups) {
    if (g.ledgers) result.push(...g.ledgers);
    if (g.subgroups) result.push(...flattenLedgersFromGroups(g.subgroups));
  }
  return result;
}

describe('Balance Sheet Assets Closing Balance & Reconciliation', () => {
  let superAdminToken;
  let companyAAdminToken;
  let companyBAdminToken;
  let companyAAdminUserId;
  let companyBAdminUserId;
  let companyAId;
  let companyBId;
  let branchNorthId;
  let branchSouthId;

  let paymentVchType;
  let receiptVchType;
  let journalVchType;
  let salesVchType;

  let plantLedger;
  let cashLedger;
  let bankLedger;
  let debtorLedger;
  let advanceLedger;
  let stockLedger;
  let investmentLedger;
  let miscAssetLedger;
  let capitalLedger;
  let termLoanLedger;
  let salesIncomeLedger;
  let salaryExpenseLedger;

  let editableVoucherId;
  let cancellableVoucherId;

  before(async () => {
    await connectDB(getTestDbUri());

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

    const ts = Date.now();
    const compARes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: `BS Closing Assets A ${ts}`,
        financialYearFrom: '2025-04-01',
        booksBeginningFrom: '2025-04-01',
        initialAdmin: {
          name: 'BS Admin A',
          email: `bs_admin_a_${ts}@fids.local`,
          password: 'Password123!',
        },
      });
    assert.equal(compARes.status, 201);
    companyAId = compARes.body.data.company._id;
    companyAAdminUserId = compARes.body.data.initialAdminUser._id;
    const adminADoc = await User.findById(companyAAdminUserId).populate('roles');
    companyAAdminToken = generateToken(adminADoc);

    await seedCompanyPredefinedGroups(companyAId);
    await seedCompanyPredefinedLedgers(companyAId);
    await seedCompanyPredefinedVoucherTypes(companyAId);

    const compBRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: `BS Closing Assets B ${ts}`,
        financialYearFrom: '2025-04-01',
        booksBeginningFrom: '2025-04-01',
        initialAdmin: {
          name: 'BS Admin B',
          email: `bs_admin_b_${ts}@fids.local`,
          password: 'Password123!',
        },
      });
    assert.equal(compBRes.status, 201);
    companyBId = compBRes.body.data.company._id;
    companyBAdminUserId = compBRes.body.data.initialAdminUser._id;
    const adminBDoc = await User.findById(companyBAdminUserId).populate('roles');
    companyBAdminToken = generateToken(adminBDoc);
    await seedCompanyPredefinedGroups(companyBId);
    await seedCompanyPredefinedLedgers(companyBId);
    await seedCompanyPredefinedVoucherTypes(companyBId);

    // Branches for Company A
    const [bNorth, bSouth] = await Promise.all([
      Branch.create({
        company: companyAId,
        name: `North Branch ${ts}`,
        code: `NB${String(ts).slice(-4)}`,
        status: 'active',
        isHeadOffice: true,
      }),
      Branch.create({
        company: companyAId,
        name: `South Branch ${ts}`,
        code: `SB${String(ts).slice(-4)}`,
        status: 'active',
        isHeadOffice: false,
      }),
    ]);
    branchNorthId = bNorth._id.toString();
    branchSouthId = bSouth._id.toString();

    paymentVchType = await VoucherType.findOne({ company: companyAId, category: 'Payment' });
    receiptVchType = await VoucherType.findOne({ company: companyAId, category: 'Receipt' });
    journalVchType = await VoucherType.findOne({ company: companyAId, category: 'Journal' });
    salesVchType = await VoucherType.findOne({ company: companyAId, category: 'Sales' });

    const [
      fixedAssetsGroup,
      cashGroup,
      bankGroup,
      debtorsGroup,
      advancesGroup,
      stockGroup,
      investmentsGroup,
      miscAssetGroup,
      capitalGroup,
      loansGroup,
      salesGroup,
      indirectExpGroup,
    ] = await Promise.all([
      AccountingGroup.findOne({ company: companyAId, name: 'Fixed Assets' }),
      AccountingGroup.findOne({ company: companyAId, name: 'Cash-in-Hand' }),
      AccountingGroup.findOne({ company: companyAId, name: 'Bank Accounts' }),
      AccountingGroup.findOne({ company: companyAId, name: 'Sundry Debtors' }),
      AccountingGroup.findOne({ company: companyAId, name: 'Loans & Advances (Asset)' }),
      AccountingGroup.findOne({ company: companyAId, name: 'Stock-in-Hand' }),
      AccountingGroup.findOne({ company: companyAId, name: 'Investments' }),
      AccountingGroup.findOne({ company: companyAId, name: 'Misc. Expenses (ASSET)' }),
      AccountingGroup.findOne({ company: companyAId, name: 'Capital Account' }),
      AccountingGroup.findOne({ company: companyAId, name: 'Loans (Liability)' }),
      AccountingGroup.findOne({ company: companyAId, name: 'Sales Accounts' }),
      AccountingGroup.findOne({ company: companyAId, name: 'Indirect Expenses' }),
    ]);

    const createLedger = async (name, groupId, openingBalance, openingBalanceType) => {
      const res = await request(app)
        .post(`/api/companies/${companyAId}/ledgers`)
        .set('Authorization', `Bearer ${companyAAdminToken}`)
        .send({ name, group: groupId, openingBalance, openingBalanceType });
      assert.equal(res.status, 201, `Failed to create ledger ${name}: ${JSON.stringify(res.body)}`);
      return res.body.data.ledger;
    };

    // Total Opening Assets = 200,000 + 40,000 + 100,000 + 60,000 + 25,000 + 75,000 + 50,000 + 10,000 = 560,000 Dr
    plantLedger = await createLedger('Plant & Machinery Test', fixedAssetsGroup._id, 200000, 'Dr');
    cashLedger = await createLedger('Petty Cash Register Test', cashGroup._id, 40000, 'Dr');
    bankLedger = await createLedger('ICICI Operating Bank Test', bankGroup._id, 100000, 'Dr');
    debtorLedger = await createLedger('Apex Debtors Test', debtorsGroup._id, 60000, 'Dr');
    advanceLedger = await createLedger('Employee Advances Test', advancesGroup._id, 25000, 'Dr');
    stockLedger = await createLedger('Finished Goods Stock Test', stockGroup._id, 75000, 'Dr');
    investmentLedger = await createLedger('Liquid Mutual Fund Test', investmentsGroup._id, 50000, 'Dr');
    miscAssetLedger = await createLedger('Deferred Expenses Test', miscAssetGroup._id, 10000, 'Dr');

    // Total Opening Liabilities & Equity = 460,000 + 100,000 = 560,000 Cr
    capitalLedger = await createLedger('Promoter Equity Test', capitalGroup._id, 460000, 'Cr');
    termLoanLedger = await createLedger('HDFC Term Loan Test', loansGroup._id, 100000, 'Cr');
    salesIncomeLedger = await createLedger('Domestic Sales Test', salesGroup._id, 0, 'Cr');
    salaryExpenseLedger = await createLedger('Staff Salaries Test', indirectExpGroup._id, 0, 'Dr');

    // Company B Ledger (must remain completely isolated)
    const compBCapGroup = await AccountingGroup.findOne({ company: companyBId, name: 'Capital Account' });
    const compBCashGroup = await AccountingGroup.findOne({ company: companyBId, name: 'Cash-in-Hand' });
    await request(app)
      .post(`/api/companies/${companyBId}/ledgers`)
      .set('Authorization', `Bearer ${companyBAdminToken}`)
      .send({ name: 'Company B Cash', group: compBCashGroup._id, openingBalance: 99999, openingBalanceType: 'Dr' });
    await request(app)
      .post(`/api/companies/${companyBId}/ledgers`)
      .set('Authorization', `Bearer ${companyBAdminToken}`)
      .send({ name: 'Company B Capital', group: compBCapGroup._id, openingBalance: 99999, openingBalanceType: 'Cr' });
  });

  after(async () => {
    await Promise.all([
      companyAId ? Company.deleteOne({ _id: companyAId }) : Promise.resolve(),
      companyBId ? Company.deleteOne({ _id: companyBId }) : Promise.resolve(),
      companyAAdminUserId ? User.deleteOne({ _id: companyAAdminUserId }) : Promise.resolve(),
      companyBAdminUserId ? User.deleteOne({ _id: companyBAdminUserId }) : Promise.resolve(),
    ]).catch(() => {});
    await disconnectDB();
  });

  test('1. Returns Closing Balance & Opening/Debit/Credit rollups for every Asset Group & Ledger', async () => {
    const res = await request(app)
      .get(`/api/companies/${companyAId}/reports/balance-sheet`)
      .set('Authorization', `Bearer ${companyAAdminToken}`);

    assert.equal(res.status, 200);
    const bs = res.body.data;

    assert.equal(bs.summary.totalAssets, 560000);
    assert.equal(bs.summary.totalLiabilities, 100000);
    assert.equal(bs.summary.totalEquity, 460000);
    assert.equal(bs.summary.difference, 0);
    assert.equal(bs.summary.isBalanced, true);

    const fixedAssets = findGroupByName(bs.assets.allGroups, 'Fixed Assets');
    const currentAssets = findGroupByName(bs.assets.allGroups, 'Current Assets');
    const cashGroup = findGroupByName(bs.assets.allGroups, 'Cash-in-Hand');
    const bankGroup = findGroupByName(bs.assets.allGroups, 'Bank Accounts');
    const debtorsGroup = findGroupByName(bs.assets.allGroups, 'Sundry Debtors');
    const advancesGroup = findGroupByName(bs.assets.allGroups, 'Loans & Advances (Asset)');
    const stockGroup = findGroupByName(bs.assets.allGroups, 'Stock-in-Hand');
    const investmentsGroup = findGroupByName(bs.assets.allGroups, 'Investments');
    const miscGroup = findGroupByName(bs.assets.allGroups, 'Misc. Expenses (ASSET)');

    assert.equal(fixedAssets.closingBalance, 200000);
    assert.equal(fixedAssets.closingBalanceType, 'Dr');
    assert.equal(fixedAssets.openingBalance, 200000);

    // Current Assets = Cash (40k) + Bank (100k) + Debtors (60k) + Advances (25k) + Stock (75k) = 300,000 Dr
    assert.equal(currentAssets.closingBalance, 300000);
    assert.equal(currentAssets.closingBalanceType, 'Dr');
    assert.equal(cashGroup.closingBalance, 40000);
    assert.equal(bankGroup.closingBalance, 100000);
    assert.equal(debtorsGroup.closingBalance, 60000);
    assert.equal(advancesGroup.closingBalance, 25000);
    assert.equal(stockGroup.closingBalance, 75000);
    assert.equal(investmentsGroup.closingBalance, 50000);
    assert.equal(miscGroup.closingBalance, 10000);
  });

  test('2. Updates Asset Closing Balances after posting vouchers across branches & financial years', async () => {
    const postVoucher = async (payload) => {
      const res = await request(app)
        .post(`/api/companies/${companyAId}/vouchers`)
        .set('Authorization', `Bearer ${companyAAdminToken}`)
        .send(payload);
      assert.equal(res.status, 201, `Failed voucher post: ${JSON.stringify(res.body)}`);
      return res.body.data.voucher;
    };

    // Voucher 1 (FY 2025-26, North Branch): Sales Revenue to Apex Debtors = 50,000
    await postVoucher({
      voucherType: salesVchType._id,
      branch: branchNorthId,
      date: '2025-10-15',
      status: 'posted',
      narration: 'Credit sale to Apex Debtors',
      entries: [
        { ledger: debtorLedger._id, type: 'Dr', amount: 50000 },
        { ledger: salesIncomeLedger._id, type: 'Cr', amount: 50000 },
      ],
    });

    // Voucher 2 (FY 2025-26, North Branch): Receipt from Apex Debtors into Bank = 30,000
    editableVoucherId = (
      await postVoucher({
        voucherType: receiptVchType._id,
        branch: branchNorthId,
        date: '2025-11-20',
        status: 'posted',
        narration: 'Part receipt from Apex Debtors',
        entries: [
          { ledger: bankLedger._id, type: 'Dr', amount: 30000 },
          { ledger: debtorLedger._id, type: 'Cr', amount: 30000 },
        ],
      })
    )._id;

    // Voucher 3 (FY 2025-26, South Branch): Staff Advance paid from Cash = 5,000, Salary expense paid from Bank = 12,000
    await postVoucher({
      voucherType: paymentVchType._id,
      branch: branchSouthId,
      date: '2026-02-10',
      status: 'posted',
      narration: 'Employee advance in cash',
      entries: [
        { ledger: advanceLedger._id, type: 'Dr', amount: 5000 },
        { ledger: cashLedger._id, type: 'Cr', amount: 5000 },
      ],
    });

    await postVoucher({
      voucherType: paymentVchType._id,
      branch: branchSouthId,
      date: '2026-03-05',
      status: 'posted',
      narration: 'Monthly salaries paid by bank',
      entries: [
        { ledger: salaryExpenseLedger._id, type: 'Dr', amount: 12000 },
        { ledger: bankLedger._id, type: 'Cr', amount: 12000 },
      ],
    });

    // Voucher 4 (FY 2026-27, South Branch): Purchase Fixed Asset by Bank = 20,000 (later cancelled)
    cancellableVoucherId = (
      await postVoucher({
        voucherType: journalVchType._id,
        branch: branchSouthId,
        date: '2026-06-01',
        status: 'posted',
        narration: 'Machinery purchase FY 26-27',
        entries: [
          { ledger: plantLedger._id, type: 'Dr', amount: 20000 },
          { ledger: bankLedger._id, type: 'Cr', amount: 20000 },
        ],
      })
    )._id;

    // Check FY 2025-26 (excludes Voucher 4 dated 2026-06-01):
    // Net Profit in FY 25-26 = Sales 50,000 - Salary 12,000 = +38,000
    // Assets:
    // - Plant: 200,000 Dr
    // - Cash: 40,000 - 5,000 = 35,000 Dr
    // - Bank: 100,000 + 30,000 - 12,000 = 118,000 Dr
    // - Debtors: 60,000 + 50,000 - 30,000 = 80,000 Dr (Open 60k, Dr 50k, Cr 30k)
    // - Advances: 25,000 + 5,000 = 30,000 Dr
    // - Stock: 75,000 Dr
    // - Investments: 50,000 Dr
    // - Misc: 10,000 Dr
    // Total Assets = 200 + 35 + 118 + 80 + 30 + 75 + 50 + 10 = 598,000
    // Total L&E = Capital (460k) + Net Profit (38k) + Loan (100k) = 598,000
    const fyRes = await request(app)
      .get(`/api/companies/${companyAId}/reports/balance-sheet?financialYear=2025-26`)
      .set('Authorization', `Bearer ${companyAAdminToken}`);

    assert.equal(fyRes.status, 200);
    const fyBs = fyRes.body.data;
    assert.equal(fyBs.summary.totalAssets, 598000);
    assert.equal(fyBs.summary.totalLiabilitiesAndEquity, 598000);
    assert.equal(fyBs.summary.difference, 0);
    assert.equal(fyBs.summary.isBalanced, true);

    const allAssetLedgersFY = flattenLedgersFromGroups(fyBs.assets.allGroups);
    const debtorsRow = allAssetLedgersFY.find((l) => l._id.toString() === debtorLedger._id.toString());
    assert.equal(debtorsRow.openingBalance, 60000);
    assert.equal(debtorsRow.totalDebit, 50000);
    assert.equal(debtorsRow.totalCredit, 30000);
    assert.equal(debtorsRow.closingBalance, 80000);
    assert.equal(debtorsRow.closingBalanceType, 'Dr');

    const currentAssetsFY = findGroupByName(fyBs.assets.allGroups, 'Current Assets');
    // Current Assets = 35k + 118k + 80k + 30k + 75k = 338,000
    assert.equal(currentAssetsFY.closingBalance, 338000);
    assert.equal(currentAssetsFY.closingBalanceType, 'Dr');
  });

  test('3. Reconciles every Asset Ledger Closing Balance identically with Trial Balance & Ledger Report', async () => {
    const [bs, tb] = await Promise.all([
      getBalanceSheet(companyAId, {}),
      getTrialBalance(companyAId, {}),
    ]);

    assert.equal(bs.summary.difference, 0);
    assert.equal(tb.summary.difference, 0);

    const tbById = new Map(tb.flatLedgers.map((l) => [l._id.toString(), l]));
    const bsAssetLedgers = flattenLedgersFromGroups(bs.assets.allGroups);
    assert.ok(bsAssetLedgers.length >= 8);

    for (const bsL of bsAssetLedgers) {
      const tbL = tbById.get(bsL._id.toString());
      assert.ok(tbL, `Missing ledger ${bsL.name} in Trial Balance`);
      assert.equal(bsL.closingBalance, tbL.closingBalance, `TB mismatch for ${bsL.name}`);
      assert.equal(bsL.closingBalanceType, tbL.closingBalanceType, `TB type mismatch for ${bsL.name}`);
      assert.equal(bsL.totalDebit, tbL.periodDebit, `Debit mismatch for ${bsL.name}`);
      assert.equal(bsL.totalCredit, tbL.periodCredit, `Credit mismatch for ${bsL.name}`);

      const lr = await getLedgerReport(companyAId, bsL._id.toString(), {});
      assert.equal(bsL.closingBalance, lr.closingBalance.amount, `LedgerReport mismatch for ${bsL.name}`);
      assert.equal(bsL.closingBalanceType, lr.closingBalance.type, `LedgerReport type mismatch for ${bsL.name}`);
    }
  });

  test('4. Updates Closing Balances accurately on voucher Edit and voucher Cancellation', async () => {
    // Edit Voucher 2 (Receipt from Apex Debtors into Bank: 30,000 -> 45,000)
    const editRes = await request(app)
      .put(`/api/companies/${companyAId}/vouchers/${editableVoucherId}`)
      .set('Authorization', `Bearer ${companyAAdminToken}`)
      .send({
        entries: [
          { ledger: bankLedger._id, type: 'Dr', amount: 45000 },
          { ledger: debtorLedger._id, type: 'Cr', amount: 45000 },
        ],
      });
    assert.equal(editRes.status, 200);

    // Cancel Voucher 4 (Plant Machinery purchase 20,000)
    const cancelRes = await request(app)
      .post(`/api/companies/${companyAId}/vouchers/${cancellableVoucherId}/cancel`)
      .set('Authorization', `Bearer ${companyAAdminToken}`)
      .send({ reason: 'Test reversal verification' });
    assert.equal(cancelRes.status, 200);

    const bsAfter = await getBalanceSheet(companyAId, {});
    assert.equal(bsAfter.summary.isBalanced, true);
    assert.equal(bsAfter.summary.difference, 0);
    assert.equal(bsAfter.summary.totalAssets, 598000);

    const assetLedgersAfter = flattenLedgersFromGroups(bsAfter.assets.allGroups);
    const plantAfter = assetLedgersAfter.find((l) => l._id.toString() === plantLedger._id.toString());
    const bankAfter = assetLedgersAfter.find((l) => l._id.toString() === bankLedger._id.toString());
    const debtorsAfter = assetLedgersAfter.find((l) => l._id.toString() === debtorLedger._id.toString());

    // Plant reverted to 200,000 Dr after cancel
    assert.equal(plantAfter.closingBalance, 200000);
    // Bank: 100k + 45k - 12k = 133,000 Dr
    assert.equal(bankAfter.closingBalance, 133000);
    // Debtors: 60k + 50k - 45k = 65,000 Dr
    assert.equal(debtorsAfter.closingBalance, 65000);
  });

  test('5. Enforces Branch filtering and Company isolation on Balance Sheet', async () => {
    // North Branch only includes Voucher 1 (Debtors +50k, Sales +50k) & edited Voucher 2 (Bank +45k, Debtors -45k)
    const branchRes = await request(app)
      .get(`/api/companies/${companyAId}/reports/balance-sheet?branch=${branchNorthId}`)
      .set('Authorization', `Bearer ${companyAAdminToken}`);

    assert.equal(branchRes.status, 200);
    const branchBs = branchRes.body.data;
    assert.equal(branchBs.summary.isBalanced, true);
    assert.equal(branchBs.summary.difference, 0);

    const northLedgers = flattenLedgersFromGroups(branchBs.assets.allGroups);
    const bankNorth = northLedgers.find((l) => l._id.toString() === bankLedger._id.toString());
    assert.equal(bankNorth.totalDebit, 45000);
    assert.equal(bankNorth.totalCredit, 0);
    assert.equal(bankNorth.closingBalance, 145000);

    // Company B remains untouched (Assets = 99,999, Equity = 99,999)
    const compBRes = await request(app)
      .get(`/api/companies/${companyBId}/reports/balance-sheet`)
      .set('Authorization', `Bearer ${companyBAdminToken}`);
    assert.equal(compBRes.status, 200);
    assert.equal(compBRes.body.data.summary.totalAssets, 99999);
    assert.equal(compBRes.body.data.summary.totalLiabilitiesAndEquity, 99999);
    assert.equal(compBRes.body.data.summary.difference, 0);
  });
});
