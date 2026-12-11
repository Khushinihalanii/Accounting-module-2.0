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
import Vendor from '../src/models/Vendor.js';
import VoucherType from '../src/models/VoucherType.js';
import Voucher from '../src/models/Voucher.js';
import VendorBill from '../src/models/VendorBill.js';
import TdsConfiguration from '../src/models/TdsConfiguration.js';
import ManualBillAllocation from '../src/models/ManualBillAllocation.js';
import Transaction from '../src/models/Transaction.js';
import AuditLog from '../src/models/AuditLog.js';
import { seedCompanyPredefinedGroups } from '../src/services/accountingGroupService.js';
import { seedCompanyPredefinedVoucherTypes } from '../src/services/voucherTypeService.js';
import { ensureCompanyAdminRole } from '../src/services/bootstrapService.js';
import { ensureTdsPayableLedger } from '../src/services/tdsConfigurationService.js';
import { getLedgerReport } from '../src/services/ledgerReportService.js';
import { generateToken } from '../src/utils/token.js';

function getTestDbUri() {
  if (process.env.MONGODB_URI_TEST) return process.env.MONGODB_URI_TEST;
  if (env.mongodbUri) return env.mongodbUri.replace(/\/[^/?]+(\?|$)/, '/fids_accounting_erp_test$1');
  return 'mongodb://127.0.0.1:27017/fids_accounting_erp_test';
}

