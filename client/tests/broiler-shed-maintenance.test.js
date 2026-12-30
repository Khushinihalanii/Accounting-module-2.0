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

describe('Commercial Broiler – Member Shed Maintenance Frontend & RBAC', () => {
  test('Sidebar places Member Shed Maintenance below Member Shed Master with RBAC', () => {
    const menu = fs.readFileSync(path.join(clientRoot, 'src/components/layout/BroilerSidebarMenu.jsx'), 'utf8');
    const routes = fs.readFileSync(path.join(clientRoot, 'src/routes/AppRoutes.jsx'), 'utf8');
    const iShed = menu.indexOf('/commercial-broiler/masters/sheds');
    const iMaint = menu.indexOf('/commercial-broiler/masters/member-shed-maintenance');
    const iSup = menu.indexOf('/commercial-broiler/masters/supervisor-mapping');
    assert.ok(iShed > 0 && iMaint > iShed && iSup > iMaint);
    assert.ok(menu.includes('broiler_shed_maintenance.read'));
    assert.ok(routes.includes('path="commercial-broiler/masters/member-shed-maintenance"'));
  });

  test('AppRoutes has exact non-conflicting route pointing to BroilerShedMaintenancePage and matching Sidebar', () => {
    const menu = fs.readFileSync(path.join(clientRoot, 'src/components/layout/BroilerSidebarMenu.jsx'), 'utf8');
    const routes = fs.readFileSync(path.join(clientRoot, 'src/routes/AppRoutes.jsx'), 'utf8');
    const matches = routes.match(/path="commercial-broiler\/masters\/member-shed-maintenance"/g) || [];
    assert.equal(matches.length, 1, 'Route must be registered exactly once in AppRoutes.jsx');
    assert.ok(routes.includes("import BroilerShedMaintenancePage from '../pages/broiler/BroilerShedMaintenancePage.jsx';"));
    const blockIdx = routes.indexOf('path="commercial-broiler/masters/member-shed-maintenance"');
    const block = routes.slice(blockIdx, blockIdx + 240);
    assert.ok(block.includes('<BroilerShedMaintenancePage />'), 'Route must render BroilerShedMaintenancePage');
    assert.ok(block.includes('permission="broiler_shed_maintenance.read"'), 'Route must check broiler_shed_maintenance.read');
    assert.ok(menu.includes("path: '/commercial-broiler/masters/member-shed-maintenance'"), 'Sidebar must link exact route');
  });

  test('BroilerShedMaintenancePage renders cleanly via Vite SSR', async () => {
    const prev = globalThis.localStorage;
    globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {}, clear: () => {} };
    const server = await createServer({ root: clientRoot, server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
    try {
      const { AuthProvider } = await server.ssrLoadModule('/src/context/AuthContext.jsx');
      const { CompanyProvider } = await server.ssrLoadModule('/src/context/CompanyContext.jsx');
      const { BranchProvider } = await server.ssrLoadModule('/src/context/BranchContext.jsx');
      const { NotificationProvider } = await server.ssrLoadModule('/src/context/NotificationContext.jsx');
      const { default: Page } = await server.ssrLoadModule('/src/pages/broiler/BroilerShedMaintenancePage.jsx');
      const html = renderToString(
        React.createElement(MemoryRouter, null,
          React.createElement(AuthProvider, null,
            React.createElement(CompanyProvider, null,
              React.createElement(BranchProvider, null,
                React.createElement(NotificationProvider, null, React.createElement(Page))))))
      );
      assert.ok(html.includes('Member Shed Maintenance'));
    } finally {
      await server.close();
      globalThis.localStorage = prev;
    }
  });
});
