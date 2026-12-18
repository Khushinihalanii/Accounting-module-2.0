import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  extractLedgersFromResponse,
  extractGstConfigsFromResponse,
  filterEligibleGstLedgers,
  getGstLedgersForSlot,
  autoMapGstLedgers,
  syncSingleOptionGstMappings,
  resolveGstSlotMappingState,
} from '../src/utils/gstLedgerMapping.js';

const SAMPLE_LEDGERS = [
  {
    _id: 'l-cash',
    name: 'Cash',
    code: 'CASH',
    accountType: 'Cash',
    isActive: true,
    branch: null,
    group: { _id: 'g-cash', name: 'Cash-in-Hand', nature: 'Assets' },
  },
  {
    _id: 'l-poultry-feed',
    name: 'poultry feed',
    code: 'ACC-010',
    accountType: 'General Ledger',
    openingBalanceType: 'Dr',
    isActive: true,
    branch: null,
    group: { _id: 'g-pur', name: 'Purchase Accounts', nature: 'Expenses' },
    taxDetails: { taxType: 'GST', taxSubtype: 'Goods', taxRate: 5 },
  },
  {
    _id: 'l-sales-goods',
    name: 'Broiler Sales',
    code: 'SAL-001',
    accountType: 'General Ledger',
    openingBalanceType: 'Cr',
    isActive: true,
    branch: null,
    group: { _id: 'g-sal', name: 'Sales Accounts', nature: 'Income' },
    taxDetails: { taxType: 'GST', taxSubtype: 'Goods', taxRate: 5 },
  },
  {
    _id: 'l-vendor',
    name: 'ABC Feeds Supplier',
    code: 'VEN-001',
    accountType: 'Vendor',
    openingBalanceType: 'Cr',
    isActive: true,
    branch: null,
    group: { _id: 'g-sc', name: 'Sundry Creditors', nature: 'Liabilities' },
  },
  {
    _id: 'l-tds-pay',
    name: 'TDS Payable A/c',
    code: 'TDS-PAY-01',
    accountType: 'General Ledger',
    openingBalanceType: 'Cr',
    isActive: true,
    branch: null,
    group: { _id: 'g-dt', name: 'Duties & Taxes', nature: 'Liabilities' },
    taxDetails: { taxType: 'TDS', taxSubtype: '194C' },
  },
  {
    _id: 'l-in-cgst',
    name: 'Input CGST',
    code: 'IN-CGST',
    accountType: 'General Ledger',
    isActive: true,
    openingBalanceType: 'Dr',
    branch: null,
    group: { _id: 'g-dt', name: 'Duties & Taxes', nature: 'Liabilities' },
    taxDetails: { taxType: 'GST', taxSubtype: 'CGST' },
  },
  {
    _id: 'l-in-sgst',
    name: 'Input SGST',
    code: 'IN-SGST',
    accountType: 'General Ledger',
    isActive: true,
    openingBalanceType: 'Dr',
    branch: null,
    group: { _id: 'g-dt', name: 'Duties & Taxes', nature: 'Liabilities' },
    taxDetails: { taxType: 'GST', taxSubtype: 'SGST' },
  },
  {
    _id: 'l-in-igst',
    name: 'Input IGST',
    code: 'IN-IGST',
    accountType: 'General Ledger',
    isActive: true,
    openingBalanceType: 'Dr',
    branch: null,
    group: { _id: 'g-dt', name: 'Duties & Taxes', nature: 'Liabilities' },
    taxDetails: { taxType: 'GST', taxSubtype: 'IGST' },
  },
  {
    _id: 'l-out-cgst',
    name: 'Output CGST',
    code: 'OUT-CGST',
    accountType: 'General Ledger',
    isActive: true,
    openingBalanceType: 'Cr',
    branch: null,
    group: { _id: 'g-dt', name: 'Duties & Taxes', nature: 'Liabilities' },
    taxDetails: { taxType: 'GST', taxSubtype: 'CGST' },
  },
  {
    _id: 'l-out-sgst',
    name: 'Output SGST',
    code: 'OUT-SGST',
    accountType: 'General Ledger',
    isActive: true,
    openingBalanceType: 'Cr',
    branch: null,
    group: { _id: 'g-dt', name: 'Duties & Taxes', nature: 'Liabilities' },
    taxDetails: { taxType: 'GST', taxSubtype: 'SGST' },
  },
  {
    _id: 'l-out-igst',
    name: 'Output IGST',
    code: 'OUT-IGST',
    accountType: 'General Ledger',
    isActive: true,
    openingBalanceType: 'Cr',
    branch: null,
    group: { _id: 'g-dt', name: 'Duties & Taxes', nature: 'Liabilities' },
    taxDetails: { taxType: 'GST', taxSubtype: 'IGST' },
  },
  {
    _id: 'l-branch-b-gst',
    name: 'Branch B Output CGST',
    code: 'B2-OUT-CGST',
    accountType: 'General Ledger',
    isActive: true,
    openingBalanceType: 'Cr',
    branch: { _id: 'branch-b', name: 'Branch B' },
    group: { _id: 'g-dt', name: 'Duties & Taxes', nature: 'Liabilities' },
    taxDetails: { taxType: 'GST', taxSubtype: 'CGST' },
  },
  {
    _id: 'l-inactive-gst',
    name: 'Old Cess',
    code: 'OLD-CESS',
    accountType: 'General Ledger',
    isActive: false,
    branch: null,
    group: { _id: 'g-dt', name: 'Duties & Taxes', nature: 'Liabilities' },
    taxDetails: { taxType: 'GST', taxSubtype: 'Cess' },
  },
];

