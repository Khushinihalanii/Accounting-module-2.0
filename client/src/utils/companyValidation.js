const STRICT_EMAIL_REGEX = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,24}$/;
const DIGITS_ONLY_REGEX = /^\d+$/;
const INDIAN_MOBILE_REGEX = /^\d{10}$/;
const INDIAN_PIN_REGEX = /^[1-9]\d{5}$/;

export function normalizeCompanyNameClient(rawName) {
  return String(rawName ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function validateCompanyNameClient(rawName) {
  const trimmed = String(rawName ?? '').trim().replace(/\s+/g, ' ');
  if (!trimmed) {
    return { valid: false, message: 'Company Name is required.' };
  }
  if (trimmed.length < 2) {
    return { valid: false, message: 'Company Name must be at least 2 characters long.' };
  }
  if (/^\d+$/.test(trimmed)) {
    return { valid: false, message: 'Company Name cannot contain only numbers.' };
  }
  if (!/[\p{L}]/u.test(trimmed)) {
    return { valid: false, message: 'Company Name must include alphabetic characters (cannot be only special characters).' };
  }
  return { valid: true, value: trimmed, normalized: trimmed.toLowerCase() };
}

export function validateCompanyAddressClient(rawAddress) {
  const trimmed = String(rawAddress ?? '').trim();
  if (!trimmed) {
    return { valid: false, message: 'Registered Address is required.' };
  }
  if (trimmed.length < 5 || !/[\p{L}\d]/u.test(trimmed)) {
    return { valid: false, message: 'Registered Address must be at least 5 meaningful characters.' };
  }
  return { valid: true, value: trimmed };
}

export function validateStrictEmailClient(rawEmail) {
  const trimmed = String(rawEmail ?? '').trim();
  if (!trimmed) {
    return { valid: false, message: 'Email Address is required.' };
  }
  if (/\s/.test(trimmed)) {
    return { valid: false, message: 'Email Address cannot contain spaces.' };
  }
  const normalized = trimmed.toLowerCase();
  if (normalized.includes('..')) {
    return { valid: false, message: 'Invalid email format: consecutive dots are not allowed.' };
  }
  const [localPart, domainPart] = normalized.split('@');
  if (!localPart || !domainPart || localPart.startsWith('.') || localPart.endsWith('.')) {
    return { valid: false, message: 'Invalid email format (example: company@gmail.com).' };
  }
  if (!STRICT_EMAIL_REGEX.test(normalized)) {
    return { valid: false, message: 'Enter a valid email address with a valid domain extension (e.g. company@gmail.com).' };
  }
  return { valid: true, normalized };
}

export function validateMobileClient({ country = 'India', mobileCountryCode = '+91', mobile, required = true } = {}) {
  const isIndia = String(country || 'India').trim().toLowerCase() === 'india';
  const raw = String(mobile ?? '').trim();
  if (!raw) {
    return required ? { valid: false, message: 'Mobile Number is required.' } : { valid: true, value: '' };
  }
  if (/\s/.test(raw)) {
    return { valid: false, message: 'Mobile Number cannot contain spaces.' };
  }
  if (!DIGITS_ONLY_REGEX.test(raw)) {
    return { valid: false, message: 'Mobile Number must contain numeric digits only.' };
  }
  if (isIndia || mobileCountryCode === '+91') {
    if (!INDIAN_MOBILE_REGEX.test(raw)) {
      return { valid: false, message: 'Indian Mobile Number must be exactly 10 digits.' };
    }
  } else if (raw.length < 7 || raw.length > 15) {
    return { valid: false, message: 'International Mobile Number must be 7 to 15 numeric digits.' };
  }
  return { valid: true, value: raw };
}

export function validateOptionalDigitsClient(rawVal, label, { minLen = 6, maxLen = 15, exactLen = null } = {}) {
  const trimmed = String(rawVal ?? '').trim();
  if (!trimmed) return { valid: true, value: '' };
  if (!DIGITS_ONLY_REGEX.test(trimmed)) {
    return { valid: false, message: `${label} must contain numeric digits only.` };
  }
  if (exactLen && trimmed.length !== exactLen) {
    return { valid: false, message: `${label} must be exactly ${exactLen} numeric digits.` };
  }
  if (!exactLen && (trimmed.length < minLen || trimmed.length > maxLen)) {
    return { valid: false, message: `${label} must be between ${minLen} and ${maxLen} digits.` };
  }
  return { valid: true, value: trimmed };
}

export function validatePinCodeFormatClient({ country = 'India', pinCode } = {}) {
  const isIndia = String(country || 'India').trim().toLowerCase() === 'india';
  const trimmed = String(pinCode ?? '').trim();
  if (!trimmed) {
    return { valid: false, message: isIndia ? '6-digit Indian PIN Code is required.' : 'Postal Code is required.' };
  }
  if (isIndia) {
    if (!DIGITS_ONLY_REGEX.test(trimmed) || trimmed.length !== 6) {
      return { valid: false, message: 'Indian PIN Code must be exactly 6 numeric digits.' };
    }
    if (!INDIAN_PIN_REGEX.test(trimmed)) {
      return { valid: false, message: 'Enter a valid 6-digit Indian PIN Code (cannot start with 0).' };
    }
    return { valid: true, value: trimmed };
  }
  if (!/^[A-Za-z0-9\-\s]{3,12}$/.test(trimmed)) {
    return { valid: false, message: 'Postal Code must be 3 to 12 alphanumeric characters.' };
  }
  return { valid: true, value: trimmed };
}

/**
 * Finds all active Currency Master records matching a given symbol.
 * Never guesses when multiple active currencies share the same symbol (e.g. "$").
 */
export function resolveCurrencyCandidatesBySymbol(currencies = [], symbol) {
  const cleanSymbol = String(symbol ?? '').trim();
  if (!cleanSymbol) return { uniqueMatch: null, candidates: [] };
  const candidates = (currencies || []).filter(
    (c) => c.status === 'active' && String(c.symbol || '').trim() === cleanSymbol
  );
  return {
    uniqueMatch: candidates.length === 1 ? candidates[0] : null,
    candidates,
  };
}

export function validateCurrencySyncClient({ currencies = [], currencyCode, currencySymbol, currencyFormalName } = {}) {
  const cleanCode = String(currencyCode ?? '').trim().toUpperCase();
  if (!cleanCode) {
    return { valid: false, message: 'Please select a valid Currency from the Currency Master.' };
  }
  const master = (currencies || []).find((c) => c.code === cleanCode);
  if (!master) {
    return { valid: false, message: `Selected currency "${cleanCode}" is not in the active Currency Master.` };
  }
  if (master.status !== 'active') {
    return { valid: false, message: `Currency "${master.name} (${master.code})" is inactive.` };
  }
  if (String(currencySymbol ?? '').trim() !== master.symbol) {
    return { valid: false, message: `Currency symbol must match ${master.name} (${master.symbol}).` };
  }
  if (
    currencyFormalName &&
    String(currencyFormalName).trim().toLowerCase() !== master.name.trim().toLowerCase()
  ) {
    return { valid: false, message: `Currency name must match ${master.code} (${master.name}).` };
  }
  return { valid: true, master };
}
