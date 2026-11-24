/**
 * Shared ERP-wide Narration & Remarks Validator (Frontend)
 *
 * Rules:
 * 1. Default maximum length: 1,000 characters.
 * 2. Allows normal alphanumeric text and all commonly used business/accounting special characters:
 *    @, #, %, &, *, -, _, /, \, (), [], {}, :, ;, ,, ., +, =, ₹, ', ", and all valid Unicode characters.
 * 3. Strips unprintable control codes (except \r, \n, \t).
 */

export const MAX_NARRATION_LENGTH = 1000;

export function validateNarration(text, maxLength = MAX_NARRATION_LENGTH) {
  if (text === null || text === undefined) {
    return { isValid: true, value: '', length: 0, remaining: maxLength, error: null, excess: 0 };
  }

  const str = typeof text === 'string' ? text : String(text);
  const sanitized = str.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
  const length = sanitized.length;
  const remaining = Math.max(0, maxLength - length);

  if (length > maxLength) {
    return {
      isValid: false,
      error: `Narration cannot exceed ${maxLength} characters (currently ${length}).`,
      value: sanitized,
      length,
      remaining: 0,
      excess: length - maxLength,
    };
  }

  return {
    isValid: true,
    error: null,
    value: sanitized,
    length,
    remaining,
    excess: 0,
  };
}
