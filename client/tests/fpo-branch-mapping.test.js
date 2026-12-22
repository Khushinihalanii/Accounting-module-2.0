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

describe('MPWPCL ERP – FPO Phase 2 (FPO Branch Mapping) Client Verification', () => {
  test('Sidebar and AppRoutes enforce RBAC for FPO Branch Mapping', () => {
    const fpoSection = fs.readFileSync(path.join(CLIENT_ROOT, 'src/components/layout/FpoSidebarSection.jsx'), 'utf8');
    const routes = fs.readFileSync(path.join(CLIENT_ROOT, 'src/routes/AppRoutes.jsx'), 'utf8');

    assert.ok(fpoSection.includes("hasPermission('fpo_branch_mapping.read')"));
    assert.ok(fpoSection.includes('/fpo-management/branch-mapping'));
    assert.ok(fpoSection.includes('FPO Branch Mapping'));

    assert.ok(routes.includes('path="fpo-management/branch-mapping"'));
    assert.ok(routes.includes('permission="fpo_branch_mapping.read"'));
    assert.ok(routes.includes('<FpoBranchMappingPage />'));
  });

  test('FpoBranchMappingPage and modals render cleanly via Vite SSR without runtime errors', async () => {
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
        { default: FpoBranchMappingPage },
        { default: FpoBranchMappingFormModal },
        { default: SetPrimaryBranchModal },
        { default: FpoMappingHistoryModal },
      ] = await Promise.all([
        vite.ssrLoadModule('/src/context/AuthContext.jsx'),
        vite.ssrLoadModule('/src/context/NotificationContext.jsx'),
        vite.ssrLoadModule('/src/pages/fpo/FpoBranchMappingPage.jsx'),
        vite.ssrLoadModule('/src/pages/fpo/FpoBranchMappingFormModal.jsx'),
        vite.ssrLoadModule('/src/pages/fpo/SetPrimaryBranchModal.jsx'),
        vite.ssrLoadModule('/src/pages/fpo/FpoMappingHistoryModal.jsx'),
      ]);

      const pageHtml = renderToString(
        React.createElement(
          AuthProvider,
          null,
          React.createElement(NotificationProvider, null, React.createElement(FpoBranchMappingPage))
        )
      );
      const formHtml = renderToString(
        React.createElement(
          AuthProvider,
          null,
          React.createElement(
            NotificationProvider,
            null,
            React.createElement(FpoBranchMappingFormModal, {
              isOpen: true,
              onClose: () => {},
              onSuccess: () => {},
              lookups: {
                fpos: [{ _id: 'f1', fpoCode: 'FPO-001', fpoName: 'Test FPO', company: null, hasPrimaryBranch: false }],
                companies: [{ _id: 'c1', name: 'Test Company', code: 'TC' }],
                branches: [{ _id: 'b1', code: 'BR-1', name: 'Main Branch', company: 'c1', city: 'Bhopal', state: 'MP' }],
              },
            })
          )
        )
      );
      const disableHtml = renderToString(
        React.createElement(
          AuthProvider,
          null,
          React.createElement(
            NotificationProvider,
            null,
            React.createElement(SetPrimaryBranchModal, {
              isOpen: true,
              onClose: () => {},
              onSuccess: () => {},
              targetMapping: {
                id: 'm1',
                mapping_id: 'FBM-001',
                fpo_id: 'f1',
                is_primary: true,
                fpo: { fpoName: 'Test FPO' },
                branch: { code: 'BR-1', name: 'Main Branch' },
              },
            })
          )
        )
      );
      const historyHtml = renderToString(
        React.createElement(
          AuthProvider,
          null,
          React.createElement(
            NotificationProvider,
            null,
            React.createElement(FpoMappingHistoryModal, {
              isOpen: true,
              onClose: () => {},
              fpoId: 'f1',
              fpoLabel: 'FPO-001 — Test FPO',
            })
          )
        )
      );

      assert.ok(pageHtml.includes('FPO Branch Mapping'));
      assert.ok(formHtml.includes('Add FPO Branch Mapping'));
      assert.ok(formHtml.includes('Set as Primary Branch for this FPO'));
      assert.ok(disableHtml.includes('Replace Primary Branch'));
      assert.ok(historyHtml.includes('Mapping History'));
    } finally {
      await vite.close();
      if (prevStorage === undefined) delete globalThis.localStorage;
      else globalThis.localStorage = prevStorage;
    }
  });
});
