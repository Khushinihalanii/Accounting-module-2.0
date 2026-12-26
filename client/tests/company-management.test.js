import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import React from 'react';
import { renderToString } from 'react-dom/server';

const CLIENT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(CLIENT_ROOT, file), 'utf8');

const FPO_LABELS = [
  'FPO',
  'Registered Under',
  'Date of Incorporation',
  'CIN / Registration No.',
  'TAN No.',
  'PF Registration Code',
  'ESIC Registration Code',
  'PT No.',
];

describe('Company management and Super Admin routes', () => {
  let vite;
  let prevStorage;
  let render;

  before(async () => {
    prevStorage = globalThis.localStorage;
    globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {}, clear: () => {} };
    vite = await createServer({ root: CLIENT_ROOT, server: { middlewareMode: true, ws: false }, appType: 'custom' });
    const { AuthProvider } = await vite.ssrLoadModule('/src/context/AuthContext.jsx');
    render = async (file, props) => {
      const { default: Component } = await vite.ssrLoadModule(file);
      return renderToString(React.createElement(AuthProvider, null, React.createElement(Component, props))).replace(
        /<!-- -->/g,
        ''
      );
    };
  });

  after(async () => {
    await vite?.close();
    if (prevStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = prevStorage;
  });

  test('Create Company shows no FPO field and keeps the company fields', async () => {
    const html = await render('/src/pages/CompanyFormModal.jsx', { isOpen: true, company: null, onClose() {}, onSuccess() {} });
    for (const label of FPO_LABELS) assert.ok(!html.includes(label), `${label} must not be shown`);
    for (const label of ['Company Name', 'Mailing Name', 'Registered Address', 'PIN / Postal Code', 'Legal Name', 'PAN Number', 'GST Registration Type', 'GSTIN']) {
      assert.ok(html.includes(label), `${label} must stay`);
    }
  });

  test('the controlled Super Admin edit still shows the saved FPO values', async () => {
    const html = await render('/src/pages/CompanyFormModal.jsx', {
      isOpen: true,
      company: { _id: 'c1', name: 'Saved Company', fpoCode: 'FPO-007' },
      onClose() {},
      onSuccess() {},
    });
    for (const label of FPO_LABELS) assert.ok(html.includes(label), `${label} must stay in edit`);
  });

  test('the delete dialog names the company and starts with deletion disabled', async () => {
    const html = await render('/src/pages/CompanyDeleteModal.jsx', {
      company: { _id: 'c1', name: 'Narmada Traders', status: 'active' },
      onClose() {},
      onDeleted() {},
    });
    assert.ok(html.includes('Narmada Traders'));
    assert.match(html, /<button[^>]*disabled=""[^>]*>(?:(?!<\/button>).)*Delete Company<\/button>/);
  });

  test('Super Admin may open only company, group, user, role and system settings pages', () => {
    const routes = read('src/routes/AppRoutes.jsx');
    const body = routes.slice(routes.indexOf('export default function AppRoutes'));
    const open = [...body.matchAll(/path="([^"]+)"\s+element=\{\s*<ProtectedRoute([^>]*)>/g)]
      .filter(([, , props]) => /allowSuperAdmin|superAdminOnly/.test(props))
      .map(([, routePath]) => routePath);
    assert.deepEqual(open.sort(), ['companies', 'groups', 'roles', 'system-settings', 'users']);
    assert.equal(body.match(/allowSuperAdmin|superAdminOnly/g).length, open.length);
  });
});
