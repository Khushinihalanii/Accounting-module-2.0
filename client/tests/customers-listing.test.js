import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const clientRoot = path.resolve(__dirname, '..');

describe('Customer Master Listing — Remove Inline "View Consolidated Balance" Link', () => {
  test('removes inline "View Consolidated Balance" link while keeping Main Buyer badge and action buttons intact', () => {
    const filePath = path.resolve(clientRoot, 'src/pages/masters/CustomersPage.jsx');
    const source = fs.readFileSync(filePath, 'utf8');

    // Inline link text must no longer appear in Customer Master listing
    assert.ok(
      !source.includes('View Consolidated Balance</button>') &&
      !/>\s*<Building2[^>]*\/>\s*View Consolidated Balance\s*</.test(source)
    );
    assert.ok(!source.includes('>View Consolidated Balance<'));

    // Main Buyer badge and hierarchy badge must remain intact
    assert.match(source, /c\.isMainBuyer\s*&&[\s\S]*Main Buyer/);
    assert.match(source, /c\.mainBuyerId\s*&&[\s\S]*Sub-Buyer/);

    // ConsolidatedBalanceModal and existing row actions remain intact
    assert.match(source, /title="View Consolidated Balance & Sub-Buyers"/);
    assert.match(source, /title="View Customer Profile"/);
    assert.match(source, /title="Edit Customer Details"/);
    assert.match(source, /title=\{c\.status === 'Active' \? 'Deactivate Customer' : 'Activate Customer'\}/);
    assert.match(source, /title="Delete Customer"/);
    assert.match(source, /<ConsolidatedBalanceModal/);
  });

  test('renders CustomersPage cleanly via Vite SSR without runtime errors', async () => {
    const prevStorage = globalThis.localStorage;
    globalThis.localStorage = {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {},
    };

    const vite = await createServer({
      root: clientRoot,
      logLevel: 'silent',
      server: { middlewareMode: true },
      appType: 'custom',
    });

    try {
      const [{ AuthProvider }, { CompanyProvider }, { default: CustomersPage }] =
        await Promise.all([
          vite.ssrLoadModule('/src/context/AuthContext.jsx'),
          vite.ssrLoadModule('/src/context/CompanyContext.jsx'),
          vite.ssrLoadModule('/src/pages/masters/CustomersPage.jsx'),
        ]);

      const html = renderToString(
        React.createElement(
          MemoryRouter,
          { initialEntries: ['/master-management/customers'] },
          React.createElement(
            AuthProvider,
            null,
            React.createElement(
              CompanyProvider,
              null,
              React.createElement(CustomersPage)
            )
          )
        )
      );

      assert.ok(html.includes('Customer / Buyer Master'));
      assert.ok(!html.includes('View Consolidated Balance'));
    } finally {
      await vite.close();
      if (prevStorage === undefined) delete globalThis.localStorage;
      else globalThis.localStorage = prevStorage;
    }
  });
});
