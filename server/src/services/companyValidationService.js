const STRICT_EMAIL_REGEX = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,24}$/;
const DIGITS_ONLY_REGEX = /^\d+$/;
const INDIAN_PIN_REGEX = /^[1-9]\d{5}$/;
const INDIAN_MOBILE_REGEX = /^\d{10}$/;
const INTERNATIONAL_CODE_REGEX = /^\+\d{1,4}$/;
const INTERNATIONAL_PHONE_REGEX = /^\d{7,15}$/;

const STATE_CANONICAL_MAP = {
  orissa: 'Odisha',
  odisha: 'Odisha',
  pondicherry: 'Puducherry',
  puducherry: 'Puducherry',
  'nct of delhi': 'Delhi',
  delhi: 'Delhi',
  'andaman and nicobar': 'Andaman and Nicobar Islands',
  'andaman & nicobar': 'Andaman and Nicobar Islands',
  'andaman and nicobar islands': 'Andaman and Nicobar Islands',
  'dadra and nagar haveli': 'Dadra and Nagar Haveli and Daman and Diu',
  'dadra & nagar haveli': 'Dadra and Nagar Haveli and Daman and Diu',
  'daman and diu': 'Dadra and Nagar Haveli and Daman and Diu',
  'daman & diu': 'Dadra and Nagar Haveli and Daman and Diu',
  'dadra and nagar haveli and daman and diu': 'Dadra and Nagar Haveli and Daman and Diu',
  'jammu & kashmir': 'Jammu and Kashmir',
  'jammu and kashmir': 'Jammu and Kashmir',
  uttaranchal: 'Uttarakhand',
  chhatisgarh: 'Chhattisgarh',
};

const VALID_INDIAN_STATES = new Set([
  'Andaman and Nicobar Islands',
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chandigarh',
  'Chhattisgarh',
  'Dadra and Nagar Haveli and Daman and Diu',
  'Delhi',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jammu and Kashmir',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Ladakh',
  'Lakshadweep',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Puducherry',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
]);

export function canonicalizeIndianState(rawState) {
  const clean = String(rawState || '').trim();
  if (!clean) return '';
  const key = clean.toLowerCase().replace(/&/g, 'and').replace(/\s+/g, ' ');
  if (STATE_CANONICAL_MAP[key]) {
    return STATE_CANONICAL_MAP[key];
  }
  return clean
    .split(/\s+/)
    .map((w) => (['and', 'of', 'the'].includes(w.toLowerCase()) ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()))
    .join(' ');
}

/**
 * Validates Country, manual State/City, and independent PIN / Postal Code format without external postal lookup.
 */
export function validateCompanyLocation({ country = 'India', state, city, pinCode, postOffice } = {}) {
  const cleanCountry = country && String(country).trim() ? String(country).trim() : 'India';
  const isIndia = cleanCountry.toLowerCase() === 'india';
  let cleanState = state ? String(state).trim() : '';
  const cleanCity = city ? String(city).trim() : '';
  const cleanPinCode = pinCode ? String(pinCode).trim() : '';
  const cleanPostOffice = postOffice ? String(postOffice).trim() : '';

  if (!cleanState) {
    return { valid: false, message: 'State / Region is required.', code: 'VALIDATION_ERROR' };
  }
  if (!cleanCity) {
    return { valid: false, message: isIndia ? 'City / District is required.' : 'City is required.', code: 'VALIDATION_ERROR' };
  }
  if (cleanCity.length < 2 || !/[\p{L}]/u.test(cleanCity)) {
    return { valid: false, message: 'Please enter a valid City / District name.', code: 'VALIDATION_ERROR' };
  }

  if (isIndia) {
    cleanState = canonicalizeIndianState(cleanState);
    if (!VALID_INDIAN_STATES.has(cleanState)) {
      return {
        valid: false,
        message: `Please select a valid Indian State or Union Territory (received "${state}").`,
        code: 'VALIDATION_ERROR',
      };
    }
    if (!cleanPinCode) {
      return { valid: false, message: 'PIN Code is required for India.', code: 'VALIDATION_ERROR' };
    }
    if (!DIGITS_ONLY_REGEX.test(cleanPinCode) || cleanPinCode.length !== 6) {
      return {
        valid: false,
        message: 'Indian PIN Code must be exactly 6 numeric digits (no spaces or letters).',
        code: 'INVALID_PIN_FORMAT',
      };
    }
    if (!INDIAN_PIN_REGEX.test(cleanPinCode)) {
      return {
        valid: false,
        message: 'Enter a valid 6-digit Indian PIN Code (cannot start with 0).',
        code: 'INVALID_PIN_FORMAT',
      };
    }
  } else if (!cleanPinCode || !/^[A-Za-z0-9\-\s]{3,12}$/.test(cleanPinCode)) {
    return {
      valid: false,
      message: 'A valid Postal Code (3-12 alphanumeric characters) is required.',
      code: 'INVALID_PIN_FORMAT',
    };
  }

  return {
    valid: true,
    values: {
      country: isIndia ? 'India' : cleanCountry,
      state: cleanState,
      city: cleanCity,
      pinCode: cleanPinCode,
      postOffice: cleanPostOffice,
    },
  };
}

export function escapeRegex(value) {
  return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Normalizes Company Name by trimming and collapsing multiple internal spaces to a single space.
 */
export function normalizeCompanyName(rawName) {
  return String(rawName ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

/**
 * Builds a case-insensitive regex matching any whitespace run between words (catches legacy un-normalized records).
 */
export function buildCompanyNameMatchRegex(rawName) {
  const collapsed = String(rawName ?? '').trim().replace(/\s+/g, ' ');
  if (!collapsed) return null;
  const pattern = collapsed
    .split(' ')
    .map((part) => escapeRegex(part))
    .join('\\s+');
  return new RegExp(`^\\s*${pattern}\\s*$`, 'i');
}

export function normalizeTaxIdentifier(value) {
  return String(value ?? '').replace(/\s+/g, '').toUpperCase();
}

/**
 * Validates mandatory Company Name:
 * - non-empty after trim & whitespace collapse
 * - must contain at least one letter (rejects numeric-only or symbol-only strings)
 */
export function validateCompanyName(rawName) {
  const trimmed = String(rawName ?? '').trim().replace(/\s+/g, ' ');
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
  return { valid: true, value: trimmed, normalized: trimmed.toLowerCase() };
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
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) && !/^https?:\/\//i.test(trimmed)) {
    return { valid: false, message: 'Website must use http:// or https://.' };
  }
  try {
    const url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    if (!['http:', 'https:'].includes(url.protocol) || !url.hostname || !url.hostname.includes('.')) {
      return { valid: false, message: 'Website must be a valid domain URL (e.g. https://www.company.com).' };
    }
    return { valid: true, value: url.href };
  } catch {
    return { valid: false, message: 'Website must be a valid URL (e.g. https://www.company.com).' };
  }
}
