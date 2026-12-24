import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { createServer } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientRoot = path.resolve(__dirname, '..');

describe('Sundry Debtors Profile – Frontend Stepper & RBAC', () => {
  test('Sidebar and AppRoutes register Sundry Debtors Profile with sundry_debtors.read', () => {
    const sidebar = fs.readFileSync(path.join(clientRoot, 'src/components/layout/Sidebar.jsx'), 'utf8');
    const routes = fs.readFileSync(path.join(clientRoot, 'src/routes/AppRoutes.jsx'), 'utf8');
    assert.ok(sidebar.includes("label: 'Sundry Debtors Profile'"));
    assert.ok(sidebar.includes("path: '/master-management/sundry-debtors'"));
    assert.ok(sidebar.includes("permission: 'sundry_debtors.read'"));
    assert.ok(routes.includes('path="master-management/sundry-debtors"'));
    assert.ok(routes.includes('permission="sundry_debtors.read"'));
  });

  test('SundryDebtorsPage, FormModal (5 steps), and DisplayModal render via Vite SSR', async () => {
    const prev = globalThis.localStorage;
    globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {}, clear: () => {} };
    const server = await createServer({
      root: clientRoot,
      server: { middlewareMode: true },
      appType: 'custom',
      logLevel: 'silent',
    });
    try {
      const { AuthProvider } = await server.ssrLoadModule('/src/context/AuthContext.jsx');
      const { CompanyProvider } = await server.ssrLoadModule('/src/context/CompanyContext.jsx');
      const { BranchProvider } = await server.ssrLoadModule('/src/context/BranchContext.jsx');
      const { NotificationProvider } = await server.ssrLoadModule('/src/context/NotificationContext.jsx');
      const { default: Page } = await server.ssrLoadModule('/src/pages/masters/SundryDebtorsPage.jsx');
      const { default: Form } = await server.ssrLoadModule('/src/pages/masters/SundryDebtorFormModal.jsx');
      const { default: Display } = await server.ssrLoadModule('/src/pages/masters/SundryDebtorDisplayModal.jsx');

      const wrap = (el) =>
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(
            AuthProvider,
            null,
            React.createElement(
              CompanyProvider,
              null,
              React.createElement(
                BranchProvider,
                null,
                React.createElement(NotificationProvider, null, el)
              )
            )
          )
        );

      const pageHtml = renderToString(wrap(React.createElement(Page)));
      assert.ok(pageHtml.includes('Sundry Debtors Profile'));

      const formHtml = renderToString(React.createElement(Form, { isOpen: true, onClose: () => {}, companyId: '507f1f77bcf86cd799439011' }));
      for (const t of ['Account &amp; Personal', 'Address Details', 'Contact Details', 'Bank Details', 'Accounting &amp; Tax', 'Sundry Debtor']) {
        assert.ok(formHtml.includes(t), `Missing label: ${t}`);
      }

      const dispHtml = renderToString(React.createElement(Display, { isOpen: true, onClose: () => {}, data: { _id: '1', accountCode: 'ACC-SDR-0001', accountName: 'DEMO Bhopal Agro Traders', accountType: 'Sundry Debtor', status: 'Active' } }));
      assert.ok(dispHtml.includes('ACC-SDR-0001'));
      assert.ok(dispHtml.includes('Sundry Debtor'));
    } finally {
      await server.close();
      globalThis.localStorage = prev;
    }
  });
});