describe('GST Configuration Ledger Extraction, Filtering & Auto-Mapping', () => {
  test('extractLedgersFromResponse unwraps { ledgers, total, stats } and wrapped payloads cleanly', () => {
    const unwrapped = { ledgers: SAMPLE_LEDGERS, total: SAMPLE_LEDGERS.length, stats: {} };
    const wrapped = { success: true, data: { ledgers: SAMPLE_LEDGERS } };
    const rawArray = SAMPLE_LEDGERS;

    assert.equal(extractLedgersFromResponse(unwrapped).length, SAMPLE_LEDGERS.length);
    assert.equal(extractLedgersFromResponse(wrapped).length, SAMPLE_LEDGERS.length);
    assert.equal(extractLedgersFromResponse(rawArray).length, SAMPLE_LEDGERS.length);
    assert.deepEqual(extractLedgersFromResponse({}), []);
    assert.deepEqual(extractLedgersFromResponse(null), []);
  });

  test('extractGstConfigsFromResponse handles unwrapped objects, wrapped payloads, and arrays', () => {
    const sample = [{ _id: 'cfg-1', taxCode: 'GST-0001' }];
    assert.equal(extractGstConfigsFromResponse({ gstConfigurations: sample, total: 1 }).length, 1);
    assert.equal(extractGstConfigsFromResponse({ data: { gstConfigurations: sample } }).length, 1);
    assert.equal(extractGstConfigsFromResponse(sample).length, 1);
    assert.deepEqual(extractGstConfigsFromResponse(undefined), []);
  });

  test('filterEligibleGstLedgers excludes Purchase/Sales/Vendor/Cash/TDS ledgers like poultry feed (ACC-010)', () => {
    const eligibleBranchA = filterEligibleGstLedgers(SAMPLE_LEDGERS, { branchId: 'branch-a' });
    const idsA = eligibleBranchA.map((l) => l._id);

    assert.deepEqual(idsA, [
      'l-in-cgst',
      'l-in-sgst',
      'l-in-igst',
      'l-out-cgst',
      'l-out-sgst',
      'l-out-igst',
    ]);
    assert.ok(!idsA.includes('l-poultry-feed'), 'Purchase Accounts GST item ledger must be excluded');
    assert.ok(!idsA.includes('l-sales-goods'), 'Sales Accounts GST item ledger must be excluded');
    assert.ok(!idsA.includes('l-vendor'), 'Vendor ledger must be excluded');
    assert.ok(!idsA.includes('l-tds-pay'), 'TDS Payable ledger must be excluded');
    assert.ok(!idsA.includes('l-cash'), 'Cash ledger must be excluded');
    assert.ok(!idsA.includes('l-branch-b-gst'), 'Different branch ledger must be excluded');
    assert.ok(!idsA.includes('l-inactive-gst'), 'Inactive ledger must be excluded');

    // Editing a saved record preserves its mapped ledger even if deactivated
    const withPreserved = filterEligibleGstLedgers(SAMPLE_LEDGERS, {
      branchId: 'branch-a',
      preserveIds: ['l-inactive-gst'],
    });
    assert.ok(withPreserved.some((l) => l._id === 'l-inactive-gst'));
  });

  test('getGstLedgersForSlot isolates Input vs Output and CGST/SGST/IGST per dropdown', () => {
    const eligible = filterEligibleGstLedgers(SAMPLE_LEDGERS, { branchId: 'branch-a' });

    const inCgstOpts = getGstLedgersForSlot(eligible, 'inputCgstLedgerId').map((l) => l._id);
    const inSgstOpts = getGstLedgersForSlot(eligible, 'inputSgstLedgerId').map((l) => l._id);
    const inIgstOpts = getGstLedgersForSlot(eligible, 'inputIgstLedgerId').map((l) => l._id);
    const outCgstOpts = getGstLedgersForSlot(eligible, 'outputCgstLedgerId').map((l) => l._id);
    const outSgstOpts = getGstLedgersForSlot(eligible, 'outputSgstLedgerId').map((l) => l._id);
    const outIgstOpts = getGstLedgersForSlot(eligible, 'outputIgstLedgerId').map((l) => l._id);

    assert.deepEqual(inCgstOpts, ['l-in-cgst']);
    assert.deepEqual(inSgstOpts, ['l-in-sgst']);
    assert.deepEqual(inIgstOpts, ['l-in-igst']);
    assert.deepEqual(outCgstOpts, ['l-out-cgst']);
    assert.deepEqual(outSgstOpts, ['l-out-sgst']);
    assert.deepEqual(outIgstOpts, ['l-out-igst']);
  });

  test('autoMapGstLedgers maps all 6 Input/Output CGST/SGST/IGST ledgers accurately', () => {
    const eligible = filterEligibleGstLedgers(SAMPLE_LEDGERS, { branchId: 'branch-a' });
    const mapped = autoMapGstLedgers(eligible, {});

    assert.equal(mapped.inputCgstLedgerId, 'l-in-cgst');
    assert.equal(mapped.inputSgstLedgerId, 'l-in-sgst');
    assert.equal(mapped.inputIgstLedgerId, 'l-in-igst');
    assert.equal(mapped.outputCgstLedgerId, 'l-out-cgst');
    assert.equal(mapped.outputSgstLedgerId, 'l-out-sgst');
    assert.equal(mapped.outputIgstLedgerId, 'l-out-igst');

    // Existing manual overrides must not be overwritten unless overwrite: true
    const preserved = autoMapGstLedgers(eligible, { outputCgstLedgerId: 'custom-id' });
    assert.equal(preserved.outputCgstLedgerId, 'custom-id');
  });

  test('resolveGstSlotMappingState & syncSingleOptionGstMappings cover single, multiple, and empty UI modes', () => {
    const eligible = filterEligibleGstLedgers(SAMPLE_LEDGERS, { branchId: 'branch-a' });

    // 1. Single eligible ledger -> auto-populates ID and enters 'single' summary mode
    const synced = syncSingleOptionGstMappings(eligible, {});
    assert.equal(synced.outputCgstLedgerId, 'l-out-cgst');
    assert.equal(synced.inputCgstLedgerId, 'l-in-cgst');

    const singleState = resolveGstSlotMappingState(eligible, 'outputCgstLedgerId', synced.outputCgstLedgerId);
    assert.equal(singleState.mode, 'single');
    assert.equal(singleState.selectedId, 'l-out-cgst');
    assert.equal(singleState.selectedLedger?.name, 'Output CGST');
    assert.equal(singleState.selectedLedger?.code, 'OUT-CGST');

    // 2. Multiple eligible ledgers -> enters 'multiple' dropdown mode and keeps manual selection
    const multiPool = [
      ...eligible,
      {
        _id: 'l-out-cgst-2',
        name: 'Output CGST 9%',
        code: 'OUT-CGST-9',
        accountType: 'General Ledger',
        isActive: true,
        openingBalanceType: 'Cr',
        branch: null,
        group: { _id: 'g-dt', name: 'Duties & Taxes', nature: 'Liabilities' },
        taxDetails: { taxType: 'GST', taxSubtype: 'CGST' },
      },
    ];
    const multiState = resolveGstSlotMappingState(multiPool, 'outputCgstLedgerId', 'l-out-cgst-2');
    assert.equal(multiState.mode, 'multiple');
    assert.equal(multiState.options.length, 2);
    assert.equal(multiState.selectedId, 'l-out-cgst-2');
    assert.equal(multiState.selectedLedger?.code, 'OUT-CGST-9');

    // 3. No eligible ledger -> enters 'empty' mode for clear empty-state message
    const emptyState = resolveGstSlotMappingState([], 'inputIgstLedgerId', '');
    assert.equal(emptyState.mode, 'empty');
    assert.equal(emptyState.options.length, 0);
    assert.equal(emptyState.selectedLedger, null);
  });
});
