import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { ensureDefaultRoles } from '../src/services/bootstrapService.js';
import { getAllRegisteredPermissions } from '../src/config/modulesRegistry.js';
import Company from '../src/models/Company.js';
import Branch from '../src/models/Branch.js';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import AccountingGroup from '../src/models/AccountingGroup.js';
import Ledger from '../src/models/Ledger.js';
import CostCategory from '../src/models/CostCategory.js';
import CostCentre from '../src/models/CostCentre.js';
import Customer from '../src/models/Customer.js';
import Vendor from '../src/models/Vendor.js';
import GstConfiguration from '../src/models/GstConfiguration.js';
import VoucherType from '../src/models/VoucherType.js';
import Voucher from '../src/models/Voucher.js';
import Transaction from '../src/models/Transaction.js';
import Budget from '../src/models/Budget.js';
import { generateToken } from '../src/utils/token.js';
import { seedCompanyPredefinedGroups } from '../src/services/accountingGroupService.js';
import { seedCompanyPredefinedLedgers } from '../src/services/ledgerService.js';
import { seedCompanyPredefinedVoucherTypes } from '../src/services/voucherTypeService.js';

const TEST_DB_URI =
  process.env.MONGODB_URI_TEST || 'mongodb://127.0.0.1:27017/fids_isolation_audit_test';

