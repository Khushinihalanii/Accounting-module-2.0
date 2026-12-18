const PIN_CODE_REGEX = /^\d{6}$/;
const POSTAL_TIMEOUT_MS = 8000;
const PIN_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const PIN_CACHE_MAX_SIZE = 1000;

const pinCache = new Map();
let customLookupFetcher = null;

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

const CITY_ALIAS_GROUPS = [
  ['bengaluru', 'bangalore', 'bengaluru urban', 'bangalore urban', 'bengaluru rural', 'bangalore rural'],
  ['delhi', 'new delhi', 'central delhi', 'north delhi', 'south delhi', 'east delhi', 'west delhi', 'north west delhi', 'south west delhi', 'north east delhi', 'shahdara'],
  ['mumbai', 'mumbai city', 'mumbai suburban', 'bombay'],
  ['kolkata', 'calcutta'],
  ['chennai', 'madras'],
  ['gurugram', 'gurgaon'],
  ['mysuru', 'mysore'],
  ['prayagraj', 'allahabad'],
  ['belagavi', 'belgaum'],
  ['mangaluru', 'mangalore'],
  ['kalaburagi', 'gulbarga'],
  ['shivamogga', 'shimoga'],
  ['hubballi', 'hubli', 'dharwad'],
  ['tumakuru', 'tumkur'],
  ['vijayapura', 'bijapur'],
  ['vadodara', 'baroda'],
  ['kozhikode', 'calicut'],
  ['thiruvananthapuram', 'trivandrum'],
  ['kochi', 'cochin', 'ernakulam'],
  ['thrissur', 'trichur'],
  ['puducherry', 'pondicherry'],
  ['varanasi', 'benares', 'banaras'],
];

/**
 * Allows automated tests to plug in a deterministic India Post response fetcher.
 */
export function setPinLookupFetcherForTests(fn) {
  customLookupFetcher = typeof fn === 'function' ? fn : null;
  pinCache.clear();
}

export function clearPinCache() {
  pinCache.clear();
}

