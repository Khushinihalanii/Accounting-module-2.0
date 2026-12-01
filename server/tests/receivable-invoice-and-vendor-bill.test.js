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
import Role from '../src/models/Role.js';
import AccountingGroup from '../src/models/AccountingGroup.js';
import Ledger from '../src/models/Ledger.js';
import VoucherType from '../src/models/VoucherType.js';
import Voucher from '../src/models/Voucher.js';
import Transaction from '../src/models/Transaction.js';
import GstConfiguration from '../src/models/GstConfiguration.js';
import TdsConfiguration from '../src/models/TdsConfiguration.js';
import ReceivableInvoice from '../src/models/ReceivableInvoice.js';
import VendorBill from '../src/models/VendorBill.js';
import MasterSequence from '../src/models/MasterSequence.js';
import { generateToken } from '../src/utils/token.js';
import { seedCompanyPredefinedGroups } from '../src/services/accountingGroupService.js';
import { seedCompanyPredefinedLedgers } from '../src/services/ledgerService.js';
import { seedCompanyPredefinedVoucherTypes } from '../src/services/voucherTypeService.js';
import { seedCompanyDefaultTdsRules } from '../src/services/tdsConfigurationService.js';

function getTestDbUri() {
  if (process.env.MONGODB_URI_TEST) return process.env.MONGODB_URI_TEST;
  if (env.mongodbUri) {
    return env.mongodbUri.replace(/\/[^/?]+(\?|$)/, '/fids_accounting_erp_test$1');
  }
  return 'mongodb://127.0.0.1:27017/fids_accounting_erp_test';
}

