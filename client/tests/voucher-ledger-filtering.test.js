import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGroupMap,
  isCashOrBankLedgerDoc,
  isLedgerAllowedForVoucherSide,
  buildHierarchicalGroupOptions,
  getGroupBreadcrumb,
} from '../src/utils/voucherLedgerFiltering.js';

function makeSampleChartOfAccounts() {
  const groups = [
    { _id: 'g-cap', name: 'Capital Account', nature: 'Liabilities', parent: null, status: 'active' },
    { _id: 'g-loans', name: 'Loans (Liability)', nature: 'Liabilities', parent: null, status: 'active' },
    { _id: 'g-bankod', name: 'Bank OD A/c', nature: 'Liabilities', parent: 'g-loans', status: 'active' },
    { _id: 'g-curliab', name: 'Current Liabilities', nature: 'Liabilities', parent: null, status: 'active' },
    { _id: 'g-cred', name: 'Sundry Creditors', nature: 'Liabilities', parent: 'g-curliab', status: 'active' },
    { _id: 'g-duties', name: 'Duties & Taxes', nature: 'Liabilities', parent: 'g-curliab', status: 'active' },
    { _id: 'g-fixed', name: 'Fixed Assets', nature: 'Assets', parent: null, status: 'active' },
    { _id: 'g-curasset', name: 'Current Assets', nature: 'Assets', parent: null, status: 'active' },
    { _id: 'g-debt', name: 'Sundry Debtors', nature: 'Assets', parent: 'g-curasset', status: 'active' },
    { _id: 'g-expdebt', name: 'Export Debtors', nature: 'Assets', parent: 'g-debt', status: 'active' },
    { _id: 'g-cash', name: 'Cash-in-Hand', nature: 'Assets', parent: 'g-curasset', status: 'active' },
    { _id: 'g-bank', name: 'Bank Accounts', nature: 'Assets', parent: 'g-curasset', status: 'active' },
    { _id: 'g-sales', name: 'Sales Accounts', nature: 'Income', parent: null, status: 'active' },
    { _id: 'g-pur', name: 'Purchase Accounts', nature: 'Expenses', parent: null, status: 'active' },
    { _id: 'g-dirinc', name: 'Direct Incomes', nature: 'Income', parent: null, status: 'active' },
    { _id: 'g-indinc', name: 'Indirect Incomes', nature: 'Income', parent: null, status: 'active' },
    { _id: 'g-direxp', name: 'Direct Expenses', nature: 'Expenses', parent: null, status: 'active' },
    { _id: 'g-indexp', name: 'Indirect Expenses', nature: 'Expenses', parent: null, status: 'active' },
    { _id: 'g-inactive', name: 'Archived Expenses', nature: 'Expenses', parent: null, status: 'inactive' },
  ];

  const ledgers = [
    { _id: 'l-cash', name: 'Cash', code: 'CASH', group: 'g-cash', isSystem: true, accountType: 'Cash', isActive: true },
    { _id: 'l-hdfc', name: 'HDFC Bank Current A/c', code: 'BANK-01', group: 'g-bank', accountType: 'Bank', isActive: true },
    { _id: 'l-sbi-od', name: 'SBI OD Facility', code: 'OD-01', group: 'g-bankod', accountType: 'Bank', isActive: true },
    { _id: 'l-cust1', name: 'Acme Domestic Ltd', code: 'CUST-01', group: 'g-debt', accountType: 'Customer', isActive: true },
    { _id: 'l-cust2', name: 'Global Export Co', code: 'CUST-02', group: 'g-expdebt', accountType: 'Customer', isActive: true },
    { _id: 'l-vend1', name: 'Alpha Suppliers', code: 'VEND-01', group: 'g-cred', accountType: 'Vendor', isActive: true },
    { _id: 'l-gst-out', name: 'Output CGST', code: 'OUT-CGST', group: 'g-duties', accountType: 'General Ledger', isActive: true },
    { _id: 'l-rent', name: 'Office Rent Expense', code: 'EXP-01', group: 'g-indexp', accountType: 'General Ledger', isActive: true },
    { _id: 'l-elec', name: 'Electricity Charges', code: 'EXP-02', group: 'g-indexp', accountType: 'General Ledger', isActive: true },
    { _id: 'l-freight', name: 'Inward Freight', code: 'EXP-03', group: 'g-direxp', accountType: 'General Ledger', isActive: true },
    { _id: 'l-sales1', name: 'Domestic Product Sales', code: 'SAL-01', group: 'g-sales', accountType: 'General Ledger', isActive: true },
    { _id: 'l-pur1', name: 'Raw Material Purchases', code: 'PUR-01', group: 'g-pur', accountType: 'General Ledger', isActive: true },
    { _id: 'l-comm', name: 'Commission Received', code: 'INC-01', group: 'g-indinc', accountType: 'General Ledger', isActive: true },
    { _id: 'l-cap', name: 'Share Capital', code: 'CAP-01', group: 'g-cap', accountType: 'General Ledger', isActive: true },
    { _id: 'l-inact', name: 'Old Closed Expense', code: 'OLD-01', group: 'g-indexp', accountType: 'General Ledger', isActive: false },
  ];

  return { groups, ledgers };
}

