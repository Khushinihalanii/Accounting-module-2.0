import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import {
  notify,
  clearNotifications,
  getNotificationsSnapshot,
} from '../src/utils/notificationStore.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const clientRoot = path.resolve(__dirname, '..');

describe('Cash Receipt UX Fixes — Exit Navigation, Toast Feedback & Double-Submit Guard', () => {
  beforeEach(() => {
    clearNotifications();
  });

  test('Exit navigation matches AR transaction forms and works with or without saving', () => {
    const cashReceiptPath = path.resolve(clientRoot, 'src/pages/transactions/CashReceiptPage.jsx');
    const bankReceiptPath = path.resolve(clientRoot, 'src/pages/transactions/BankReceiptPage.jsx');
    const creditNotePath = path.resolve(clientRoot, 'src/pages/transactions/CreditNotePage.jsx');

    const cashSource = fs.readFileSync(cashReceiptPath, 'utf8');
    const bankSource = fs.readFileSync(bankReceiptPath, 'utf8');
    const creditSource = fs.readFileSync(creditNotePath, 'utf8');

    // All AR transaction forms exit to /transaction/accounts-receivable
    assert.match(bankSource, /navigate\(['"]\/transaction\/accounts-receivable['"]\)/);
    assert.match(creditSource, /navigate\(['"]\/transaction\/accounts-receivable['"]\)/);

    assert.match(
      cashSource,
      /const\s+handleExit\s*=\s*useCallback\(\(\)\s*=>\s*\{\s*if\s*\(submitLockRef\.current\)\s*return;\s*navigate\(['"]\/transaction\/accounts-receivable['"]\);\s*\},\s*\[navigate\]\)/
    );

    // Header button renamed from "AR Dashboard" to consistent "Exit to AR"
    assert.ok(!cashSource.includes('AR Dashboard'));
    assert.match(cashSource, /onClick=\{handleExit\}[\s\S]{0,400}<span>Exit to AR<\/span>/);
    assert.match(cashSource, /onClick=\{handleExit\}[\s\S]{0,400}<span>Exit<\/span>/);
  });

  test('handleSave prevents duplicate submissions, preserves success toast on reset, and handles failure cleanly', () => {
    const cashReceiptPath = path.resolve(clientRoot, 'src/pages/transactions/CashReceiptPage.jsx');
    const source = fs.readFileSync(cashReceiptPath, 'utf8');

    // Notification import + duplicate submission ref lock + F6/Escape shortcut wiring
    assert.match(source, /import\s+\{\s*notify\s*\}\s+from\s+['"]\.\.\/\.\.\/utils\/notificationStore\.js['"]/);
    assert.match(source, /const\s+submitLockRef\s*=\s*useRef\(false\)/);
    assert.match(source, /if\s*\(\s*!selectedCompany\?\._id\s*\|\|\s*submitLockRef\.current\s*\|\|\s*submitting\s*\)\s*return;/);
    assert.match(source, /submitLockRef\.current\s*=\s*true;/);
    assert.match(source, /finally\s*\{\s*submitLockRef\.current\s*=\s*false;\s*setSubmitting\(false\);\s*\}/);

    // Exact required success toast text + preserveMessage after reset
    assert.ok(source.includes("'Cash Receipt created and posted successfully.'"));
    assert.match(source, /notify\.success\(successText,\s*\{\s*duration:\s*4000\s*\}\)/);
    assert.match(source, /setMessage\(\{\s*type:\s*'success',\s*text:\s*successText,?\s*\}\)/);
    assert.match(source, /handleResetForm\(\{\s*preserveMessage:\s*true\s*\}\)/);
    assert.match(source, /const\s+handleResetForm\s*=\s*\(\{\s*preserveMessage\s*=\s*false\s*\}\s*=\s*\{\}\)\s*=>/);
    assert.match(source, /if\s*\(!preserveMessage\)\s*\{\s*setMessage\(null\);\s*\}/);

    // Error handling emits error message in catch without calling notify.success
    assert.match(
      source,
      /catch\s*\(err\)\s*\{[\s\S]{0,200}setMessage\(\{\s*type:\s*'error',\s*text:\s*err\.message\s*\|\|\s*'Failed to save Cash Receipt voucher'\s*\}\);/
    );

    // F6 Save & Post & Escape modal dismissal keyboard shortcuts
    assert.match(source, /e\.key\s*===\s*'F6'/);
    assert.match(source, /e\.key\s*===\s*'Escape'/);
  });

  test('notificationStore displays and auto-dismisses the Cash Receipt success toast and keeps failure separate', async () => {
    // notificationStore enforces Math.max(250, duration)
    const id = notify.success('Cash Receipt created and posted successfully.', { duration: 260 });
    let snap = getNotificationsSnapshot();
    assert.equal(snap.length, 1);
    assert.equal(snap[0].id, id);
    assert.equal(snap[0].type, 'success');
    assert.equal(snap[0].message, 'Cash Receipt created and posted successfully.');

    await new Promise((resolve) => setTimeout(resolve, 350));
    snap = getNotificationsSnapshot();
    assert.equal(snap.length, 0);

    // Simulated backend failure: only error notification emitted, no success toast
    notify.error('Failed to post Cash Receipt.', { duration: 0 });
    snap = getNotificationsSnapshot();
    assert.equal(snap.length, 1);
    assert.equal(snap[0].type, 'error');
    assert.equal(snap[0].message, 'Failed to post Cash Receipt.');
  });

  test('renders CashReceiptPage cleanly via Vite SSR with Exit and Save & Post controls', async () => {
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
      const [
        { AuthProvider },
        { CompanyProvider },
        { BranchProvider },
        { NotificationProvider },
        { default: CashReceiptPage },
      ] = await Promise.all([
        vite.ssrLoadModule('/src/context/AuthContext.jsx'),
        vite.ssrLoadModule('/src/context/CompanyContext.jsx'),
        vite.ssrLoadModule('/src/context/BranchContext.jsx'),
        vite.ssrLoadModule('/src/context/NotificationContext.jsx'),
        vite.ssrLoadModule('/src/pages/transactions/CashReceiptPage.jsx'),
      ]);

      const html = renderToString(
        React.createElement(
          MemoryRouter,
          { initialEntries: ['/transaction/accounts-receivable/cash-receipt'] },
          React.createElement(
            NotificationProvider,
            null,
            React.createElement(
              AuthProvider,
              null,
              React.createElement(
                CompanyProvider,
                null,
                React.createElement(
                  BranchProvider,
                  null,
                  React.createElement(CashReceiptPage)
                )
              )
            )
          )
        )
      );

      assert.ok(html.includes('Exit to AR'));
      assert.ok(html.includes('Save &amp; Post (F6)'));
      assert.ok(html.includes('<span>Exit</span></button>'));
    } finally {
      globalThis.localStorage = prevStorage;
      await vite.close();
    }
  });
});