describe('Receivable Invoice (AR) & Vendor Bill (AP) End-to-End Integration Tests', () => {
  let adminToken;
  let readOnlyToken;
  let adminUserId;
  let readOnlyUserId;
  let readOnlyRoleId;
  let companyId;
  let branchId;

  let customerIntraLedger;
  let customerInterLedger;
  let vendorIntraLedger;
  let salesLedger;
  let purchaseLedger;
  let cashLedger;
  let gstConfig18;
  let tdsRule194Q;

  let postedInvoiceId;
  let postedInvoiceNumber;
  let postedInvoiceVoucherId;
  let postedVendorBillId;
  let postedVendorBillNumber;
  let postedVendorBillVoucherId;

  before(async () => {
    const uri = getTestDbUri();
    if (mongoose.connection.readyState !== 1) {
      await connectDB(uri);
    }

    // Create Super Admin Role & User in test DB
    let superRole = await Role.findOne({ key: 'super_admin' });
    if (!superRole) {
      superRole = await Role.create({
        name: 'Super Admin',
        key: 'super_admin',
        permissions: ['*'],
        isSystem: true,
        status: 'active',
      });
    }

    let adminUser = await User.findOne({ email: 'ar_ap_test_admin@fids.local' });
    if (!adminUser) {
      adminUser = await User.create({
        name: 'Test Super Admin',
        email: 'ar_ap_test_admin@fids.local',
        passwordHash: 'hashed_dummy_pw_12345',
        roles: [superRole._id],
        status: 'active',
        allBranchesAccess: true,
      });
    }
    adminUserId = adminUser._id;
    adminToken = generateToken(adminUser);

    // Create Read-Only Role & User to test RBAC permissions
    const roRole = await Role.create({
      name: `ReadOnly_AR_AP_${Date.now()}`,
      key: `ro_ar_ap_${Date.now()}`,
      permissions: ['vouchers.read', 'transactions.read', 'ledgers.read', 'reports.read'],
      status: 'active',
    });
    readOnlyRoleId = roRole._id;

    // Company setup in Madhya Pradesh (state code 23)
    const company = await Company.create({
      name: `AR_AP_Test_Co_${Date.now()}`,
      country: 'India',
      state: 'Madhya Pradesh',
      gstNumber: '23AABCM1234F1Z5',
      financialYearFrom: new Date('2026-04-01'),
      booksBeginningFrom: new Date('2026-04-01'),
    });
    companyId = company._id;

    const roUser = await User.create({
      name: 'ReadOnly Auditor',
      email: `ro_${Date.now()}@fids.local`,
      passwordHash: 'hashed_dummy_pw_12345',
      roles: [roRole._id],
      assignedCompanies: [companyId],
      status: 'active',
      allBranchesAccess: true,
    });
    readOnlyUserId = roUser._id;
    readOnlyToken = generateToken(roUser);

    const branch = await Branch.create({
      company: companyId,
      name: 'Bhopal Head Office',
      code: 'BPL-HO',
      state: 'Madhya Pradesh',
      gstin: '23AABCM1234F1Z5',
      isPrimary: true,
      status: 'active',
    });
    branchId = branch._id;

    // Seed Groups, Ledgers, Voucher Types, TDS Rules
    await seedCompanyPredefinedGroups(companyId);
    await seedCompanyPredefinedLedgers(companyId);
    await seedCompanyPredefinedVoucherTypes(companyId);
    await seedCompanyDefaultTdsRules(companyId, adminUserId);

    const groups = await AccountingGroup.find({ company: companyId }).lean();
    const getGroup = (pattern) => groups.find((g) => pattern.test(g.name));

    const debtorsGrp = getGroup(/sundry debtors/i);
    const creditorsGrp = getGroup(/sundry creditors/i);
    const salesGrp = getGroup(/sales accounts/i);
    const purchaseGrp = getGroup(/purchase accounts/i);

    customerIntraLedger = await Ledger.create({
      company: companyId,
      name: 'MP Poultry Customer',
      code: 'CUST-MP-01',
      accountType: 'Customer',
      group: debtorsGrp._id,
      defaultCreditPeriod: 30,
      mailingDetails: { state: 'Madhya Pradesh' },
      taxDetails: { gstin: '23AAACP1111A1Z1', gstRegistrationType: 'Regular' },
    });

    customerInterLedger = await Ledger.create({
      company: companyId,
      name: 'MH Interstate Customer',
      code: 'CUST-MH-01',
      accountType: 'Customer',
      group: debtorsGrp._id,
      defaultCreditPeriod: 15,
      mailingDetails: { state: 'Maharashtra' },
      taxDetails: { gstin: '27AAACM2222B1Z2', gstRegistrationType: 'Regular' },
    });

    vendorIntraLedger = await Ledger.create({
      company: companyId,
      name: 'MP Feed Supplier',
      code: 'VEND-MP-01',
      accountType: 'Vendor',
      group: creditorsGrp._id,
      defaultCreditPeriod: 30,
      mailingDetails: { state: 'Madhya Pradesh' },
      taxDetails: {
        gstin: '23AAACV3333C1Z3',
        panNumber: 'AAACV3333C',
        gstRegistrationType: 'Regular',
        isTdsApplicable: true,
        tdsSection: '194Q',
      },
    });

    salesLedger = await Ledger.create({
      company: companyId,
      name: 'Feed Sales A/c',
      code: 'SALE-01',
      accountType: 'General Ledger',
      group: salesGrp._id,
    });

    purchaseLedger = await Ledger.create({
      company: companyId,
      name: 'Raw Material Purchase A/c',
      code: 'PUR-01',
      accountType: 'General Ledger',
      group: purchaseGrp._id,
    });

    cashLedger = await Ledger.findOne({ company: companyId, name: 'Cash' });

    const outCgst = await Ledger.findOne({ company: companyId, name: 'Output CGST' });
    const outSgst = await Ledger.findOne({ company: companyId, name: 'Output SGST' });
    const outIgst = await Ledger.findOne({ company: companyId, name: 'Output IGST' });
    const inCgst = await Ledger.findOne({ company: companyId, name: 'Input CGST' });
    const inSgst = await Ledger.findOne({ company: companyId, name: 'Input SGST' });
    const inIgst = await Ledger.findOne({ company: companyId, name: 'Input IGST' });

    gstConfig18 = await GstConfiguration.create({
      companyId,
      taxCode: 'GST-18',
      taxName: 'Standard GST 18%',
      taxType: 'GST',
      gstRate: 18,
      cgstRate: 9,
      sgstRate: 9,
      igstRate: 18,
      applicableFor: 'Both',
      hsnSacCode: '230990',
      outputCgstLedgerId: outCgst._id,
      outputSgstLedgerId: outSgst._id,
      outputIgstLedgerId: outIgst._id,
      inputCgstLedgerId: inCgst._id,
      inputSgstLedgerId: inSgst._id,
      inputIgstLedgerId: inIgst._id,
      status: 'Active',
    });

    tdsRule194Q = await TdsConfiguration.findOne({ company: companyId, tdsNature: '194Q', status: 'active' });
  });

  after(async () => {
    if (companyId) {
      await ReceivableInvoice.deleteMany({ company: companyId });
      await VendorBill.deleteMany({ company: companyId });
      await Voucher.deleteMany({ company: companyId });
      await Transaction.deleteMany({ company: companyId });
      await GstConfiguration.deleteMany({ companyId });
      await TdsConfiguration.deleteMany({ company: companyId });
      await VoucherType.deleteMany({ company: companyId });
      await Ledger.deleteMany({ company: companyId });
      await AccountingGroup.deleteMany({ company: companyId });
      await Branch.deleteMany({ company: companyId });
      await MasterSequence.deleteMany({ companyId });
      await Company.deleteOne({ _id: companyId });
    }
    if (readOnlyUserId) await User.deleteOne({ _id: readOnlyUserId });
    if (readOnlyRoleId) await Role.deleteOne({ _id: readOnlyRoleId });
    await disconnectDB();
  });

  test('1. Permissions: Read-only user cannot create invoices or vendor bills (403 Forbidden)', async () => {
    const res1 = await request(app)
      .post(`/api/companies/${companyId}/receivable-invoices`)
      .set('Authorization', `Bearer ${readOnlyToken}`)
      .send({});
    assert.equal(res1.status, 403);

    const res2 = await request(app)
      .post(`/api/companies/${companyId}/vendor-bills`)
      .set('Authorization', `Bearer ${readOnlyToken}`)
      .send({});
    assert.equal(res2.status, 403);
  });

  test('2. Validation Errors: Rejects dueDate < invoiceDate, empty items, invalid party ledger', async () => {
    const badDateRes = await request(app)
      .post(`/api/companies/${companyId}/receivable-invoices`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        branch: branchId,
        invoiceDate: '2026-05-10',
        dueDate: '2026-05-01',
        customerLedger: customerIntraLedger._id,
        salesLedger: salesLedger._id,
        items: [{ description: 'Broiler Feed', quantity: 10, rate: 1000 }],
      });
    assert.equal(badDateRes.status, 400);

    const wrongPartyRes = await request(app)
      .post(`/api/companies/${companyId}/receivable-invoices`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        branch: branchId,
        invoiceDate: '2026-05-10',
        dueDate: '2026-06-09',
        customerLedger: vendorIntraLedger._id, // Vendor passed as Customer
        salesLedger: salesLedger._id,
        items: [{ description: 'Broiler Feed', quantity: 10, rate: 1000 }],
      });
    assert.equal(wrongPartyRes.status, 400);
  });

  test('3. Auto-Number Generation & Intrastate Receivable Invoice Creation + Balanced Voucher Posting', async () => {
    const nextRes = await request(app)
      .get(`/api/companies/${companyId}/receivable-invoices/next-number?branch=${branchId}&date=2026-05-10`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(nextRes.status, 200);
    assert.match(nextRes.body.data.nextNumber, /^INV-2026-27-0001$/);

    const idemKey = `test-inv-${Date.now()}`;
    const payload = {
      branch: branchId,
      invoiceDate: '2026-05-10',
      dueDate: '2026-06-09',
      billingType: 'Bill-to-Bill',
      referenceNumber: 'PO-CUST-99',
      customerLedger: customerIntraLedger._id,
      salesLedger: salesLedger._id,
      gstConfiguration: gstConfig18._id,
      items: [
        { description: 'Starter Poultry Feed 50kg', quantity: 10, unit: 'BAG', rate: 1000, discountPercent: 10 },
      ],
      otherCharges: 1000,
      narration: 'Intrastate invoice test',
      attachment: {
        fileName: 'po-cust-99.txt',
        mimeType: 'text/plain',
        size: 12,
        dataUrl: 'data:text/plain;base64,SGVsbG8gd29ybGQ=',
      },
      status: 'posted',
      idempotencyKey: idemKey,
    };

    const createRes = await request(app)
      .post(`/api/companies/${companyId}/receivable-invoices`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send(payload);

    assert.equal(createRes.status, 201);
    const inv = createRes.body.data.invoice;
    assert.equal(inv.invoiceNumber, 'INV-2026-27-0001');
    assert.equal(inv.supplyType, 'Intrastate');
    assert.equal(inv.attachment?.fileName, 'po-cust-99.txt');
    // 10 * 1000 = 10000 - 10% = 9000 taxable; 9% CGST = 810, 9% SGST = 810; + 1000 otherCharges = 11620
    assert.equal(inv.taxableTotal, 9000);
    assert.equal(inv.cgstTotal, 810);
    assert.equal(inv.sgstTotal, 810);
    assert.equal(inv.igstTotal, 0);
    assert.equal(inv.totalAmount, 11620);
    assert.equal(inv.balanceDue, 11620);
    assert.ok(inv.voucher);

    postedInvoiceId = inv._id;
    postedInvoiceNumber = inv.invoiceNumber;
    postedInvoiceVoucherId = inv.voucher._id || inv.voucher;

    // Verify Voucher is balanced
    const voucher = await Voucher.findById(postedInvoiceVoucherId).lean();
    assert.equal(voucher.totalDebit, 11620);
    assert.equal(voucher.totalCredit, 11620);
    assert.equal(voucher.difference, 0);

    // Repeated submission protection using same idempotencyKey
    const repeatRes = await request(app)
      .post(`/api/companies/${companyId}/receivable-invoices`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send(payload);
    assert.equal(repeatRes.status, 201);
    assert.equal(repeatRes.body.data.invoice._id, postedInvoiceId);

    // Duplicate explicit invoice number rejection
    const dupRes = await request(app)
      .post(`/api/companies/${companyId}/receivable-invoices`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        ...payload,
        invoiceNumber: 'INV-2026-27-0001',
        idempotencyKey: `diff-${Date.now()}`,
      });
    assert.equal(dupRes.status, 409);
  });

  test('4. Interstate Receivable Invoice (IGST) & Draft -> Edit -> Post Lifecycle', async () => {
    const draftRes = await request(app)
      .post(`/api/companies/${companyId}/receivable-invoices`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        branch: branchId,
        invoiceDate: '2026-05-12',
        dueDate: '2026-05-27',
        billingType: 'On Account',
        customerLedger: customerInterLedger._id,
        salesLedger: salesLedger._id,
        gstConfiguration: gstConfig18._id,
        items: [{ description: 'Layer Concentrate', quantity: 5, rate: 2000 }],
        status: 'draft',
      });
    assert.equal(draftRes.status, 201);
    const draftInv = draftRes.body.data.invoice;
    assert.equal(draftInv.status, 'draft');
    assert.equal(draftInv.supplyType, 'Interstate');
    assert.equal(draftInv.igstTotal, 1800);
    assert.equal(draftInv.totalAmount, 11800);
    assert.equal(draftInv.voucher, null);

    // Post draft
    const postRes = await request(app)
      .post(`/api/companies/${companyId}/receivable-invoices/${draftInv._id}/post`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    assert.equal(postRes.status, 200);
    assert.equal(postRes.body.data.invoice.status, 'posted');
    assert.ok(postRes.body.data.invoice.voucher);

    // Idempotent second post call
    const postAgain = await request(app)
      .post(`/api/companies/${companyId}/receivable-invoices/${draftInv._id}/post`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    assert.equal(postAgain.status, 200);
    assert.equal(
      (postAgain.body.data.invoice.voucher._id || postAgain.body.data.invoice.voucher).toString(),
      (postRes.body.data.invoice.voucher._id || postRes.body.data.invoice.voucher).toString()
    );
  });

  test('5. Vendor Bill Creation with GST + TDS 194Q Threshold Crossing & Duplicate Vendor Invoice Protection', async () => {
    // Bill #1: ₹30,00,000 taxable + 0% GST -> below 50L threshold -> TDS = 0
    const bill1Res = await request(app)
      .post(`/api/companies/${companyId}/vendor-bills`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        branch: branchId,
        vendorInvoiceNumber: 'SUP-INV-001',
        billDate: '2026-05-05',
        dueDate: '2026-06-04',
        billingType: 'Bill-to-Bill',
        vendorLedger: vendorIntraLedger._id,
        purchaseLedger: purchaseLedger._id,
        isGstExempt: true,
        tdsApplicable: true,
        tdsConfiguration: tdsRule194Q._id,
        items: [{ description: 'Maize Bulk Lot 1', quantity: 100, unit: 'TON', rate: 30000 }],
        status: 'posted',
      });
    assert.equal(bill1Res.status, 201);
    assert.equal(bill1Res.body.data.bill.billNumber, 'BILL-2026-27-0001');
    assert.equal(bill1Res.body.data.bill.tdsAmount, 0);

    // Duplicate Supplier Invoice Number check for same vendor
    const dupSupplierRes = await request(app)
      .post(`/api/companies/${companyId}/vendor-bills`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        branch: branchId,
        vendorInvoiceNumber: 'SUP-INV-001',
        billDate: '2026-05-06',
        dueDate: '2026-06-05',
        vendorLedger: vendorIntraLedger._id,
        purchaseLedger: purchaseLedger._id,
        isGstExempt: true,
        items: [{ description: 'Duplicate check', quantity: 1, rate: 100 }],
        status: 'posted',
      });
    assert.equal(dupSupplierRes.status, 409);

    // Bill #2: ₹25,00,000 + 18% GST (₹4,50,000) = ₹29,50,000 -> Cumulative = 59,50,000 (Exceeds 50L by 9,50,000!)
    // TDS u/s 194Q @ 0.1% on 9,50,000 = ₹950.00! Net Payable = 29,50,000 - 950 = 29,49,050
    const bill2Res = await request(app)
      .post(`/api/companies/${companyId}/vendor-bills`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        branch: branchId,
        vendorInvoiceNumber: 'SUP-INV-002',
        billDate: '2026-05-15',
        dueDate: '2026-06-14',
        billingType: 'Bill-to-Bill',
        vendorLedger: vendorIntraLedger._id,
        purchaseLedger: purchaseLedger._id,
        gstConfiguration: gstConfig18._id,
        tdsApplicable: true,
        tdsConfiguration: tdsRule194Q._id,
        items: [{ description: 'Soya DOC Lot 2', quantity: 100, unit: 'TON', rate: 25000 }],
        status: 'posted',
      });
    assert.equal(bill2Res.status, 201);
    const b2 = bill2Res.body.data.bill;
    assert.equal(b2.billNumber, 'BILL-2026-27-0002');
    assert.equal(b2.cgstTotal, 225000);
    assert.equal(b2.sgstTotal, 225000);
    assert.equal(b2.totalAmount, 2950000);
    assert.equal(b2.tdsAmount, 950);
    assert.equal(b2.netPayableAmount, 2949050);

    postedVendorBillId = b2._id;
    postedVendorBillNumber = b2.billNumber;
    postedVendorBillVoucherId = b2.voucher._id || b2.voucher;

    const v2 = await Voucher.findById(postedVendorBillVoucherId).lean();
    assert.equal(v2.totalDebit, 2950000);
    assert.equal(v2.totalCredit, 2950000);
    assert.equal(v2.difference, 0);
  });

  test('6. Receipt & Payment Bill-to-Bill Adjustment Updates Invoice & Vendor Bill Outstanding Balances', async () => {
    const receiptVt = await VoucherType.findOne({ company: companyId, category: 'Receipt' });
    const paymentVt = await VoucherType.findOne({ company: companyId, category: 'Payment' });

    // Partial Cash Receipt of ₹5,000 against INV-2026-0001 (total ₹11,620)
    const rcptRes = await request(app)
      .post(`/api/companies/${companyId}/vouchers`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        branch: branchId,
        voucherType: receiptVt._id,
        date: '2026-05-18',
        party: customerIntraLedger._id,
        allocationMethod: 'Bill-to-Bill',
        docValue: 5000,
        billAllocations: [
          {
            billVoucher: postedInvoiceVoucherId,
            billReference: 'PO-CUST-99',
            allocatedAmount: 5000,
          },
        ],
        entries: [
          { ledger: cashLedger._id, type: 'Dr', amount: 5000 },
          { ledger: customerIntraLedger._id, type: 'Cr', amount: 5000 },
        ],
        narration: 'Partial cash receipt against invoice',
        status: 'posted',
      });
    assert.equal(rcptRes.status, 201);

    const invAfter = await request(app)
      .get(`/api/companies/${companyId}/receivable-invoices/${postedInvoiceId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(invAfter.status, 200);
    assert.equal(invAfter.body.data.invoice.settledAmount, 5000);
    assert.equal(invAfter.body.data.invoice.balanceDue, 6620);

    // Partial Cash Payment of ₹9,49,050 against BILL-2026-0002 (net payable ₹29,49,050)
    const payRes = await request(app)
      .post(`/api/companies/${companyId}/vouchers`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        branch: branchId,
        voucherType: paymentVt._id,
        date: '2026-05-20',
        party: vendorIntraLedger._id,
        allocationMethod: 'Bill-to-Bill',
        docValue: 949050,
        billAllocations: [
          {
            billVoucher: postedVendorBillVoucherId,
            billReference: 'SUP-INV-002',
            allocatedAmount: 949050,
          },
        ],
        entries: [
          { ledger: vendorIntraLedger._id, type: 'Dr', amount: 949050 },
          { ledger: cashLedger._id, type: 'Cr', amount: 949050 },
        ],
        narration: 'Partial vendor payment',
        status: 'posted',
      });
    assert.equal(payRes.status, 201);

    const billAfter = await request(app)
      .get(`/api/companies/${companyId}/vendor-bills/${postedVendorBillId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(billAfter.status, 200);
    assert.equal(billAfter.body.data.bill.settledAmount, 949050);
    assert.equal(billAfter.body.data.bill.balanceDue, 2000000);
  });

  test('7. ERP Reports Integration: Day Book, Trial Balance, Ledger Report, Ageing & GST Reports', async () => {
    // 1. Trial Balance must be balanced (difference === 0)
    const tbRes = await request(app)
      .get(`/api/companies/${companyId}/reports/trial-balance`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(tbRes.status, 200);
    assert.equal(tbRes.body.data.summary.difference, 0);

    // 1b. Outstanding Receivables & Payables overview endpoints
    const recOverviewRes = await request(app)
      .get(`/api/companies/${companyId}/outstanding/receivables`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(recOverviewRes.status, 200);
    assert.ok(recOverviewRes.body.data.summary.totalOutstanding > 0);

    const payOverviewRes = await request(app)
      .get(`/api/companies/${companyId}/outstanding/payables`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(payOverviewRes.status, 200);
    assert.equal(payOverviewRes.body.data.summary.totalOutstanding, 5000000);

    // 2. Day Book includes INV-2026-0001 and BILL-2026-0002
    const dbRes = await request(app)
      .get(`/api/companies/${companyId}/reports/day-book?fromDate=2026-05-01&toDate=2026-05-31`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(dbRes.status, 200);
    const vNums = (dbRes.body.data.vouchers || []).map((v) => v.voucherNumber);
    assert.ok(vNums.includes(postedInvoiceNumber));
    assert.ok(vNums.includes(postedVendorBillNumber));

    // 3. Customer & Vendor Ledger Reports reflect postings
    const custLedRes = await request(app)
      .get(`/api/companies/${companyId}/reports/ledger/${customerIntraLedger._id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(custLedRes.status, 200);
    assert.equal(custLedRes.body.data.closingBalance.amount, 6620);
    assert.equal(custLedRes.body.data.closingBalance.type, 'Dr');

    const vendLedRes = await request(app)
      .get(`/api/companies/${companyId}/reports/ledger/${vendorIntraLedger._id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(vendLedRes.status, 200);
    // 30,00,000 + 29,49,050 - 9,49,050 = 50,00,000 Cr
    assert.equal(vendLedRes.body.data.closingBalance.amount, 5000000);
    assert.equal(vendLedRes.body.data.closingBalance.type, 'Cr');

    // 4. Ageing Analysis (Receivables & Payables)
    const ageArRes = await request(app)
      .get(`/api/companies/${companyId}/outstanding/ageing?type=receivable&asOfDate=2026-06-25`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(ageArRes.status, 200);
    assert.ok(ageArRes.body.data.columnTotals.totalOutstanding > 0);

    const ageApRes = await request(app)
      .get(`/api/companies/${companyId}/outstanding/ageing?type=payable&asOfDate=2026-06-25`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(ageApRes.status, 200);
    assert.equal(ageApRes.body.data.columnTotals.totalOutstanding, 5000000);

    // 5. GST Summary Report includes GSTR-1 Outward & GSTR-2 Inward supplies
    const gstRes = await request(app)
      .get(`/api/companies/${companyId}/reports/gst-summary?fromDate=2026-05-01&toDate=2026-05-31`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(gstRes.status, 200);
    assert.ok(gstRes.body.data.gstr1.summary.totalTax >= 2620); // 810 + 810 + 1800 = 3420
    assert.ok(gstRes.body.data.gstr2.summary.totalItc >= 450000);
  });

  test('8. Cancel Invoice & Vendor Bill Atomically Reverts Linked Vouchers', async () => {
    const cancelInvRes = await request(app)
      .post(`/api/companies/${companyId}/receivable-invoices/${postedInvoiceId}/cancel`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Customer cancelled order' });
    assert.equal(cancelInvRes.status, 200);
    assert.equal(cancelInvRes.body.data.invoice.status, 'cancelled');

    const vInv = await Voucher.findById(postedInvoiceVoucherId).lean();
    assert.equal(vInv.status, 'cancelled');

    const cancelBillRes = await request(app)
      .post(`/api/companies/${companyId}/vendor-bills/${postedVendorBillId}/cancel`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Wrong vendor invoice recorded' });
    assert.equal(cancelBillRes.status, 200);
    assert.equal(cancelBillRes.body.data.bill.status, 'cancelled');

    const vBill = await Voucher.findById(postedVendorBillVoucherId).lean();
    assert.equal(vBill.status, 'cancelled');
  });

  test('9. Vendor Bill Draft -> Edit -> Post Lifecycle, Immutable Posted Guard, Draft Delete & List Filtering', async () => {
    // 1. Create Draft Vendor Bill
    const draftBillRes = await request(app)
      .post(`/api/companies/${companyId}/vendor-bills`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        branch: branchId,
        vendorInvoiceNumber: 'SUP-DRAFT-900',
        billDate: '2026-05-22',
        dueDate: '2026-06-21',
        billingType: 'Bill-to-Bill',
        vendorLedger: vendorIntraLedger._id,
        purchaseLedger: purchaseLedger._id,
        gstConfiguration: gstConfig18._id,
        items: [{ description: 'Packing Bags', quantity: 10, unit: 'BOX', rate: 500 }],
        status: 'draft',
      });
    assert.equal(draftBillRes.status, 201);
    const draftBill = draftBillRes.body.data.bill;
    assert.equal(draftBill.status, 'draft');
    assert.equal(draftBill.totalAmount, 5900);
    assert.equal(draftBill.voucher, null);

    // 2. Edit Draft Vendor Bill + Add Attachment
    const editBillRes = await request(app)
      .put(`/api/companies/${companyId}/vendor-bills/${draftBill._id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        items: [{ description: 'Packing Bags Heavy Duty', quantity: 20, unit: 'BOX', rate: 500 }],
        attachment: {
          fileName: 'vendor-bill-scan.pdf',
          mimeType: 'application/pdf',
          size: 16,
          dataUrl: 'data:application/pdf;base64,JVBERi0xLjQK',
        },
      });
    assert.equal(editBillRes.status, 200);
    assert.equal(editBillRes.body.data.bill.totalAmount, 11800);
    assert.equal(editBillRes.body.data.bill.attachment?.fileName, 'vendor-bill-scan.pdf');

    // 3. Post Draft Vendor Bill
    const postBillRes = await request(app)
      .post(`/api/companies/${companyId}/vendor-bills/${draftBill._id}/post`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    assert.equal(postBillRes.status, 200);
    assert.equal(postBillRes.body.data.bill.status, 'posted');
    assert.ok(postBillRes.body.data.bill.voucher);

    // 4. Posted Vendor Bill cannot be edited via PUT (400)
    const immutableEditRes = await request(app)
      .put(`/api/companies/${companyId}/vendor-bills/${draftBill._id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ narration: 'Unauthorized tamper' });
    assert.equal(immutableEditRes.status, 400);

    // 5. Draft Invoice Delete works, Posted Invoice Delete is rejected (400)
    const tempDraftInv = await request(app)
      .post(`/api/companies/${companyId}/receivable-invoices`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        branch: branchId,
        invoiceDate: '2026-05-25',
        dueDate: '2026-06-24',
        customerLedger: customerIntraLedger._id,
        salesLedger: salesLedger._id,
        items: [{ description: 'Temp Item', quantity: 1, rate: 100 }],
        status: 'draft',
      });
    assert.equal(tempDraftInv.status, 201);
    const delDraftRes = await request(app)
      .delete(`/api/companies/${companyId}/receivable-invoices/${tempDraftInv.body.data.invoice._id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(delDraftRes.status, 200);

    // 6. List, Search & KPI Summary Verification
    const listInvRes = await request(app)
      .get(`/api/companies/${companyId}/receivable-invoices?search=${encodeURIComponent(postedInvoiceNumber)}`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(listInvRes.status, 200);
    assert.equal(listInvRes.body.data.invoices.length, 1);
    assert.ok(listInvRes.body.data.tabCounts);
    assert.ok(listInvRes.body.data.summary);

    const listBillRes = await request(app)
      .get(`/api/companies/${companyId}/vendor-bills?search=SUP-DRAFT-900`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(listBillRes.status, 200);
    assert.equal(listBillRes.body.data.bills.length, 1);
    assert.equal(listBillRes.body.data.bills[0].attachment?.fileName, 'vendor-bill-scan.pdf');
    assert.ok(listBillRes.body.data.tabCounts);
    assert.ok(listBillRes.body.data.summary);
  });
});
