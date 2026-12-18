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
import Transaction from '../src/models/Transaction.js';
import ManualBillAllocation from '../src/models/ManualBillAllocation.js';
import TdsConfiguration from '../src/models/TdsConfiguration.js';
import AuditLog from '../src/models/AuditLog.js';
import MasterSequence from '../src/models/MasterSequence.js';
import { seedCompanyPredefinedGroups } from '../src/services/accountingGroupService.js';
import { seedCompanyPredefinedVoucherTypes } from '../src/services/voucherTypeService.js';
import { ensureCompanyAdminRole } from '../src/services/bootstrapService.js';
import { ensureTdsPayableLedger } from '../src/services/tdsConfigurationService.js';
import { computeFifoAllocation, getPartyBillsAndAdvances } from '../src/services/billAllocationService.js';
import { generateToken } from '../src/utils/token.js';

function getTestDbUri() {
  if (process.env.MONGODB_URI_TEST) return process.env.MONGODB_URI_TEST;
  if (env.mongodbUri) return env.mongodbUri.replace(/\/[^/?]+(\?|$)/, '/fids_accounting_erp_test$1');
  return 'mongodb://127.0.0.1:27017/fids_accounting_erp_test';
}

describe('Upgraded Manual Bill Allocation (CREDIT/DEBIT, Multi-Bill, Partial/Full, FIFO, Hold, TDS & Audit) Suite', () => {
  const ts = Date.now();
  let company;
  let branch;
  let adminUser;
  let token;

  let bankLedger;
  let customerLedger;
  let otherCustomerLedger;
  let vendorLedger;
  let salesLedger;
  let purchaseLedger;
  let tdsPayableLedger;

  let salesType;
  let purchaseType;
  let bankReceiptType;

  let custBill1Id;
  let custBill2Id;
  let custBillHeldId;
  let custAdvanceReceiptId;
  let custCreditNoteId;

  let vendBill1Id;
  let vendBill2Id;
  let tdsAdvanceVoucherId;

  before(async () => {
    await connectDB(getTestDbUri());

    company = await Company.create({
      name: `Upgraded MBA Co ${ts}`,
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
      name: 'MBA Admin',
      email: `mba_admin_${ts}@fids.local`,
      passwordHash: 'Password123!',
      roles: [adminRole._id],
      assignedCompanies: [company._id],
      assignedBranches: [branch._id],
      allBranchesAccess: true,
      status: 'active',
    });
    token = generateToken(await User.findById(adminUser._id).populate('roles'));

    const groups = await AccountingGroup.find({ company: company._id }).lean();
    const byName = (re) => groups.find((g) => re.test(g.name));

    bankLedger = await Ledger.create({
      company: company._id,
      name: `HDFC Bank ${ts}`,
      code: `BNK${String(ts).slice(-4)}`,
      accountType: 'Bank',
      group: byName(/Bank Accounts/i)._id,
      openingBalance: 1000000,
      openingBalanceType: 'Dr',
    });

    await Ledger.create({
      company: company._id,
      name: `Capital Account ${ts}`,
      code: `CAP${String(ts).slice(-4)}`,
      accountType: 'General Ledger',
      group: byName(/Capital Account/i)._id,
      openingBalance: 1000000,
      openingBalanceType: 'Cr',
    });

    customerLedger = await Ledger.create({
      company: company._id,
      name: `Sunrise Retail ${ts}`,
      code: `CUS1${String(ts).slice(-4)}`,
      accountType: 'Customer',
      group: byName(/Sundry Debtors/i)._id,
      openingBalance: 0,
      openingBalanceType: 'Dr',
    });

    otherCustomerLedger = await Ledger.create({
      company: company._id,
      name: `Other Debtor ${ts}`,
      code: `CUS2${String(ts).slice(-4)}`,
      accountType: 'Customer',
      group: byName(/Sundry Debtors/i)._id,
      openingBalance: 0,
      openingBalanceType: 'Dr',
    });

    vendorLedger = await Ledger.create({
      company: company._id,
      name: `Zenith Contractors ${ts}`,
      code: `VND${String(ts).slice(-4)}`,
      accountType: 'Vendor',
      group: byName(/Sundry Creditors/i)._id,
      openingBalance: 0,
      openingBalanceType: 'Cr',
      taxDetails: { panNumber: 'AAACZ1234K' },
    });

    await Vendor.create({
      companyId: company._id,
      vendorCode: `VZ-${String(ts).slice(-4)}`,
      vendorName: `Zenith Contractors ${ts}`,
      vendorType: 'Contractor',
      pan: 'AAACZ1234K',
      linkedLedgerId: vendorLedger._id,
      tdsApplicable: true,
    });

    salesLedger = await Ledger.create({
      company: company._id,
      name: `Domestic Sales ${ts}`,
      code: `SLS${String(ts).slice(-4)}`,
      accountType: 'General Ledger',
      group: byName(/Sales Accounts/i)._id,
    });

    purchaseLedger = await Ledger.create({
      company: company._id,
      name: `Contract Purchases ${ts}`,
      code: `PUR${String(ts).slice(-4)}`,
      accountType: 'General Ledger',
      group: byName(/Purchase Accounts/i)._id,
    });

    tdsPayableLedger = await ensureTdsPayableLedger(company._id, adminUser._id);

    const vTypes = await VoucherType.find({ company: company._id }).lean();
    salesType = vTypes.find((t) => t.name === 'Sales');
    purchaseType = vTypes.find((t) => t.name === 'Purchase');
    bankReceiptType = vTypes.find((t) => t.name === 'Bank Receipt') || vTypes.find((t) => t.name === 'Receipt');
    const creditNoteType = vTypes.find((t) => t.name === 'Credit Note');

    // Create 3 Customer Sales Invoices + 1 On-Account Receipt + 1 On-Account Credit Note
    const createVoucher = async (payload) => {
      const res = await request(app)
        .post(`/api/companies/${company._id}/vouchers`)
        .set('Authorization', `Bearer ${token}`)
        .send({ branch: branch._id, status: 'posted', ...payload });
      assert.equal(res.status, 201, `Failed voucher creation: ${JSON.stringify(res.body)}`);
      return res.body.data.voucher;
    };

    const sb1 = await createVoucher({
      voucherType: salesType._id,
      date: '2026-04-10',
      party: customerLedger._id,
      referenceNumber: `SINV-101-${ts}`,
      referenceDate: '2026-04-10',
      entries: [
        { ledger: customerLedger._id, type: 'Dr', amount: 30000 },
        { ledger: salesLedger._id, type: 'Cr', amount: 30000 },
      ],
    });
    custBill1Id = sb1._id;

    const sbHeld = await createVoucher({
      voucherType: salesType._id,
      date: '2026-04-12',
      party: customerLedger._id,
      referenceNumber: `SINV-HELD-${ts}`,
      referenceDate: '2026-04-12',
      entries: [
        { ledger: customerLedger._id, type: 'Dr', amount: 15000 },
        { ledger: salesLedger._id, type: 'Cr', amount: 15000 },
      ],
    });
    custBillHeldId = sbHeld._id;

    const sb2 = await createVoucher({
      voucherType: salesType._id,
      date: '2026-04-20',
      party: customerLedger._id,
      referenceNumber: `SINV-102-${ts}`,
      referenceDate: '2026-04-20',
      entries: [
        { ledger: customerLedger._id, type: 'Dr', amount: 40000 },
        { ledger: salesLedger._id, type: 'Cr', amount: 40000 },
      ],
    });
    custBill2Id = sb2._id;

    // Customer Receipt Advance (₹50,000) & Credit Note Advance (₹10,000)
    const rcpt = await createVoucher({
      voucherType: bankReceiptType._id,
      date: '2026-04-25',
      party: customerLedger._id,
      bankAccount: bankLedger._id,
      allocationMethod: 'On Account (FIFO)',
      referenceNumber: `ADV-RCPT-${ts}`,
      entries: [
        { ledger: bankLedger._id, type: 'Dr', amount: 50000 },
        { ledger: customerLedger._id, type: 'Cr', amount: 50000 },
      ],
    });
    custAdvanceReceiptId = rcpt._id;

    const crNote = await createVoucher({
      voucherType: creditNoteType._id,
      date: '2026-04-26',
      party: customerLedger._id,
      allocationMethod: 'On Account (FIFO)',
      referenceNumber: `CRN-001-${ts}`,
      entries: [
        { ledger: salesLedger._id, type: 'Dr', amount: 10000 },
        { ledger: customerLedger._id, type: 'Cr', amount: 10000 },
      ],
    });
    custCreditNoteId = crNote._id;

    // Create 2 Vendor Purchase Bills + 1 TDS-linked Advance Payment (₹60,000 gross)
    const pb1 = await createVoucher({
      voucherType: purchaseType._id,
      date: '2026-05-05',
      party: vendorLedger._id,
      referenceNumber: `VPINV-201-${ts}`,
      referenceDate: '2026-05-05',
      entries: [
        { ledger: purchaseLedger._id, type: 'Dr', amount: 35000 },
        { ledger: vendorLedger._id, type: 'Cr', amount: 35000 },
      ],
    });
    vendBill1Id = pb1._id;

    const pb2 = await createVoucher({
      voucherType: purchaseType._id,
      date: '2026-05-12',
      party: vendorLedger._id,
      referenceNumber: `VPINV-202-${ts}`,
      referenceDate: '2026-05-12',
      entries: [
        { ledger: purchaseLedger._id, type: 'Dr', amount: 50000 },
        { ledger: vendorLedger._id, type: 'Cr', amount: 50000 },
      ],
    });
    vendBill2Id = pb2._id;

    const tdsAdvRes = await request(app)
      .post(`/api/companies/${company._id}/tds-configurations/advance-payments`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        branchId: branch._id,
        date: '2026-05-15',
        vendorLedgerId: vendorLedger._id,
        paymentAccountLedgerId: bankLedger._id,
        tdsSection: '393(1)-6(i)-OTH',
        calculationMode: 'Normal',
        amount: 60000,
        status: 'posted',
        referenceNumber: `TADV-${ts}`,
        idempotencyKey: `mba-tds-${ts}`,
      });
    assert.equal(tdsAdvRes.status, 201, `TDS advance failed: ${JSON.stringify(tdsAdvRes.body)}`);
    tdsAdvanceVoucherId = tdsAdvRes.body.data.voucher._id;
  });

  after(async () => {
    try {
      if (company?._id) {
        await Promise.all([
          AuditLog.deleteMany({ company: company._id }),
          ManualBillAllocation.deleteMany({ company: company._id }),
          MasterSequence.deleteMany({ companyId: company._id }),
          Transaction.deleteMany({ company: company._id }),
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
      if (adminUser?._id) {
        await User.deleteOne({ _id: adminUser._id });
      }
    } finally {
      await disconnectDB();
    }
  });

  test('1. Auto-generated document number preview, Payment Hold protection & FIFO chronological ordering', async () => {
    const docNumRes = await request(app)
      .get(`/api/companies/${company._id}/bill-allocations/next-document-number`)
      .set('Authorization', `Bearer ${token}`);
    assert.equal(docNumRes.status, 200);
    assert.match(docNumRes.body.data.code, /^MBA-0001$/);

    // Put SINV-HELD on Payment Hold
    const holdRes = await request(app)
      .post(`/api/companies/${company._id}/bill-allocations/vouchers/${custBillHeldId}/hold`)
      .set('Authorization', `Bearer ${token}`)
      .send({ isHold: true, reason: 'Price discrepancy dispute' });
    assert.equal(holdRes.status, 200);
    assert.equal(holdRes.body.data.isPaymentHold, true);

    // FIFO computation must sort oldest eligible bills first & SKIP held bill (SINV-101 30k + SINV-102 20k = 50k)
    const context = await getPartyBillsAndAdvances(company._id, customerLedger._id);
    const fifo = computeFifoAllocation(context.openBills, 50000);
    assert.equal(fifo.billAllocations.length, 2);
    assert.equal(fifo.billAllocations[0].billReference, `SINV-101-${ts}`);
    assert.equal(fifo.billAllocations[0].allocatedAmount, 30000);
    assert.equal(fifo.billAllocations[1].billReference, `SINV-102-${ts}`);
    assert.equal(fifo.billAllocations[1].allocatedAmount, 20000);
    assert.equal(
      fifo.billAllocations.some((b) => b.billReference === `SINV-HELD-${ts}`),
      false,
      'Held bill must be skipped in FIFO allocation'
    );
  });

  test('2. CREDIT allocation: Multi-bill partial & full allocation with Party Ref, Narration, Document No & Validation rules', async () => {
    // Reject cross-party allocation attempt (putting Customer A's bill against Other Debtor)
    const crossPartyRes = await request(app)
      .post(`/api/companies/${company._id}/bill-allocations/allocate`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        partyId: otherCustomerLedger._id,
        billType: 'CREDIT',
        allocations: [{ billVoucher: custBill1Id, billReference: `SINV-101-${ts}`, allocatedAmount: 1000 }],
        advanceAdjustments: [{ advanceVoucher: custAdvanceReceiptId, adjustedAmount: 1000 }],
      });
    assert.equal(crossPartyRes.status, 400);

    // Allocate ₹45,000 of Receipt (₹50,000) across SINV-101 (₹30,000 full) + SINV-102 (₹15,000 partial)
    const allocRes = await request(app)
      .post(`/api/companies/${company._id}/bill-allocations/allocate`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        partyId: customerLedger._id,
        allocationDate: '2026-04-28',
        billType: 'CREDIT',
        partyType: 'Customer',
        sourceBill: {
          voucherId: custAdvanceReceiptId,
          billNumber: `ADV-RCPT-${ts}`,
          billDate: '2026-04-25',
          billAmount: 50000,
          previouslyAllocatedAmount: 0,
          balanceBefore: 50000,
          allocationAmount: 45000,
        },
        allocations: [
          {
            billVoucher: custBill1Id,
            billReference: `SINV-101-${ts}`,
            billDate: '2026-04-10',
            partyReferenceNumber: 'CUST-PO-881',
            partyReferenceDate: '2026-04-08',
            allocatedAmount: 30000,
            narration: 'Full settlement of April Invoice 101',
          },
          {
            billVoucher: custBill2Id,
            billReference: `SINV-102-${ts}`,
            billDate: '2026-04-20',
            partyReferenceNumber: 'CUST-PO-882',
            partyReferenceDate: '2026-04-18',
            allocatedAmount: 15000,
            narration: 'Partial installment on Invoice 102',
          },
        ],
        advanceAdjustments: [{ advanceVoucher: custAdvanceReceiptId, adjustedAmount: 45000 }],
        remarks: 'CREDIT multi-bill settlement test',
      });

    assert.equal(allocRes.status, 201, `CREDIT allocation failed: ${JSON.stringify(allocRes.body)}`);
    const doc1 = allocRes.body.data;
    assert.equal(doc1.documentNumber, 'MBA-0001');
    assert.equal(doc1.billType, 'CREDIT');
    assert.equal(doc1.allocations[0].partyReferenceNumber, 'CUST-PO-881');
    assert.equal(doc1.allocations[0].narration, 'Full settlement of April Invoice 101');
    assert.equal(doc1.allocations[1].remainingOutstanding, 25000);

    // Duplicate allocation number check & Preview incremented to MBA-0002
    const nextNumRes = await request(app)
      .get(`/api/companies/${company._id}/bill-allocations/next-document-number`)
      .set('Authorization', `Bearer ${token}`);
    assert.equal(nextNumRes.status, 200);
    assert.equal(nextNumRes.body.data.code, 'MBA-0002');

    // Verify SINV-102 now has ₹25,000 remaining & Receipt has ₹5,000 remaining; allocate remaining ₹5,000 Receipt + ₹10,000 Credit Note to SINV-102
    const creditNoteAllocRes = await request(app)
      .post(`/api/companies/${company._id}/bill-allocations/allocate`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        partyId: customerLedger._id,
        billType: 'CREDIT',
        partyType: 'Customer',
        allocations: [
          {
            billVoucher: custBill2Id,
            billReference: `SINV-102-${ts}`,
            partyReferenceNumber: 'CUST-PO-882',
            allocatedAmount: 15000,
            narration: 'Adjusted against receipt balance & credit note',
          },
        ],
        advanceAdjustments: [
          { advanceVoucher: custAdvanceReceiptId, adjustedAmount: 5000 },
          { advanceVoucher: custCreditNoteId, adjustedAmount: 10000 },
        ],
      });
    assert.equal(creditNoteAllocRes.status, 201, `Second CREDIT allocation failed: ${JSON.stringify(creditNoteAllocRes.body)}`);
    assert.equal(creditNoteAllocRes.body.data.documentNumber, 'MBA-0002');

    // Revert ONLY MBA-0002 and confirm MBA-0001 remains untouched (SINV-102 goes back to ₹25,000 remaining)
    const revRes = await request(app)
      .post(`/api/companies/${company._id}/bill-allocations/${creditNoteAllocRes.body.data._id}/revert`)
      .set('Authorization', `Bearer ${token}`)
      .send({ reason: 'Partial batch revert verification' });
    assert.equal(revRes.status, 200);
    assert.equal(revRes.body.data.status, 'reverted');

    const afterRevRes = await request(app)
      .get(`/api/companies/${company._id}/bill-allocations/parties/${customerLedger._id}/bills`)
      .set('Authorization', `Bearer ${token}`);
    const sinv102 = afterRevRes.body.data.openBills.find((b) => b.billReference === `SINV-102-${ts}`);
    assert.equal(sinv102.remainingAmount, 25000, 'MBA-0001 allocation must stay intact when MBA-0002 is reverted');
  });

  test('3. DEBIT allocation with TDS-linked Vendor Advance, unhold held bill, & complete audit history', async () => {
    // Allocate TDS-linked Vendor Advance (₹60,000) across VPINV-201 (₹35,000 full) + VPINV-202 (₹25,000 partial)
    const vendAllocRes = await request(app)
      .post(`/api/companies/${company._id}/bill-allocations/allocate`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        partyId: vendorLedger._id,
        allocationDate: '2026-05-16',
        billType: 'DEBIT',
        partyType: 'Vendor',
        sourceBill: {
          voucherId: tdsAdvanceVoucherId,
          billNumber: `TADV-${ts}`,
          billAmount: 60000,
          previouslyAllocatedAmount: 0,
          balanceBefore: 60000,
          allocationAmount: 60000,
        },
        allocations: [
          {
            billVoucher: vendBill1Id,
            billReference: `VPINV-201-${ts}`,
            partyReferenceNumber: 'SUP-901',
            partyReferenceDate: '2026-05-05',
            allocatedAmount: 35000,
            narration: 'Settled against TDS advance u/s 393(1)',
          },
          {
            billVoucher: vendBill2Id,
            billReference: `VPINV-202-${ts}`,
            partyReferenceNumber: 'SUP-902',
            partyReferenceDate: '2026-05-12',
            allocatedAmount: 25000,
            narration: 'Partial vendor bill settlement from TDS advance',
          },
        ],
        advanceAdjustments: [{ advanceVoucher: tdsAdvanceVoucherId, adjustedAmount: 60000 }],
        remarks: 'DEBIT TDS Advance settlement',
      });
    assert.equal(vendAllocRes.status, 201, `DEBIT allocation failed: ${JSON.stringify(vendAllocRes.body)}`);
    assert.equal(vendAllocRes.body.data.billType, 'DEBIT');
    assert.equal(vendAllocRes.body.data.documentNumber, 'MBA-0003');

    // Excess balance check after TDS advance is exhausted
    const excessRes = await request(app)
      .post(`/api/companies/${company._id}/bill-allocations/allocate`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        partyId: vendorLedger._id,
        billType: 'DEBIT',
        allocations: [{ billVoucher: vendBill2Id, billReference: `VPINV-202-${ts}`, allocatedAmount: 1000 }],
        advanceAdjustments: [{ advanceVoucher: tdsAdvanceVoucherId, adjustedAmount: 1000 }],
      });
    assert.equal(excessRes.status, 400);
    assert.equal(excessRes.body.error.code, 'ADVANCE_NOT_AVAILABLE');

    // Unhold SINV-HELD and verify it becomes eligible in FIFO
    const unholdRes = await request(app)
      .post(`/api/companies/${company._id}/bill-allocations/vouchers/${custBillHeldId}/hold`)
      .set('Authorization', `Bearer ${token}`)
      .send({ isHold: false, reason: 'Dispute resolved cleanly' });
    assert.equal(unholdRes.status, 200);
    assert.equal(unholdRes.body.data.isPaymentHold, false);

    // Check Vendor & Customer allocation history + immutable AuditLog records
    const [vendHistRes, custHistRes, auditCount] = await Promise.all([
      request(app)
        .get(`/api/companies/${company._id}/bill-allocations/parties/${vendorLedger._id}/history`)
        .set('Authorization', `Bearer ${token}`),
      request(app)
        .get(`/api/companies/${company._id}/bill-allocations/parties/${customerLedger._id}/history`)
        .set('Authorization', `Bearer ${token}`),
      AuditLog.countDocuments({
        company: company._id,
        action: { $in: ['BILL_ALLOCATION_CREATED', 'BILL_ALLOCATION_REVERTED', 'BILL_HOLD_UPDATED'] },
      }),
    ]);

    assert.equal(vendHistRes.status, 200);
    assert.equal(vendHistRes.body.data.length, 1);
    assert.equal(vendHistRes.body.data[0].billType, 'DEBIT');
    assert.equal(custHistRes.status, 200);
    assert.equal(custHistRes.body.data.length, 2);
    assert.ok(auditCount >= 5, `Expected >= 5 audit logs, got ${auditCount}`);
  });
});
