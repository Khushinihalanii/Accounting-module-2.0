/**
 * Shared Bank Detail Validation Helpers (Server-side)
 * Configurable length bounds for numeric-only bank account numbers (leading zeros preserved).
 */

export const BANK_ACCOUNT_NUMBER_MIN_LEN = 6;
export const BANK_ACCOUNT_NUMBER_MAX_LEN = 18;
export const BANK_NAME_MIN_LEN = 2;
export const BANK_NAME_MAX_LEN = 120;

const BANK_ACCOUNT_NAME_REGEX = /^[\p{L}\p{M}\s.'\-&]+$/u;
const BANK_NAME_REGEX = /^[\p{L}\p{M}\d\s.'\-&(),/]+$/u;
const HAS_LETTER_REGEX = /\p{L}/u;
const DIGITS_ONLY_REGEX = /^\d+$/;

export const BANK_ERROR_MESSAGES = {
  accountHolderNameRequired: 'Bank Account Name is required.',
  accountHolderNameInvalid: 'Enter a valid bank account holder name.',
  accountNumberRequired: 'Bank Account Number is required.',
  accountNumberInvalid:
    'Bank account number must contain only digits and be within the permitted length.',
  bankNameInvalid: 'Enter a valid bank name.',
};

export function isValidBankAccountName(value) {
  const s = String(value ?? '').trim();
  if (s.length < BANK_NAME_MIN_LEN || s.length > BANK_NAME_MAX_LEN) return false;
  if (s.includes('@')) return false;
  if (!HAS_LETTER_REGEX.test(s)) return false;
  return BANK_ACCOUNT_NAME_REGEX.test(s);
}

export function isValidBankAccountNumber(
  value,
  { min = BANK_ACCOUNT_NUMBER_MIN_LEN, max = BANK_ACCOUNT_NUMBER_MAX_LEN } = {}
) {
  if (typeof value === 'number') return false; // Never coerce Number (loses leading zeros / precision)
  const s = String(value ?? '').trim();
  if (!DIGITS_ONLY_REGEX.test(s)) return false;
  return s.length >= min && s.length <= max;
}

export function isValidBankName(value) {
  const s = String(value ?? '').trim();
  if (s.length < BANK_NAME_MIN_LEN || s.length > BANK_NAME_MAX_LEN) return false;
  if (s.includes('@')) return false;
  if (!HAS_LETTER_REGEX.test(s)) return false;
  return BANK_NAME_REGEX.test(s);
}

export function validateBankAccountName(value, { required = true } = {}) {
  const s = String(value ?? '').trim();
  if (!s) return required ? BANK_ERROR_MESSAGES.accountHolderNameRequired : '';
  return isValidBankAccountName(s) ? '' : BANK_ERROR_MESSAGES.accountHolderNameInvalid;
}

export function validateBankAccountNumber(
  value,
  {
    required = true,
    min = BANK_ACCOUNT_NUMBER_MIN_LEN,
    max = BANK_ACCOUNT_NUMBER_MAX_LEN,
  } = {}
) {
  if (value === null || value === undefined || String(value).trim() === '') {
    return required ? BANK_ERROR_MESSAGES.accountNumberRequired : '';
  }
  return isValidBankAccountNumber(value, { min, max })
    ? ''
    : BANK_ERROR_MESSAGES.accountNumberInvalid;
}

export function validateBankName(value, { required = false } = {}) {
  const s = String(value ?? '').trim();
  if (!s) return required ? BANK_ERROR_MESSAGES.bankNameInvalid : '';
  return isValidBankName(s) ? '' : BANK_ERROR_MESSAGES.bankNameInvalid;
}
