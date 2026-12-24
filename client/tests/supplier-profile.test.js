import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import React from 'react';
import { renderToString } from 'react-dom/server';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CLIENT_ROOT = path.resolve(__dirname, '..');

describe('Supplier Profile – Frontend Stepper & RBAC Verification', () => {
  test('Sidebar and AppRoutes use Supplier Profile label and suppliers.read permission', () => {
    const sidebar = fs.readFileSync(path.join(CLIENT_ROOT, 'src/components/layout/Sidebar.jsx'), 'utf8');
    const routes = fs.readFileSync(path.join(CLIENT_ROOT, 'src/routes/AppRoutes.jsx'), 'utf8');
    assert.ok(sidebar.includes("label: 'Supplier Profile'"));
    assert.ok(sidebar.includes("permission: 'suppliers.read'"));
    assert.ok(routes.includes('path="master-management/vendors"'));
    assert.ok(routes.includes('<ProtectedRoute permission="suppliers.read">'));
  });

  test('VendorFormModal (6-step stepper), VendorsPage, and VendorDisplayModal render cleanly via Vite SSR', async () => {
    const prevStorage = globalThis.localStorage;
    globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {}, clear: () => {} };
    const vite = await createServer({ root: CLIENT_ROOT, server: { middlewareMode: true }, appType: 'custom' });
    try {
      const [
        { AuthProvider },
        { CompanyProvider },
        { NotificationProvider },
        { default: VendorsPage },
        { default: VendorFormModal },
        { default: VendorDisplayModal },
      ] = await Promise.all([
        vite.ssrLoadModule('/src/context/AuthContext.jsx'),
        vite.ssrLoadModule('/src/context/CompanyContext.jsx'),
        vite.ssrLoadModule('/src/context/NotificationContext.jsx'),
        vite.ssrLoadModule('/src/pages/masters/VendorsPage.jsx'),
        vite.ssrLoadModule('/src/pages/masters/VendorFormModal.jsx'),
        vite.ssrLoadModule('/src/pages/masters/VendorDisplayModal.jsx'),
      ]);

      const pageHtml = renderToString(React.createElement(AuthProvider, null, React.createElement(CompanyProvider, null, React.createElement(NotificationProvider, null, React.createElement(VendorsPage)))));
      assert.ok(pageHtml.includes('Supplier Profile'));

      const formHtml = renderToString(React.createElement(AuthProvider, null, React.createElement(CompanyProvider, null, React.createElement(NotificationProvider, null, React.createElement(VendorFormModal, { isOpen: true, onClose: () => {}, companyId: '507f1f77bcf86cd799439011' })))));
      for (const txt of ['Basic Info', 'Tax &amp; MSME', 'Address', 'Contact', 'Bank Details', 'Accounting &amp; Review', 'Account Type', 'Supplier Category', 'AC Code']) {
        assert.ok(formHtml.includes(txt), `Missing in VendorFormModal: ${txt}`);
      }

      const displayHtml = renderToString(React.createElement(VendorDisplayModal, { isOpen: true, onClose: () => {}, vendor: { _id: 'v1', vendorName: 'DEMO Feed Mills', accountingCode: 'ACC-SUP-0001', supplierCategory: 'Feed Supplier', status: 'Active' } }));
      assert.ok(displayHtml.includes('Supplier Profile Details'));
      assert.ok(displayHtml.includes('ACC-SUP-0001'));
    } finally {
      await vite.close();
      globalThis.localStorage = prevStorage;
    }
  });

  test('Frontend bankValidation rejects invalid names, numbers, and bank names while accepting valid & Unicode inputs', async () => {
    const { validateBankAccountName, validateBankAccountNumber, validateBankName } = await import('../src/utils/bankValidation.js');

    assert.equal(validateBankAccountName('Nidhi Dhote'), '');
    assert.equal(validateBankAccountName('ABC Traders'), '');
    assert.equal(validateBankAccountName('निधि ढोते & Co.'), '');
    assert.equal(validateBankAccountName("O'Brien - Sharma Ltd."), '');
    for (const bad of ['', 'nidhidhote9@gmail.com', '@@@###', '123456789', 'Nidhi@2003']) {
      assert.ok(validateBankAccountName(bad).length > 0, `Should reject holder name: ${bad}`);
    }

    assert.equal(validateBankAccountNumber('123456789012'), '');
    assert.equal(validateBankAccountNumber('001234567890'), '');
    assert.equal(validateBankAccountNumber('123456'), '');
    assert.equal(validateBankAccountNumber('123456789012345678'), '');
    for (const bad of ['', '12345', '1234567890123456789', 'Nidhi2003', 'Nidhi@2003', '1234@5678', 'ABC123']) {
      assert.ok(validateBankAccountNumber(bad).length > 0, `Should reject account number: ${bad}`);
    }

    assert.equal(validateBankName(''), '');
    assert.equal(validateBankName('State Bank of India'), '');
    assert.equal(validateBankName('HDFC Bank Ltd.'), '');
    for (const bad of ['bank@mail.com', '@@@###', '123456']) {
      assert.ok(validateBankName(bad).length > 0, `Should reject bank name: ${bad}`);
    }
  });
});