describe('Hierarchical Group -> Ledger Selection & Voucher Filtering', () => {
  test('1. Builds hierarchical group tree with subgroups, multi-level indentation, breadcrumbs, and active filtering', () => {
    const { groups, ledgers } = makeSampleChartOfAccounts();
    const groupMap = buildGroupMap(groups);

    assert.equal(getGroupBreadcrumb('g-expdebt', groupMap), 'Current Assets › Sundry Debtors › Export Debtors');

    const allOptions = buildHierarchicalGroupOptions(groups, ledgers);
    const ids = allOptions.map((o) => o.value);

    assert.ok(!ids.includes('g-inactive'), 'Inactive group must not be listed');

    const curAssetIdx = ids.indexOf('g-curasset');
    const debtIdx = ids.indexOf('g-debt');
    const expDebtIdx = ids.indexOf('g-expdebt');
    assert.ok(curAssetIdx >= 0 && debtIdx > curAssetIdx && expDebtIdx > debtIdx, 'Subgroups appear under parent in DFS tree order');

    const curAssetOpt = allOptions[curAssetIdx];
    const debtOpt = allOptions[debtIdx];
    const expDebtOpt = allOptions[expDebtIdx];
    const fixedOpt = allOptions.find((o) => o.value === 'g-fixed');
    const indExpOpt = allOptions.find((o) => o.value === 'g-indexp');

    assert.equal(curAssetOpt.depth, 0);
    assert.equal(debtOpt.depth, 1);
    assert.equal(expDebtOpt.depth, 2);
    assert.equal(curAssetOpt.eligibleCount, 4, 'Current Assets subtree includes Cash + HDFC + Domestic + Export Debtors');
    assert.equal(debtOpt.eligibleCount, 2, 'Sundry Debtors subtree includes Domestic + Export Debtors');
    assert.equal(fixedOpt.eligibleCount, 0, 'Empty Fixed Assets group tracks 0 eligible ledgers');
    assert.equal(indExpOpt.eligibleCount, 2, 'Inactive ledgers excluded from group count');
  });

  test('2. Payment Voucher: Dr excludes Cash/Bank groups; Cr restricts strictly to Cash/Bank groups', () => {
    const { groups, ledgers } = makeSampleChartOfAccounts();
    const groupMap = buildGroupMap(groups);

    const drGroups = buildHierarchicalGroupOptions(groups, ledgers, { rowType: 'Dr', category: 'Payment' });
    const drGroupIds = drGroups.map((g) => g.value);
    assert.ok(!drGroupIds.includes('g-cash'), 'Payment Dr must hide Cash-in-Hand');
    assert.ok(!drGroupIds.includes('g-bank'), 'Payment Dr must hide Bank Accounts');
    assert.ok(!drGroupIds.includes('g-bankod'), 'Payment Dr must hide Bank OD A/c');
    assert.ok(drGroupIds.includes('g-indexp'), 'Payment Dr includes Indirect Expenses');
    assert.ok(drGroupIds.includes('g-cred'), 'Payment Dr includes Sundry Creditors');

    const crGroups = buildHierarchicalGroupOptions(groups, ledgers, { rowType: 'Cr', category: 'Payment' });
    const crGroupIds = crGroups.map((g) => g.value);
    assert.deepEqual(
      crGroupIds.sort(),
      ['g-bank', 'g-bankod', 'g-cash', 'g-curasset', 'g-loans'].sort(),
      'Payment Cr shows only Cash/Bank groups and parent containers with Cash/Bank ledgers'
    );

    assert.equal(isLedgerAllowedForVoucherSide(ledgers.find((l) => l._id === 'l-cash'), 'Dr', 'Payment', groupMap), false);
    assert.equal(isLedgerAllowedForVoucherSide(ledgers.find((l) => l._id === 'l-rent'), 'Dr', 'Payment', groupMap), true);
    assert.equal(isLedgerAllowedForVoucherSide(ledgers.find((l) => l._id === 'l-hdfc'), 'Cr', 'Payment', groupMap), true);
    assert.equal(isLedgerAllowedForVoucherSide(ledgers.find((l) => l._id === 'l-rent'), 'Cr', 'Payment', groupMap), false);
  });

  test('3. Receipt Voucher: Dr restricts to Cash/Bank; Cr excludes Cash/Bank and surfaces Income/Debtor groups', () => {
    const { groups, ledgers } = makeSampleChartOfAccounts();
    const groupMap = buildGroupMap(groups);

    const drGroups = buildHierarchicalGroupOptions(groups, ledgers, { rowType: 'Dr', category: 'Receipt' });
    assert.ok(drGroups.some((g) => g.value === 'g-cash'));
    assert.ok(drGroups.some((g) => g.value === 'g-bank'));
    assert.ok(!drGroups.some((g) => g.value === 'g-indinc'));

    const crGroups = buildHierarchicalGroupOptions(groups, ledgers, { rowType: 'Cr', category: 'Receipt' });
    assert.ok(!crGroups.some((g) => g.value === 'g-cash'));
    assert.ok(!crGroups.some((g) => g.value === 'g-bank'));
    assert.ok(crGroups.some((g) => g.value === 'g-indinc'));
    assert.ok(crGroups.some((g) => g.value === 'g-debt'));

    assert.equal(isLedgerAllowedForVoucherSide(ledgers.find((l) => l._id === 'l-comm'), 'Cr', 'Receipt', groupMap), true);
    assert.equal(isLedgerAllowedForVoucherSide(ledgers.find((l) => l._id === 'l-cash'), 'Cr', 'Receipt', groupMap), false);
  });

  test('4. Contra Voucher: restricts both Dr/Cr to Cash/Bank and prevents opposite-side duplicate selection', () => {
    const { groups, ledgers } = makeSampleChartOfAccounts();
    const groupMap = buildGroupMap(groups);

    const cash = ledgers.find((l) => l._id === 'l-cash');
    const hdfc = ledgers.find((l) => l._id === 'l-hdfc');
    const oppositeCash = new Set(['l-cash']);

    assert.equal(
      isLedgerAllowedForVoucherSide(cash, 'Cr', 'Contra', groupMap, { oppositeSideLedgerIds: oppositeCash }),
      false,
      'Same Cash account cannot be selected on opposite side in Contra'
    );
    assert.equal(
      isLedgerAllowedForVoucherSide(hdfc, 'Cr', 'Contra', groupMap, { oppositeSideLedgerIds: oppositeCash }),
      true,
      'Different Bank account is allowed on opposite side in Contra'
    );
    assert.equal(
      isLedgerAllowedForVoucherSide(cash, 'Dr', 'Contra', groupMap, { currentSelectedLedgerId: 'l-cash', oppositeSideLedgerIds: new Set() }),
      true
    );
    assert.equal(isCashOrBankLedgerDoc(ledgers.find((l) => l._id === 'l-sbi-od'), groupMap), true);
  });

  test('5. Sales, Purchase & Journal Vouchers apply distinct side-specific group filtering + Show All override', () => {
    const { groups, ledgers } = makeSampleChartOfAccounts();
    const groupMap = buildGroupMap(groups);

    // Sales Dr vs Sales Cr
    const salesDrGroups = buildHierarchicalGroupOptions(groups, ledgers, { rowType: 'Dr', category: 'Sales' }).map((g) => g.value);
    const salesCrGroups = buildHierarchicalGroupOptions(groups, ledgers, { rowType: 'Cr', category: 'Sales' }).map((g) => g.value);
    assert.ok(salesDrGroups.includes('g-debt') && salesDrGroups.includes('g-expdebt'), 'Sales Dr shows Debtors & Export Debtors');
    assert.ok(!salesDrGroups.includes('g-pur') && !salesDrGroups.includes('g-sales'), 'Sales Dr excludes Purchase & Sales accounts');
    assert.ok(salesCrGroups.includes('g-sales') && salesCrGroups.includes('g-duties'), 'Sales Cr shows Sales & Duties/Taxes');
    assert.ok(!salesCrGroups.includes('g-cash') && !salesCrGroups.includes('g-pur'), 'Sales Cr excludes Cash & Purchase accounts');

    // Purchase Dr vs Purchase Cr
    const purDrGroups = buildHierarchicalGroupOptions(groups, ledgers, { rowType: 'Dr', category: 'Purchase' }).map((g) => g.value);
    const purCrGroups = buildHierarchicalGroupOptions(groups, ledgers, { rowType: 'Cr', category: 'Purchase' }).map((g) => g.value);
    assert.ok(purDrGroups.includes('g-pur') && purDrGroups.includes('g-direxp') && purDrGroups.includes('g-duties'));
    assert.ok(!purDrGroups.includes('g-sales') && !purDrGroups.includes('g-cash'));
    assert.ok(purCrGroups.includes('g-cred') && purCrGroups.includes('g-bank'));
    assert.ok(!purCrGroups.includes('g-sales') && !purCrGroups.includes('g-pur'));

    // Journal excludes Cash/Bank by default, allows when showAllGroups=true
    const cash = ledgers.find((l) => l._id === 'l-cash');
    assert.equal(isLedgerAllowedForVoucherSide(cash, 'Dr', 'Journal', groupMap, { showAllGroups: false }), false);
    assert.equal(isLedgerAllowedForVoucherSide(cash, 'Dr', 'Journal', groupMap, { showAllGroups: true }), true);
  });

  test('6. Scales smoothly for large ledger lists (2,000+ ledgers)', () => {
    const { groups, ledgers } = makeSampleChartOfAccounts();
    const bigLedgers = [...ledgers];
    for (let i = 0; i < 2000; i++) {
      bigLedgers.push({
        _id: `l-bulk-${i}`,
        name: `Bulk Debtor Account ${i}`,
        code: `BD-${i}`,
        group: i % 2 === 0 ? 'g-debt' : 'g-indexp',
        accountType: i % 2 === 0 ? 'Customer' : 'General Ledger',
        isActive: true,
      });
    }

    const start = performance.now();
    const opts = buildHierarchicalGroupOptions(groups, bigLedgers, { rowType: 'Dr', category: 'Payment' });
    const elapsedMs = performance.now() - start;

    const debtOpt = opts.find((o) => o.value === 'g-debt');
    const indExpOpt = opts.find((o) => o.value === 'g-indexp');
    assert.equal(debtOpt.eligibleCount, 1002); // 1 Domestic + 1 Export + 1000 bulk
    assert.equal(indExpOpt.eligibleCount, 1002); // 2 + 1000 bulk
    assert.ok(elapsedMs < 250, `Expected <250ms for 2000+ ledgers, got ${elapsedMs.toFixed(2)}ms`);
  });
});
