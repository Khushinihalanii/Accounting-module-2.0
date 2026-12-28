import { buildCsvText, safeCsvCell } from './urlSanitizer.js';

const PAGE_SIZE = 100;

const totalOf = (res, records) => {
  const total = res?.pagination?.total ?? res?.total;
  return Number.isFinite(Number(total)) && total !== null && total !== '' ? Number(total) : records.length;
};

/**
 * Reads every page of a master list, not only the page on screen.
 *
 * `fetchPage({ page, limit })` calls the module's own list API, so company, branch and permission rules stay on
 * the server; `pick(response)` returns the records of that response. If records move between pages while the list is
 * being read (somebody adds or deletes one), the list is read once more before giving up, so a file is never short.
 */
export async function fetchAllPages(fetchPage, pick, limit = PAGE_SIZE) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const byId = new Map();
    let total = 0;
    let page = 1;
    let received = 0;
    do {
      const res = await fetchPage({ page, limit });
      const records = pick(res) || [];
      total = totalOf(res, records);
      records.forEach((record) => byId.set(String(record._id), record));
      received = records.length;
      page += 1;
    } while (received > 0 && byId.size < total && page <= Math.ceil(total / limit));

    if (byId.size >= total) return [...byId.values()];
  }
  throw new Error('The records changed while the file was being prepared. Please export again.');
}

/** Codes such as "0407" or a 14-digit number: Excel would drop the zero or round them, so they are marked as text. */
const EXCEL_WOULD_CHANGE = /^(?:0\d+|\d{12,})$/;

function masterCsvCell(value) {
  if (typeof value === 'string' && EXCEL_WOULD_CHANGE.test(value.trim())) return `"=""${value.trim()}"""`;
  return safeCsvCell(value);
}

/** `columns` is a list of [heading, (record) => value]. */
export function buildMasterCsv(columns, records) {
  const headers = columns.map(([heading]) => heading);
  const rows = records.map((record) => columns.map(([, read]) => read(record)));
  return buildCsvText(headers, rows, [], masterCsvCell);
}

/** Calendar date as YYYY-MM-DD; empty when there is none. */
export function exportDate(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
}

export const yesNo = (value) => (value ? 'Yes' : 'No');

/** Same masking as the master screens: only the last digits of an account, Aadhaar or UAN number. */
export function maskTail(value, visible = 4) {
  const text = String(value || '').trim();
  if (!text) return '';
  return `••••${text.slice(-visible)}`;
}

export function maskPan(value) {
  const text = String(value || '').trim();
  if (!text) return '';
  return text.length === 10 ? `${text.slice(0, 2)}••••••${text.slice(8)}` : maskTail(text, 2);
}
