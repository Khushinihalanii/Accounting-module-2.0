const STRICT_EMAIL_REGEX = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,24}$/;
const DIGITS_ONLY_REGEX = /^\d+$/;
const INDIAN_MOBILE_REGEX = /^\d{10}$/;
const INTERNATIONAL_CODE_REGEX = /^\+\d{1,4}$/;
const INTERNATIONAL_PHONE_REGEX = /^\d{7,15}$/;

export function escapeRegex(value) {
  return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Validates mandatory Company Name:
 * - non-empty after trim
 * - must contain at least one letter (rejects numeric-only or symbol-only strings)
 */
export function validateCompanyName(rawName) {
  const trimmed = String(rawName ?? '').trim();
  if (!trimmed) {
    return { valid: false, message: 'Company Name is required.' };
  }
  if (trimmed.length < 2) {
    return { valid: false, message: 'Company Name must be at least 2 characters long.' };
  }
  if (trimmed.length > 150) {
    return { valid: false, message: 'Company Name cannot exceed 150 characters.' };
  }
  if (/^\d+$/.test(trimmed)) {
    return { valid: false, message: 'Company Name cannot contain only numbers.' };
  }
  if (!/[\p{L}]/u.test(trimmed)) {
    return { valid: false, message: 'Company Name must contain alphabetic characters and cannot contain only special characters.' };
  }
  return { valid: true, value: trimmed };
}

/**
 * Validates mandatory Registered Address.
 */
export function validateCompanyAddress(rawAddress) {
  const trimmed = String(rawAddress ?? '').trim();
  if (!trimmed) {
    return { valid: false, message: 'Registered Address is required.' };
  }
  if (trimmed.length < 5 || !/[\p{L}\d]/u.test(trimmed)) {
    return { valid: false, message: 'Registered Address must be at least 5 meaningful characters.' };
  }
  if (trimmed.length > 500) {
    return { valid: false, message: 'Registered Address cannot exceed 500 characters.' };
  }
  return { valid: true, value: trimmed };
}

/**
 * Validates strict email format (no spaces, no double dots, valid domain + TLD).
 */
export function validateStrictEmailFormat(rawEmail) {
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
  if (!localPart || !domainPart) {
    return { valid: false, message: 'Invalid email address format (example: company@gmail.com).' };
  }
  if (localPart.startsWith('.') || localPart.endsWith('.')) {
    return { valid: false, message: 'Invalid email format: local part cannot start or end with a dot.' };
  }
  if (!STRICT_EMAIL_REGEX.test(normalized)) {
    return {
      valid: false,
      message: 'Invalid email address format. Use a valid email with domain extension (e.g. company@gmail.com).',
    };
  }
  return { valid: true, normalized };
}

/**
 * Strictly validates phone/mobile numbers without silently stripping invalid letters/symbols.
 */
export function validatePhoneAndMobile({
  country = 'India',
  mobileCountryCode = '+91',
  mobile,
  phone,
  fax,
  whatsapp,
  requireMobile = true,
} = {}) {
  const cleanCountry = String(country || 'India').trim();
  const isIndia = cleanCountry.toLowerCase() === 'india';
  const cleanCode = isIndia ? '+91' : String(mobileCountryCode || '').trim();

  if (!isIndia && !INTERNATIONAL_CODE_REGEX.test(cleanCode)) {
    return { valid: false, message: 'Country dialing code must start with + followed by 1 to 4 digits (e.g. +1, +44).' };
  }

  const rawMobile = mobile === undefined || mobile === null ? '' : String(mobile).trim();
  if (!rawMobile) {
    if (requireMobile) {
      return { valid: false, message: 'Mobile Number is required.' };
    }
  } else {
    if (/\s/.test(String(mobile).trim())) {
      return { valid: false, message: 'Mobile Number cannot contain spaces.' };
    }
    if (!DIGITS_ONLY_REGEX.test(rawMobile)) {
      return { valid: false, message: 'Mobile Number must contain numeric digits only (no alphabets or special characters).' };
    }
    if (isIndia || cleanCode === '+91') {
      if (!INDIAN_MOBILE_REGEX.test(rawMobile)) {
        return { valid: false, message: 'Indian Mobile Number must be exactly 10 numeric digits.' };
      }
    } else if (!INTERNATIONAL_PHONE_REGEX.test(rawMobile)) {
      return { valid: false, message: 'International Mobile Number must be between 7 and 15 numeric digits.' };
    }
  }

  const validateOptionalDigits = (val, label, minLen = 6, maxLen = 15, exactLen = null) => {
    if (val === undefined || val === null) return { valid: true, value: '' };
    const trimmed = String(val).trim();
    if (!trimmed) return { valid: true, value: '' };
    if (/\s/.test(trimmed)) {
      return { valid: false, message: `${label} cannot contain spaces.` };
    }
    if (!DIGITS_ONLY_REGEX.test(trimmed)) {
      return { valid: false, message: `${label} must contain numeric digits only.` };
    }
    if (exactLen && trimmed.length !== exactLen) {
      return { valid: false, message: `${label} must be exactly ${exactLen} numeric digits.` };
    }
    if (!exactLen && (trimmed.length < minLen || trimmed.length > maxLen)) {
      return { valid: false, message: `${label} must be between ${minLen} and ${maxLen} numeric digits.` };
    }
    return { valid: true, value: trimmed };
  };

  const phoneCheck = validateOptionalDigits(phone, 'Phone No.', 6, 15, null);
  if (!phoneCheck.valid) return phoneCheck;

  const faxCheck = validateOptionalDigits(fax, 'Fax No.', 6, 15, null);
  if (!faxCheck.valid) return faxCheck;

  const whatsappCheck = validateOptionalDigits(
    whatsapp,
    'WhatsApp Number',
    7,
    15,
    isIndia ? 10 : null
  );
  if (!whatsappCheck.valid) return whatsappCheck;

  return {
    valid: true,
    values: {
      mobileCountryCode: cleanCode || '+91',
      mobile: rawMobile,
      phone: phoneCheck.value,
      fax: faxCheck.value,
      whatsapp: whatsappCheck.value,
    },
  };
}

export function validateOptionalWebsite(rawWebsite) {
  const trimmed = String(rawWebsite ?? '').trim();
  if (!trimmed) return { valid: true, value: '' };
  try {
    const url = new URL(trimmed.startsWith('http://') || trimmed.startsWith('https://') ? trimmed : `https://${trimmed}`);
    if (!url.hostname || !url.hostname.includes('.')) {
      return { valid: false, message: 'Website must be a valid domain URL (e.g. https://www.company.com).' };
    }
    return { valid: true, value: trimmed };
  } catch {
    return { valid: false, message: 'Website must be a valid URL (e.g. https://www.company.com).' };
  }
}
