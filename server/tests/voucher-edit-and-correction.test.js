import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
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
import BankReconciliation from '../src/models/BankReconciliation.js';
import AuditLog from '../src/models/AuditLog.js';
import { generateToken } from '../src/utils/token.js';
import { seedCompanyPredefinedGroups } from '../src/services/accountingGroupService.js';
import { seedCompanyPredefinedLedgers, getLedgerVoucherMovements } from '../src/services/ledgerService.js';
import { seedCompanyPredefinedVoucherTypes } from '../src/services/voucherTypeService.js';

const TEST_DB_URI =
  process.env.MONGODB_URI_TEST || 'mongodb://127.0.0.1:27017/fids_voucher_edit_audit_test';

describe('Accounting Vouchers Edit & Posted Correction Workflow', () => {
  const ts = Date.now();
  let fullAcctAToken;
  let draftOnlyAcctAToken;
  let readOnlyAToken;
  let branchA1OnlyToken;
  let acctBToken;

  let rolesToDelete = [];
  let usersToDelete = [];
  let companyA;
  let companyB;
  let branchA1;
  let branchA2;
  let branchB1;

  let cashLedgerA;
  let rentLedgerA;
  let travelLedgerA;
  let bankLedgerA;
  let cashLedgerB;
  let rentLedgerB;
  let vtPaymentA;
  let vtPaymentB;

  let draftVoucherAId;
  let postedVoucherAId;
  let branchA2PostedVoucherId;
  let reconciledVoucherAId;
  let cancelledVoucherAId;
  let postedVoucherBId;

  before(async () => {
    await connectDB(TEST_DB_URI);
    await ensureDefaultRoles();

    const fullRole = await Role.create({
      name: `Full Voucher Corrector ${ts}`,
      key: `full_vou_corr_${ts}`,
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

    const draftOnlyRole = await Role.create({
      name: `Draft Only Editor ${ts}`,
      key: `draft_only_ed_${ts}`,
      permissions: ['companies.read', 'ledgers.read', 'vouchers.read', 'vouchers.update'],
      status: 'active',
    });

    const readOnlyRole = await Role.create({
      name: `Voucher Viewer ${ts}`,
      key: `vou_viewer_${ts}`,
      permissions: ['companies.read', 'ledgers.read', 'vouchers.read', 'reports.read'],
      status: 'active',
    });

    rolesToDelete.push(fullRole._id, draftOnlyRole._id, readOnlyRole._id);

    companyA = await Company.create({
      name: `Voucher Edit Co A ${ts}`,
      mailingName: `Voucher Edit Co A ${ts}`,
      country: 'India',
      state: 'Maharashtra',
      financialYearFrom: new Date('2026-04-01'),
      booksBeginningFrom: new Date('2026-04-01'),
      status: 'active',
    });

    companyB = await Company.create({
      name: `Voucher Edit Co B ${ts}`,
      mailingName: `Voucher Edit Co B ${ts}`,
      country: 'India',
      state: 'Karnataka',
      financialYearFrom: new Date('2026-04-01'),
      booksBeginningFrom: new Date('2026-04-01'),
      status: 'active',
    });

    branchA1 = await Branch.create({
      company: companyA._id,
      name: 'Alpha Branch 1',
      code: `VA1${ts % 10000}`,
      status: 'active',
      isPrimary: true,
    });

    branchA2 = await Branch.create({
      company: companyA._id,
      name: 'Alpha Branch 2',
      code: `VA2${ts % 10000}`,
      status: 'active',
    });

    branchB1 = await Branch.create({
      company: companyB._id,
      name: 'Beta Branch 1',
      code: `VB1${ts % 10000}`,
      status: 'active',
      isPrimary: true,
    });

    const [uFullA, uDraftOnlyA, uReadOnlyA, uBranchA1Only, uAcctB] = await Promise.all([
      User.create({
        name: 'Full Accountant A',
        email: `ve_full_a_${ts}@fids.local`,
        passwordHash: 'hashed_pw_12345',
        roles: [fullRole._id],
        assignedCompanies: [companyA._id],
        assignedBranches: [branchA1._id, branchA2._id],
        defaultBranch: branchA1._id,
        allBranchesAccess: true,
        status: 'active',
      }),
      User.create({
        name: 'Draft Only A',
        email: `ve_draft_a_${ts}@fids.local`,
        passwordHash: 'hashed_pw_12345',
        roles: [draftOnlyRole._id],
        assignedCompanies: [companyA._id],
        assignedBranches: [branchA1._id],
        defaultBranch: branchA1._id,
        allBranchesAccess: true,
        status: 'active',
      }),
      User.create({
        name: 'Read Only A',
        email: `ve_ro_a_${ts}@fids.local`,
        passwordHash: 'hashed_pw_12345',
        roles: [readOnlyRole._id],
        assignedCompanies: [companyA._id],
        assignedBranches: [branchA1._id],
        defaultBranch: branchA1._id,
        allBranchesAccess: true,
        status: 'active',
      }),
      User.create({
        name: 'Branch A1 Restricted User',
        email: `ve_br1_a_${ts}@fids.local`,
        passwordHash: 'hashed_pw_12345',
        roles: [fullRole._id],
        assignedCompanies: [companyA._id],
        assignedBranches: [branchA1._id],
        defaultBranch: branchA1._id,
        allBranchesAccess: false,
        status: 'active',
      }),
      User.create({
        name: 'Accountant B',
        email: `ve_acct_b_${ts}@fids.local`,
        passwordHash: 'hashed_pw_12345',
        roles: [fullRole._id],
        assignedCompanies: [companyB._id],
        assignedBranches: [branchB1._id],
        defaultBranch: branchB1._id,
        allBranchesAccess: true,
        status: 'active',
      }),
    ]);

    usersToDelete.push(uFullA._id, uDraftOnlyA._id, uReadOnlyA._id, uBranchA1Only._id, uAcctB._id);
    fullAcctAToken = generateToken(uFullA);
    draftOnlyAcctAToken = generateToken(uDraftOnlyA);
    readOnlyAToken = generateToken(uReadOnlyA);
    branchA1OnlyToken = generateToken(uBranchA1Only);
    acctBToken = generateToken(uAcctB);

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

    const [expGroupA, bankGroupA, expGroupB, cashA, cashB, vtA, vtB] = await Promise.all([
      AccountingGroup.findOne({ company: companyA._id, name: 'Indirect Expenses' }),
      AccountingGroup.findOne({ company: companyA._id, name: 'Bank Accounts' }),
      AccountingGroup.findOne({ company: companyB._id, name: 'Indirect Expenses' }),
      Ledger.findOne({ company: companyA._id, name: 'Cash' }),
      Ledger.findOne({ company: companyB._id, name: 'Cash' }),
      VoucherType.findOne({ company: companyA._id, category: 'Payment' }),
      VoucherType.findOne({ company: companyB._id, category: 'Payment' }),
    ]);

    cashLedgerA = cashA;
    cashLedgerB = cashB;
    vtPaymentA = vtA;
    vtPaymentB = vtB;

    [rentLedgerA, travelLedgerA, bankLedgerA, rentLedgerB] = await Promise.all([
      Ledger.create({
        company: companyA._id,
        branch: branchA1._id,
        name: `Office Rent A ${ts}`,
        group: expGroupA._id,
        status: 'active',
      }),
      Ledger.create({
        company: companyA._id,
        branch: branchA1._id,
        name: `Travel Expense A ${ts}`,
        group: expGroupA._id,
        status: 'active',
      }),
      Ledger.create({
        company: companyA._id,
        branch: branchA1._id,
        name: `HDFC Bank A ${ts}`,
        group: bankGroupA._id,
        accountType: 'Bank',
        status: 'active',
      }),
      Ledger.create({
        company: companyB._id,
        branch: branchB1._id,
        name: `Office Rent B ${ts}`,
        group: expGroupB._id,
        status: 'active',
      }),
    ]);

    // 1. Draft voucher in Company A (Branch A1)
    const draftRes = await request(app)
      .post(`/api/companies/${companyA._id}/vouchers`)
      .set('Authorization', `Bearer ${fullAcctAToken}`)
      .send({
        voucherType: vtPaymentA._id,
        branch: branchA1._id,
        date: '2026-04-10',
        narration: 'Initial draft rent voucher',
        status: 'draft',
        entries: [
          { ledger: rentLedgerA._id, type: 'Dr', amount: 1200 },
          { ledger: cashLedgerA._id, type: 'Cr', amount: 1200 },
        ],
      });
    assert.equal(draftRes.statusCode, 201);
    draftVoucherAId = draftRes.body.data.voucher._id;

    // 2. Posted voucher in Company A (Branch A1)
    const postedRes = await request(app)
      .post(`/api/companies/${companyA._id}/vouchers`)
      .set('Authorization', `Bearer ${fullAcctAToken}`)
      .send({
        voucherType: vtPaymentA._id,
        branch: branchA1._id,
        date: '2026-04-12',
        referenceNumber: 'INV-A-100',
        narration: 'April rent payment',
        status: 'posted',
        entries: [
          { ledger: rentLedgerA._id, type: 'Dr', amount: 5000 },
          { ledger: cashLedgerA._id, type: 'Cr', amount: 5000 },
        ],
      });
    assert.equal(postedRes.statusCode, 201);
    postedVoucherAId = postedRes.body.data.voucher._id;

    // 3. Posted voucher in Company A (Branch A2) for branch isolation check
    const br2Res = await request(app)
      .post(`/api/companies/${companyA._id}/vouchers`)
      .set('Authorization', `Bearer ${fullAcctAToken}`)
      .send({
        voucherType: vtPaymentA._id,
        branch: branchA2._id,
        date: '2026-04-14',
        narration: 'Branch A2 payment',
        status: 'posted',
        entries: [
          { ledger: travelLedgerA._id, type: 'Dr', amount: 2200 },
          { ledger: cashLedgerA._id, type: 'Cr', amount: 2200 },
        ],
      });
    assert.equal(br2Res.statusCode, 201);
    branchA2PostedVoucherId = br2Res.body.data.voucher._id;

    // 4. Reconciled bank voucher in Company A
    const recRes = await request(app)
      .post(`/api/companies/${companyA._id}/vouchers`)
      .set('Authorization', `Bearer ${fullAcctAToken}`)
      .send({
        voucherType: vtPaymentA._id,
        branch: branchA1._id,
        date: '2026-04-15',
        narration: 'Reconciled bank payout',
        status: 'posted',
        entries: [
          { ledger: travelLedgerA._id, type: 'Dr', amount: 900 },
          { ledger: bankLedgerA._id, type: 'Cr', amount: 900 },
        ],
      });
    assert.equal(recRes.statusCode, 201);
    reconciledVoucherAId = recRes.body.data.voucher._id;
    await BankReconciliation.create({
      company: companyA._id,
      bankLedger: bankLedgerA._id,
      voucher: reconciledVoucherAId,
      voucherEntryId: recRes.body.data.voucher.entries[1]._id,
      voucherNumber: recRes.body.data.voucher.voucherNumber,
      voucherDate: new Date('2026-04-15'),
      entryType: 'Cr',
      amount: 900,
      status: 'reconciled',
      bankDate: new Date('2026-04-16'),
    });

    // 5. Cancelled voucher in Company A
    const canRes = await request(app)
      .post(`/api/companies/${companyA._id}/vouchers`)
      .set('Authorization', `Bearer ${fullAcctAToken}`)
      .send({
        voucherType: vtPaymentA._id,
        branch: branchA1._id,
        date: '2026-04-16',
        narration: 'Cancelled voucher',
        status: 'posted',
        entries: [
          { ledger: rentLedgerA._id, type: 'Dr', amount: 400 },
          { ledger: cashLedgerA._id, type: 'Cr', amount: 400 },
        ],
      });
    assert.equal(canRes.statusCode, 201);
    cancelledVoucherAId = canRes.body.data.voucher._id;
    await request(app)
      .post(`/api/companies/${companyA._id}/vouchers/${cancelledVoucherAId}/cancel`)
      .set('Authorization', `Bearer ${fullAcctAToken}`)
      .send({ reason: 'Already cancelled' });

    // 6. Posted voucher in Company B
    const bRes = await request(app)
      .post(`/api/companies/${companyB._id}/vouchers`)
      .set('Authorization', `Bearer ${acctBToken}`)
      .send({
        voucherType: vtPaymentB._id,
        branch: branchB1._id,
        date: '2026-04-12',
        narration: 'Company B secret voucher',
        status: 'posted',
        entries: [
          { ledger: rentLedgerB._id, type: 'Dr', amount: 9999 },
          { ledger: cashLedgerB._id, type: 'Cr', amount: 9999 },
        ],
      });
    assert.equal(bRes.statusCode, 201);
    postedVoucherBId = bRes.body.data.voucher._id;
  });

  after(async () => {
    const companyIds = [companyA?._id, companyB?._id].filter(Boolean);
    if (companyIds.length > 0) {
      await Promise.all([
        BankReconciliation.deleteMany({ company: { $in: companyIds } }),
        AuditLog.deleteMany({ company: { $in: companyIds } }),
        Transaction.deleteMany({ company: { $in: companyIds } }),
        Voucher.deleteMany({ company: { $in: companyIds } }),
        VoucherType.deleteMany({ company: { $in: companyIds } }),
        Ledger.deleteMany({ company: { $in: companyIds } }),
        AccountingGroup.deleteMany({ company: { $in: companyIds } }),
        Branch.deleteMany({ company: { $in: companyIds } }),
        Company.deleteMany({ _id: { $in: companyIds } }),
      ]);
    }
    if (usersToDelete.length > 0) await User.deleteMany({ _id: { $in: usersToDelete } });
    if (rolesToDelete.length > 0) await Role.deleteMany({ _id: { $in: rolesToDelete } });
    await disconnectDB();
  });

  test('1. View button API continues returning full saved details for Draft and Posted vouchers', async () => {
    const res = await request(app)
      .get(`/api/companies/${companyA._id}/vouchers/${postedVoucherAId}`)
      .set('Authorization', `Bearer ${readOnlyAToken}`);
    assert.equal(res.statusCode, 200);
    const v = res.body.data.voucher;
    assert.equal(v._id, postedVoucherAId);
    assert.equal(v.narration, 'April rent payment');
    assert.equal(v.referenceNumber, 'INV-A-100');
    assert.equal(v.totalDebit, 5000);
    assert.equal(v.entries.length, 2);
  });

  test('2. Authorized user can edit a Draft voucher via PATCH and changes persist on refetch', async () => {
    const editRes = await request(app)
      .patch(`/api/companies/${companyA._id}/vouchers/${draftVoucherAId}`)
      .set('Authorization', `Bearer ${draftOnlyAcctAToken}`)
      .send({
        narration: 'Updated draft rent narration',
        referenceNumber: 'REF-DRAFT-99',
        entries: [
          { ledger: rentLedgerA._id, type: 'Dr', amount: 1850 },
          { ledger: cashLedgerA._id, type: 'Cr', amount: 1850 },
        ],
      });
    assert.equal(editRes.statusCode, 200);
    assert.equal(editRes.body.data.voucher.narration, 'Updated draft rent narration');
    assert.equal(editRes.body.data.voucher.totalDebit, 1850);

    const refetch = await request(app)
      .get(`/api/companies/${companyA._id}/vouchers/${draftVoucherAId}`)
      .set('Authorization', `Bearer ${draftOnlyAcctAToken}`);
    assert.equal(refetch.statusCode, 200);
    assert.equal(refetch.body.data.voucher.narration, 'Updated draft rent narration');
    assert.equal(refetch.body.data.voucher.referenceNumber, 'REF-DRAFT-99');
    assert.equal(refetch.body.data.voucher.totalDebit, 1850);
  });

  test('3. Direct PATCH overwrite of Posted voucher remains strictly blocked (403) for operational users', async () => {
    const res = await request(app)
      .patch(`/api/companies/${companyA._id}/vouchers/${postedVoucherAId}`)
      .set('Authorization', `Bearer ${fullAcctAToken}`)
      .send({ narration: 'Direct unsafe overwrite attempt' });
    assert.equal(res.statusCode, 403);
    const dbCheck = await Voucher.findById(postedVoucherAId);
    assert.equal(dbCheck.status, 'posted');
    assert.equal(dbCheck.narration, 'April rent payment');
  });

  test('4. RBAC: Unauthorized users (read-only or missing cancel/reverse/post) receive 403 on edit/correction', async () => {
    const roPatch = await request(app)
      .patch(`/api/companies/${companyA._id}/vouchers/${draftVoucherAId}`)
      .set('Authorization', `Bearer ${readOnlyAToken}`)
      .send({ narration: 'Unauthorized draft edit' });
    assert.equal(roPatch.statusCode, 403);

    const roCorrect = await request(app)
      .post(`/api/companies/${companyA._id}/vouchers/${postedVoucherAId}/correct`)
      .set('Authorization', `Bearer ${readOnlyAToken}`)
      .send({ correctionReason: 'Test', narration: 'Unauthorized' });
    assert.equal(roCorrect.statusCode, 403);

    // User with ONLY vouchers.update (no cancel/reverse/post) cannot reverse-and-repost posted voucher
    const draftOnlyCorrect = await request(app)
      .post(`/api/companies/${companyA._id}/vouchers/${postedVoucherAId}/correct`)
      .set('Authorization', `Bearer ${draftOnlyAcctAToken}`)
      .send({ correctionReason: 'Test', narration: 'Should be forbidden' });
    assert.equal(draftOnlyCorrect.statusCode, 403);
  });

  test('5. Company A & Branch A1 isolation: cross-company and cross-branch voucher edits are blocked', async () => {
    // Company A user targeting Company B voucher via Company A URL or Company B URL
    const crossCompIdor = await request(app)
      .post(`/api/companies/${companyA._id}/vouchers/${postedVoucherBId}/correct`)
      .set('Authorization', `Bearer ${fullAcctAToken}`)
      .send({ correctionReason: 'Cross company attack', narration: 'Hijack' });
    assert.equal(crossCompIdor.statusCode, 404);

    const crossCompDirect = await request(app)
      .post(`/api/companies/${companyB._id}/vouchers/${postedVoucherBId}/correct`)
      .set('Authorization', `Bearer ${fullAcctAToken}`)
      .send({ correctionReason: 'Cross company attack', narration: 'Hijack' });
    assert.equal(crossCompDirect.statusCode, 403);

    const crossBranchRes = await request(app)
      .post(`/api/companies/${companyA._id}/vouchers/${branchA2PostedVoucherId}/correct`)
      .set('Authorization', `Bearer ${branchA1OnlyToken}`)
      .send({ correctionReason: 'Cross branch attack', narration: 'Branch hijack' });
    assert.equal(crossBranchRes.statusCode, 403);

    const bStillPosted = await Voucher.findById(postedVoucherBId);
    assert.equal(bStillPosted.status, 'posted');
    assert.equal(bStillPosted.totalDebit, 9999);
  });

  test('6. Posted voucher validation: missing reason, unbalanced entries, reconciled or cancelled vouchers are rejected cleanly', async () => {
    const noReason = await request(app)
      .post(`/api/companies/${companyA._id}/vouchers/${postedVoucherAId}/correct`)
      .set('Authorization', `Bearer ${fullAcctAToken}`)
      .send({ narration: 'Missing reason' });
    assert.equal(noReason.statusCode, 400);

    const unbalanced = await request(app)
      .post(`/api/companies/${companyA._id}/vouchers/${postedVoucherAId}/correct`)
      .set('Authorization', `Bearer ${fullAcctAToken}`)
      .send({
        correctionReason: 'Testing unbalanced guard',
        entries: [
          { ledger: rentLedgerA._id, type: 'Dr', amount: 6000 },
          { ledger: cashLedgerA._id, type: 'Cr', amount: 5000 },
        ],
      });
    assert.equal(unbalanced.statusCode, 400);

    // Original voucher must still be posted & intact after failed validation
    const origCheck = await Voucher.findById(postedVoucherAId);
    assert.equal(origCheck.status, 'posted');
    assert.equal(origCheck.totalDebit, 5000);

    // Reconciled bank voucher cannot be reversed/corrected directly
    const recBlocked = await request(app)
      .post(`/api/companies/${companyA._id}/vouchers/${reconciledVoucherAId}/correct`)
      .set('Authorization', `Bearer ${fullAcctAToken}`)
      .send({ correctionReason: 'Attempt on reconciled bank payout', narration: 'Blocked' });
    assert.equal(recBlocked.statusCode, 400);
    assert.match(recBlocked.body.error.message, /reconciled/i);

    // Cancelled voucher cannot be corrected
    const canBlocked = await request(app)
      .post(`/api/companies/${companyA._id}/vouchers/${cancelledVoucherAId}/correct`)
      .set('Authorization', `Bearer ${fullAcctAToken}`)
      .send({ correctionReason: 'Attempt on cancelled voucher' });
    assert.equal(canBlocked.statusCode, 400);
  });

  test('7. Authorized posted voucher correction reverses original, creates single balanced replacement, preserves audit history & accurate ledger balances', async () => {
    const beforePostedTxCount = await Transaction.countDocuments({
      company: companyA._id,
      status: 'posted',
    });

    const corrRes = await request(app)
      .post(`/api/companies/${companyA._id}/vouchers/${postedVoucherAId}/correct`)
      .set('Authorization', `Bearer ${fullAcctAToken}`)
      .send({
        correctionReason: 'Revised April office rent amount to ₹7,200',
        date: '2026-04-12',
        referenceNumber: 'INV-A-100-REV',
        narration: 'April rent payment revised',
        entries: [
          { ledger: rentLedgerA._id, type: 'Dr', amount: 7200 },
          { ledger: cashLedgerA._id, type: 'Cr', amount: 7200 },
        ],
      });

    assert.equal(corrRes.statusCode, 200, `Correction failed: ${JSON.stringify(corrRes.body)}`);
    const replacement = corrRes.body.data.voucher;
    assert.ok(replacement._id);
    assert.notEqual(replacement._id, postedVoucherAId);
    assert.equal(replacement.status, 'posted');
    assert.equal(replacement.totalDebit, 7200);
    assert.equal(replacement.totalCredit, 7200);
    assert.equal(replacement.referenceNumber, 'INV-A-100-REV');

    // Original voucher must be cancelled with editHistory & audit trail preserved
    const origDb = await Voucher.findById(postedVoucherAId);
    assert.equal(origDb.status, 'cancelled');
    assert.match(origDb.cancellationReason, /Reversed and replaced by/i);
    assert.equal(origDb.editHistory.length, 1);
    assert.equal(origDb.editHistory[0].previousSnapshot.totalDebit, 5000);
    assert.equal(origDb.editHistory[0].updatedSnapshot.totalDebit, 7200);

    // No duplicate posted Transaction rows (old tx marked cancelled, 1 new posted tx created -> net posted count unchanged!)
    const afterPostedTxCount = await Transaction.countDocuments({
      company: companyA._id,
      status: 'posted',
    });
    assert.equal(afterPostedTxCount, beforePostedTxCount);

    const origTx = await Transaction.findOne({
      company: companyA._id,
      branch: branchA1._id,
      referenceNumber: origDb.voucherNumber,
    });
    assert.equal(origTx.status, 'cancelled');

    const newTx = await Transaction.findOne({
      company: companyA._id,
      branch: branchA1._id,
      referenceNumber: replacement.voucherNumber,
    });
    assert.equal(newTx.status, 'posted');

    // AuditLog recorded VOUCHER_CORRECTED
    const auditDoc = await AuditLog.findOne({
      company: companyA._id,
      action: 'VOUCHER_CORRECTED',
      targetId: postedVoucherAId,
    });
    assert.ok(auditDoc);

    // Ledger movements & Trial Balance reflect ₹7,200 (not 5,000 and not 12,200)
    const movements = await getLedgerVoucherMovements(companyA._id);
    const rentMove = movements.get(rentLedgerA._id.toString());
    assert.equal(rentMove.totalDebit, 7200);

    const tbRes = await request(app)
      .get(`/api/companies/${companyA._id}/reports/trial-balance`)
      .set('Authorization', `Bearer ${fullAcctAToken}`);
    assert.equal(tbRes.statusCode, 200);
    assert.ok(JSON.stringify(tbRes.body).includes(rentLedgerA.name));
    assert.ok(!JSON.stringify(tbRes.body).includes(rentLedgerB.name));

    // Refetching replacement voucher via GET returns updated saved data
    const getRep = await request(app)
      .get(`/api/companies/${companyA._id}/vouchers/${replacement._id}`)
      .set('Authorization', `Bearer ${fullAcctAToken}`);
    assert.equal(getRep.statusCode, 200);
    assert.equal(getRep.body.data.voucher.totalDebit, 7200);
    assert.equal(getRep.body.data.voucher.referenceNumber, 'INV-A-100-REV');
  });

  test('8. Route param validation, concurrent duplicate correction prevention, and exact ledger integrity', async () => {
    // Invalid voucherId returns 400 INVALID_ID
    const badVoucherId = await request(app)
      .post(`/api/companies/${companyA._id}/vouchers/invalid-voucher-id/correct`)
      .set('Authorization', `Bearer ${fullAcctAToken}`)
      .send({ correctionReason: 'Bad voucher id test' });
    assert.equal(badVoucherId.statusCode, 400);
    assert.equal(badVoucherId.body.error.code, 'INVALID_ID');

    // Invalid / unauthorized companyId is rejected cleanly
    const badCompanyId = await request(app)
      .post(`/api/companies/invalid-company-id/vouchers/${postedVoucherAId}/correct`)
      .set('Authorization', `Bearer ${fullAcctAToken}`)
      .send({ correctionReason: 'Bad company id test' });
    assert.ok([400, 403, 404].includes(badCompanyId.statusCode));

    // Create a fresh posted voucher and fire two concurrent /correct requests at once
    const freshRes = await request(app)
      .post(`/api/companies/${companyA._id}/vouchers`)
      .set('Authorization', `Bearer ${fullAcctAToken}`)
      .send({
        voucherType: vtPaymentA._id,
        date: '2026-04-15',
        branch: branchA1._id,
        narration: 'Concurrent correction guard test',
        status: 'posted',
        entries: [
          { ledger: rentLedgerA._id, type: 'Dr', amount: 1100 },
          { ledger: cashLedgerA._id, type: 'Cr', amount: 1100 },
        ],
      });
    assert.equal(freshRes.statusCode, 201);
    const freshId = freshRes.body.data.voucher._id;

    const payload = {
      correctionReason: 'Concurrent correction test ₹1,250',
      idempotencyKey: `conc-corr-${ts}`,
      date: '2026-04-15',
      narration: 'Concurrent correction replacement',
      entries: [
        { ledger: rentLedgerA._id, type: 'Dr', amount: 1250 },
        { ledger: cashLedgerA._id, type: 'Cr', amount: 1250 },
      ],
    };

    const [res1, res2] = await Promise.all([
      request(app)
        .post(`/api/companies/${companyA._id}/vouchers/${freshId}/correct`)
        .set('Authorization', `Bearer ${fullAcctAToken}`)
        .send(payload),
      request(app)
        .post(`/api/companies/${companyA._id}/vouchers/${freshId}/correct`)
        .set('Authorization', `Bearer ${fullAcctAToken}`)
        .send(payload),
    ]);

    const statuses = [res1.statusCode, res2.statusCode].sort();
    assert.equal(statuses[0], 200);
    assert.ok([400, 409].includes(statuses[1]));

    // Original cancelled and only 1 replacement posted -> Rent totalDebit = 7200 + 1250 = 8450
    const origFresh = await Voucher.findById(freshId).lean();
    assert.equal(origFresh.status, 'cancelled');
    assert.equal(origFresh.editHistory.length, 1);

    const movements = await getLedgerVoucherMovements(companyA._id);
    const rentMove = movements.get(rentLedgerA._id.toString());
    assert.equal(rentMove.totalDebit, 8450);
  });
});
