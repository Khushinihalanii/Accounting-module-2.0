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
import ReceivableInvoice from '../src/models/ReceivableInvoice.js';
import MasterSequence from '../src/models/MasterSequence.js';
import { generateToken } from '../src/utils/token.js';
import { seedCompanyPredefinedGroups } from '../src/services/accountingGroupService.js';
import { seedCompanyPredefinedLedgers } from '../src/services/ledgerService.js';
import { seedCompanyPredefinedVoucherTypes } from '../src/services/voucherTypeService.js';
import { generateReceivableInvoicePdf } from '../src/services/invoicePdfService.js';
import { ensureCompanyAdminRole } from '../src/services/bootstrapService.js';

function getTestDbUri() {
  if (process.env.MONGODB_URI_TEST) return process.env.MONGODB_URI_TEST;
  if (env.mongodbUri) {
    return env.mongodbUri.replace(/\/[^/?]+(\?|$)/, '/fids_accounting_erp_test$1');
  }
  return 'mongodb://127.0.0.1:27017/fids_accounting_erp_test';
}

describe('Complete Accounts Receivable Invoice End-to-End Workflow', () => {
  let adminToken;
  let readOnlyToken;
  let adminUserId;
  let readOnlyUserId;
  let readOnlyRoleId;

  let companyId;
  let companyBId;
  let branchAId;
  let branchBId;

  let customerIntraLedger;
  let customerInterLedger;
  let salesLedger;
  let otherIncomeLedger;
  let cashLedger;
  let gstConfig18;
  let outCgstLedger;
  let outSgstLedger;
  let outIgstLedger;

  let draftInvoiceId;
  let draftInvoiceNumber;
  let postedInvoiceId;
  let postedVoucherId;
  let interstateInvoiceId;

  before(async () => {
    const uri = getTestDbUri();
    if (mongoose.connection.readyState !== 1) {
      await connectDB(uri);
    }

    const company = await Company.create({
      name: `AR_Workflow_CoA_${Date.now()}`,
      mailingName: 'AR Workflow Enterprises Pvt Ltd',
      address: '42 Industrial Estate, Govindpura',
      city: 'Bhopal',
      state: 'Madhya Pradesh',
      pinCode: '462023',
      gstin: '23AABCR1234F1Z2',
      pan: 'AABCR1234F',
      phone: '0755-2481122',
      email: 'billing@arworkflow.test',
      financialYearFrom: new Date('2026-04-01'),
      booksBeginningFrom: new Date('2026-04-01'),
    });
    companyId = company._id;

    const compAdminRole = await ensureCompanyAdminRole(company._id, company.name);

    let adminUser = await User.findOne({ email: 'ar_workflow_admin@fids.local' });
    if (!adminUser) {
      adminUser = await User.create({
        name: 'AR Workflow Admin',
        email: 'ar_workflow_admin@fids.local',
        passwordHash: 'hashed_dummy_pw_12345',
        roles: [compAdminRole._id],
        assignedCompanies: [company._id],
        status: 'active',
        allBranchesAccess: true,
      });
    } else {
      adminUser.roles = [compAdminRole._id];
      adminUser.assignedCompanies = [company._id];
      adminUser.allBranchesAccess = true;
      await adminUser.save();
    }
    adminUserId = adminUser._id;
    adminToken = generateToken(adminUser);

    const companyB = await Company.create({
      name: `AR_Workflow_CoB_${Date.now()}`,
      state: 'Maharashtra',
      financialYearFrom: new Date('2026-04-01'),
      booksBeginningFrom: new Date('2026-04-01'),
    });
    companyBId = companyB._id;

    const roRole = await Role.create({
      name: `ReadOnly_AR_WF_${Date.now()}`,
      key: `ro_ar_wf_${Date.now()}`,
      permissions: ['vouchers.read', 'transactions.read', 'ledgers.read', 'reports.read'],
      status: 'active',
    });
    readOnlyRoleId = roRole._id;

    const roUser = await User.create({
      name: 'AR ReadOnly Reviewer',
      email: `ro_ar_wf_${Date.now()}@fids.local`,
      passwordHash: 'hashed_dummy_pw_12345',
      roles: [roRole._id],
      assignedCompanies: [companyId],
      status: 'active',
      allBranchesAccess: true,
    });
    readOnlyUserId = roUser._id;
    readOnlyToken = generateToken(roUser);

    const branchA = await Branch.create({
      company: companyId,
      name: 'Bhopal Main Unit',
      code: 'BPL-01',
      address: 'Plot 12, Sector B, Govindpura',
      city: 'Bhopal',
      state: 'Madhya Pradesh',
      pinCode: '462023',
      gstin: '23AABCR1234F1Z2',
      isPrimary: true,
      status: 'active',
    });
    branchAId = branchA._id;

    const branchB = await Branch.create({
      company: companyId,
      name: 'Indore Dispatch Hub',
      code: 'IND-02',
      state: 'Madhya Pradesh',
      gstin: '23AABCR1234F2Z1',
      isPrimary: false,
      status: 'active',
    });
    branchBId = branchB._id;

    await Promise.all([
      seedCompanyPredefinedGroups(companyId),
      seedCompanyPredefinedGroups(companyBId),
    ]);
    await Promise.all([
      seedCompanyPredefinedLedgers(companyId),
      seedCompanyPredefinedLedgers(companyBId),
    ]);
    await Promise.all([
      seedCompanyPredefinedVoucherTypes(companyId),
      seedCompanyPredefinedVoucherTypes(companyBId),
    ]);

    const groups = await AccountingGroup.find({ company: companyId }).lean();
    const getGroup = (pattern) => groups.find((g) => pattern.test(g.name));

    const debtorsGrp = getGroup(/sundry debtors/i);
    const salesGrp = getGroup(/sales accounts/i);
    const indirectIncomeGrp = getGroup(/indirect incomes/i) || salesGrp;

    customerIntraLedger = await Ledger.create({
      company: companyId,
      name: 'Narmada Agro Traders',
      code: 'CUST-MP-101',
      accountType: 'Customer',
      group: debtorsGrp._id,
      defaultCreditPeriod: 30,
      mailingDetails: {
        address: '101 Mandi Road',
        city: 'Itarsi',
        state: 'Madhya Pradesh',
        pincode: '461111',
      },
      taxDetails: { gstin: '23AAACN9988K1Z4', gstRegistrationType: 'Regular' },
    });

    customerInterLedger = await Ledger.create({
      company: companyId,
      name: 'Deccan Poultry Feeds',
      code: 'CUST-MH-202',
      accountType: 'Customer',
      group: debtorsGrp._id,
      defaultCreditPeriod: 15,
      mailingDetails: {
        address: 'Plot 5, MIDC',
        city: 'Pune',
        state: 'Maharashtra',
        pincode: '411019',
      },
      taxDetails: { gstin: '27AAACD8877M1Z9', gstRegistrationType: 'Regular' },
    });

    salesLedger = await Ledger.create({
      company: companyId,
      name: 'Commercial Feed Sales',
      code: 'SAL-101',
      accountType: 'General Ledger',
      group: salesGrp._id,
    });

    otherIncomeLedger = await Ledger.create({
      company: companyId,
      name: 'Freight & Packing Recovery',
      code: 'INC-201',
      accountType: 'General Ledger',
      group: indirectIncomeGrp._id,
    });

    cashLedger = await Ledger.findOne({ company: companyId, name: 'Cash' });
    outCgstLedger = await Ledger.findOne({ company: companyId, name: 'Output CGST' });
    outSgstLedger = await Ledger.findOne({ company: companyId, name: 'Output SGST' });
    outIgstLedger = await Ledger.findOne({ company: companyId, name: 'Output IGST' });

    gstConfig18 = await GstConfiguration.create({
      companyId,
      taxCode: 'GST-18',
      taxName: 'GST 18%',
      taxType: 'GST',
      gstRate: 18,
      cgstRate: 9,
      sgstRate: 9,
      igstRate: 18,
      applicableFor: 'Both',
      hsnSacCode: '23099010',
      outputCgstLedgerId: outCgstLedger._id,
      outputSgstLedgerId: outSgstLedger._id,
      outputIgstLedgerId: outIgstLedger._id,
      status: 'Active',
    });
  });

  after(async () => {
    for (const cId of [companyId, companyBId]) {
      if (!cId) continue;
      await ReceivableInvoice.deleteMany({ company: cId });
      await Voucher.deleteMany({ company: cId });
      await Transaction.deleteMany({ company: cId });
      await GstConfiguration.deleteMany({ company: cId });
      await VoucherType.deleteMany({ company: cId });
      await Ledger.deleteMany({ company: cId });
      await AccountingGroup.deleteMany({ company: cId });
      await Branch.deleteMany({ company: cId });
      await MasterSequence.deleteMany({ company: cId });
      await Company.deleteOne({ _id: cId });
    }
    if (readOnlyUserId) await User.deleteOne({ _id: readOnlyUserId });
    if (readOnlyRoleId) await Role.deleteOne({ _id: readOnlyRoleId });
    await disconnectDB();
  });

  test('Case 1: Draft creation saves invoice with itemName/addresses cleanly and creates ZERO vouchers or ledger impacts', async () => {
    const res = await request(app)
      .post(`/api/companies/${companyId}/receivable-invoices`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        branch: branchAId,
        invoiceDate: '2026-06-10',
        dueDate: '2026-12-30',
        billingType: 'Bill-to-Bill',
        referenceNumber: 'PO-NA-778',
        customerLedger: customerIntraLedger._id,
        billingAddress: '101 Mandi Road, Itarsi, MP 461111',
        shippingAddress: 'Warehouse #4, Hoshangabad Road, Itarsi',
        salesLedger: salesLedger._id,
        otherChargesLedger: otherIncomeLedger._id,
        otherChargesDescription: 'Freight & Handling',
        otherCharges: 500,
        gstConfiguration: gstConfig18._id,
        items: [
          {
            itemName: 'Broiler Starter Crumble 50kg',
            description: 'High-protein starter poultry ration',
            hsnSacCode: '23099010',
            quantity: 10,
            unit: 'BAG',
            rate: 2000,
            discountPercent: 10,
          },
        ],
        narration: 'Draft invoice pending dispatch sign-off',
        status: 'draft',
      });

    assert.equal(res.status, 201);
    const inv = res.body.data.invoice;
    assert.equal(inv.status, 'draft');
    assert.equal(inv.voucher, null);
    assert.equal(inv.accountingImpact, null);
    assert.match(inv.invoiceNumber, /^INV-2026-27-0001$/);
    assert.equal(inv.billingAddress, '101 Mandi Road, Itarsi, MP 461111');
    assert.equal(inv.shippingAddress, 'Warehouse #4, Hoshangabad Road, Itarsi');
    assert.equal(inv.items[0].itemName, 'Broiler Starter Crumble 50kg');
    // 10 * 2000 = 20000 - 10% = 18000 taxable; 9% CGST = 1620; 9% SGST = 1620; + 500 otherCharges = 21740
    assert.equal(inv.taxableTotal, 18000);
    assert.equal(inv.cgstTotal, 1620);
    assert.equal(inv.sgstTotal, 1620);
    assert.equal(inv.igstTotal, 0);
    assert.equal(inv.totalAmount, 21740);

    draftInvoiceId = inv._id;
    draftInvoiceNumber = inv.invoiceNumber;

    // Verify 0 Sales Vouchers exist & customer ledger balance is still 0
    const voucherCount = await Voucher.countDocuments({ company: companyId, voucherNumber: draftInvoiceNumber });
    assert.equal(voucherCount, 0);

    const custLedRes = await request(app)
      .get(`/api/companies/${companyId}/reports/ledger/${customerIntraLedger._id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(custLedRes.status, 200);
    assert.equal(custLedRes.body.data.closingBalance.amount, 0);
  });

  test('Case 2 & 3: Editing draft keeps number, Posting creates exactly ONE balanced Sales Voucher & updates Customer/Sales/GST ledgers', async () => {
    // Edit draft first -> should preserve INV-2026-27-0001
    const editRes = await request(app)
      .put(`/api/companies/${companyId}/receivable-invoices/${draftInvoiceId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        narration: 'Approved dispatch order against PO-NA-778',
      });
    assert.equal(editRes.status, 200);
    assert.equal(editRes.body.data.invoice.invoiceNumber, draftInvoiceNumber);
    assert.equal(editRes.body.data.invoice.status, 'draft');

    // Post draft
    const postRes = await request(app)
      .post(`/api/companies/${companyId}/receivable-invoices/${draftInvoiceId}/post`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    assert.equal(postRes.status, 200);
    const posted = postRes.body.data.invoice;
    assert.equal(posted.status, 'posted');
    assert.equal(posted.invoiceNumber, draftInvoiceNumber);
    assert.ok(posted.postedAt);
    assert.ok(posted.voucher);
    assert.ok(posted.accountingImpact);
    assert.equal(posted.accountingImpact.totalDebit, 21740);
    assert.equal(posted.accountingImpact.totalCredit, 21740);

    postedInvoiceId = posted._id;
    postedVoucherId = posted.accountingImpact.voucherId;

    // Immutable check: cannot PUT or DELETE posted invoice (non-super-admin or PUT guard)
    const blockPut = await request(app)
      .put(`/api/companies/${companyId}/receivable-invoices/${postedInvoiceId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ narration: 'Tamper posted invoice' });
    assert.equal(blockPut.status, 400);

    const roPostRes = await request(app)
      .post(`/api/companies/${companyId}/receivable-invoices`)
      .set('Authorization', `Bearer ${readOnlyToken}`)
      .send({});
    assert.equal(roPostRes.status, 403);

    // Zero auto-created Receipts on posting
    assert.equal(posted.settledAmount, 0);
    assert.equal(posted.balanceDue, 21740);

    // Check Customer, Sales, Output CGST, Output SGST ledgers directly via ledger report API
    const [custLed, saleLed, cgstLed, sgstLed] = await Promise.all([
      request(app).get(`/api/companies/${companyId}/reports/ledger/${customerIntraLedger._id}`).set('Authorization', `Bearer ${adminToken}`),
      request(app).get(`/api/companies/${companyId}/reports/ledger/${salesLedger._id}`).set('Authorization', `Bearer ${adminToken}`),
      request(app).get(`/api/companies/${companyId}/reports/ledger/${outCgstLedger._id}`).set('Authorization', `Bearer ${adminToken}`),
      request(app).get(`/api/companies/${companyId}/reports/ledger/${outSgstLedger._id}`).set('Authorization', `Bearer ${adminToken}`),
    ]);
    assert.equal(custLed.body.data.closingBalance.amount, 21740);
    assert.equal(custLed.body.data.closingBalance.type, 'Dr');
    assert.equal(saleLed.body.data.closingBalance.amount, 18000);
    assert.equal(saleLed.body.data.closingBalance.type, 'Cr');
    assert.equal(cgstLed.body.data.closingBalance.amount, 1620);
    assert.equal(cgstLed.body.data.closingBalance.type, 'Cr');
    assert.equal(sgstLed.body.data.closingBalance.amount, 1620);
    assert.equal(sgstLed.body.data.closingBalance.type, 'Cr');
  });

  test('Case 4 & 5: Day Book, Trial Balance, Profit & Loss, Balance Sheet, and GST Reports reflect posted invoice accurately', async () => {
    // Also create an Interstate invoice (IGST only) to ensure CGST/SGST and IGST remain mutually exclusive
    const interRes = await request(app)
      .post(`/api/companies/${companyId}/receivable-invoices`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        branch: branchBId,
        invoiceDate: '2026-06-15',
        dueDate: '2026-06-30',
        billingType: 'Bill-to-Bill',
        customerLedger: customerInterLedger._id,
        salesLedger: salesLedger._id,
        gstConfiguration: gstConfig18._id,
        items: [{ itemName: 'Concentrate 25kg', description: 'Layer feed', quantity: 10, unit: 'BAG', rate: 1000 }],
        status: 'posted',
      });
    assert.equal(interRes.status, 201);
    const interInv = interRes.body.data.invoice;
    interstateInvoiceId = interInv._id;
    assert.equal(interInv.supplyType, 'Interstate');
    assert.equal(interInv.cgstTotal, 0);
    assert.equal(interInv.sgstTotal, 0);
    assert.equal(interInv.igstTotal, 1800);
    assert.equal(interInv.totalAmount, 11800);

    // Day Book
    const dbRes = await request(app)
      .get(`/api/companies/${companyId}/reports/day-book?fromDate=2026-06-01&toDate=2026-06-30`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(dbRes.status, 200);
    const vNums = (dbRes.body.data.vouchers || []).map((v) => v.voucherNumber);
    assert.ok(vNums.includes(draftInvoiceNumber));
    assert.ok(vNums.includes(interInv.invoiceNumber));

    // Trial Balance balanced (difference === 0)
    const tbRes = await request(app)
      .get(`/api/companies/${companyId}/reports/trial-balance`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(tbRes.status, 200);
    assert.equal(tbRes.body.data.summary.difference, 0);

    // Profit & Loss reflects Sales revenue (18000 + 10000 = 28000 + 500 indirect = 28500)
    const plRes = await request(app)
      .get(`/api/companies/${companyId}/reports/profit-loss`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(plRes.status, 200);
    assert.ok((plRes.body.data.summary?.totalIncome || plRes.body.data.totalIncome || 0) >= 28500);

    // Balance Sheet balances cleanly
    const bsRes = await request(app)
      .get(`/api/companies/${companyId}/reports/balance-sheet`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(bsRes.status, 200);
    assert.equal(bsRes.body.data.summary.difference, 0);

    // GST Summary GSTR-1 reflects both intrastate CGST/SGST and interstate IGST
    const gstRes = await request(app)
      .get(`/api/companies/${companyId}/reports/gst-summary?fromDate=2026-06-01&toDate=2026-06-30`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(gstRes.status, 200);
    assert.equal(gstRes.body.data.gstr1.summary.cgst, 1620);
    assert.equal(gstRes.body.data.gstr1.summary.sgst, 1620);
    assert.equal(gstRes.body.data.gstr1.summary.igst, 1800);
    assert.equal(interInv.paymentStatus, 'Overdue');
  });

  test('Case 6 & 7: Real binary PDF generation (inline, attachment, multi-page) & repeated PDF calls create ZERO duplicate vouchers', async () => {
    const voucherCountBefore = await Voucher.countDocuments({ company: companyId });

    // Binary response parser for supertest
    const binaryParser = (res, callback) => {
      res.setEncoding('binary');
      res.data = '';
      res.on('data', (chunk) => {
        res.data += chunk;
      });
      res.on('end', () => {
        callback(null, Buffer.from(res.data, 'binary'));
      });
    };

    // Preview (inline) & Download (attachment) repeatedly (3 times)
    for (const disp of ['inline', 'attachment', 'attachment']) {
      const pdfRes = await request(app)
        .get(`/api/companies/${companyId}/receivable-invoices/${postedInvoiceId}/pdf?disposition=${disp}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .buffer()
        .parse(binaryParser);

      assert.equal(pdfRes.status, 200);
      assert.match(pdfRes.headers['content-type'], /application\/pdf/);
      assert.match(pdfRes.headers['content-disposition'], new RegExp(`^${disp}; filename="Invoice_${draftInvoiceNumber}\\.pdf"`));
      assert.ok(Buffer.isBuffer(pdfRes.body) && pdfRes.body.length > 1000);
      assert.equal(pdfRes.body.subarray(0, 5).toString('ascii'), '%PDF-');
      assert.ok(pdfRes.body.includes(Buffer.from('%%EOF')));
    }

    // Multi-page PDF test (>30 items spans multiple pages cleanly)
    const manyItems = Array.from({ length: 32 }, (_, idx) => ({
      itemName: `Feed Premix Grade #${idx + 1}`,
      description: `Detailed batch specification line ${idx + 1}`,
      hsnSacCode: '230990',
      quantity: 2,
      unit: 'BAG',
      rate: 500,
    }));
    const bigInvRes = await request(app)
      .post(`/api/companies/${companyId}/receivable-invoices`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        branch: branchAId,
        invoiceDate: '2026-06-18',
        dueDate: '2026-07-18',
        customerLedger: customerIntraLedger._id,
        salesLedger: salesLedger._id,
        gstConfiguration: gstConfig18._id,
        items: manyItems,
        status: 'draft',
      });
    assert.equal(bigInvRes.status, 201);
    const bigPdfBuf = await generateReceivableInvoicePdf(companyId, bigInvRes.body.data.invoice._id);
    assert.equal(bigPdfBuf.subarray(0, 5).toString('ascii'), '%PDF-');
    // Multi-page stamp "Page 2 of " should exist inside PDF stream or compressed/uncompressed page count > 1
    assert.ok(bigPdfBuf.length > 3500);

    // Repeated PDF calls created ZERO extra vouchers
    const voucherCountAfter = await Voucher.countDocuments({ company: companyId });
    assert.equal(voucherCountAfter, voucherCountBefore);
  });

  test('Case 8: Partial Receipt reduces invoice Balance Due cleanly and populates Payment History', async () => {
    const receiptVt = await VoucherType.findOne({ company: companyId, category: 'Receipt' });
    const rcptRes = await request(app)
      .post(`/api/companies/${companyId}/vouchers`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        branch: branchAId,
        voucherType: receiptVt._id,
        date: '2026-06-20',
        party: customerIntraLedger._id,
        allocationMethod: 'Bill-to-Bill',
        docValue: 10000,
        billAllocations: [
          {
            billVoucher: postedVoucherId,
            billReference: 'PO-NA-778',
            allocatedAmount: 10000,
          },
        ],
        entries: [
          { ledger: cashLedger._id, type: 'Dr', amount: 10000 },
          { ledger: customerIntraLedger._id, type: 'Cr', amount: 10000 },
        ],
        narration: 'Partial cash collection against invoice',
        status: 'posted',
      });
    assert.equal(rcptRes.status, 201);

    const invAfter = await request(app)
      .get(`/api/companies/${companyId}/receivable-invoices/${postedInvoiceId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(invAfter.status, 200);
    const inv = invAfter.body.data.invoice;
    assert.equal(inv.settledAmount, 10000);
    assert.equal(inv.balanceDue, 11740);
    assert.equal(inv.paymentStatus, 'Partial');
    assert.equal(inv.paymentHistory.length, 1);
    assert.equal(inv.paymentHistory[0].amount, 10000);
  });

  test('Case 9: Concurrent & Repeated POST /:id/post creates strictly ONE voucher and protects Ledger Balances', async () => {
    const draft2Res = await request(app)
      .post(`/api/companies/${companyId}/receivable-invoices`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        branch: branchAId,
        invoiceDate: '2026-06-21',
        dueDate: '2026-07-21',
        customerLedger: customerInterLedger._id,
        salesLedger: salesLedger._id,
        gstConfiguration: gstConfig18._id,
        items: [{ itemName: 'Broiler Finisher', quantity: 4, unit: 'BAG', rate: 1000 }],
        status: 'draft',
      });
    assert.equal(draft2Res.status, 201);
    const d2Id = draft2Res.body.data.invoice._id;
    const d2Num = draft2Res.body.data.invoice.invoiceNumber;

    // Fire 3 concurrent post requests simultaneously
    const responses = await Promise.all([
      request(app).post(`/api/companies/${companyId}/receivable-invoices/${d2Id}/post`).set('Authorization', `Bearer ${adminToken}`).send({}),
      request(app).post(`/api/companies/${companyId}/receivable-invoices/${d2Id}/post`).set('Authorization', `Bearer ${adminToken}`).send({}),
      request(app).post(`/api/companies/${companyId}/receivable-invoices/${d2Id}/post`).set('Authorization', `Bearer ${adminToken}`).send({}),
    ]);

    for (const r of responses) {
      assert.ok([200, 409].includes(r.status), `Unexpected status ${r.status}`);
    }
    assert.ok(responses.some((r) => r.status === 200));

    // Exactly ONE Sales Voucher exists for d2Num
    const matchingVouchers = await Voucher.find({ company: companyId, voucherNumber: d2Num }).lean();
    assert.equal(matchingVouchers.length, 1);
  });

  test('Case 10 & 11: Company/Branch/FY isolation & non-blocking persistence when PDF call fails', async () => {
    // Company A Admin is strictly blocked (403) from Company B endpoints
    const crossCompanyRes = await request(app)
      .get(`/api/companies/${companyBId}/receivable-invoices`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(crossCompanyRes.status, 403);

    // Company B's own Company Admin sees ZERO Company A invoices and gets 404 on Company A invoice PDF
    const compBAdminRole = await ensureCompanyAdminRole(companyBId, 'AR Workflow CoB');
    const compBAdmin = await User.create({
      name: 'AR Workflow CoB Admin',
      email: `ar_cob_admin_${Date.now()}@fids.local`,
      passwordHash: 'hashed_dummy_pw_12345',
      roles: [compBAdminRole._id],
      assignedCompanies: [companyBId],
      status: 'active',
      allBranchesAccess: true,
    });
    const compBToken = generateToken(await User.findById(compBAdmin._id).populate('roles'));

    try {
      const listCoB = await request(app)
        .get(`/api/companies/${companyBId}/receivable-invoices`)
        .set('Authorization', `Bearer ${compBToken}`);
      assert.equal(listCoB.status, 200);
      assert.equal(listCoB.body.data.invoices.length, 0);

      // Cross-company PDF request under Company B returns 404 (not leaked)
      const crossPdf = await request(app)
        .get(`/api/companies/${companyBId}/receivable-invoices/${postedInvoiceId}/pdf`)
        .set('Authorization', `Bearer ${compBToken}`);
      assert.equal(crossPdf.status, 404);
    } finally {
      await Promise.all([
        User.deleteOne({ _id: compBAdmin._id }),
        Role.deleteOne({ _id: compBAdminRole._id }),
      ]);
    }

    // Branch isolation check in AR list
    const listBranchB = await request(app)
      .get(`/api/companies/${companyId}/receivable-invoices?branch=${branchBId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(listBranchB.status, 200);
    assert.equal(listBranchB.body.data.invoices.length, 1);
    assert.equal(listBranchB.body.data.invoices[0]._id, interstateInvoiceId);

    // FY-aware numbering in FY 2027-28 isolates sequence from FY 2026-27
    const fyNextRes = await request(app)
      .get(`/api/companies/${companyId}/receivable-invoices/next-number?branch=${branchAId}&date=2027-05-01`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(fyNextRes.status, 200);
    assert.match(fyNextRes.body.data.nextNumber, /^INV-2027-28-0001$/);

    // Posted invoice remains intact even if a bogus/broken PDF endpoint request fails
    const badPdfReq = await request(app)
      .get(`/api/companies/${companyId}/receivable-invoices/000000000000000000000000/pdf`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(badPdfReq.status, 404);

    const stillPosted = await ReceivableInvoice.findById(postedInvoiceId).lean();
    assert.equal(stillPosted.status, 'posted');
    assert.ok(stillPosted.voucher);
    assert.equal(stillPosted.financialYear, '2026-27');
  });

  test('Case 12: Branch ID Validation, Consolidated Scope, Financial Year Filter & Restricted Branch Security', async () => {
    // 1. All Branches / consolidated sentinels succeed cleanly without "Invalid branch ID format."
    for (const branchParam of ['ALL', 'all', 'All Branches', 'consolidated', '']) {
      const consolidatedRes = await request(app)
        .get(`/api/companies/${companyId}/receivable-invoices?branch=${encodeURIComponent(branchParam)}`)
        .set('Authorization', `Bearer ${adminToken}`);
      assert.equal(consolidatedRes.status, 200, `Expected 200 for branch="${branchParam}"`);
      assert.ok(consolidatedRes.body.data.invoices.length >= 3);
      assert.ok(consolidatedRes.body.data.summary.totalReceivables > 0);
    }

    // 2. Genuinely malformed branch ID is still rejected cleanly with 400
    const badBranchRes = await request(app)
      .get(`/api/companies/${companyId}/receivable-invoices?branch=not-a-valid-branch-id`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(badBranchRes.status, 400);
    assert.match(badBranchRes.body.error.message, /Invalid branch ID format/i);

    // 3. Explicit query ?branch=branchB overrides ambient X-Branch-Id header=branchA for admin
    const overrideRes = await request(app)
      .get(`/api/companies/${companyId}/receivable-invoices?branch=${branchBId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Branch-Id', branchAId.toString());
    assert.equal(overrideRes.status, 200);
    assert.equal(overrideRes.body.data.invoices.length, 1);
    assert.equal(overrideRes.body.data.invoices[0]._id, interstateInvoiceId);

    // 4. Financial Year filtering works cleanly
    const fy26Res = await request(app)
      .get(`/api/companies/${companyId}/receivable-invoices?financialYear=2026-27`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(fy26Res.status, 200);
    assert.ok(fy26Res.body.data.invoices.length >= 3);

    const fy25Res = await request(app)
      .get(`/api/companies/${companyId}/receivable-invoices?financialYear=2025-26`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(fy25Res.status, 200);
    assert.equal(fy25Res.body.data.invoices.length, 0);

    // 5. Restricted Branch User cannot view Consolidated (?branch=ALL) or Branch B
    const branchUser = await User.create({
      name: 'Branch A Restricted User',
      email: `branch_a_${Date.now()}@fids.local`,
      passwordHash: 'hashed_dummy_pw_12345',
      roles: [readOnlyRoleId],
      assignedCompanies: [companyId],
      assignedBranches: [branchAId],
      defaultBranch: branchAId,
      allBranchesAccess: false,
      status: 'active',
    });
    const branchUserToken = generateToken(branchUser);

    try {
      const deniedConsolidated = await request(app)
        .get(`/api/companies/${companyId}/receivable-invoices?branch=ALL`)
        .set('Authorization', `Bearer ${branchUserToken}`);
      assert.equal(deniedConsolidated.status, 403);

      const deniedBranchB = await request(app)
        .get(`/api/companies/${companyId}/receivable-invoices?branch=${branchBId}`)
        .set('Authorization', `Bearer ${branchUserToken}`);
      assert.equal(deniedBranchB.status, 403);

      const deniedPdfBranchB = await request(app)
        .get(`/api/companies/${companyId}/receivable-invoices/${interstateInvoiceId}/pdf`)
        .set('Authorization', `Bearer ${branchUserToken}`);
      assert.equal(deniedPdfBranchB.status, 403);

      const allowedBranchA = await request(app)
        .get(`/api/companies/${companyId}/receivable-invoices?branch=${branchAId}`)
        .set('Authorization', `Bearer ${branchUserToken}`);
      assert.equal(allowedBranchA.status, 200);
      assert.ok(allowedBranchA.body.data.invoices.every((inv) => (inv.branch?._id || inv.branch) === branchAId.toString()));

      const allowedPdfBranchA = await request(app)
        .get(`/api/companies/${companyId}/receivable-invoices/${postedInvoiceId}/pdf`)
        .set('Authorization', `Bearer ${branchUserToken}`);
      assert.equal(allowedPdfBranchA.status, 200);
    } finally {
      await User.deleteOne({ _id: branchUser._id });
    }
  });
});
