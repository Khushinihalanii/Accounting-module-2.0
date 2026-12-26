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

describe('Budget vs Actual PeriodQuickFilter Wiring & Runtime Render', () => {
  test('PeriodQuickFilter exports default component, computePeriodDates, and FINANCIAL_YEARS', () => {
    const pqfPath = path.resolve(clientRoot, 'src/components/common/PeriodQuickFilter.jsx');
    const source = fs.readFileSync(pqfPath, 'utf8');

    assert.match(source, /export\s+default\s+function\s+PeriodQuickFilter\s*\(/);
    assert.match(source, /export\s+function\s+computePeriodDates\s*\(/);
    assert.match(source, /export\s+const\s+FINANCIAL_YEARS\s*=/);
  });

  test('BudgetVsActualPage imports PeriodQuickFilter and defines all required state and callbacks', () => {
    const filePath = path.resolve(clientRoot, 'src/pages/reports/BudgetVsActualPage.jsx');
    const source = fs.readFileSync(filePath, 'utf8');

    assert.match(
      source,
      /import\s+PeriodQuickFilter\s*,\s*\{[^}]*computePeriodDates[^}]*FINANCIAL_YEARS[^}]*\}\s+from\s+['"]\.\.\/\.\.\/components\/common\/PeriodQuickFilter\.jsx['"]/
    );
    assert.match(source, /const\s+\[\s*selectedFYFilter\s*,\s*setSelectedFYFilter\s*\]\s*=\s*useState/);
    assert.match(source, /const\s+handleApplyPreset\s*=\s*useCallback\(/);
    assert.match(source, /const\s+handleFYChange\s*=\s*useCallback\(/);
    assert.match(
      source,
      /<PeriodQuickFilter[\s\S]*selectedFY=\{selectedFYFilter\}[\s\S]*onApplyPreset=\{handleApplyPreset\}[\s\S]*onFYChange=\{handleFYChange\}/
    );
    assert.ok(!/<div[\s\S]{0,120}className="[^"]*"[\s\S]{0,40}className="/.test(source));
    assert.ok(!/setSearchParams\(\{\}\)/.test(source));
  });

  test('renders both Budgets Master tab and /accounting/budgets?tab=vs-actual without runtime errors', async () => {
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
      const [{ AuthContext }, { CompanyProvider }, { default: BudgetsPage }, { default: BudgetVsActualPage }, pqfMod] =
        await Promise.all([
          vite.ssrLoadModule('/src/context/AuthContext.jsx'),
          vite.ssrLoadModule('/src/context/CompanyContext.jsx'),
          vite.ssrLoadModule('/src/pages/accounting/BudgetsPage.jsx'),
          vite.ssrLoadModule('/src/pages/reports/BudgetVsActualPage.jsx'),
          vite.ssrLoadModule('/src/components/common/PeriodQuickFilter.jsx'),
        ]);

      // Verify computePeriodDates execution
      const fyRange = pqfMod.computePeriodDates('current_fy', { financialYearFrom: '2026-04-01' });
      assert.deepEqual(fyRange, { from: '2026-04-01', to: '2027-03-31' });

      // The report is shown only to users who may read budgets or reports
      const signedInUser = {
        user: { permissions: ['budgets.read'] },
        isAuthenticated: true,
        loading: false,
        hasPermission: (permission) => permission === 'budgets.read',
      };
      const wrapTree = (initialEntry, element) =>
        React.createElement(
          MemoryRouter,
          { initialEntries: [initialEntry] },
          React.createElement(
            AuthContext.Provider,
            { value: signedInUser },
            React.createElement(CompanyProvider, null, element)
          )
        );

      // 1. Default tab (/accounting/budgets)
      const masterHtml = renderToString(wrapTree('/accounting/budgets', React.createElement(BudgetsPage)));
      assert.ok(masterHtml.includes('Budget Definitions &amp; Allocations'));
      assert.ok(masterHtml.includes('Budget vs Actual Analysis'));

      // 2. Direct URL to second tab (/accounting/budgets?tab=vs-actual)
      const vsActualTabHtml = renderToString(
        wrapTree('/accounting/budgets?tab=vs-actual', React.createElement(BudgetsPage))
      );
      assert.ok(vsActualTabHtml.includes('Budget vs Actual Report'));
      assert.ok(vsActualTabHtml.includes('Period Quick Filters:'));
      assert.ok(vsActualTabHtml.includes('Today'));
      assert.ok(vsActualTabHtml.includes('Current FY'));
      assert.ok(vsActualTabHtml.includes('Select Financial Year'));

      // 3. Standalone report route (/reports/budget-vs-actual)
      const standaloneHtml = renderToString(
        wrapTree('/reports/budget-vs-actual', React.createElement(BudgetVsActualPage))
      );
      assert.ok(standaloneHtml.includes('Budget vs Actual Report'));
      assert.ok(standaloneHtml.includes('Period Quick Filters:'));
    } finally {
      await vite.close();
      if (prevStorage === undefined) delete globalThis.localStorage;
      else globalThis.localStorage = prevStorage;
    }
  });
});
