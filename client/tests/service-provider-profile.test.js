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

describe('Service Provider Profile – Frontend Stepper & RBAC', () => {
  test('Sidebar and AppRoutes register Service Provider Profile with service_providers.read', () => {
    const sidebar = fs.readFileSync(path.join(CLIENT_ROOT, 'src/components/layout/Sidebar.jsx'), 'utf8');
    const routes = fs.readFileSync(path.join(CLIENT_ROOT, 'src/routes/AppRoutes.jsx'), 'utf8');
    assert.ok(sidebar.includes("label: 'Service Provider Profile'"));
    assert.ok(sidebar.includes("permission: 'service_providers.read'"));
    assert.ok(routes.includes('path="master-management/service-providers"'));
    assert.ok(routes.includes('<ProtectedRoute permission="service_providers.read">'));
  });

  test('ServiceProvidersPage, FormModal (6 steps), and DisplayModal render via Vite SSR', async () => {
    const prev = globalThis.localStorage;
    globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {}, clear: () => {} };
    const vite = await createServer({ root: CLIENT_ROOT, server: { middlewareMode: true }, appType: 'custom' });
    try {
      const [
        { AuthProvider },
        { CompanyProvider },
        { NotificationProvider },
        { default: Page },
        { default: Form },
        { default: Display },
      ] = await Promise.all([
        vite.ssrLoadModule('/src/context/AuthContext.jsx'),
        vite.ssrLoadModule('/src/context/CompanyContext.jsx'),
        vite.ssrLoadModule('/src/context/NotificationContext.jsx'),
        vite.ssrLoadModule('/src/pages/masters/ServiceProvidersPage.jsx'),
        vite.ssrLoadModule('/src/pages/masters/ServiceProviderFormModal.jsx'),
        vite.ssrLoadModule('/src/pages/masters/ServiceProviderDisplayModal.jsx'),
      ]);

      const pageHtml = renderToString(React.createElement(AuthProvider, null, React.createElement(CompanyProvider, null, React.createElement(NotificationProvider, null, React.createElement(Page)))));
      assert.ok(pageHtml.includes('Service Provider Profile'));

      const formHtml = renderToString(React.createElement(AuthProvider, null, React.createElement(CompanyProvider, null, React.createElement(NotificationProvider, null, React.createElement(Form, { isOpen: true, onClose: () => {}, companyId: '507f1f77bcf86cd799439011' })))));
      for (const t of ['Account &amp; Basic', 'FPO &amp; Village', 'Contact &amp; ID', 'Bank Details', 'Nominee', 'Placement &amp; TDS', 'Service Provider', 'SPO Code']) {
        assert.ok(formHtml.includes(t), `Missing in ServiceProviderFormModal: ${t}`);
      }

      const dispHtml = renderToString(React.createElement(Display, { isOpen: true, onClose: () => {}, data: { _id: '1', accountCode: 'ACC-SPO-0001', spoCode: 'SPO-01', serviceProviderName: 'DEMO Kavita', accountType: 'Service Provider', status: 'Active' } }));
      assert.ok(dispHtml.includes('ACC-SPO-0001'));
      assert.ok(dispHtml.includes('Service Provider'));
    } finally {
      await vite.close();
      globalThis.localStorage = prev;
    }
  });
});
