import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateGrnRow,
  dayInput,
  formatDay,
  godownsOfBranch,
  grnStatusLabel,
  isEditableGrn,
  noGodownMessage,
  sumGrnRows,
} from '../src/utils/goodsReceipt.js';

test('amounts are calculated on the accepted quantity', () => {
  assert.deepEqual(calculateGrnRow({ receivedQuantity: '100', rejectedQuantity: '4', rate: '50.5', gstRate: 5 }), {
    accepted: 96, taxable: 4848, gst: 242.4, total: 5090.4,
  });
  assert.equal(calculateGrnRow({ receivedQuantity: '0.3', rejectedQuantity: '0.1', rate: 1, gstRate: 0 }).accepted, 0.2);
});

test('empty and wrong input never gives NaN or a negative amount', () => {
  assert.deepEqual(calculateGrnRow({ receivedQuantity: '', rejectedQuantity: undefined, rate: 'abc', gstRate: null }), {
    accepted: 0, taxable: 0, gst: 0, total: 0,
  });
  const row = calculateGrnRow({ receivedQuantity: 5, rejectedQuantity: 8, rate: 10, gstRate: 5 });
  assert.equal(row.accepted, -3, 'shown to the user as a mistake');
  assert.equal(row.total, 0);
});

test('totals add up all rows', () => {
  assert.deepEqual(
    sumGrnRows([
      { receivedQuantity: 100, rejectedQuantity: 4, rate: 50.5, gstRate: 5 },
      { receivedQuantity: 10, rate: 200, gstRate: 12 },
    ]),
    { accepted: 106, taxable: 6848, gst: 482.4, total: 7330.4 }
  );
});

test('a branch may use its own godowns and the shared ones', () => {
  const godowns = [{ _id: 'a', branch: { _id: 'b1' } }, { _id: 'b', branch: 'b2' }, { _id: 'c', branch: null }];
  assert.deepEqual(godownsOfBranch(godowns, 'b1').map((g) => g._id), ['a', 'c']);
  assert.deepEqual(godownsOfBranch(godowns, 'b2').map((g) => g._id), ['b', 'c']);
});

test('an empty godown list says why and what to do', () => {
  const other = [{ _id: 'b', branch: 'b2' }];
  assert.match(noGodownMessage({ godowns: [], branchName: 'North', canAdd: true }), /^No active godown found for North\. Add one in the Godown Master, then press Refresh/);
  assert.match(noGodownMessage({ godowns: other, branchName: 'North', canAdd: false }), /^No active godown found for North; .* other branches\. Ask the Company Admin/);
});

test('status names, editing rule and calendar dates', () => {
  assert.equal(grnStatusLabel('posted'), 'Approved');
  assert.equal(grnStatusLabel('pending_approval'), 'Pending Approval');
  assert.deepEqual(['draft', 'rejected', 'pending_approval', 'posted', 'cancelled'].filter(isEditableGrn), ['draft', 'rejected']);
  assert.equal(formatDay('2026-12-28T00:00:00.000Z'), '28 Dec 2026');
  assert.equal(formatDay(null), '—');
  assert.equal(dayInput('2026-12-28T00:00:00.000Z'), '2026-12-28');
});
