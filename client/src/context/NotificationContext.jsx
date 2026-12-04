import React, { createContext, useContext, useEffect, useRef } from 'react';
import NotificationViewport from '../components/common/NotificationViewport.jsx';
import { notify } from '../utils/notificationStore.js';

const NotificationContext = createContext({
  notify,
  dismiss: notify.dismiss,
  clear: notify.clear,
});

export function NotificationProvider({ children }) {
  return (
    <NotificationContext.Provider
      value={{
        notify,
        dismiss: notify.dismiss,
        clear: notify.clear,
      }}
    >
      {children}
      <NotificationViewport />
    </NotificationContext.Provider>
  );
}

export function useNotification() {
  return useContext(NotificationContext);
}

/**
 * Emits a global viewport notification whenever a stateful message (e.g. validation error,
 * warning banner, or success message) transitions to a non-empty value inside modals or long pages.
 */
export function useSyncNotification(message, type = 'error', title = '') {
  const prevRef = useRef('');

  useEffect(() => {
    const normalized =
      typeof message === 'string'
        ? message.trim()
        : message && typeof message === 'object'
        ? String(message.message || '').trim()
        : '';

    if (!normalized) {
      prevRef.current = '';
      return;
    }

    if (normalized !== prevRef.current) {
      prevRef.current = normalized;
      if (type === 'success') {
        notify.success(normalized, title ? { title } : {});
      } else if (type === 'warning') {
        notify.warning(normalized, title ? { title } : {});
      } else if (type === 'info') {
        notify.info(normalized, title ? { title } : {});
      } else {
        notify.error(normalized, title ? { title } : {});
      }
    }
  }, [message, type, title]);
}