describe('Company Isolation - Accounting Module Security Audit', () => {
  const ts = Date.now();
  let accountantAToken;
  let accountantBToken;
  let branchRestrictedAToken;
  let multiCompanyToken;
  let superAdminToken;

  let auditRole;
  let superAdminUser;
  let accountantAUser;
  let accountantBUser;
  let branchRestrictedAUser;
  let multiCompanyUser;

  let companyA;
  let companyB;
  let branchA1;
  let branchA2;
  let branchB1;

  let ledgerA;
  let ledgerB;
  let bankLedgerA;
  let bankLedgerB;
  let cashLedgerA;
  let cashLedgerB;
  let expenseLedgerA;
  let expenseLedgerB;
  let groupA;
  let groupB;

  let costCatA;
  let costCatB;
  let costCentreA;
  let costCentreB;
  let customerB;
  let vendorB;
  let gstConfigB;
  let voucherA;
  let voucherB;

  before(async () => {
    await connectDB(TEST_DB_URI);
    await ensureDefaultRoles();

    const superRole = await Role.findOne({ key: 'super_admin' });
    const accountingPermissions = getAllRegisteredPermissions().filter(
      (p) => !p.startsWith('breeder')
    );

    auditRole = await Role.create({
      name: `Audit Accountant ${ts}`,
      key: `audit_accountant_${ts}`,
      permissions: accountingPermissions,
      status: 'active',
    });

    superAdminUser = await User.findOne({ email: 'admin@fids.local' }).populate('roles');
    if (!superAdminUser) {
      superAdminUser = await User.create({
        name: 'Audit Super Admin',
        email: 'admin@fids.local',
        passwordHash: 'hashed_pw_placeholder_12345',
        roles: [superRole._id],
        status: 'active',
      });
    }
    superAdminToken = generateToken(superAdminUser);

    companyA = await Company.create({
      name: `Isolation Audit Co A ${ts}`,
      mailingName: `Isolation Audit Co A ${ts}`,
      country: 'India',
      state: 'Maharashtra',
      financialYearFrom: new Date('2026-04-01'),
      booksBeginningFrom: new Date('2026-04-01'),
      status: 'active',
    });

    companyB = await Company.create({
      name: `Isolation Audit Co B ${ts}`,
      mailingName: `Isolation Audit Co B ${ts}`,
      country: 'India',
      state: 'Karnataka',
      financialYearFrom: new Date('2026-04-01'),
      booksBeginningFrom: new Date('2026-04-01'),
      status: 'active',
    });

    branchA1 = await Branch.create({
      company: companyA._id,
      name: 'Company A Main Branch',
      code: `BA1${ts % 10000}`,
      status: 'active',
      isPrimary: true,
    });

    branchA2 = await Branch.create({
      company: companyA._id,
      name: 'Company A Secondary Branch',
      code: `BA2${ts % 10000}`,
      status: 'active',
    });

    branchB1 = await Branch.create({
      company: companyB._id,
      name: 'Company B Main Branch',
      code: `BB1${ts % 10000}`,
      status: 'active',
      isPrimary: true,
    });

    accountantAUser = await User.create({
      name: 'Accountant A',
      email: `acct_a_${ts}@fids.local`,
      passwordHash: 'hashed_pw_placeholder_12345',
      roles: [auditRole._id],
      assignedCompanies: [companyA._id],
      assignedBranches: [branchA1._id, branchA2._id],
      defaultBranch: branchA1._id,
      allBranchesAccess: true,
      status: 'active',
    });

    accountantBUser = await User.create({
      name: 'Accountant B',
      email: `acct_b_${ts}@fids.local`,
      passwordHash: 'hashed_pw_placeholder_12345',
      roles: [auditRole._id],
      assignedCompanies: [companyB._id],
      assignedBranches: [branchB1._id],
      defaultBranch: branchB1._id,
      allBranchesAccess: true,
      status: 'active',
    });

    branchRestrictedAUser = await User.create({
      name: 'Branch Restricted Accountant A',
      email: `acct_a_br_${ts}@fids.local`,
      passwordHash: 'hashed_pw_placeholder_12345',
      roles: [auditRole._id],
      assignedCompanies: [companyA._id],
      assignedBranches: [branchA1._id],
      defaultBranch: branchA1._id,
      allBranchesAccess: false,
      status: 'active',
    });

    multiCompanyUser = await User.create({
      name: 'Multi Company Accountant',
      email: `acct_multi_${ts}@fids.local`,
      passwordHash: 'hashed_pw_placeholder_12345',
      roles: [auditRole._id],
      assignedCompanies: [companyA._id, companyB._id],
      assignedBranches: [branchA1._id, branchB1._id],
      defaultBranch: branchA1._id,
      allBranchesAccess: true,
      status: 'active',
    });

    accountantAToken = generateToken(accountantAUser);
    accountantBToken = generateToken(accountantBUser);
    branchRestrictedAToken = generateToken(branchRestrictedAUser);
    multiCompanyToken = generateToken(multiCompanyUser);

    await Promise.all([
      seedCompanyPredefinedGroups(companyA._id),
      seedCompanyPredefinedGroups(companyB._id),
    ]);
    await Promise.all([
      seedCompanyPredefinedLedgers(companyA._id),
      seedCompanyPredefinedLedgers(companyB._id),
      seedCompanyPredefinedVoucherTypes(companyA._id),
      seedCompanyPredefinedVoucherTypes(companyB._id),
    ]);

    const [
      debtorsA,
      debtorsB,
      bankGroupA,
      bankGroupB,
      expGroupA,
      expGroupB,
      cashLedA,
      cashLedB,
    ] = await Promise.all([
      AccountingGroup.findOne({ company: companyA._id, name: 'Sundry Debtors' }),
      AccountingGroup.findOne({ company: companyB._id, name: 'Sundry Debtors' }),
      AccountingGroup.findOne({ company: companyA._id, name: 'Bank Accounts' }),
      AccountingGroup.findOne({ company: companyB._id, name: 'Bank Accounts' }),
      AccountingGroup.findOne({ company: companyA._id, name: 'Indirect Expenses' }),
      AccountingGroup.findOne({ company: companyB._id, name: 'Indirect Expenses' }),
      Ledger.findOne({ company: companyA._id, name: 'Cash' }),
      Ledger.findOne({ company: companyB._id, name: 'Cash' }),
    ]);

    groupA = expGroupA;
    groupB = expGroupB;
    cashLedgerA = cashLedA;
    cashLedgerB = cashLedB;

    ledgerA = await Ledger.create({
      company: companyA._id,
      branch: branchA1._id,
      name: `Alpha Customer Ledger ${ts}`,
      group: debtorsA._id,
      openingBalance: 1000,
      openingBalanceType: 'Dr',
      status: 'active',
    });

    ledgerB = await Ledger.create({
      company: companyB._id,
      branch: branchB1._id,
      name: `Beta Secret Customer Ledger ${ts}`,
      group: debtorsB._id,
      openingBalance: 55000,
      openingBalanceType: 'Dr',
      status: 'active',
    });

    bankLedgerA = await Ledger.create({
      company: companyA._id,
      branch: branchA1._id,
      name: `Alpha Bank Account ${ts}`,
      group: bankGroupA._id,
      openingBalance: 25000,
      openingBalanceType: 'Dr',
      status: 'active',
    });

    bankLedgerB = await Ledger.create({
      company: companyB._id,
      branch: branchB1._id,
      name: `Beta Secret Bank ${ts}`,
      group: bankGroupB._id,
      openingBalance: 999000,
      openingBalanceType: 'Dr',
      status: 'active',
    });

    expenseLedgerA = await Ledger.create({
      company: companyA._id,
      branch: branchA1._id,
      name: `Alpha Expense ${ts}`,
      group: expGroupA._id,
      status: 'active',
    });

    expenseLedgerB = await Ledger.create({
      company: companyB._id,
      branch: branchB1._id,
      name: `Beta Secret Expense ${ts}`,
      group: expGroupB._id,
      status: 'active',
    });

    costCatA = await CostCategory.create({
      company: companyA._id,
      name: `Alpha Cost Cat ${ts}`,
      code: `CCA${ts % 10000}`,
      status: 'active',
    });

    costCatB = await CostCategory.create({
      company: companyB._id,
      name: `Beta Secret Cost Cat ${ts}`,
      code: `CCB${ts % 10000}`,
      status: 'active',
    });

    costCentreA = await CostCentre.create({
      company: companyA._id,
      branch: branchA1._id,
      name: `Alpha Cost Centre ${ts}`,
      code: `CTRA${ts % 10000}`,
      category: costCatA._id,
      status: 'active',
    });

    costCentreB = await CostCentre.create({
      company: companyB._id,
      branch: branchB1._id,
      name: `Beta Secret Cost Centre ${ts}`,
      code: `CTRB${ts % 10000}`,
      category: costCatB._id,
      status: 'active',
    });

    customerB = await Customer.create({
      companyId: companyB._id,
      branchId: branchB1._id,
      customerCode: `CUSB${ts % 10000}`,
      customerName: `Beta Secret Customer ${ts}`,
      ledgerId: ledgerB._id,
      status: 'Active',
    });

    vendorB = await Vendor.create({
      companyId: companyB._id,
      branchId: branchB1._id,
      vendorCode: `VENB${ts % 10000}`,
      vendorName: `Beta Secret Vendor ${ts}`,
      status: 'Active',
    });

    gstConfigB = await GstConfiguration.create({
      companyId: companyB._id,
      taxCode: `GST18B${ts % 1000}`,
      taxName: `Beta Secret GST 18%`,
      gstRate: 18,
      cgstRate: 9,
      sgstRate: 9,
      igstRate: 18,
      status: 'Active',
    });

    const [vtPaymentA, vtPaymentB] = await Promise.all([
      VoucherType.findOne({ company: companyA._id, category: 'Payment' }),
      VoucherType.findOne({ company: companyB._id, category: 'Payment' }),
    ]);

    voucherA = await Voucher.create({
      company: companyA._id,
      branch: branchA1._id,
      voucherType: vtPaymentA._id,
      voucherNumber: `PAY-A-${ts % 10000}`,
      date: new Date('2026-04-10'),
      narration: 'Alpha confidential payment',
      totalDebit: 500,
      totalCredit: 500,
      status: 'posted',
      entries: [
        { ledger: expenseLedgerA._id, type: 'Dr', amount: 500 },
        { ledger: cashLedgerA._id, type: 'Cr', amount: 500 },
      ],
      createdBy: accountantAUser._id,
    });

    voucherB = await Voucher.create({
      company: companyB._id,
      branch: branchB1._id,
      voucherType: vtPaymentB._id,
      voucherNumber: `PAY-B-${ts % 10000}`,
      date: new Date('2026-04-10'),
      narration: 'Beta top-secret payout',
      totalDebit: 77777,
      totalCredit: 77777,
      status: 'posted',
      entries: [
        { ledger: expenseLedgerB._id, type: 'Dr', amount: 77777 },
        { ledger: cashLedgerB._id, type: 'Cr', amount: 77777 },
      ],
      createdBy: accountantBUser._id,
    });

    await Transaction.create({
      company: companyB._id,
      branch: branchB1._id,
      date: new Date('2026-04-10'),
      type: 'payment',
      voucherType: vtPaymentB._id,
      status: 'posted',
      referenceNumber: voucherB.voucherNumber,
      description: 'Beta secret tx',
      createdBy: accountantBUser._id,
    });
  });

  after(async () => {
    const companyIds = [companyA?._id, companyB?._id].filter(Boolean);
    if (companyIds.length > 0) {
      await Promise.all([
        Transaction.deleteMany({ company: { $in: companyIds } }),
        Voucher.deleteMany({ company: { $in: companyIds } }),
        VoucherType.deleteMany({ company: { $in: companyIds } }),
        Budget.deleteMany({ company: { $in: companyIds } }),
        CostCentre.deleteMany({ company: { $in: companyIds } }),
        CostCategory.deleteMany({ company: { $in: companyIds } }),
        Customer.deleteMany({ companyId: { $in: companyIds } }),
        Vendor.deleteMany({ companyId: { $in: companyIds } }),
        GstConfiguration.deleteMany({ companyId: { $in: companyIds } }),
        Ledger.deleteMany({ company: { $in: companyIds } }),
        AccountingGroup.deleteMany({ company: { $in: companyIds } }),
        Branch.deleteMany({ company: { $in: companyIds } }),
        Company.deleteMany({ _id: { $in: companyIds } }),
      ]);
    }
    await User.deleteMany({
      _id: {
        $in: [
          accountantAUser?._id,
          accountantBUser?._id,
          branchRestrictedAUser?._id,
          multiCompanyUser?._id,
        ].filter(Boolean),
      },
    });
    if (auditRole?._id) await Role.findByIdAndDelete(auditRole._id);
    await disconnectDB();
  });

  function assertBlocked(res, secretStrings = []) {
    assert.ok(
      [400, 403, 404].includes(res.statusCode),
      `Expected 400/403/404 but got ${res.statusCode}: ${JSON.stringify(res.body)}`
    );
    const serialized = JSON.stringify(res.body || {});
    for (const secret of secretStrings) {
      if (secret) {
        assert.ok(
          !serialized.includes(String(secret)),
          `Response leaked cross-company secret "${secret}" in body: ${serialized}`
        );
      }
    }
  }

  test('1. Cost Category IDOR: Accountant A cannot GET, PUT, PATCH status, or DELETE Company B Cost Category', async () => {
    const getRes = await request(app)
      .get(`/api/companies/${companyA._id}/cost-categories/${costCatB._id}`)
      .set('Authorization', `Bearer ${accountantAToken}`);
    assertBlocked(getRes, [costCatB.name, costCatB.code]);

    const putRes = await request(app)
      .put(`/api/companies/${companyA._id}/cost-categories/${costCatB._id}`)
      .set('Authorization', `Bearer ${accountantAToken}`)
      .send({ name: 'HIJACKED CAT B' });
    assertBlocked(putRes, [costCatB.name]);

    const patchRes = await request(app)
      .patch(`/api/companies/${companyA._id}/cost-categories/${costCatB._id}/status`)
      .set('Authorization', `Bearer ${accountantAToken}`)
      .send({ status: 'inactive' });
    assertBlocked(patchRes, [costCatB.name]);

    const delRes = await request(app)
      .delete(`/api/companies/${companyA._id}/cost-categories/${costCatB._id}`)
      .set('Authorization', `Bearer ${accountantAToken}`);
    assertBlocked(delRes);

    const stillInDb = await CostCategory.findById(costCatB._id);
    assert.ok(stillInDb, 'Company B CostCategory must still exist');
    assert.equal(stillInDb.name, costCatB.name, 'Company B CostCategory must not be modified');
    assert.equal(stillInDb.status, 'active', 'Company B CostCategory status must not be modified');
  });

  test('2. Cost Centre IDOR & Cross-Company Branch/Parent: Accountant A cannot access or link Company B Cost Centre', async () => {
    const getRes = await request(app)
      .get(`/api/companies/${companyA._id}/cost-centres/${costCentreB._id}`)
      .set('Authorization', `Bearer ${accountantAToken}`);
    assertBlocked(getRes, [costCentreB.name, costCentreB.code]);

    const putRes = await request(app)
      .put(`/api/companies/${companyA._id}/cost-centres/${costCentreB._id}`)
      .set('Authorization', `Bearer ${accountantAToken}`)
      .send({ name: 'HIJACKED CC B' });
    assertBlocked(putRes, [costCentreB.name]);

    const patchRes = await request(app)
      .patch(`/api/companies/${companyA._id}/cost-centres/${costCentreB._id}/status`)
      .set('Authorization', `Bearer ${accountantAToken}`)
      .send({ status: 'inactive' });
    assertBlocked(patchRes, [costCentreB.name]);

    const delRes = await request(app)
      .delete(`/api/companies/${companyA._id}/cost-centres/${costCentreB._id}`)
      .set('Authorization', `Bearer ${accountantAToken}`);
    assertBlocked(delRes);

    const crossParentRes = await request(app)
      .post(`/api/companies/${companyA._id}/cost-centres`)
      .set('Authorization', `Bearer ${accountantAToken}`)
      .send({
        name: 'Cross Parent Attack',
        code: 'CPA01',
        category: costCatA._id,
        parent: costCentreB._id,
        branch: branchB1._id,
      });
    assertBlocked(crossParentRes, [costCentreB.name, branchB1.name]);

    const stillInDb = await CostCentre.findById(costCentreB._id);
    assert.ok(stillInDb, 'Company B CostCentre must still exist');
    assert.equal(stillInDb.name, costCentreB.name);
  });

  test('3. Dual-mounted Query-Param Auth Bypass (without X-Company-Id header): blocks ?companyId=CompanyB', async () => {
    const endpoints = [
      `/api/bill-allocations/parties/${ledgerB._id}/history?companyId=${companyB._id}`,
      `/api/gst-configurations?companyId=${companyB._id}`,
      `/api/customers?companyId=${companyB._id}`,
      `/api/customers/${customerB._id}?companyId=${companyB._id}`,
      `/api/vendors?companyId=${companyB._id}`,
      `/api/vendors/${vendorB._id}?companyId=${companyB._id}`,
      `/api/receivable-invoices?companyId=${companyB._id}`,
      `/api/vendor-bills?companyId=${companyB._id}`,
      `/api/service-order-records?companyId=${companyB._id}`,
    ];

    for (const url of endpoints) {
      const res = await request(app)
        .get(url)
        .set('Authorization', `Bearer ${accountantAToken}`);
      assertBlocked(res, [
        customerB.customerName,
        vendorB.vendorName,
        gstConfigB.taxName,
        ledgerB.name,
      ]);
    }

    // Flat non-company-prefixed CostCategory & CostCentre without header or with Company B queryId
    const flatCatRes = await request(app)
      .get(`/api/cost-categories/${costCatB._id}`)
      .set('Authorization', `Bearer ${accountantAToken}`)
      .set('X-Company-Id', String(companyA._id));
    assertBlocked(flatCatRes, [costCatB.name]);

    const flatCatNoHeader = await request(app)
      .get(`/api/cost-categories/${costCatB._id}?companyId=${companyB._id}`)
      .set('Authorization', `Bearer ${accountantAToken}`);
    assertBlocked(flatCatNoHeader, [costCatB.name]);
  });

  test('4. Company ID mismatch manipulation (Company A in route param + Company B in query/body/header) & /api/transactions', async () => {
    const queryMismatch = await request(app)
      .get(`/api/companies/${companyA._id}/ledgers?companyId=${companyB._id}`)
      .set('Authorization', `Bearer ${accountantAToken}`);
    assertBlocked(queryMismatch, [ledgerB.name]);

    const headerMismatch = await request(app)
      .get(`/api/companies/${companyA._id}/reports/trial-balance`)
      .set('Authorization', `Bearer ${accountantAToken}`)
      .set('X-Company-Id', String(companyB._id));
    assertBlocked(headerMismatch, [ledgerB.name]);

    const txRes = await request(app)
      .post('/api/transactions')
      .set('Authorization', `Bearer ${accountantAToken}`)
      .send({
        company: companyB._id,
        date: '2026-04-12',
        type: 'journal',
        description: 'Unauthorized cross-company transaction',
      });
    assertBlocked(txRes);

    const txGetRes = await request(app)
      .get(`/api/companies/${companyB._id}/transactions/last-entry-date`)
      .set('Authorization', `Bearer ${accountantAToken}`);
    assertBlocked(txGetRes);
  });

  test('5. Ledger & Voucher IDOR + Cross-Company Reference Poisoning', async () => {
    // Ledger ID swapping
    const getLedB = await request(app)
      .get(`/api/companies/${companyA._id}/ledgers/${ledgerB._id}`)
      .set('Authorization', `Bearer ${accountantAToken}`);
    assertBlocked(getLedB, [ledgerB.name, '55000']);

    const patchLedB = await request(app)
      .patch(`/api/companies/${companyA._id}/ledgers/${ledgerB._id}`)
      .set('Authorization', `Bearer ${accountantAToken}`)
      .send({ name: 'HIJACKED LEDGER B' });
    assertBlocked(patchLedB, [ledgerB.name]);

    const delLedB = await request(app)
      .delete(`/api/companies/${companyA._id}/ledgers/${ledgerB._id}`)
      .set('Authorization', `Bearer ${accountantAToken}`);
    assertBlocked(delLedB);

    // Cross-company branch/groupMapping injection in createLedger
    const crossBranchLed = await request(app)
      .post(`/api/companies/${companyA._id}/ledgers`)
      .set('Authorization', `Bearer ${accountantAToken}`)
      .send({
        name: `Cross Branch Ledger ${ts}`,
        group: groupA._id,
        branch: branchB1._id,
      });
    assertBlocked(crossBranchLed, [branchB1.name]);

    const crossGroupMapLed = await request(app)
      .post(`/api/companies/${companyA._id}/ledgers`)
      .set('Authorization', `Bearer ${accountantAToken}`)
      .send({
        name: `Cross GroupMap Ledger ${ts}`,
        group: groupA._id,
        groupMapping: { debitGroup: groupB._id },
      });
    assertBlocked(crossGroupMapLed);

    // Voucher ID swapping
    const getVouB = await request(app)
      .get(`/api/companies/${companyA._id}/vouchers/${voucherB._id}`)
      .set('Authorization', `Bearer ${accountantAToken}`);
    assertBlocked(getVouB, [voucherB.voucherNumber, voucherB.narration, '77777']);

    const delVouB = await request(app)
      .delete(`/api/companies/${companyA._id}/vouchers/${voucherB._id}`)
      .set('Authorization', `Bearer ${accountantAToken}`);
    assertBlocked(delVouB);

    // Cross-company bankAccount poisoning in createVoucher
    const vtA = await VoucherType.findOne({ company: companyA._id, category: 'Payment' });
    const crossBankVou = await request(app)
      .post(`/api/companies/${companyA._id}/vouchers`)
      .set('Authorization', `Bearer ${accountantAToken}`)
      .send({
        voucherType: vtA._id,
        date: '2026-04-12',
        bankAccount: bankLedgerB._id,
        entries: [
          { ledger: expenseLedgerA._id, type: 'Dr', amount: 100 },
          { ledger: cashLedgerA._id, type: 'Cr', amount: 100 },
        ],
      });
    assertBlocked(crossBankVou, [bankLedgerB.name]);
  });

  test('6. Reports, Cash/Bank Book, Outstanding & Budgets Cross-Company Isolation', async () => {
    const compBReportUrls = [
      `/api/companies/${companyB._id}/reports/trial-balance`,
      `/api/companies/${companyB._id}/reports/profit-loss`,
      `/api/companies/${companyB._id}/reports/balance-sheet`,
      `/api/companies/${companyB._id}/reports/day-book`,
      `/api/companies/${companyB._id}/reports/cash-flow`,
      `/api/companies/${companyB._id}/outstanding/receivables`,
      `/api/companies/${companyB._id}/outstanding/payables`,
      `/api/companies/${companyB._id}/banking/reports/cash-book`,
      `/api/companies/${companyB._id}/banking/reports/bank-book`,
      `/api/companies/${companyB._id}/budgets`,
    ];

    for (const url of compBReportUrls) {
      const res = await request(app)
        .get(url)
        .set('Authorization', `Bearer ${accountantAToken}`);
      assertBlocked(res, [ledgerB.name, bankLedgerB.name, voucherB.voucherNumber, '77777', '999000']);
    }

    // Swapping ledgerId in Company A cash-book / bank-book / ledger report to Company B ledger
    const cashBookSwap = await request(app)
      .get(`/api/companies/${companyA._id}/banking/reports/cash-book?ledgerId=${cashLedgerB._id}`)
      .set('Authorization', `Bearer ${accountantAToken}`);
    assertBlocked(cashBookSwap, ['77777']);

    const bankBookSwap = await request(app)
      .get(`/api/companies/${companyA._id}/banking/reports/bank-book?ledgerId=${bankLedgerB._id}`)
      .set('Authorization', `Bearer ${accountantAToken}`);
    assertBlocked(bankBookSwap, [bankLedgerB.name, '999000']);

    const ledReportSwap = await request(app)
      .get(`/api/companies/${companyA._id}/reports/ledger/${ledgerB._id}`)
      .set('Authorization', `Bearer ${accountantAToken}`);
    assertBlocked(ledReportSwap, [ledgerB.name, '55000']);

    // Cross-company ledger in Budget creation inside Company A
    const crossBudget = await request(app)
      .post(`/api/companies/${companyA._id}/budgets`)
      .set('Authorization', `Bearer ${accountantAToken}`)
      .send({
        name: `Cross Budget ${ts}`,
        financialYear: '2026-2027',
        startDate: '2026-04-01',
        endDate: '2027-03-31',
        allocations: [{ allocationType: 'ledger', ledger: expenseLedgerB._id, amount: 1000 }],
      });
    assertBlocked(crossBudget, [expenseLedgerB.name]);
  });

  test('7. Branch-level isolation & Legitimate Company A / Multi-Company / Super Admin Access', async () => {
    // Branch-restricted Accountant A (assigned ONLY branchA1) cannot query branchA2
    const crossBranchRes = await request(app)
      .get(`/api/companies/${companyA._id}/vouchers?branchId=${branchA2._id}`)
      .set('Authorization', `Bearer ${branchRestrictedAToken}`);
    assertBlocked(crossBranchRes);

    // Legitimate Company A access by Accountant A
    const legLedgers = await request(app)
      .get(`/api/companies/${companyA._id}/ledgers`)
      .set('Authorization', `Bearer ${accountantAToken}`);
    assert.equal(legLedgers.statusCode, 200);
    assert.ok(!JSON.stringify(legLedgers.body).includes(ledgerB.name));

    const legTrialBal = await request(app)
      .get(`/api/companies/${companyA._id}/reports/trial-balance`)
      .set('Authorization', `Bearer ${accountantAToken}`);
    assert.equal(legTrialBal.statusCode, 200);
    assert.ok(!JSON.stringify(legTrialBal.body).includes(ledgerB.name));

    const legCat = await request(app)
      .get(`/api/companies/${companyA._id}/cost-categories/${costCatA._id}`)
      .set('Authorization', `Bearer ${accountantAToken}`);
    assert.equal(legCat.statusCode, 200);

    // Legitimate Multi-Company Accountant can read both A and B
    const multiA = await request(app)
      .get(`/api/companies/${companyA._id}/ledgers/${ledgerA._id}`)
      .set('Authorization', `Bearer ${multiCompanyToken}`);
    assert.equal(multiA.statusCode, 200);

    const multiB = await request(app)
      .get(`/api/companies/${companyB._id}/ledgers/${ledgerB._id}`)
      .set('Authorization', `Bearer ${multiCompanyToken}`);
    assert.equal(multiB.statusCode, 200);

    // Super Admin retains platform-level company management access
    const superCompRes = await request(app)
      .get('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(superCompRes.statusCode, 200);
  });

  test('8. Accounting Module End-to-End Regression (CRUD, Vouchers, Banking, Reports for Company A & B)', async () => {
    // A. Ledger CRUD inside Company A
    const ledCreate = await request(app)
      .post(`/api/companies/${companyA._id}/ledgers`)
      .set('Authorization', `Bearer ${accountantAToken}`)
      .send({
        name: `Reg Test Expense ${ts}`,
        group: groupA._id,
        branch: branchA1._id,
        openingBalance: 0,
        openingBalanceType: 'Dr',
      });
    assert.equal(ledCreate.statusCode, 201);
    const createdLedgerId = ledCreate.body.data.ledger._id;

    const ledGet = await request(app)
      .get(`/api/companies/${companyA._id}/ledgers/${createdLedgerId}`)
      .set('Authorization', `Bearer ${accountantAToken}`);
    assert.equal(ledGet.statusCode, 200);

    const ledUpd = await request(app)
      .patch(`/api/companies/${companyA._id}/ledgers/${createdLedgerId}`)
      .set('Authorization', `Bearer ${accountantAToken}`)
      .send({ description: 'Updated regression ledger' });
    assert.equal(ledUpd.statusCode, 200);

    const ledDel = await request(app)
      .delete(`/api/companies/${companyA._id}/ledgers/${createdLedgerId}`)
      .set('Authorization', `Bearer ${accountantAToken}`);
    assert.equal(ledDel.statusCode, 200);

    // B. Cost Category & Cost Centre CRUD inside Company A
    const catCreate = await request(app)
      .post(`/api/companies/${companyA._id}/cost-categories`)
      .set('Authorization', `Bearer ${accountantAToken}`)
      .send({ name: `Reg Cat ${ts}`, code: `RCAT${ts % 1000}` });
    assert.equal(catCreate.statusCode, 201);
    const createdCatId = catCreate.body.data.category._id;

    const ccCreate = await request(app)
      .post(`/api/companies/${companyA._id}/cost-centres`)
      .set('Authorization', `Bearer ${accountantAToken}`)
      .send({
        name: `Reg Centre ${ts}`,
        code: `RCC${ts % 1000}`,
        category: createdCatId,
        branch: branchA1._id,
      });
    assert.equal(ccCreate.statusCode, 201);
    const createdCcId = ccCreate.body.data.centre._id;

    const ccDel = await request(app)
      .delete(`/api/companies/${companyA._id}/cost-centres/${createdCcId}`)
      .set('Authorization', `Bearer ${accountantAToken}`);
    assert.equal(ccDel.statusCode, 200);

    const catDel = await request(app)
      .delete(`/api/companies/${companyA._id}/cost-categories/${createdCatId}`)
      .set('Authorization', `Bearer ${accountantAToken}`);
    assert.equal(catDel.statusCode, 200);

    // C. Voucher Creation, Update, & Transactions endpoint
    const vtPaymentA = await VoucherType.findOne({ company: companyA._id, category: 'Payment' });
    const vouCreate = await request(app)
      .post(`/api/companies/${companyA._id}/vouchers`)
      .set('Authorization', `Bearer ${accountantAToken}`)
      .send({
        voucherType: vtPaymentA._id,
        branch: branchA1._id,
        date: '2026-04-15',
        narration: 'Regression payment voucher',
        entries: [
          { ledger: expenseLedgerA._id, type: 'Dr', amount: 250 },
          { ledger: cashLedgerA._id, type: 'Cr', amount: 250 },
        ],
      });
    assert.equal(vouCreate.statusCode, 201);
    const createdVouId = vouCreate.body.data.voucher._id;

    const vouGet = await request(app)
      .get(`/api/companies/${companyA._id}/vouchers/${createdVouId}`)
      .set('Authorization', `Bearer ${accountantAToken}`);
    assert.equal(vouGet.statusCode, 200);

    const txCreate = await request(app)
      .post('/api/transactions')
      .set('Authorization', `Bearer ${accountantAToken}`)
      .send({
        company: companyA._id,
        branch: branchA1._id,
        date: '2026-04-15',
        type: 'journal',
        description: 'Valid Company A tx',
      });
    assert.equal(txCreate.statusCode, 201);

    // D. Financial Reports, Banking Books, Outstanding, Dual-mounted Routes & Budget
    const validGets = [
      `/api/companies/${companyA._id}/accounting-groups`,
      `/api/companies/${companyA._id}/reports/trial-balance`,
      `/api/companies/${companyA._id}/reports/profit-loss`,
      `/api/companies/${companyA._id}/reports/balance-sheet`,
      `/api/companies/${companyA._id}/reports/day-book`,
      `/api/companies/${companyA._id}/reports/cash-flow`,
      `/api/companies/${companyA._id}/reports/ledger/${expenseLedgerA._id}`,
      `/api/companies/${companyA._id}/banking/reports/cash-book?ledgerId=${cashLedgerA._id}`,
      `/api/companies/${companyA._id}/banking/reports/bank-book?ledgerId=${bankLedgerA._id}`,
      `/api/companies/${companyA._id}/outstanding/receivables`,
      `/api/companies/${companyA._id}/outstanding/payables`,
      `/api/gst-configurations?companyId=${companyA._id}`,
      `/api/customers?companyId=${companyA._id}`,
      `/api/vendors?companyId=${companyA._id}`,
      `/api/bill-allocations/parties/${ledgerA._id}/history?companyId=${companyA._id}`,
      `/api/transactions?company=${companyA._id}`,
    ];

    for (const url of validGets) {
      const res = await request(app)
        .get(url)
        .set('Authorization', `Bearer ${accountantAToken}`);
      assert.equal(res.statusCode, 200, `Expected 200 for ${url}, got ${res.statusCode}`);
      const serialized = JSON.stringify(res.body);
      assert.ok(
        !serialized.includes(ledgerB.name) &&
          !serialized.includes(voucherB.voucherNumber) &&
          !serialized.includes('77777'),
        `Company B data leaked in ${url}`
      );
    }

    // E. Accountant B still sees ONLY Company B records
    const compBLedgers = await request(app)
      .get(`/api/companies/${companyB._id}/ledgers`)
      .set('Authorization', `Bearer ${accountantBToken}`);
    assert.equal(compBLedgers.statusCode, 200);
    const bodyB = JSON.stringify(compBLedgers.body);
    assert.ok(bodyB.includes(ledgerB.name));
    assert.ok(!bodyB.includes(ledgerA.name));
  });
});
