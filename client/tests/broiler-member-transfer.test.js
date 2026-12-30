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

describe('Commercial Broiler – Member Transfer Frontend & RBAC', () => {
  test('Sidebar places Member Transfer directly below Member / Didi Master under Masters with RBAC', () => {
    const menu = fs.readFileSync(path.join(clientRoot, 'src/components/layout/BroilerSidebarMenu.jsx'), 'utf8');
    const routes = fs.readFileSync(path.join(clientRoot, 'src/routes/AppRoutes.jsx'), 'utf8');
    const idxMem = menu.indexOf('/commercial-broiler/masters/members');
    const idxMt = menu.indexOf('/commercial-broiler/masters/member-transfer');
    const idxShg = menu.indexOf('/commercial-broiler/masters/shg');
    assert.ok(idxMem > 0 && idxMt > idxMem && idxShg > idxMt, 'Member Transfer must appear directly below Member / Didi Master and above SHG Master');
    assert.ok(!menu.includes('/commercial-broiler/transactions/member-transfer'), 'Old transactions path must be removed');
    assert.ok(menu.includes('broiler_member_transfers.read'));
    assert.ok(routes.includes('path="commercial-broiler/masters/member-transfer"'));
    assert.ok(!routes.includes('path="commercial-broiler/transactions/member-transfer"'));
    assert.ok(routes.includes('permission="broiler_member_transfers.read"'));
  });

  test('Member Transfer Page, Form, View, and History render cleanly via Vite SSR', async () => {
    const prev = globalThis.localStorage;
    globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {}, clear: () => {} };
    const server = await createServer({ root: clientRoot, server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
    try {
      const { AuthProvider } = await server.ssrLoadModule('/src/context/AuthContext.jsx');
      const { CompanyProvider } = await server.ssrLoadModule('/src/context/CompanyContext.jsx');
      const { BranchProvider } = await server.ssrLoadModule('/src/context/BranchContext.jsx');
      const { NotificationProvider } = await server.ssrLoadModule('/src/context/NotificationContext.jsx');
      const { default: Page } = await server.ssrLoadModule('/src/pages/broiler/BroilerMemberTransferPage.jsx');
      const { default: Form } = await server.ssrLoadModule('/src/pages/broiler/BroilerMemberTransferForm.jsx');
      const { default: View } = await server.ssrLoadModule('/src/pages/broiler/BroilerMemberTransferView.jsx');
      const { default: Hist } = await server.ssrLoadModule('/src/pages/broiler/BroilerMemberTransferHistory.jsx');

      const wrap = (el) => React.createElement(MemoryRouter, null, React.createElement(AuthProvider, null, React.createElement(CompanyProvider, null, React.createElement(BranchProvider, null, React.createElement(NotificationProvider, null, el)))));

      assert.ok(renderToString(wrap(React.createElement(Page))).includes('Member Transfer'));
      assert.ok(renderToString(React.createElement(Form, { isOpen: true, onClose: () => {}, companyId: '507f1f77bcf86cd799439011' })).includes('New Member Transfer'));
      assert.ok(renderToString(React.createElement(View, { isOpen: true, onClose: () => {}, data: { documentNumber: 'BMT-0001', memberNameSnapshot: 'Rekha', memberCodeSnapshot: 'MBR-0001', transferStatus: 'Executed', approvalStatus: 'Approved', transferReason: 'Route' } })).includes('BMT-0001'));
      assert.ok(renderToString(React.createElement(Hist, { isOpen: true, onClose: () => {}, data: { documentNumber: 'BMT-0001', history: [{ action: 'CREATED', toStatus: 'Draft' }] } })).includes('Audit History'));
    } finally {
      await server.close();
      globalThis.localStorage = prev;
    }
  });
});
