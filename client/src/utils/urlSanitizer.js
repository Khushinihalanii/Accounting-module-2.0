/**
 * Client-side URI & CSV sanitization utilities to prevent DOM/Stored XSS and Spreadsheet Formula Injection.
 */

const SAFE_EXTERNAL_URL_RE = /^https?:\/\//i;
const SAFE_ATTACHMENT_DATA_URL_RE =
  /^data:(?:application\/pdf|image\/(?:png|jpeg|jpg|webp)|text\/csv|application\/vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet|application\/vnd\.ms-excel);base64,[A-Za-z0-9+/=]+$/i;

export function safeExternalHref(rawUrl) {
  if (typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  const candidate = SAFE_EXTERNAL_URL_RE.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
  } catch {
    return '';
  }
  return '';
}

export function safeAttachmentHref(rawDataUrl) {
  if (typeof rawDataUrl !== 'string') return '';
  const trimmed = rawDataUrl.trim();
  if (!trimmed) return '';
  return SAFE_ATTACHMENT_DATA_URL_RE.test(trimmed) ? trimmed : '';
}

const SAFE_IMAGE_DATA_URL_RE = /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;
const SAFE_RELATIVE_IMAGE_PATH_RE = /^(?:\/api\/fpos\/logos\/|\/uploads\/fpos\/)[A-Za-z0-9._-]+$/i;

export function safeImageSrc(rawSrc) {
  if (typeof rawSrc !== 'string') return '';
  const trimmed = rawSrc.trim();
  if (!trimmed) return '';
  if (SAFE_IMAGE_DATA_URL_RE.test(trimmed)) return trimmed;
  if (SAFE_RELATIVE_IMAGE_PATH_RE.test(trimmed)) return trimmed;
  if (SAFE_EXTERNAL_URL_RE.test(trimmed)) return safeExternalHref(trimmed);
  return '';
}

const PLAIN_NEGATIVE_NUMBER_RE = /^-\d+(?:\.\d+)?$/;

/**
 * Neutralizes leading spreadsheet formula triggers (=, +, -, @, tab, CR) and quotes RFC 4180 CSV cells.
 * A plain negative number is not a formula and stays a number.
 */
export function safeCsvCell(value) {
  if (value === null || value === undefined) return '""';
  let str = String(value);
  if (/^[=+\-@\t\r]/.test(str) && !PLAIN_NEGATIVE_NUMBER_RE.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

export function buildCsvText(headers, rows, commentLines = [], formatCell = safeCsvCell) {
  const lines = [];
  for (const comment of commentLines || []) {
    lines.push(safeCsvCell(comment));
  }
  if (Array.isArray(headers) && headers.length > 0) {
    lines.push(headers.map(safeCsvCell).join(','));
  }
  for (const row of rows || []) {
    lines.push((row || []).map((value) => formatCell(value)).join(','));
  }
  return lines.join('\r\n');
}

/** The leading byte order mark makes Excel read the file as UTF-8 (Hindi names, ₹, •). */
export function downloadCsvBlob(filename, csvText) {
  const blob = new Blob(['\uFEFF', csvText], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  // Some browsers start the download after this call returns
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