describe('Complete TDS on Advance Payment Workflow Integration Suite', () => {
  const ts = Date.now();
  let company;
  let branch;
  let adminUser;
  let limitedUser;
  let adminToken;
  let limitedToken;

  let bankLedger;
  let cashLedger;
  let vendorWithPanLedger;
  let vendorNoPanLedger;
  let purchaseLedger;
  let tdsPayableLedger;

  let draftAdvanceId;
  let postedGrossUpAdvanceId;
  let purchaseBillVoucherId;

  before(async () => {
    await connectDB(getTestDbUri());

    company = await Company.create({
      name: `TDS Advance Workflow Co ${ts}`,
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
      name: 'HO Branch',
      code: `HO${String(ts).slice(-4)}`,
      isHeadOffice: true,
      status: 'active',
    });

    const adminRole = await ensureCompanyAdminRole(company._id, company.name);
    adminUser = await User.create({
      name: 'TDS Admin',
      email: `tds_admin_${ts}@fids.local`,
      passwordHash: 'Password123!',
      roles: [adminRole._id],
      assignedCompanies: [company._id],
      assignedBranches: [branch._id],
      allBranchesAccess: true,
      status: 'active',
    });
    adminToken = generateToken(await User.findById(adminUser._id).populate('roles'));

    const viewerRole = await Role.create({
      company: company._id,
      name: `Viewer ${ts}`,
      key: `viewer_${ts}`,
      permissions: ['vouchers.read', 'ledgers.read', 'companies.read'],
      status: 'active',
    });
    limitedUser = await User.create({
      name: 'Read Only User',
      email: `tds_viewer_${ts}@fids.local`,
      passwordHash: 'Password123!',
      roles: [viewerRole._id],
      assignedCompanies: [company._id],
      assignedBranches: [branch._id],
      allBranchesAccess: true,
      status: 'active',
    });
    limitedToken = generateToken(await User.findById(limitedUser._id).populate('roles'));

    const groups = await AccountingGroup.find({ company: company._id }).lean();
    const byName = (re) => groups.find((g) => re.test(g.name));

    bankLedger = await Ledger.create({
      company: company._id,
      name: `SBI Corporate ${ts}`,
      code: `SBI${String(ts).slice(-4)}`,
      accountType: 'Bank',
      group: byName(/Bank Accounts/i)._id,
      openingBalance: 1000000,
      openingBalanceType: 'Dr',
    });

    cashLedger = await Ledger.create({
      company: company._id,
      name: `Petty Cash ${ts}`,
      code: `CSH${String(ts).slice(-4)}`,
      accountType: 'Cash',
      group: byName(/Cash-in-Hand/i)._id,
      openingBalance: 200000,
      openingBalanceType: 'Dr',
    });

    await Ledger.create({
      company: company._id,
      name: `Proprietor Capital ${ts}`,
      code: `CAP${String(ts).slice(-4)}`,
      accountType: 'General Ledger',
      group: byName(/Capital Account/i)._id,
      openingBalance: 1200000,
      openingBalanceType: 'Cr',
    });

    vendorWithPanLedger = await Ledger.create({
      company: company._id,
      name: `Alpha Infra Pvt Ltd ${ts}`,
      code: `VND1${String(ts).slice(-4)}`,
      accountType: 'Vendor',
      group: byName(/Sundry Creditors/i)._id,
      openingBalance: 0,
      openingBalanceType: 'Cr',
      taxDetails: { panNumber: 'AAACA1234B' },
    });

    await Vendor.create({
      companyId: company._id,
      vendorCode: `VEND-${String(ts).slice(-4)}`,
      vendorName: `Alpha Infra Pvt Ltd ${ts}`,
      vendorType: 'Contractor',
      pan: 'AAACA1234B',
      linkedLedgerId: vendorWithPanLedger._id,
      tdsApplicable: true,
    });

    vendorNoPanLedger = await Ledger.create({
      company: company._id,
      name: `Unregistered Contractor ${ts}`,
      code: `VND2${String(ts).slice(-4)}`,
      accountType: 'Vendor',
      group: byName(/Sundry Creditors/i)._id,
      openingBalance: 0,
      openingBalanceType: 'Cr',
    });

    purchaseLedger = await Ledger.create({
      company: company._id,
      name: `Contract Works Expense ${ts}`,
      code: `EXP${String(ts).slice(-4)}`,
      accountType: 'General Ledger',
      group: byName(/Purchase Accounts/i)._id,
      openingBalance: 0,
      openingBalanceType: 'Dr',
    });

    tdsPayableLedger = await ensureTdsPayableLedger(company._id, adminUser._id);
  });

  after(async () => {
    try {
      if (company?._id) {
        await Promise.all([
          AuditLog.deleteMany({ company: company._id }),
          ManualBillAllocation.deleteMany({ company: company._id }),
          Transaction.deleteMany({ company: company._id }),
          VendorBill.deleteMany({ company: company._id }),
          Voucher.deleteMany({ company: company._id }),
          TdsConfiguration.deleteMany({ company: company._id }),
          Vendor.deleteMany({ companyId: company._id }),
          Ledger.deleteMany({ company: company._id }),
          VoucherType.deleteMany({ company: company._id }),
          AccountingGroup.deleteMany({ company: company._id }),
          Role.deleteMany({ company: company._id }),
          Branch.deleteMany({ company: company._id }),
          Company.deleteOne({ _id: company._id }),
        ]);
      }
      const userIds = [adminUser?._id, limitedUser?._id].filter(Boolean);
      if (userIds.length > 0) {
        await User.deleteMany({ _id: { $in: userIds } });
      }
    } finally {
      await disconnectDB();
    }
  });

  test('1. FY-aware TDS section resolution: 2025 Act Section 393(1) Table Sl. No. 6(i) on/after 01-Apr-2026 & blocks 194C', async () => {
    // Post-31-Mar-2026 -> Income-tax Act, 2025
    const postRes = await request(app)
      .get(`/api/companies/${company._id}/tds-configurations/advance-sections`)
      .query({ date: '2026-05-10', vendorLedgerId: vendorWithPanLedger._id.toString() })
      .set('Authorization', `Bearer ${adminToken}`);

    assert.equal(postRes.status, 200);
    assert.equal(postRes.body.data.financialYear, '2026-27');
    assert.equal(postRes.body.data.actName, 'Income-tax Act, 2025');
    assert.equal(postRes.body.data.isPost2025Act, true);
    assert.equal(postRes.body.data.vendorContext.isPanValid, true);
    assert.equal(postRes.body.data.vendorContext.partyType, 'Company / Firm / Other');

    const sections2025 = postRes.body.data.sections;
    assert.ok(sections2025.some((s) => /393\(1\),\s*Table Sl\. No\. 6\(i\)/.test(s.section)));
    assert.equal(
      sections2025.some((s) => /^194C/i.test(s.section)),
      false,
      'Section 194C must NOT appear for post-31-Mar-2026 transactions'
    );

    // Pre-01-Apr-2026 -> Income-tax Act, 1961
    const preRes = await request(app)
      .get(`/api/companies/${company._id}/tds-configurations/advance-sections`)
      .query({ date: '2026-03-20', vendorLedgerId: vendorWithPanLedger._id.toString() })
      .set('Authorization', `Bearer ${adminToken}`);

    assert.equal(preRes.status, 200);
    assert.equal(preRes.body.data.financialYear, '2025-26');
    assert.equal(preRes.body.data.actName, 'Income-tax Act, 1961');
    assert.equal(preRes.body.data.isPost2025Act, false);
    assert.ok(preRes.body.data.sections.some((s) => s.section === '194C'));

    // Explicitly sending 194C for date >= 2026-04-01 MUST be rejected
    const blockedLegacy = await request(app)
      .post(`/api/companies/${company._id}/tds-configurations/calculate-advance-tds`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        date: '2026-04-15',
        vendorLedgerId: vendorWithPanLedger._id,
        tdsSection: '194C',
        calculationMode: 'Normal',
        amount: 100000,
      });

    assert.equal(blockedLegacy.status, 400);
    assert.equal(blockedLegacy.body.error.code, 'LEGACY_TDS_SECTION_NOT_ALLOWED');
  });

  test('2. Calculator supports Normal & Gross-Up, validates Non-PAN higher rate, and uses configurable TdsConfiguration rates/thresholds', async () => {
    // Customize seeded configurable rule for Section 393(1) Table Sl. No. 6(i) with custom rate (2.5%) & custom threshold (75,000)
    const listRulesRes = await request(app)
      .get(`/api/companies/${company._id}/tds-configurations`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(listRulesRes.status, 200);
    const rules = listRulesRes.body.data?.items || listRulesRes.body.data?.rules || listRulesRes.body.data || [];
    const seeded393 = rules.find((r) => /393\(1\)/.test(r.tdsNature || ''));
    assert.ok(seeded393, 'Seeded Section 393(1) Table Sl. No. 6(i) rule should exist');

    const customRuleRes = await request(app)
      .put(`/api/companies/${company._id}/tds-configurations/${seeded393._id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        ruleName: 'Custom Contractor 2025 Rule',
        tdsAccount: tdsPayableLedger._id,
        tdsPayableLedger: tdsPayableLedger._id,
        tdsNature: '393(1) Table Sl. No. 6(i)',
        actFramework: 'IT_ACT_2025',
        transactionType: 'Contract',
        applicableTo: 'Contractor',
        tdsPercentage: 2.5,
        singleTransactionThreshold: 25000,
        thresholdAmount: 75000,
        nonPanTdsPercentage: 20,
        effectiveFrom: '2026-04-01',
        status: 'active',
        taxDetails: [
          { taxId: 'TAX-IND', taxDescription: 'Individual/HUF', tdsPercentage: 1.5, thresholdAmount: 75000, tdsAccount: tdsPayableLedger._id, status: 'active' },
          { taxId: 'TAX-OTH', taxDescription: 'Company/Firm/Other', tdsPercentage: 2.5, thresholdAmount: 75000, tdsAccount: tdsPayableLedger._id, status: 'active' },
          { taxId: 'TAX-NONPAN', taxDescription: 'Non-PAN', tdsPercentage: 20, thresholdAmount: 75000, tdsAccount: tdsPayableLedger._id, status: 'active' },
        ],
      });
    assert.equal(customRuleRes.status, 200, `Custom rule update failed: ${JSON.stringify(customRuleRes.body)}`);

    // Normal mode using configured 2.5% rate for Company vendor with valid PAN
    const normRes = await request(app)
      .post(`/api/companies/${company._id}/tds-configurations/calculate-advance-tds`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        date: '2026-06-01',
        vendorLedgerId: vendorWithPanLedger._id,
        tdsSection: '393(1)-6(i)-OTH',
        calculationMode: 'Normal',
        amount: 100000,
      });

    assert.equal(normRes.status, 200);
    assert.equal(normRes.body.data.tdsRate, 2.5);
    assert.equal(normRes.body.data.grossAmount, 100000);
    assert.equal(normRes.body.data.tdsAmount, 2500);
    assert.equal(normRes.body.data.netDisbursedAmount, 97500);
    assert.equal(normRes.body.data.aggregateThresholdAmount, 75000);
    assert.equal(normRes.body.data.singleThresholdAmount, 25000);
    assert.equal(normRes.body.data.isPanValid, true);

    // Gross-Up mode: Desired Net = 98,000 at 2% -> Gross = 100,000, TDS = 2,000
    const grossUpRes = await request(app)
      .post(`/api/companies/${company._id}/tds-configurations/calculate-advance-tds`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        date: '2026-06-01',
        vendorLedgerId: vendorWithPanLedger._id,
        tdsSection: '393(1)-6(i)-OTH',
        calculationMode: 'GrossUp',
        amount: 98000,
        tdsRate: 2,
      });

    assert.equal(grossUpRes.status, 200);
    assert.equal(grossUpRes.body.data.grossAmount, 100000);
    assert.equal(grossUpRes.body.data.tdsAmount, 2000);
    assert.equal(grossUpRes.body.data.netDisbursedAmount, 98000);

    // Missing PAN vendor automatically applies 20% higher TDS rate & warns
    const noPanRes = await request(app)
      .post(`/api/companies/${company._id}/tds-configurations/calculate-advance-tds`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        date: '2026-06-01',
        vendorLedgerId: vendorNoPanLedger._id,
        tdsSection: '393(1)-6(i)-OTH',
        calculationMode: 'Normal',
        amount: 50000,
      });

    assert.equal(noPanRes.status, 200);
    assert.equal(noPanRes.body.data.isPanValid, false);
    assert.equal(noPanRes.body.data.isNonPanRateApplied, true);
    assert.equal(noPanRes.body.data.tdsRate, 20);
    assert.equal(noPanRes.body.data.tdsAmount, 10000);
    assert.equal(noPanRes.body.data.netDisbursedAmount, 40000);
    assert.ok(noPanRes.body.data.warnings.length > 0);
  });

  test('3. Save as Draft does not alter GL balances; Posting updates GL (Dr Advance, Cr Bank, Cr TDS Payable) & prevents duplicate posting', async () => {
    // Unauthorized user blocked from creating/posting advance
    const unauthCreate = await request(app)
      .post(`/api/companies/${company._id}/tds-configurations/advance-payments`)
      .set('Authorization', `Bearer ${limitedToken}`)
      .send({
        branchId: branch._id,
        date: '2026-06-15',
        vendorLedgerId: vendorWithPanLedger._id,
        paymentAccountLedgerId: bankLedger._id,
        tdsSection: '393(1)-6(i)-OTH',
        calculationMode: 'Normal',
        amount: 100000,
        status: 'draft',
      });
    assert.equal(unauthCreate.status, 403);

    // 1. Save Advance Payment as Draft (Gross 100,000, TDS 2,500, Net 97,500)
    const draftRes = await request(app)
      .post(`/api/companies/${company._id}/tds-configurations/advance-payments`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        branchId: branch._id,
        date: '2026-06-15',
        vendorLedgerId: vendorWithPanLedger._id,
        paymentAccountLedgerId: bankLedger._id,
        tdsSection: '393(1)-6(i)-OTH',
        calculationMode: 'Normal',
        amount: 100000,
        status: 'draft',
        idempotencyKey: `draft-key-${ts}`,
      });

    assert.equal(draftRes.status, 201, `Draft create failed: ${JSON.stringify(draftRes.body)}`);
    const draftVoucher = draftRes.body.data.voucher;
    draftAdvanceId = draftVoucher._id;
    assert.equal(draftVoucher.status, 'draft');
    assert.equal(draftVoucher.advanceRemaining, 0, 'Draft must have 0 advanceRemaining until posted');

    // Duplicate idempotencyKey must be rejected with 409
    const dupIdemRes = await request(app)
      .post(`/api/companies/${company._id}/tds-configurations/advance-payments`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        branchId: branch._id,
        date: '2026-06-15',
        vendorLedgerId: vendorWithPanLedger._id,
        paymentAccountLedgerId: bankLedger._id,
        tdsSection: '393(1)-6(i)-OTH',
        calculationMode: 'Normal',
        amount: 100000,
        status: 'draft',
        idempotencyKey: `draft-key-${ts}`,
      });
    assert.equal(dupIdemRes.status, 409);
    assert.equal(dupIdemRes.body.error.code, 'DUPLICATE_SUBMISSION');

    // Verify General Ledger balance BEFORE posting draft = 0 on Vendor & TDS Payable
    const glVendorBefore = await getLedgerReport(company._id, vendorWithPanLedger._id);
    const glTdsBefore = await getLedgerReport(company._id, tdsPayableLedger._id);
    assert.equal(glVendorBefore.closingBalance.amount, 0, 'Draft must NOT change Vendor GL balance');
    assert.equal(glTdsBefore.closingBalance.amount, 0, 'Draft must NOT change TDS Payable GL balance');

    // Verify Draft does NOT appear in Party Prior Advances
    const advBeforePost = await request(app)
      .get(`/api/companies/${company._id}/tds-configurations/parties/${vendorWithPanLedger._id}/advances`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(advBeforePost.status, 200);
    assert.equal(advBeforePost.body.data.length, 0);

    // 2. Post the Draft Advance Payment
    const postRes = await request(app)
      .post(`/api/companies/${company._id}/tds-configurations/advance-payments/${draftAdvanceId}/post`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(postRes.status, 200, `Post draft failed: ${JSON.stringify(postRes.body)}`);

    const postedVoucher = postRes.body.data.voucher;
    assert.equal(postedVoucher.status, 'posted');
    assert.ok(postedVoucher.postedAt);
    assert.equal(postedVoucher.postedBy.toString(), adminUser._id.toString());
    assert.equal(postedVoucher.advanceRemaining, 100000);
    assert.equal(postedVoucher.totalDebit, 100000);
    assert.equal(postedVoucher.totalCredit, 100000);

    // Duplicate Post attempt MUST return 409 ALREADY_POSTED
    const dupPostRes = await request(app)
      .post(`/api/companies/${company._id}/tds-configurations/advance-payments/${draftAdvanceId}/post`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(dupPostRes.status, 409);
    assert.equal(dupPostRes.body.error.code, 'ALREADY_POSTED');

    // Verify GL balances updated cleanly ONLY after posting:
    // Vendor Dr 100,000 | Bank Cr 97,500 (from 1,000,000 Dr -> 902,500 Dr) | TDS Payable Cr 2,500
    const [glVendorAfter, glBankAfter, glTdsAfter] = await Promise.all([
      getLedgerReport(company._id, vendorWithPanLedger._id),
      getLedgerReport(company._id, bankLedger._id),
      getLedgerReport(company._id, tdsPayableLedger._id),
    ]);

    assert.equal(glVendorAfter.closingBalance.amount, 100000);
    assert.equal(glVendorAfter.closingBalance.type, 'Dr');
    assert.equal(glBankAfter.closingBalance.amount, 902500);
    assert.equal(glBankAfter.closingBalance.type, 'Dr');
    assert.equal(glTdsAfter.closingBalance.amount, 2500);
    assert.equal(glTdsAfter.closingBalance.type, 'Cr');
  });

  test('4. Create & Post Gross-Up Cash Advance, fetch Prior Advances, link with Purchase Invoice, prevent duplicate adjustment, and audit history', async () => {
    // 1. Direct Create & Post in Gross-Up mode via Cash (Desired Net 49,000 @ 2% -> Gross 50,000, TDS 1,000)
    const grossUpPostRes = await request(app)
      .post(`/api/companies/${company._id}/tds-configurations/advance-payments`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        branchId: branch._id,
        date: '2026-07-01',
        vendorLedgerId: vendorWithPanLedger._id,
        paymentAccountLedgerId: cashLedger._id,
        tdsSection: '393(1)-6(i)-OTH',
        calculationMode: 'GrossUp',
        amount: 49000,
        tdsRate: 2,
        status: 'posted',
        idempotencyKey: `post-grossup-${ts}`,
      });

    assert.equal(grossUpPostRes.status, 201, `Gross-up post failed: ${JSON.stringify(grossUpPostRes.body)}`);
    const gVoucher = grossUpPostRes.body.data.voucher;
    postedGrossUpAdvanceId = gVoucher._id;
    assert.equal(gVoucher.status, 'posted');
    assert.equal(gVoucher.grossAdvanceAmount, 50000);
    assert.equal(gVoucher.tdsDeductedOnAdvance, 1000);
    assert.equal(gVoucher.netDisbursedAmount, 49000);
    assert.equal(gVoucher.advanceRemaining, 50000);

    // 2. Create a Purchase Invoice Voucher (₹80,000) for the vendor
    const purchaseType = await VoucherType.findOne({ company: company._id, category: 'Purchase' }).lean();
    const purRes = await request(app)
      .post(`/api/companies/${company._id}/vouchers`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        voucherType: purchaseType._id,
        date: '2026-07-10',
        branch: branch._id,
        party: vendorWithPanLedger._id,
        referenceNumber: `PUR-INV-${ts}`,
        status: 'posted',
        entries: [
          { ledger: purchaseLedger._id, type: 'Dr', amount: 80000 },
          { ledger: vendorWithPanLedger._id, type: 'Cr', amount: 80000 },
        ],
      });
    assert.equal(purRes.status, 201, `Purchase voucher failed: ${JSON.stringify(purRes.body)}`);
    purchaseBillVoucherId = purRes.body.data?.voucher?._id || purRes.body.data?._id || purRes.body._id;

    // 3. Fetch Party Prior Advances
    const priorRes = await request(app)
      .get(`/api/companies/${company._id}/tds-configurations/parties/${vendorWithPanLedger._id}/advances`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(priorRes.status, 200);
    assert.equal(priorRes.body.data.length, 2);

    const grossUpAdv = priorRes.body.data.find((a) => a._id.toString() === postedGrossUpAdvanceId.toString());
    assert.ok(grossUpAdv);
    assert.equal(grossUpAdv.grossAdvanceAmount, 50000);
    assert.equal(grossUpAdv.tdsDeductedOnAdvance, 1000);
    assert.equal(grossUpAdv.availableAdvance, 50000);

    // 4. Link Gross-Up Advance (₹50,000) to Purchase Invoice (₹80,000)
    const linkRes = await request(app)
      .post(`/api/companies/${company._id}/tds-configurations/parties/${vendorWithPanLedger._id}/link-advance`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        allocations: [
          {
            billVoucher: purchaseBillVoucherId,
            billReference: `PUR-INV-${ts}`,
            allocatedAmount: 50000,
          },
        ],
        advanceAdjustments: [
          {
            advanceVoucher: postedGrossUpAdvanceId,
            adjustedAmount: 50000,
          },
        ],
      });
    assert.equal(linkRes.status, 201, `Link advance failed: ${JSON.stringify(linkRes.body)}`);

    // Verify advanceRemaining is now 0 and NOT eligible for duplicate adjustment
    const priorAfterLink = await request(app)
      .get(`/api/companies/${company._id}/tds-configurations/parties/${vendorWithPanLedger._id}/advances`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(priorAfterLink.status, 200);
    assert.equal(
      priorAfterLink.body.data.some((a) => a._id.toString() === postedGrossUpAdvanceId.toString()),
      false,
      'Fully adjusted advance must no longer appear as unadjusted'
    );

    // Duplicate adjustment attempt MUST fail
    const dupLinkRes = await request(app)
      .post(`/api/companies/${company._id}/tds-configurations/parties/${vendorWithPanLedger._id}/link-advance`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        allocations: [
          {
            billVoucher: purchaseBillVoucherId,
            billReference: `PUR-INV-${ts}`,
            allocatedAmount: 10000,
          },
        ],
        advanceAdjustments: [
          {
            advanceVoucher: postedGrossUpAdvanceId,
            adjustedAmount: 10000,
          },
        ],
      });
    assert.equal(dupLinkRes.status, 400);
    assert.equal(dupLinkRes.body.error.code, 'ADVANCE_NOT_AVAILABLE');

    // 5. Verify Advance History & View TDS Details endpoints + Trial Balance balance
    const histRes = await request(app)
      .get(`/api/companies/${company._id}/tds-configurations/advance-payments`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(histRes.status, 200);
    assert.equal(histRes.body.data.items.length, 2);

    const detailRes = await request(app)
      .get(`/api/companies/${company._id}/tds-configurations/advance-payments/${postedGrossUpAdvanceId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(detailRes.status, 200);
    assert.equal(detailRes.body.data.voucher.tdsAct, 'Income-tax Act, 2025');
    assert.ok(detailRes.body.data.auditHistory.length >= 1);

    const tbRes = await request(app)
      .get(`/api/companies/${company._id}/reports/trial-balance`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(tbRes.status, 200);
    assert.equal(tbRes.body.data.summary.difference, 0, 'Trial Balance must remain perfectly balanced');
    assert.equal(tbRes.body.data.summary.isBalanced, true);
  });
});
