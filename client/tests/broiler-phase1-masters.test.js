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

describe('Commercial Broiler Division – Separate Main Menu & Individual Master Pages', () => {
  test('Sidebar places BroilerSidebarMenu immediately below HatcherySidebarMenu and removes old combined link', () => {
    const sidebar = fs.readFileSync(path.join(clientRoot, 'src/components/layout/Sidebar.jsx'), 'utf8');
    const broilerMenu = fs.readFileSync(path.join(clientRoot, 'src/components/layout/BroilerSidebarMenu.jsx'), 'utf8');
    const routes = fs.readFileSync(path.join(clientRoot, 'src/routes/AppRoutes.jsx'), 'utf8');

    const hatcheryIdx = sidebar.indexOf('<HatcherySidebarMenu');
    const broilerIdx = sidebar.indexOf('<BroilerSidebarMenu');
    assert.ok(hatcheryIdx > 0 && broilerIdx > hatcheryIdx, 'BroilerSidebarMenu must appear immediately below HatcherySidebarMenu');
    assert.ok(!sidebar.includes("label: 'Commercial Broiler Masters'"), 'Old combined link must be removed');
    assert.ok(!fs.existsSync(path.join(clientRoot, 'src/pages/broiler/CommercialBroilerMastersPage.jsx')), 'Old combined page file must be deleted');

    for (const p of [
      '/commercial-broiler/dashboard',
      '/commercial-broiler/masters/members',
      '/commercial-broiler/masters/shg',
      '/commercial-broiler/masters/sheds',
      '/commercial-broiler/masters/supervisor-mapping',
      '/commercial-broiler/masters/agreements',
    ]) {
      assert.ok(broilerMenu.includes(p), `Missing sidebar route: ${p}`);
      assert.ok(routes.includes(`path="${p.slice(1)}"`), `Missing AppRoutes route: ${p}`);
    }
    assert.ok(!routes.includes('path="commercial-broiler/masters"'), 'Old combined route must be removed');
  });

  test('All 6 Commercial Broiler pages render cleanly via Vite SSR', async () => {
    const prev = globalThis.localStorage;
    globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {}, clear: () => {} };
    const server = await createServer({ root: clientRoot, server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
    try {
      const { AuthProvider } = await server.ssrLoadModule('/src/context/AuthContext.jsx');
      const { CompanyProvider } = await server.ssrLoadModule('/src/context/CompanyContext.jsx');
      const { BranchProvider } = await server.ssrLoadModule('/src/context/BranchContext.jsx');
      const { NotificationProvider } = await server.ssrLoadModule('/src/context/NotificationContext.jsx');

      const pages = [
        ['/src/pages/broiler/BroilerDashboardPage.jsx', 'Commercial Broiler Dashboard'],
        ['/src/pages/broiler/BroilerMemberPage.jsx', 'Member / Didi Master'],
        ['/src/pages/broiler/BroilerShgPage.jsx', 'SHG Master'],
        ['/src/pages/broiler/BroilerMemberShedPage.jsx', 'Member Shed Master'],
        ['/src/pages/broiler/BroilerSupervisorMappingPage.jsx', 'Supervisor Mapping'],
        ['/src/pages/broiler/BroilerAgreementPage.jsx', 'Agreement Master'],
      ];

      for (const [mod, heading] of pages) {
        const { default: Comp } = await server.ssrLoadModule(mod);
        const html = renderToString(
          React.createElement(MemoryRouter, null,
            React.createElement(AuthProvider, null,
              React.createElement(CompanyProvider, null,
                React.createElement(BranchProvider, null,
                  React.createElement(NotificationProvider, null, React.createElement(Comp))))))
        );
        assert.ok(html.includes(heading), `Missing heading "${heading}" in ${mod}`);
      }
    } finally {
      await server.close();
      globalThis.localStorage = prev;
    }
  });
});
