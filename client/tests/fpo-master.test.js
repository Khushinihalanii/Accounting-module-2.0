import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { safeImageSrc } from '../src/utils/urlSanitizer.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CLIENT_ROOT = path.resolve(__dirname, '..');

describe('MPWPCL ERP – FPO Master Phase 1 Client Verification', () => {
  test('safeImageSrc permits FPO logo routes while rejecting XSS/SVG/path traversal', () => {
    assert.equal(safeImageSrc('/api/fpos/logos/123e4567-e89b-12d3-a456-426614174000.png'), '/api/fpos/logos/123e4567-e89b-12d3-a456-426614174000.png');
    assert.equal(safeImageSrc('/api/fpos/logos/abc123.jpg'), '/api/fpos/logos/abc123.jpg');
    assert.equal(safeImageSrc('/api/fpos/logos/../../etc/passwd'), '');
    assert.equal(safeImageSrc('data:image/svg+xml;base64,PHN2Zz4='), '');
    assert.equal(safeImageSrc('javascript:alert(1)'), '');
  });

  test('Sidebar and AppRoutes integrate FPO Master under Master Records cleanly with RBAC protection', () => {
    const sidebarSource = fs.readFileSync(path.join(CLIENT_ROOT, 'src/components/layout/Sidebar.jsx'), 'utf8');
    const routesSource = fs.readFileSync(path.join(CLIENT_ROOT, 'src/routes/AppRoutes.jsx'), 'utf8');

    assert.ok(!sidebarSource.includes('<FpoSidebarSection'));
    assert.ok(sidebarSource.includes('FPO Master'));
    assert.ok(sidebarSource.includes('/fpo-management/fpo-master'));
    assert.ok(sidebarSource.includes("permission: 'fpo.read'"));
    assert.ok(!sidebarSource.includes('/fpo-management/branch-mapping'));
    assert.ok(sidebarSource.includes("path: '/fpo-management/villages', icon: MapPin, permission: 'village.read'"));

    assert.ok(routesSource.includes('path="fpo-management/fpo-master"'));
    assert.ok(routesSource.includes('permission="fpo.read"'));
    assert.ok(routesSource.includes('<FpoMasterPage />'));
  });

  test('FpoMasterPage, FpoFormModal, and FpoDetailsModal render cleanly via Vite SSR without runtime errors', async () => {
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
        { default: FpoMasterPage },
        { default: FpoFormModal },
        { default: FpoDetailsModal },
      ] = await Promise.all([
        vite.ssrLoadModule('/src/context/AuthContext.jsx'),
        vite.ssrLoadModule('/src/context/NotificationContext.jsx'),
        vite.ssrLoadModule('/src/pages/fpo/FpoMasterPage.jsx'),
        vite.ssrLoadModule('/src/pages/fpo/FpoFormModal.jsx'),
        vite.ssrLoadModule('/src/pages/fpo/FpoDetailsModal.jsx'),
      ]);

      const pageHtml = renderToString(
        React.createElement(
          AuthProvider,
          null,
          React.createElement(NotificationProvider, null, React.createElement(FpoMasterPage))
        )
      );
      const modalHtml = renderToString(
        React.createElement(
          AuthProvider,
          null,
          React.createElement(
            NotificationProvider,
            null,
            React.createElement(FpoFormModal, {
              isOpen: true,
              onClose: () => {},
              onSuccess: () => {},
              registrationTypes: [
                { code: 'PRODUCER_COMPANY_ACT', label: 'Producer Company Act', idType: 'CIN', active: true },
                { code: 'COOPERATIVE_SOCIETY_ACT', label: 'Cooperative Society Act', idType: 'REG_NO', active: true },
              ],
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
            React.createElement(FpoDetailsModal, {
              isOpen: true,
              onClose: () => {},
              fpoId: '507f1f77bcf86cd799439011',
              initialSummary: {
                _id: '507f1f77bcf86cd799439011',
                fpoCode: 'FPO-001',
                fpoName: 'SSR Preview FPO',
                registeredUnder: 'Cooperative Societies Act',
                cinOrRegNo: 'MP/COOP/101',
                faceValuePerShare: 10,
                panMasked: 'AA••••123A',
                tan: 'BPLN12345A',
                registeredAddress: 'Reg Addr',
                officeAddress: 'Off Addr',
                communicationAddress: 'Comm Addr',
                country: 'India',
                state: 'Madhya Pradesh',
                district: 'Sehore',
                pinCode: '466001',
                mobile: '9826011223',
                officialEmail: 'test@fpo.org',
                status: 'active',
              },
            })
          )
        )
      );

      assert.ok(pageHtml.includes('FPO Master'));
      assert.ok(modalHtml.includes('Section A — Basic FPO Information'));
      assert.ok(modalHtml.includes('Section B — Statutory Information'));
      assert.ok(modalHtml.includes('Section C — Address &amp; Communication Details') || modalHtml.includes('Section C'));
      assert.ok(modalHtml.includes('Section D — Branding &amp; Status') || modalHtml.includes('Section D'));
      assert.ok(modalHtml.includes('Registered Address'));
      assert.ok(modalHtml.includes('Office Address'));
      assert.ok(modalHtml.includes('Communication Address'));
      for (const id of ['fpoCountrySelect', 'fpoStateInput', 'fpoDistrictInput', 'fpoPinCodeInput']) assert.ok(modalHtml.includes(`id="${id}"`), id);
      assert.ok(modalHtml.includes('Cooperative Society Act'));
      assert.ok(detailsHtml.includes('466001') && detailsHtml.includes('Madhya Pradesh'));
      assert.ok(detailsHtml.includes('FPO-001'));
      assert.ok(detailsHtml.includes('SSR Preview FPO'));
    } finally {
      await vite.close();
      if (prevStorage === undefined) delete globalThis.localStorage;
      else globalThis.localStorage = prevStorage;
    }
  });
});
