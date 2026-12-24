/**
 * Shared Bank Detail Validation Helpers (Frontend)
 * Mirrors server/src/utils/bankValidation.js exactly.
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

export function validateBankAccountName(value, { required = true } = {}) {
  const s = String(value ?? '').trim();
  if (!s) return required ? BANK_ERROR_MESSAGES.accountHolderNameRequired : '';
  if (s.length < BANK_NAME_MIN_LEN || s.length > BANK_NAME_MAX_LEN) {
    return BANK_ERROR_MESSAGES.accountHolderNameInvalid;
  }
  if (s.includes('@') || !HAS_LETTER_REGEX.test(s) || !BANK_ACCOUNT_NAME_REGEX.test(s)) {
    return BANK_ERROR_MESSAGES.accountHolderNameInvalid;
  }
  return '';
}

export function validateBankAccountNumber(
  value,
  {
    required = true,
    min = BANK_ACCOUNT_NUMBER_MIN_LEN,
    max = BANK_ACCOUNT_NUMBER_MAX_LEN,
  } = {}
) {
  const s = String(value ?? '').trim();
  if (!s) return required ? BANK_ERROR_MESSAGES.accountNumberRequired : '';
  if (!DIGITS_ONLY_REGEX.test(s) || s.length < min || s.length > max) {
    return BANK_ERROR_MESSAGES.accountNumberInvalid;
  }
  return '';
}

export function validateBankName(value, { required = false } = {}) {
  const s = String(value ?? '').trim();
  if (!s) return required ? BANK_ERROR_MESSAGES.bankNameInvalid : '';
  if (
    s.length < BANK_NAME_MIN_LEN ||
    s.length > BANK_NAME_MAX_LEN ||
    s.includes('@') ||
    !HAS_LETTER_REGEX.test(s) ||
    !BANK_NAME_REGEX.test(s)
  ) {
    return BANK_ERROR_MESSAGES.bankNameInvalid;
  }
  return '';
}
