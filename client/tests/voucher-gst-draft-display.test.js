import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { determineGstSupplyType, normalizeIndianState } from '../src/utils/gstUtils.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const clientRoot = path.resolve(__dirname, '..');

describe('GST Configuration, Draft Voucher Editing & Voucher Display UI', () => {
  test('12% Inter-State Purchase GST detection for Gujarat Vet Pharma Ltd. vs Madhya Pradesh company', () => {
    const companyState = 'Madhya Pradesh';
    const companyGstin = '23AABCF1234A1Z5';
    const supplierState = 'Gujarat';
    const supplierGstin = '24AAACG9999B1Z2';

    const supplyType = determineGstSupplyType(companyState, supplierState, companyGstin, supplierGstin);
    assert.equal(supplyType, 'inter');

    const inferredFromGstin = normalizeIndianState('', supplierGstin);
    assert.equal(inferredFromGstin.code, '24');
    assert.equal(inferredFromGstin.name, 'Gujarat');

    // 12% IGST on ₹10,000 Purchase - Vet Medicines (HSN 3004)
    const taxable = 10000;
    const rate = 12;
    const igst = Math.round(((taxable * rate) / 100) * 100) / 100;
    assert.equal(igst, 1200);
    assert.equal(taxable + igst, 11200);
  });

  test('AccountMasterModal and LedgerFormModal support GST rate/HSN on Purchase/Sales/Expense and Party GST fields', () => {
    const accountModalSrc = fs.readFileSync(
      path.resolve(clientRoot, 'src/pages/accounting/AccountMasterModal.jsx'),
      'utf8'
    );
    const ledgerModalSrc = fs.readFileSync(
      path.resolve(clientRoot, 'src/pages/accounting/LedgerFormModal.jsx'),
      'utf8'
    );

    assert.match(accountModalSrc, /isTradeOrExpenseOrAssetGroup/);
    assert.match(accountModalSrc, /Applicable GST Rate \(%\)/);
    assert.match(accountModalSrc, /GST Registration Applicability/);
    assert.match(accountModalSrc, /Party State \(Place of Supply\)/);

    assert.match(ledgerModalSrc, /GST Registration Applicability/);
    assert.match(ledgerModalSrc, /Party State \(Place of Supply\)/);
    assert.match(ledgerModalSrc, /Legal Name \(as per GST\)/);
  });

  test('Draft edit permissions and separation of Save Draft vs Post actions are enforced across pages and modal', () => {
    const vouchersPageSrc = fs.readFileSync(
      path.resolve(clientRoot, 'src/pages/accounting/VouchersPage.jsx'),
      'utf8'
    );
    const dayBookSrc = fs.readFileSync(
      path.resolve(clientRoot, 'src/pages/reports/DayBookPage.jsx'),
      'utf8'
    );
    const formModalSrc = fs.readFileSync(
      path.resolve(clientRoot, 'src/pages/accounting/VoucherFormModal.jsx'),
      'utf8'
    );

    assert.match(vouchersPageSrc, /\{isDraft && canUpdate && \(/);
    assert.match(dayBookSrc, /\{v\.status === 'draft' && canUpdateVoucher && \(/);
    assert.match(formModalSrc, /Save Draft Changes/);
    assert.ok(!formModalSrc.includes("handleSubmit(initialVoucher.status === 'draft' ? 'posted' : initialVoucher.status)"));
  });

  test('VoucherDisplayModal renders populated party, branch, ref, dates, amounts, and Edit Draft only for drafts', async () => {
    const vite = await createServer({
      root: clientRoot,
      server: { middlewareMode: true },
      appType: 'custom',
      logLevel: 'silent',
    });

    try {
      const { default: VoucherDisplayModal } = await vite.ssrLoadModule(
        '/src/pages/accounting/VoucherDisplayModal.jsx'
      );

      const draftVoucher = {
        _id: '675500000000000000000001',
        voucherNumber: 'DRAFT-PUR-001',
        status: 'draft',
        date: '2026-12-09T00:00:00.000Z',
        referenceNumber: 'BILL-VET-3004',
        branch: { _id: 'b1', name: 'Indore Head Branch', code: 'IND' },
        voucherType: { _id: 'vt1', name: 'Purchase', category: 'Purchase' },
        party: {
          _id: 'p1',
          name: 'Gujarat Vet Pharma Ltd.',
          taxDetails: { gstin: '24AAACG9999B1Z2' },
        },
        isInterstate: true,
        gstSupplyType: 'inter',
        narration: 'Vet medicines purchase 12% IGST',
        totalDebit: 11200,
        totalCredit: 11200,
        difference: 0,
        entries: [
          { _id: 'e1', type: 'Dr', amount: 10000, ledger: { name: 'Purchase - Vet Medicines', group: { name: 'Purchase Accounts' } } },
          { _id: 'e2', type: 'Dr', amount: 1200, ledger: { name: 'Input IGST', group: { name: 'Duties & Taxes' } } },
          { _id: 'e3', type: 'Cr', amount: 11200, ledger: { name: 'Gujarat Vet Pharma Ltd.', group: { name: 'Sundry Creditors' } } },
        ],
      };

      const draftHtml = renderToString(
        React.createElement(VoucherDisplayModal, {
          isOpen: true,
          onClose: () => {},
          voucher: draftVoucher,
          companyId: 'c1',
          canPost: true,
          canCancel: true,
          canUpdate: true,
          onEdit: () => {},
        })
      );

      assert.ok(draftHtml.includes('Gujarat Vet Pharma Ltd.'));
      assert.ok(!draftHtml.includes('Linked Party'));
      assert.ok(draftHtml.includes('BILL-VET-3004'));
      assert.ok(draftHtml.includes('Indore Head Branch (IND)'));
      assert.ok(draftHtml.includes('09 Dec 2026'));
      assert.ok(draftHtml.includes('Inter-State (IGST)'));
      assert.ok(draftHtml.includes('11,200.00'));
      assert.ok(draftHtml.includes('Edit Draft'));
      assert.ok(draftHtml.includes('Post Voucher'));
      assert.ok(draftHtml.includes('modal-body'));
      assert.ok(draftHtml.includes('modal-footer'));

      // Posted voucher must NOT render Edit Draft or Post Voucher buttons
      const postedHtml = renderToString(
        React.createElement(VoucherDisplayModal, {
          isOpen: true,
          onClose: () => {},
          voucher: { ...draftVoucher, status: 'posted', voucherNumber: 'PUR/0001/26-27' },
          companyId: 'c1',
          canPost: true,
          canCancel: true,
          canUpdate: true,
          onEdit: () => {},
        })
      );

      assert.ok(postedHtml.includes('Posted'));
      assert.ok(!postedHtml.includes('Edit Draft'));
      assert.ok(!postedHtml.includes('Post Voucher'));

      // Empty draft voucher renders meaningful empty states
      const emptyDraftHtml = renderToString(
        React.createElement(VoucherDisplayModal, {
          isOpen: true,
          onClose: () => {},
          voucher: {
            _id: '675500000000000000000002',
            voucherNumber: 'DRAFT-EMPTY',
            status: 'draft',
            date: '2026-12-09T00:00:00.000Z',
            entries: [],
            totalDebit: 0,
            totalCredit: 0,
          },
          companyId: 'c1',
          canPost: true,
          canUpdate: true,
        })
      );
      assert.ok(emptyDraftHtml.includes('No ledger entries recorded for this voucher yet.'));
      assert.ok(emptyDraftHtml.includes('No narration provided.'));
      assert.ok(emptyDraftHtml.includes('Not Provided'));
    } finally {
      await vite.close();
    }
  });
});
