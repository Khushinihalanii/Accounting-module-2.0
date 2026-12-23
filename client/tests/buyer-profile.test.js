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

describe('Buyer Profile – Frontend Integration & Stepper Verification', () => {
  test('Sidebar and AppRoutes use Buyer Profile label and buyers.read permission', () => {
    const sidebar = fs.readFileSync(path.join(CLIENT_ROOT, 'src/components/layout/Sidebar.jsx'), 'utf8');
    const routes = fs.readFileSync(path.join(CLIENT_ROOT, 'src/routes/AppRoutes.jsx'), 'utf8');

    assert.ok(sidebar.includes("label: 'Buyer Profile'"));
    assert.ok(sidebar.includes("permission: 'buyers.read'"));
    assert.ok(!sidebar.includes('Customer / Buyer Master'));
    assert.ok(routes.includes('path="master-management/customers"'));
    assert.ok(routes.includes('<ProtectedRoute permission="buyers.read">'));
  });

  test('CustomerFormModal (6-step stepper), CustomersPage, and CustomerDisplayModal render cleanly via Vite SSR', async () => {
    const prevStorage = globalThis.localStorage;
    globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {}, clear: () => {} };

    const vite = await createServer({ root: CLIENT_ROOT, server: { middlewareMode: true }, appType: 'custom' });
    try {
      const [
        { AuthProvider },
        { CompanyProvider },
        { NotificationProvider },
        { default: CustomersPage },
        { default: CustomerFormModal },
        { default: CustomerDisplayModal },
      ] = await Promise.all([
        vite.ssrLoadModule('/src/context/AuthContext.jsx'),
        vite.ssrLoadModule('/src/context/CompanyContext.jsx'),
        vite.ssrLoadModule('/src/context/NotificationContext.jsx'),
        vite.ssrLoadModule('/src/pages/masters/CustomersPage.jsx'),
        vite.ssrLoadModule('/src/pages/masters/CustomerFormModal.jsx'),
        vite.ssrLoadModule('/src/pages/masters/CustomerDisplayModal.jsx'),
      ]);

      const pageHtml = renderToString(
        React.createElement(AuthProvider, null, React.createElement(CompanyProvider, null, React.createElement(NotificationProvider, null, React.createElement(CustomersPage))))
      );
      assert.ok(pageHtml.includes('Buyer Profile'));

      const formHtml = renderToString(
        React.createElement(AuthProvider, null, React.createElement(CompanyProvider, null, React.createElement(NotificationProvider, null, React.createElement(CustomerFormModal, { isOpen: true, onClose: () => {}, companyId: '507f1f77bcf86cd799439011' }))))
      );
      for (const txt of ['Account &amp; Personal', 'Address &amp; Contact', 'Bank &amp; Credit', 'Business &amp; Cheque', 'Tax &amp; Mapping', 'Review &amp; Allocate', 'Account Type', 'Accounting Code', 'PAN Number']) {
        assert.ok(formHtml.includes(txt), `Missing in CustomerFormModal: ${txt}`);
      }

      const displayHtml = renderToString(
        React.createElement(CustomerDisplayModal, {
          isOpen: true,
          onClose: () => {},
          customer: {
            _id: 'b1',
            customerName: 'DEMO Buyer',
            accountingCode: 'ACC-BUY-0001',
            customerCode: 'CUST-DEMO-01',
            pan: 'DMOBP1001A',
            creditLimitProvided: true,
            creditLimit: 500000,
            creditLimitApprovalStatus: 'Pending',
          },
          canApproveCredit: true,
          onCreditDecision: () => {},
        })
      );
      assert.ok(displayHtml.includes('Buyer Profile Details'));
      assert.ok(displayHtml.includes('ACC-BUY-0001'));
      assert.ok(displayHtml.includes('Approve'));
    } finally {
      await vite.close();
      globalThis.localStorage = prevStorage;
    }
  });
});
