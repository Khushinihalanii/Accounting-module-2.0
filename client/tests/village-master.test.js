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

describe('Village Master (under Master Record) Client Verification', () => {
  test('Sidebar and AppRoutes register Village Master under Master Records', () => {
    const sidebarSource = fs.readFileSync(path.join(CLIENT_ROOT, 'src/components/layout/Sidebar.jsx'), 'utf8');
    const routesSource = fs.readFileSync(path.join(CLIENT_ROOT, 'src/routes/AppRoutes.jsx'), 'utf8');

    assert.ok(sidebarSource.includes("label: 'Village Master'"));
    assert.ok(sidebarSource.includes("path: '/master-records/villages'"));
    assert.ok(sidebarSource.includes("permission: 'village_master.read'"));

    assert.ok(routesSource.includes('path="master-records/villages"'));
    assert.ok(routesSource.includes('permission="village_master.read"'));
    assert.ok(routesSource.includes('<MasterRecordVillagePage />'));
  });

  test('VillageMasterPage, FormModal, and DetailsModal render cleanly via Vite SSR', async () => {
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
        { default: VillageMasterFormModal },
        { default: VillageMasterDetailsModal },
      ] = await Promise.all([
        vite.ssrLoadModule('/src/context/AuthContext.jsx'),
        vite.ssrLoadModule('/src/context/NotificationContext.jsx'),
        vite.ssrLoadModule('/src/pages/masters/VillageMasterPage.jsx'),
        vite.ssrLoadModule('/src/pages/masters/VillageMasterFormModal.jsx'),
        vite.ssrLoadModule('/src/pages/masters/VillageMasterDetailsModal.jsx'),
      ]);

      const pageHtml = renderToString(
        React.createElement(
          AuthProvider,
          null,
          React.createElement(NotificationProvider, null, React.createElement(VillageMasterPage))
        )
      );
      assert.ok(pageHtml.includes('Village Master'));

      const formHtml = renderToString(
        React.createElement(VillageMasterFormModal, {
          isOpen: true,
          onClose: () => {},
          fpos: [{ id: '1', fpoCode: 'FPO-003', fpoName: 'MAHILA MURGI SAMITI', status: 'active' }],
          onSaved: () => {},
        })
      );
      assert.ok(formHtml.includes('Village Code'));
      assert.ok(formHtml.includes('Country Name'));
      assert.ok(formHtml.includes('State Name'));
      assert.ok(formHtml.includes('District'));
      assert.ok(formHtml.includes('Tehsil Name'));
      assert.ok(formHtml.includes('Block Name'));
      assert.ok(formHtml.includes('Village Name'));
      assert.ok(formHtml.includes('Pin Code'));
      assert.ok(formHtml.includes('FPO Code'));
      assert.ok(formHtml.includes('FPO Name'));
      assert.ok(formHtml.includes('SP Assigned'));
      assert.ok(formHtml.includes('No. Of Member'));
      assert.ok(formHtml.includes('Total Production Space (Sq. Ft.)'));
      assert.ok(formHtml.includes('Total Placement Capacity (Birds)'));
      for (const key of ['spAssigned', 'noOfMember', 'totalProductionSpaceSqFt', 'totalPlacementCapacityBirds']) {
        const field = formHtml.match(new RegExp(`<input[^>]*id="vm-${key}"[^>]*>`))?.[0] || '';
        assert.ok(field && !/readonly|disabled/i.test(field), `${key} must be editable`);
      }

      const detailsHtml = renderToString(
        React.createElement(VillageMasterDetailsModal, {
          village: {
            id: 'v1',
            villageCode: 'VIL-0007',
            countryName: 'India',
            stateName: 'Madhya Pradesh',
            district: 'Sagar',
            tehsilName: 'Deori',
            blockName: 'Deori',
            villageName: 'Bhardbhard Tola',
            pinCode: '470226',
            fpoCode: 'FPO-003',
            fpoName: 'MAHILA MURGI UTPADAK SAHKARI SAMITI MARYADIT, DEORI',
            spAssigned: '',
            noOfMember: 0,
            totalProductionSpaceSqFt: 0,
            totalPlacementCapacityBirds: 7350,
            status: 'active',
          },
          onClose: () => {},
        })
      );
      assert.ok(detailsHtml.includes('VIL-0007'));
      assert.ok(detailsHtml.includes('7350'));
      assert.ok(detailsHtml.includes('Bhardbhard Tola'));
    } finally {
      await vite.close();
      globalThis.localStorage = prevStorage;
    }
  });
});
