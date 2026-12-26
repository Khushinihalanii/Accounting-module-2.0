import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * Runs work that shares a key one after another inside this server process, so a
 * "check, then save" sequence (stock, credit limit, bill balance, numbering) cannot be
 * overtaken by a second request. Re-entrant: nested calls with a key that is already
 * held run straight away instead of waiting for themselves.
 *
 * The production API runs as a single process. If it is ever scaled to several
 * processes, these checks also need database-level protection.
 */
const tails = new Map();
const held = new AsyncLocalStorage();

export async function withKeyedLock(key, work) {
  const lockKey = String(key);
  const owned = held.getStore();
  if (owned?.has(lockKey)) return work();

  const previous = tails.get(lockKey) || Promise.resolve();
  let release;
  const current = new Promise((resolve) => {
    release = resolve;
  });
  const tail = previous.then(() => current);
  tails.set(lockKey, tail);

  await previous;
  try {
    return await held.run(new Set([...(owned || []), lockKey]), work);
  } finally {
    release();
    if (tails.get(lockKey) === tail) tails.delete(lockKey);
  }
}

/** One lock per company for everything that changes the books or stock. */
export function withCompanyBooksLock(companyId, work) {
  return withKeyedLock(`books:${companyId}`, work);
}

export default withKeyedLock;
