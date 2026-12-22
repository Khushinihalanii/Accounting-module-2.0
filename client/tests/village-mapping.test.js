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

describe('MPWPCL ERP – FPO Phase 3 (Village Mapping) Client Verification', () => {
  test('Sidebar and AppRoutes enforce Super Admin-only RBAC for Village Mapping', () => {
    const fpoSection = fs.readFileSync(path.join(CLIENT_ROOT, 'src/components/layout/FpoSidebarSection.jsx'), 'utf8');
    const routes = fs.readFileSync(path.join(CLIENT_ROOT, 'src/routes/AppRoutes.jsx'), 'utf8');

    assert.ok(fpoSection.includes("hasPermission('village.read')"));
    assert.ok(fpoSection.includes('/fpo-management/villages'));
    assert.ok(fpoSection.includes('Village Mapping'));

    assert.ok(routes.includes('path="fpo-management/villages"'));
    assert.ok(routes.includes('permission="village.read"'));
    assert.ok(routes.includes('superAdminOnly'));
    assert.ok(routes.includes('<VillageMasterPage />'));
  });

  test('VillageMasterPage and all modals render cleanly via Vite SSR without runtime errors', async () => {
    const prevStorage = globalThis.localStorage;
    globalThis.localStorage = {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {},
      clear: () => {},
    };

    const vite = await createServer({
      root: CLIENT_ROOT,
      server: { middlewareMode: true },
      appType: 'custom',
    });

    try {
      const [
        { AuthProvider },
        { NotificationProvider },
        { default: VillageMasterPage },
        { default: VillageFormModal },
        { default: VillageDetailsModal },
        { default: VillageHistoryModal },
        { default: VillageImportModal },
      ] = await Promise.all([
        vite.ssrLoadModule('/src/context/AuthContext.jsx'),
        vite.ssrLoadModule('/src/context/NotificationContext.jsx'),
        vite.ssrLoadModule('/src/pages/fpo/VillageMasterPage.jsx'),
        vite.ssrLoadModule('/src/pages/fpo/VillageFormModal.jsx'),
        vite.ssrLoadModule('/src/pages/fpo/VillageDetailsModal.jsx'),
        vite.ssrLoadModule('/src/pages/fpo/VillageHistoryModal.jsx'),
        vite.ssrLoadModule('/src/pages/fpo/VillageImportModal.jsx'),
      ]);

      const pageHtml = renderToString(
        React.createElement(
          AuthProvider,
          null,
          React.createElement(NotificationProvider, null, React.createElement(VillageMasterPage))
        )
      );
      const formHtml = renderToString(
        React.createElement(
          AuthProvider,
          null,
          React.createElement(
            NotificationProvider,
            null,
            React.createElement(VillageFormModal, {
              isOpen: true,
              onClose: () => {},
              onSuccess: () => {},
              lookups: {
                fpos: [{ _id: 'f1', fpoCode: 'FPO-001', fpoName: 'Test FPO' }],
                mappedBranchesByFpo: {
                  f1: [{ _id: 'b1', code: 'BR-1', name: 'Main Branch', is_primary: true }],
                },
              },
            })
          )
        )
      );
      const detailsHtml = renderToString(
        React.createElement(
          AuthProvider,
          null,
          React.createElement(
            NotificationProvider,
            null,
            React.createElement(VillageDetailsModal, {
              isOpen: true,
              onClose: () => {},
              village: {
                id: 'v1',
                village_id: 'VIL-001',
                village_code: 'VIL-001',
                lgd_village_code: '482105',
                village_name: 'Kolar Kalan',
                state: 'Madhya Pradesh',
                district: 'Sehore',
                tehsil: 'Sehore',
                pincode: '466001',
                status: 'active',
              },
            })
          )
        )
      );
      const histHtml = renderToString(
        React.createElement(
          AuthProvider,
          null,
          React.createElement(
            NotificationProvider,
            null,
            React.createElement(VillageHistoryModal, {
              isOpen: true,
              onClose: () => {},
              village: { id: 'v1', village_code: 'VIL-001', village_name: 'Kolar Kalan' },
            })
          )
        )
      );
      const importHtml = renderToString(
        React.createElement(
          AuthProvider,
          null,
          React.createElement(
            NotificationProvider,
            null,
            React.createElement(VillageImportModal, { isOpen: true, onClose: () => {}, onSuccess: () => {} })
          )
        )
      );

      assert.ok(pageHtml.includes('Village Mapping'));
      assert.ok(formHtml.includes('Add New Village'));
      assert.ok(formHtml.includes('LGD Village Code'));
      assert.ok(detailsHtml.includes('VIL-001'));
      assert.ok(detailsHtml.includes('482105'));
      assert.ok(histHtml.includes('Village Mapping History'));
      assert.ok(importHtml.includes('Excel / CSV Village Migration Tool'));
    } finally {
      await vite.close();
      if (prevStorage === undefined) delete globalThis.localStorage;
      else globalThis.localStorage = prevStorage;
    }
  });
});
