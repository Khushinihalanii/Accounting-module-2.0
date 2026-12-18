/**
 * Global Notification Store (framework-agnostic, subscribable via useSyncExternalStore).
 * Ensures consistent, stacked, deduplicated, auto-dismissing notifications across
 * pages, scrollable containers, and modals without overlapping.
 */

const DEFAULT_DURATIONS = {
  success: 4000,
  info: 4500,
  warning: 6500,
  error: 7500,
};

const MAX_VISIBLE_NOTIFICATIONS = 5;

let nextId = 1;
let notifications = [];
const listeners = new Set();
const timers = new Map();

function emitChange() {
  for (const listener of listeners) {
    listener();
  }
}

function clearTimer(id) {
  const existing = timers.get(id);
  if (existing) {
    clearTimeout(existing);
    timers.delete(id);
  }
}

function scheduleDismiss(item) {
  clearTimer(item.id);
  if (!item.duration || item.duration <= 0) return;
  const remaining = Math.max(250, item.remainingMs ?? item.duration);
  item.startedAt = Date.now();
  const handle = setTimeout(() => {
    dismissNotification(item.id);
  }, remaining);
  timers.set(item.id, handle);
}

export function classifyNotificationType(message, explicitType = null, statusCode = null) {
  if (explicitType) return explicitType;
  if (statusCode === 409) return 'warning';
  const text = String(message || '');
  if (/already exists|duplicate|already recorded/i.test(text)) {
    return 'warning';
  }
  return 'error';
}

export function addNotification({
  type = 'info',
  title = '',
  message = '',
  duration,
  statusCode = null,
  dedupeKey = '',
} = {}) {
  const text = typeof message === 'string' ? message.trim() : String(message?.message || message || '').trim();
  if (!text) return null;

  const resolvedType = ['success', 'error', 'warning', 'info'].includes(type)
    ? type
    : classifyNotificationType(text, null, statusCode);

  const now = Date.now();
  const normalizedKey = typeof dedupeKey === 'string' ? dedupeKey.trim() : '';

  // Deduplicate any currently active visible notification with the same dedupeKey or identical type+message
  const duplicate = notifications.find((n) => {
    if (normalizedKey && n.dedupeKey && n.dedupeKey === normalizedKey) {
      return n.type === resolvedType;
    }
    return n.type === resolvedType && n.message.toLowerCase() === text.toLowerCase();
  });
  if (duplicate) {
    duplicate.message = text;
    if (title) duplicate.title = title;
    duplicate.createdAt = now;
    duplicate.remainingMs =
      duration !== undefined ? duration : (DEFAULT_DURATIONS[resolvedType] ?? 5000);
    if (!duplicate.paused) {
      scheduleDismiss(duplicate);
    }
    emitChange();
    return duplicate.id;
  }

  const resolvedDuration =
    duration !== undefined ? duration : (DEFAULT_DURATIONS[resolvedType] ?? 5000);

  const item = {
    id: `notif-${nextId++}`,
    type: resolvedType,
    title: title || '',
    message: text,
    dedupeKey: normalizedKey,
    duration: resolvedDuration,
    remainingMs: resolvedDuration,
    createdAt: now,
    startedAt: now,
    paused: false,
  };

  let nextList = [...notifications, item];
  if (nextList.length > MAX_VISIBLE_NOTIFICATIONS) {
    const evicted = nextList.shift();
    if (evicted) clearTimer(evicted.id);
  }
  notifications = nextList;
  scheduleDismiss(item);
  emitChange();
  return item.id;
}

export function dismissNotification(id) {
  clearTimer(id);
  const prevLen = notifications.length;
  notifications = notifications.filter((n) => n.id !== id);
  if (notifications.length !== prevLen) {
    emitChange();
  }
}

export function pauseNotification(id) {
  const target = notifications.find((n) => n.id === id);
  if (!target || target.paused || !target.duration) return;
  clearTimer(id);
  const elapsed = Date.now() - (target.startedAt || Date.now());
  target.remainingMs = Math.max(500, (target.remainingMs ?? target.duration) - elapsed);
  target.paused = true;
}

export function resumeNotification(id) {
  const target = notifications.find((n) => n.id === id);
  if (!target || !target.paused) return;
  target.paused = false;
  scheduleDismiss(target);
}

export function clearNotifications() {
  for (const n of notifications) {
    clearTimer(n.id);
  }
  if (notifications.length > 0) {
    notifications = [];
    emitChange();
  }
}

export function getNotificationsSnapshot() {
  return notifications;
}

export function subscribeNotifications(listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const notify = {
  success: (message, opts = {}) => addNotification({ ...opts, type: 'success', message }),
  error: (message, opts = {}) =>
    addNotification({
      ...opts,
      type: classifyNotificationType(message, opts.forceError ? 'error' : null, opts.statusCode),
      message,
    }),
  warning: (message, opts = {}) => addNotification({ ...opts, type: 'warning', message }),
  info: (message, opts = {}) => addNotification({ ...opts, type: 'info', message }),
  dismiss: dismissNotification,
  clear: clearNotifications,
};
