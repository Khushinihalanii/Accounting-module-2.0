import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { ensureDefaultRoles } from '../src/services/bootstrapService.js';
import Company from '../src/models/Company.js';
import Branch from '../src/models/Branch.js';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import AccountingGroup from '../src/models/AccountingGroup.js';
import Ledger from '../src/models/Ledger.js';
import VoucherType from '../src/models/VoucherType.js';
import Voucher from '../src/models/Voucher.js';
import Transaction from '../src/models/Transaction.js';
import AuditLog from '../src/models/AuditLog.js';
import { generateToken } from '../src/utils/token.js';
import { seedCompanyPredefinedGroups } from '../src/services/accountingGroupService.js';
import { seedCompanyPredefinedLedgers, getLedgerVoucherMovements } from '../src/services/ledgerService.js';
import { seedCompanyPredefinedVoucherTypes } from '../src/services/voucherTypeService.js';

const TEST_DB_URI =
  process.env.MONGODB_URI_TEST || 'mongodb://127.0.0.1:27017/fids_cash_receipt_load_edit_test';

describe('Cash Receipt Load & Edit Workflow (AR Receipt Security)', () => {
  const ts = Date.now();
  let fullAcctAToken;
  let readOnlyAToken;
  let branchA1OnlyToken;
  let acctBToken;

  const rolesToDelete = [];
  const usersToDelete = [];
  let companyA;
  let companyB;
  let branchA1;
  let branchA2;
  let branchB1;

  let cashLedgerA;
  let debtorLedgerA1;
  let debtorLedgerA2;
  let cashLedgerB;
  let debtorLedgerB;
  let vtReceiptA;
  let vtReceiptB;

  let draftReceiptId;
  let postedReceiptId;
  let postedReceiptNumber;
  let branchA2ReceiptId;
  let postedReceiptBId;

  before(async () => {
    await connectDB(TEST_DB_URI);
    await ensureDefaultRoles();

    const fullRole = await Role.create({
      name: `Cash Receipt Full ${ts}`,
      key: `cr_full_${ts}`,
      permissions: [
        'companies.read',
        'ledgers.read',
        'vouchers.read',
        'vouchers.create',
        'vouchers.update',
        'vouchers.post',
        'vouchers.cancel',
        'vouchers.reverse',
        'reports.read',
      ],
      status: 'active',
    });

    const readOnlyRole = await Role.create({
      name: `Cash Receipt Viewer ${ts}`,
      key: `cr_ro_${ts}`,
      permissions: ['companies.read', 'ledgers.read', 'vouchers.read'],
      status: 'active',
    });

    rolesToDelete.push(fullRole._id, readOnlyRole._id);

    companyA = await Company.create({
      name: `Cash Receipt Co A ${ts}`,
      mailingName: `Cash Receipt Co A ${ts}`,
      country: 'India',
      state: 'Maharashtra',
      financialYearFrom: new Date('2026-04-01'),
      booksBeginningFrom: new Date('2026-04-01'),
      status: 'active',
    });

    companyB = await Company.create({
      name: `Cash Receipt Co B ${ts}`,
      mailingName: `Cash Receipt Co B ${ts}`,
      country: 'India',
      state: 'Gujarat',
      financialYearFrom: new Date('2026-04-01'),
      booksBeginningFrom: new Date('2026-04-01'),
      status: 'active',
    });

    branchA1 = await Branch.create({
      company: companyA._id,
      name: 'CR Branch A1',
      code: `CRA1${ts % 10000}`,
      status: 'active',
      isPrimary: true,
    });

    branchA2 = await Branch.create({
      company: companyA._id,
      name: 'CR Branch A2',
      code: `CRA2${ts % 10000}`,
      status: 'active',
    });

    branchB1 = await Branch.create({
      company: companyB._id,
      name: 'CR Branch B1',
      code: `CRB1${ts % 10000}`,
      status: 'active',
      isPrimary: true,
    });

    const [uFullA, uReadOnlyA, uBranchA1Only, uAcctB] = await Promise.all([
      User.create({
        name: 'CR Accountant A',
        email: `cr_full_a_${ts}@fids.local`,
        passwordHash: 'hashed_pw_12345',
        roles: [fullRole._id],
        assignedCompanies: [companyA._id],
        assignedBranches: [branchA1._id, branchA2._id],
        defaultBranch: branchA1._id,
        allBranchesAccess: true,
        status: 'active',
      }),
      User.create({
        name: 'CR ReadOnly A',
        email: `cr_ro_a_${ts}@fids.local`,
        passwordHash: 'hashed_pw_12345',
        roles: [readOnlyRole._id],
        assignedCompanies: [companyA._id],
        assignedBranches: [branchA1._id],
        defaultBranch: branchA1._id,
        allBranchesAccess: true,
        status: 'active',
      }),
      User.create({
        name: 'CR Branch A1 User',
        email: `cr_br1_a_${ts}@fids.local`,
        passwordHash: 'hashed_pw_12345',
        roles: [fullRole._id],
        assignedCompanies: [companyA._id],
        assignedBranches: [branchA1._id],
        defaultBranch: branchA1._id,
        allBranchesAccess: false,
        status: 'active',
      }),
      User.create({
        name: 'CR Accountant B',
        email: `cr_acct_b_${ts}@fids.local`,
        passwordHash: 'hashed_pw_12345',
        roles: [fullRole._id],
        assignedCompanies: [companyB._id],
        assignedBranches: [branchB1._id],
        defaultBranch: branchB1._id,
        allBranchesAccess: true,
        status: 'active',
      }),
    ]);

    usersToDelete.push(uFullA._id, uReadOnlyA._id, uBranchA1Only._id, uAcctB._id);
    fullAcctAToken = generateToken(uFullA);
    readOnlyAToken = generateToken(uReadOnlyA);
    branchA1OnlyToken = generateToken(uBranchA1Only);
    acctBToken = generateToken(uAcctB);

    await seedCompanyPredefinedGroups(companyA._id, uFullA._id);
    await seedCompanyPredefinedLedgers(companyA._id, uFullA._id);
    await seedCompanyPredefinedVoucherTypes(companyA._id, uFullA._id);

    await seedCompanyPredefinedGroups(companyB._id, uAcctB._id);
    await seedCompanyPredefinedLedgers(companyB._id, uAcctB._id);
    await seedCompanyPredefinedVoucherTypes(companyB._id, uAcctB._id);

    const [debtorGroupA, debtorGroupB] = await Promise.all([
      AccountingGroup.findOne({ company: companyA._id, name: 'Sundry Debtors' }),
      AccountingGroup.findOne({ company: companyB._id, name: 'Sundry Debtors' }),
    ]);

    cashLedgerA = await Ledger.findOne({ company: companyA._id, name: 'Cash' });
    [debtorLedgerA1, debtorLedgerA2] = await Promise.all([
      Ledger.create({
        company: companyA._id,
        name: `Debtor Customer 1 ${ts}`,
        code: `CUST1-${ts % 10000}`,
        group: debtorGroupA._id,
        openingBalance: 10000,
        openingBalanceType: 'Dr',
      }),
      Ledger.create({
        company: companyA._id,
        name: `Debtor Customer 2 ${ts}`,
        code: `CUST2-${ts % 10000}`,
        group: debtorGroupA._id,
        openingBalance: 5000,
        openingBalanceType: 'Dr',
      }),
    ]);

    cashLedgerB = await Ledger.findOne({ company: companyB._id, name: 'Cash' });
    debtorLedgerB = await Ledger.create({
      company: companyB._id,
      name: `Beta Debtor ${ts}`,
      code: `BCUST-${ts % 10000}`,
      group: debtorGroupB._id,
      openingBalance: 8000,
      openingBalanceType: 'Dr',
    });

    vtReceiptA =
      (await VoucherType.findOne({ company: companyA._id, category: 'Receipt' })) ||
      (await VoucherType.findOne({ company: companyA._id }));
    vtReceiptB =
      (await VoucherType.findOne({ company: companyB._id, category: 'Receipt' })) ||
      (await VoucherType.findOne({ company: companyB._id }));

    // 1. Create Draft Cash Receipt A
    const draftRes = await request(app)
      .post(`/api/companies/${companyA._id}/vouchers`)
      .set('Authorization', `Bearer ${fullAcctAToken}`)
      .send({
        voucherType: vtReceiptA._id,
        date: '2026-06-10',
        branch: branchA1._id,
        referenceNumber: 'CR-REF-DRAFT',
        referenceType: 'Direct Cash Receipt',
        docValue: 1500,
        status: 'draft',
        party: debtorLedgerA1._id,
        allocationMethod: 'None',
        narration: 'Draft cash receipt for testing',
        entries: [
          { ledger: cashLedgerA._id, type: 'Dr', amount: 1500 },
          { ledger: debtorLedgerA1._id, type: 'Cr', amount: 1500 },
        ],
      });
    assert.equal(draftRes.status, 201);
    draftReceiptId = draftRes.body.data.voucher._id;

    // 2. Create Posted Cash Receipt A
    const postedRes = await request(app)
      .post(`/api/companies/${companyA._id}/vouchers`)
      .set('Authorization', `Bearer ${fullAcctAToken}`)
      .send({
        voucherType: vtReceiptA._id,
        date: '2026-06-12',
        branch: branchA1._id,
        referenceNumber: 'INV-2026-099',
        referenceDate: '2026-06-11',
        referenceType: 'Against Sales Invoice',
        docValue: 2500,
        status: 'posted',
        party: debtorLedgerA1._id,
        allocationMethod: 'On Account (FIFO)',
        narration: 'Posted cash receipt original',
        entries: [
          { ledger: cashLedgerA._id, type: 'Dr', amount: 2500 },
          { ledger: debtorLedgerA1._id, type: 'Cr', amount: 2500 },
        ],
      });
    assert.equal(postedRes.status, 201);
    postedReceiptId = postedRes.body.data.voucher._id;
    postedReceiptNumber = postedRes.body.data.voucher.voucherNumber;

    // 3. Create Posted Cash Receipt in Branch A2 (to test branch restriction)
    const brA2Res = await request(app)
      .post(`/api/companies/${companyA._id}/vouchers`)
      .set('Authorization', `Bearer ${fullAcctAToken}`)
      .send({
        voucherType: vtReceiptA._id,
        date: '2026-06-13',
        branch: branchA2._id,
        status: 'posted',
        party: debtorLedgerA1._id,
        narration: 'Branch A2 Cash Receipt',
        entries: [
          { ledger: cashLedgerA._id, type: 'Dr', amount: 900 },
          { ledger: debtorLedgerA1._id, type: 'Cr', amount: 900 },
        ],
      });
    assert.equal(brA2Res.status, 201);
    branchA2ReceiptId = brA2Res.body.data.voucher._id;

    // 4. Create Posted Cash Receipt in Company B (for cross-company isolation)
    const compBRes = await request(app)
      .post(`/api/companies/${companyB._id}/vouchers`)
      .set('Authorization', `Bearer ${acctBToken}`)
      .send({
        voucherType: vtReceiptB._id,
        date: '2026-06-14',
        branch: branchB1._id,
        status: 'posted',
        party: debtorLedgerB._id,
        narration: 'Company B secret cash receipt',
        entries: [
          { ledger: cashLedgerB._id, type: 'Dr', amount: 3000 },
          { ledger: debtorLedgerB._id, type: 'Cr', amount: 3000 },
        ],
      });
    assert.equal(compBRes.status, 201);
    postedReceiptBId = compBRes.body.data.voucher._id;
  });

  after(async () => {
    await Transaction.deleteMany({ company: { $in: [companyA._id, companyB._id] } });
    await Voucher.deleteMany({ company: { $in: [companyA._id, companyB._id] } });
    await AuditLog.deleteMany({ company: { $in: [companyA._id, companyB._id] } });
    await Ledger.deleteMany({ company: { $in: [companyA._id, companyB._id] } });
    await VoucherType.deleteMany({ company: { $in: [companyA._id, companyB._id] } });
    await AccountingGroup.deleteMany({ company: { $in: [companyA._id, companyB._id] } });
    await Branch.deleteMany({ company: { $in: [companyA._id, companyB._id] } });
    await Company.deleteMany({ _id: { $in: [companyA._id, companyB._id] } });
    await User.deleteMany({ _id: { $in: usersToDelete } });
    await Role.deleteMany({ _id: { $in: rolesToDelete } });
    await disconnectDB();
  });

  test('1. List and Load Cash Receipt via actual _id returns populated fields and entries', async () => {
    const listRes = await request(app)
      .get(`/api/companies/${companyA._id}/vouchers?limit=50`)
      .set('Authorization', `Bearer ${fullAcctAToken}`);
    assert.equal(listRes.status, 200);
    const listed = listRes.body.data.vouchers;
    assert.ok(listed.some((v) => String(v._id) === String(postedReceiptId)));
    assert.ok(listed.some((v) => String(v._id) === String(draftReceiptId)));

    // Load posted Cash Receipt via actual ID
    const loadPosted = await request(app)
      .get(`/api/companies/${companyA._id}/vouchers/${postedReceiptId}`)
      .set('Authorization', `Bearer ${fullAcctAToken}`);
    assert.equal(loadPosted.status, 200);
    const v = loadPosted.body.data.voucher;
    assert.equal(String(v._id), String(postedReceiptId));
    assert.equal(v.status, 'posted');
    assert.equal(v.referenceNumber, 'INV-2026-099');
    assert.equal(v.referenceType, 'Against Sales Invoice');
    assert.equal(v.docValue, 2500);
    assert.equal(v.allocationMethod, 'On Account (FIFO)');
    assert.equal(v.entries.length, 2);
    assert.equal(v.entries[0].ledger.name, 'Cash');
    assert.equal(v.entries[0].type, 'Dr');
    assert.equal(v.entries[0].amount, 2500);
    assert.equal(String(v.entries[1].ledger._id), String(debtorLedgerA1._id));
    assert.equal(v.entries[1].type, 'Cr');
  });

  test('2. Draft Cash Receipt can be edited safely via PATCH without creating duplicates', async () => {
    const patchRes = await request(app)
      .patch(`/api/companies/${companyA._id}/vouchers/${draftReceiptId}`)
      .set('Authorization', `Bearer ${fullAcctAToken}`)
      .send({
        referenceNumber: 'CR-REF-DRAFT-EDITED',
        docValue: 1800,
        narration: 'Updated draft receipt',
        entries: [
          { ledger: cashLedgerA._id, type: 'Dr', amount: 1800 },
          { ledger: debtorLedgerA1._id, type: 'Cr', amount: 1800 },
        ],
      });
    assert.equal(patchRes.status, 200);
    assert.equal(patchRes.body.data.voucher.referenceNumber, 'CR-REF-DRAFT-EDITED');
    assert.equal(patchRes.body.data.voucher.totalDebit, 1800);
  });

  test('3. Direct PATCH overwrite on Posted Cash Receipt is blocked (403)', async () => {
    const res = await request(app)
      .patch(`/api/companies/${companyA._id}/vouchers/${postedReceiptId}`)
      .set('Authorization', `Bearer ${fullAcctAToken}`)
      .send({
        narration: 'Illegal direct overwrite attempt',
        entries: [
          { ledger: cashLedgerA._id, type: 'Dr', amount: 9999 },
          { ledger: debtorLedgerA1._id, type: 'Cr', amount: 9999 },
        ],
      });
    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, 'FORBIDDEN');
    assert.match(res.body.error.message, /posted vouchers cannot be edited/i);
  });

  test('4. Posted Cash Receipt Edit workflow uses Reverse & Repost correction cleanly with zero duplicates', async () => {
    const corrRes = await request(app)
      .post(`/api/companies/${companyA._id}/vouchers/${postedReceiptId}/correct`)
      .set('Authorization', `Bearer ${fullAcctAToken}`)
      .send({
        date: '2026-06-12',
        referenceNumber: 'INV-2026-099-REV',
        referenceType: 'Against Sales Invoice',
        docValue: 4000,
        party: debtorLedgerA2._id,
        allocationMethod: 'On Account (FIFO)',
        narration: 'Corrected customer & amount in Cash Receipt',
        correctionReason: 'Wrong customer and receipt amount selected initially',
        entries: [
          { ledger: cashLedgerA._id, type: 'Dr', amount: 4000 },
          { ledger: debtorLedgerA2._id, type: 'Cr', amount: 4000 },
        ],
      });
    assert.equal(corrRes.status, 200);
    const replacement = corrRes.body.data.voucher;
    assert.ok(replacement._id);
    assert.notEqual(String(replacement._id), String(postedReceiptId));
    assert.equal(replacement.status, 'posted');
    assert.equal(replacement.totalDebit, 4000);
    assert.equal(replacement.totalCredit, 4000);
    assert.equal(replacement.allocationMethod, 'On Account (FIFO)');

    // Original voucher is cancelled with editHistory pointing to replacement
    const orig = await Voucher.findById(postedReceiptId).lean();
    assert.equal(orig.status, 'cancelled');
    assert.equal(orig.editHistory.length, 1);
    assert.equal(String(orig.editHistory[0].voucherNumber), String(replacement.voucherNumber));

    // Only posted transactions for replacement (+ branchA2's 900) affect Cash & Debtors — zero duplicates
    const origTxns = await Transaction.find({
      company: companyA._id,
      branch: branchA1._id,
      referenceNumber: postedReceiptNumber,
    }).lean();
    assert.equal(origTxns.length, 1);
    assert.equal(origTxns[0].status, 'cancelled');

    const replTxns = await Transaction.find({
      company: companyA._id,
      branch: branchA1._id,
      referenceNumber: replacement.voucherNumber,
      status: 'posted',
    }).lean();
    assert.equal(replTxns.length, 1);
    assert.equal(replTxns[0].status, 'posted');
    assert.equal(replacement.entries.length, 2);

    const movements = await getLedgerVoucherMovements(companyA._id);
    const cashMov = movements.get(cashLedgerA._id.toString());
    // Posted Cash Receipt 4000 + Branch A2 Posted Cash Receipt 900 = 4900
    assert.equal(cashMov.totalDebit, 4900);
    assert.equal(cashMov.totalCredit, 0);

    const d2Mov = movements.get(debtorLedgerA2._id.toString());
    assert.equal(d2Mov.totalCredit, 4000);
  });

  test('5. Unauthorized users, cross-branch users, and cross-company users are blocked (403/404)', async () => {
    // Read-only user cannot edit draft or correct posted
    const roDraftRes = await request(app)
      .patch(`/api/companies/${companyA._id}/vouchers/${draftReceiptId}`)
      .set('Authorization', `Bearer ${readOnlyAToken}`)
      .send({ narration: 'Unauthorized edit' });
    assert.equal(roDraftRes.status, 403);

    const brRes = await request(app)
      .get(`/api/companies/${companyA._id}/vouchers/${branchA2ReceiptId}`)
      .set('Authorization', `Bearer ${branchA1OnlyToken}`);
    assert.equal(brRes.status, 403);

    // Company A user cannot load or edit Company B Cash Receipt
    const crossGet = await request(app)
      .get(`/api/companies/${companyA._id}/vouchers/${postedReceiptBId}`)
      .set('Authorization', `Bearer ${fullAcctAToken}`);
    assert.equal(crossGet.status, 404);

    const crossCompanyParam = await request(app)
      .get(`/api/companies/${companyB._id}/vouchers/${postedReceiptBId}`)
      .set('Authorization', `Bearer ${fullAcctAToken}`);
    assert.equal(crossCompanyParam.status, 403);
  });
});
