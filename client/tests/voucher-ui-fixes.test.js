import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { numberToWords } from '../src/utils/numberToWords.js';
import { computeDropdownPosition } from '../src/utils/dropdownPosition.js';
import { applySmartAutoBalance, calculateVoucherTotals } from '../src/utils/voucherBalancing.js';

describe('Issue 1: Viewport-Aware Dropdown Positioning', () => {
  test('opens downward when sufficient viewport space is available below trigger', () => {
    const pos = computeDropdownPosition(
      { top: 220, bottom: 260, left: 300, width: 220 },
      { width: 1280, height: 800 },
      { minMenuWidth: 260 }
    );
    assert.equal(pos.openUpward, false);
    assert.equal(pos.top, 264);
    assert.equal(pos.bottom, null);
    assert.equal(pos.width, 260);
    assert.ok(pos.listMaxHeight >= 180);
  });

  test('opens downward with clamped maxHeight when space below is tight but larger than space above', () => {
    // Trigger near top of short viewport (only 60px above, 180px below): should NOT flip upward and clip!
    const pos = computeDropdownPosition(
      { top: 72, bottom: 112, left: 100, width: 200 },
      { width: 1280, height: 300 }
    );
    assert.equal(pos.openUpward, false);
    assert.equal(pos.top, 116);
    assert.ok(pos.listMaxHeight > 70 && pos.listMaxHeight <= 180);
  });

  test('flips upward cleanly only when constrained below AND space above exceeds space below', () => {
    const pos = computeDropdownPosition(
      { top: 650, bottom: 690, left: 250, width: 220 },
      { width: 1280, height: 760 }
    );
    assert.equal(pos.openUpward, true);
    assert.equal(pos.top, null);
    assert.equal(pos.bottom, 760 - 650 + 4);
    assert.ok(pos.listMaxHeight >= 180);
  });

  test('clamps horizontal width and left offset on small/mobile screens', () => {
    const pos = computeDropdownPosition(
      { top: 150, bottom: 190, left: 280, width: 180 },
      { width: 390, height: 844 },
      { minMenuWidth: 280 }
    );
    assert.equal(pos.width, 280);
    assert.ok(pos.left + pos.width <= 382, `Expected menu to fit inside 390px viewport, got left=${pos.left}, width=${pos.width}`);
  });
});

describe('Issue 2: Auto-Balancing & Amount-in-Words Conversion', () => {
  test('entering ₹10,000 in Debit auto-balances Credit and updates Amount in Words accurately', () => {
    const initialRows = [
      { id: '1', type: 'Dr', ledger: 'l1', debit: '', credit: '', isManual: false, isAutoBalanced: false },
      { id: '2', type: 'Cr', ledger: 'l2', debit: '', credit: '', isManual: false, isAutoBalanced: false },
    ];

    const afterDebit = applySmartAutoBalance(initialRows, 0, 'debit', '10000');
    assert.equal(afterDebit[0].debit, '10000');
    assert.equal(parseFloat(afterDebit[1].credit), 10000);
    assert.equal(afterDebit[1].isAutoBalanced, true);

    const totals1 = calculateVoucherTotals(afterDebit);
    assert.equal(totals1.totalDebit, 10000);
    assert.equal(totals1.totalCredit, 10000);
    assert.equal(totals1.isBalanced, true);
    assert.equal(numberToWords(totals1.totalDebit), 'Ten Thousand Rupees Only');

    // Update amount to ₹25,450.75
    const afterChange = applySmartAutoBalance(afterDebit, 0, 'debit', '25450.75');
    const totals2 = calculateVoucherTotals(afterChange);
    assert.equal(totals2.totalDebit, 25450.75);
    assert.equal(totals2.totalCredit, 25450.75);
    assert.equal(
      numberToWords(totals2.totalDebit),
      'Twenty Five Thousand Four Hundred Fifty Rupees and Seventy Five Paise Only'
    );
  });

  test('entering ₹10,000 in Credit first auto-balances Debit and generates words accurately', () => {
    const initialRows = [
      { id: '1', type: 'Dr', ledger: 'l1', debit: '', credit: '', isManual: false, isAutoBalanced: false },
      { id: '2', type: 'Cr', ledger: 'l2', debit: '', credit: '', isManual: false, isAutoBalanced: false },
    ];

    const afterCredit = applySmartAutoBalance(initialRows, 1, 'credit', '10000');
    assert.equal(parseFloat(afterCredit[0].debit), 10000);
    assert.equal(afterCredit[0].isAutoBalanced, true);
    assert.equal(afterCredit[1].credit, '10000');
    const totals = calculateVoucherTotals(afterCredit);
    assert.equal(numberToWords(totals.totalCredit), 'Ten Thousand Rupees Only');
  });

  test('handles zero, paise-only, floating-point rounding edge cases, and crores', () => {
    assert.equal(numberToWords(0), 'Zero Rupees Only');
    assert.equal(numberToWords(0.05), 'Zero Rupees and Five Paise Only');
    assert.equal(numberToWords(99.996), 'One Hundred Rupees Only');
    assert.equal(numberToWords(10502500), 'One Crore Five Lakh Two Thousand Five Hundred Rupees Only');
  });
});