function normalizeToken(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/\b(district|city|urban|rural|taluk|tehsil|sub division)\b/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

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

function citiesShareAlias(aNorm, bNorm) {
  if (!aNorm || !bNorm) return false;
  if (aNorm === bNorm) return true;
  for (const group of CITY_ALIAS_GROUPS) {
    if (group.includes(aNorm) && group.includes(bNorm)) {
      return true;
    }
  }
  return false;
}

function createPinError(message, code, statusCode = 400) {
  const err = new Error(message);
  err.code = code;
  err.statusCode = statusCode;
  return err;
}

async function defaultIndiaPostFetcher(pinCode) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), POSTAL_TIMEOUT_MS);
  try {
    const res = await fetch(`https://api.postalpincode.in/pincode/${pinCode}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw createPinError(
        `Postal PIN Code lookup service returned HTTP ${res.status}. Please retry shortly.`,
        'POSTAL_SERVICE_UNAVAILABLE',
        503
      );
    }
    return await res.json();
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Resolves a 6-digit Indian PIN Code using the live India Post API (with 24h cache).
 */
export async function lookupIndianPinCode(rawPinCode) {
  const pinCode = String(rawPinCode ?? '').trim();
  if (!PIN_CODE_REGEX.test(pinCode) || pinCode.startsWith('0')) {
    throw createPinError(
      'Indian PIN Code must be exactly 6 numeric digits (first digit 1-9, no spaces or letters).',
      'INVALID_PIN_FORMAT',
      400
    );
  }

  const cached = pinCache.get(pinCode);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const fetcher = customLookupFetcher || defaultIndiaPostFetcher;
  let payload;
  try {
    payload = await fetcher(pinCode);
  } catch (err) {
    if (err.code) throw err;
    throw createPinError(
      'Unable to verify Indian PIN Code with Postal Service. Please check connectivity and try again.',
      'POSTAL_SERVICE_UNAVAILABLE',
      503
    );
  }
  const entry = Array.isArray(payload) ? payload[0] : payload;

  if (!entry || entry.Status !== 'Success' || !Array.isArray(entry.PostOffice) || entry.PostOffice.length === 0) {
    throw createPinError(
      `PIN Code "${pinCode}" does not exist or has no valid Indian Post Office records.`,
      'INVALID_PIN_CODE',
      400
    );
  }

  const postOffices = entry.PostOffice.map((po) => ({
    name: String(po.Name || '').trim(),
    branchType: String(po.BranchType || '').trim(),
    deliveryStatus: String(po.DeliveryStatus || '').trim(),
    district: String(po.District || '').trim(),
    division: String(po.Division || '').trim(),
    region: String(po.Region || '').trim(),
    block: String(po.Block || '').trim(),
    state: canonicalizeIndianState(po.State),
  })).filter((po) => po.name);

  if (postOffices.length === 0) {
    throw createPinError(
      `No post office records found for PIN Code "${pinCode}".`,
      'INVALID_PIN_CODE',
      400
    );
  }

  const primary = postOffices[0];
  const district = primary.district || primary.block || primary.division || '';
  const state = primary.state;
  const city = district || primary.block || primary.region || '';

  const result = {
    pinCode,
    verified: true,
    country: 'India',
    state,
    district,
    city,
    postOffices,
  };

  if (pinCache.size >= PIN_CACHE_MAX_SIZE) {
    const oldestKey = pinCache.keys().next().value;
    pinCache.delete(oldestKey);
  }
  pinCache.set(pinCode, { data: result, expiresAt: Date.now() + PIN_CACHE_TTL_MS });

  return result;
}

/**
 * Validates Indian PIN Code against State, City/District, and selected Post Office / Area.
 * Allows manual State & City fallback ONLY if the external postal lookup service is temporarily unavailable (503).
 * Always rejects invalid PIN formats and confirmed non-existent PIN codes (400).
 */
export async function validateIndianPinLocation({ pinCode, state, city, postOffice }) {
  const cleanPin = String(pinCode ?? '').trim();
  const cleanState = String(state || '').trim();
  const cleanCity = String(city || '').trim();
  const cleanPostOffice = String(postOffice || '').trim();

  if (!cleanPin) {
    throw createPinError('PIN Code is required for India.', 'VALIDATION_ERROR', 400);
  }
  if (!PIN_CODE_REGEX.test(cleanPin) || cleanPin.startsWith('0')) {
    throw createPinError(
      'Indian PIN Code must be exactly 6 numeric digits (first digit 1-9, no spaces or letters).',
      'INVALID_PIN_FORMAT',
      400
    );
  }
  if (!cleanState) {
    throw createPinError('State / Region is required.', 'VALIDATION_ERROR', 400);
  }
  if (!cleanCity) {
    throw createPinError('City / District is required.', 'VALIDATION_ERROR', 400);
  }

  let postalData;
  try {
    postalData = await lookupIndianPinCode(cleanPin);
  } catch (err) {
    if (err.code === 'POSTAL_SERVICE_UNAVAILABLE') {
      const canonicalState = canonicalizeIndianState(cleanState);
      if (!VALID_INDIAN_STATES.has(canonicalState)) {
        throw createPinError(
          `Please select a valid Indian State or Union Territory (received "${cleanState}").`,
          'VALIDATION_ERROR',
          400
        );
      }
      if (cleanCity.length < 2 || !/[a-zA-Z]/.test(cleanCity)) {
        throw createPinError('Please enter a valid City / District name.', 'VALIDATION_ERROR', 400);
      }
      return {
        pinCode: cleanPin,
        state: canonicalState,
        city: cleanCity,
        postOffice: cleanPostOffice,
        postalData: null,
        fallbackUsed: true,
      };
    }
    throw err;
  }

  const submittedStateNorm = normalizeToken(canonicalizeIndianState(cleanState));
  const postalStateNorm = normalizeToken(postalData.state);
  if (submittedStateNorm !== postalStateNorm) {
    throw createPinError(
      `State "${cleanState}" does not match PIN Code ${postalData.pinCode} (belongs to "${postalData.state}").`,
      'PIN_LOCATION_MISMATCH',
      400
    );
  }

  const submittedCityNorm = normalizeToken(cleanCity);
  const candidateCityValues = new Set();
  for (const po of postalData.postOffices) {
    if (po.district) candidateCityValues.add(normalizeToken(po.district));
    if (po.block && po.block.toLowerCase() !== 'na') candidateCityValues.add(normalizeToken(po.block));
    if (po.division) candidateCityValues.add(normalizeToken(po.division));
    if (po.name) candidateCityValues.add(normalizeToken(po.name));
  }

  const cityMatches = Array.from(candidateCityValues).some((cand) => citiesShareAlias(submittedCityNorm, cand));
  if (!cityMatches) {
    throw createPinError(
      `City "${cleanCity}" does not match PIN Code ${postalData.pinCode} (official district: "${postalData.district}").`,
      'PIN_LOCATION_MISMATCH',
      400
    );
  }

  if (postalData.postOffices.length > 1 && !cleanPostOffice) {
    throw createPinError(
      `Multiple post offices exist for PIN Code ${postalData.pinCode}. Please select a Post Office / Area.`,
      'POST_OFFICE_REQUIRED',
      400
    );
  }

  let resolvedPostOffice = cleanPostOffice;
  if (cleanPostOffice) {
    const poMatch = postalData.postOffices.find(
      (po) => po.name.toLowerCase() === cleanPostOffice.toLowerCase()
    );
    if (!poMatch) {
      throw createPinError(
        `Selected Post Office / Area "${cleanPostOffice}" does not belong to PIN Code ${postalData.pinCode}.`,
        'PIN_LOCATION_MISMATCH',
        400
      );
    }
    resolvedPostOffice = poMatch.name;
  } else if (postalData.postOffices.length === 1) {
    resolvedPostOffice = postalData.postOffices[0].name;
  }

  return {
    pinCode: postalData.pinCode,
    state: canonicalizeIndianState(cleanState),
    city: cleanCity,
    postOffice: resolvedPostOffice,
    postalData,
    fallbackUsed: false,
  };
}
