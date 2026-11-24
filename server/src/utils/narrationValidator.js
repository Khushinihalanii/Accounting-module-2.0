/**
 * Shared ERP-wide Narration & Remarks Validator (Backend)
 *
 * Rules:
 * 1. Default maximum length: 1,000 characters.
 * 2. Allows normal alphanumeric text and all commonly used business/accounting special characters:
 *    @, #, %, &, *, -, _, /, \, (), [], {}, :, ;, ,, ., +, =, ₹, ', ", and all valid Unicode characters.
 * 3. Strips dangerous null bytes / unprintable control codes (preserving legitimate newlines and tabs).
 */

export const MAX_NARRATION_LENGTH = 1000;

export function validateNarration(text, maxLength = MAX_NARRATION_LENGTH) {
  if (text === null || text === undefined) {
    return { isValid: true, value: '', length: 0, error: null };
  }

  const str = typeof text === 'string' ? text.trim() : String(text).trim();

  // Strip null bytes and non-printable control chars (excluding \r, \n, \t)
  const sanitized = str.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');

  if (sanitized.length > maxLength) {
    return {
      isValid: false,
      error: `Narration cannot exceed ${maxLength} characters (current length: ${sanitized.length}).`,
      value: sanitized,
      length: sanitized.length,
    };
  }

  return {
    isValid: true,
    error: null,
    value: sanitized,
    length: sanitized.length,
  };
}
