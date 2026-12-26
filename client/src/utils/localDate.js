const INDIA_OFFSET_MS = 330 * 60 * 1000;

/** Today's date in India as YYYY-MM-DD. `toISOString()` alone gives yesterday until 05:30 IST. */
export function todayInput(now = new Date()) {
  return new Date(now.getTime() + INDIA_OFFSET_MS).toISOString().slice(0, 10);
}
