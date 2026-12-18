import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  notify,
  addNotification,
  dismissNotification,
  pauseNotification,
  resumeNotification,
  clearNotifications,
  classifyNotificationType,
  getNotificationsSnapshot,
  subscribeNotifications,
} from '../src/utils/notificationStore.js';

describe('Global Notification Store', () => {
  beforeEach(() => {
    clearNotifications();
  });

  test('emits success, error, warning, and info notifications cleanly', () => {
    const sId = notify.success('Voucher "PAY-0001" created successfully.', { duration: 0 });
    const eId = notify.error('Date is required.', { title: 'Voucher Validation', duration: 0 });
    const wId = notify.warning('Credit limit threshold reached.', { duration: 0 });
    const iId = notify.info('Draft restored from autosave.', { duration: 0 });

    const snap = getNotificationsSnapshot();
    assert.equal(snap.length, 4);
    assert.deepEqual(
      snap.map((item) => item.id),
      [sId, eId, wId, iId]
    );
    assert.equal(snap[0].type, 'success');
    assert.equal(snap[1].type, 'error');
    assert.equal(snap[1].title, 'Voucher Validation');
    assert.equal(snap[2].type, 'warning');
    assert.equal(snap[3].type, 'info');
  });

  test('classifies duplicate record conflicts and 409 responses as warnings automatically', () => {
    assert.equal(classifyNotificationType('Ledger name already exists.', null, null), 'warning');
    assert.equal(classifyNotificationType('Duplicate voucher number.', null, null), 'warning');
    assert.equal(classifyNotificationType('Conflict detected.', null, 409), 'warning');
    assert.equal(classifyNotificationType('Internal server error.', null, 500), 'error');

    notify.error('Vendor with GSTIN already exists.', { statusCode: 409, duration: 0 });
    const snap = getNotificationsSnapshot();
    assert.equal(snap.length, 1);
    assert.equal(snap[0].type, 'warning');
    assert.equal(snap[0].message, 'Vendor with GSTIN already exists.');
  });

  test('deduplicates identical active notifications within the 1200ms window', () => {
    const id1 = notify.error('Voucher is not balanced. Total Debit must equal Total Credit.', { duration: 0 });
    const id2 = notify.error('Voucher is not balanced. Total Debit must equal Total Credit.', { duration: 0 });

    assert.equal(id1, id2);
    assert.equal(getNotificationsSnapshot().length, 1);
  });

  test('stacks multiple distinct notifications without overlap and caps visible stack at 5', () => {
    const ids = [];
    for (let i = 1; i <= 7; i += 1) {
      ids.push(addNotification({ type: 'error', message: `Validation error #${i}`, duration: 0 }));
    }

    const snap = getNotificationsSnapshot();
    assert.equal(snap.length, 5);
    assert.deepEqual(
      snap.map((n) => n.message),
      [
        'Validation error #3',
        'Validation error #4',
        'Validation error #5',
        'Validation error #6',
        'Validation error #7',
      ]
    );
    assert.equal(snap[0].id, ids[2]);
  });

  test('supports dismiss, clear, subscribe, pause, resume, and auto-dismiss', async () => {
    let changes = 0;
    const unsubscribe = subscribeNotifications(() => {
      changes += 1;
    });

    const id1 = notify.info('Temporary alert', { duration: 0 });
    const id2 = notify.success('Saved record', { duration: 260 });
    assert.equal(getNotificationsSnapshot().length, 2);

    pauseNotification(id2);
    const pausedItem = getNotificationsSnapshot().find((n) => n.id === id2);
    assert.equal(pausedItem.paused, true);

    dismissNotification(id1);
    assert.equal(getNotificationsSnapshot().length, 1);

    resumeNotification(id2);
    await new Promise((resolve) => setTimeout(resolve, 600));
    assert.equal(getNotificationsSnapshot().length, 0);
    assert.ok(changes >= 3);

    unsubscribe();
  });

  test('deduplicates active database connectivity errors by dedupeKey without stacking duplicates', () => {
    const id1 = notify.error('Database connection is temporarily unavailable.', {
      title: 'Database Connection Error',
      dedupeKey: 'db-connectivity-error',
      duration: 5000,
    });
    const id2 = notify.error(
      'Database connection refused by MongoDB Atlas TLS check. Ensure your current network IP is whitelisted in Atlas Network Access.',
      {
        title: 'Database Connection Error',
        dedupeKey: 'db-connectivity-error',
        duration: 5000,
      }
    );

    assert.equal(id1, id2);
    const snap = getNotificationsSnapshot();
    assert.equal(snap.length, 1);
    assert.ok(snap[0].message.includes('Atlas Network Access'));
  });
});
