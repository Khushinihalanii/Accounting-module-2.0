import { useCallback, useEffect, useRef } from 'react';
import { newIdempotencyKey } from '../utils/voucherEntry.js';

/**
 * Shared saving rules of the voucher entry pages:
 * one save at a time (button, F6 and print window share the lock), F6 always runs the
 * handler of the latest render, and F6 does nothing while a window is open over the form.
 */
export function useVoucherSaveGuard({ onSave, onEscape, modalOpen }) {
  const lockRef = useRef(false);
  const idempotencyKeyRef = useRef(newIdempotencyKey());
  const latestRef = useRef({});

  useEffect(() => {
    latestRef.current = { onSave, onEscape, modalOpen };
  });

  useEffect(() => {
    const handleKeyDown = (e) => {
      const latest = latestRef.current;
      if (e.key === 'F6') {
        e.preventDefault();
        if (!e.repeat && !latest.modalOpen) latest.onSave();
      }
      if (e.key === 'Escape') latest.onEscape();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const runLocked = useCallback(async (work) => {
    if (lockRef.current) return;
    lockRef.current = true;
    try {
      await work();
    } finally {
      lockRef.current = false;
    }
  }, []);

  const renewIdempotencyKey = useCallback(() => {
    idempotencyKeyRef.current = newIdempotencyKey();
  }, []);

  return { runLocked, idempotencyKeyRef, renewIdempotencyKey };
}
