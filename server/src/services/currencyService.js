import Currency from '../models/Currency.js';

export const DEFAULT_CURRENCY_MASTER = [
  {
    code: 'INR',
    name: 'Indian Rupee',
    symbol: '₹',
    decimalPrecision: 2,
    wordAfterDecimal: 'Paise',
    status: 'active',
    isDefault: true,
  },
  {
    code: 'USD',
    name: 'US Dollar',
    symbol: '$',
    decimalPrecision: 2,
    wordAfterDecimal: 'Cents',
    status: 'active',
    isDefault: false,
  },
  {
    code: 'EUR',
    name: 'Euro',
    symbol: '€',
    decimalPrecision: 2,
    wordAfterDecimal: 'Cents',
    status: 'active',
    isDefault: false,
  },
  {
    code: 'GBP',
    name: 'British Pound Sterling',
    symbol: '£',
    decimalPrecision: 2,
    wordAfterDecimal: 'Pence',
    status: 'active',
    isDefault: false,
  },
  {
    code: 'AED',
    name: 'UAE Dirham',
    symbol: 'د.إ',
    decimalPrecision: 2,
    wordAfterDecimal: 'Fils',
    status: 'active',
    isDefault: false,
  },
  {
    code: 'SAR',
    name: 'Saudi Riyal',
    symbol: '﷼',
    decimalPrecision: 2,
    wordAfterDecimal: 'Halala',
    status: 'active',
    isDefault: false,
  },
  {
    code: 'CAD',
    name: 'Canadian Dollar',
    symbol: '$',
    decimalPrecision: 2,
    wordAfterDecimal: 'Cents',
    status: 'active',
    isDefault: false,
  },
  {
    code: 'AUD',
    name: 'Australian Dollar',
    symbol: '$',
    decimalPrecision: 2,
    wordAfterDecimal: 'Cents',
    status: 'active',
    isDefault: false,
  },
  {
    code: 'SGD',
    name: 'Singapore Dollar',
    symbol: '$',
    decimalPrecision: 2,
    wordAfterDecimal: 'Cents',
    status: 'active',
    isDefault: false,
  },
  {
    code: 'NZD',
    name: 'New Zealand Dollar',
    symbol: '$',
    decimalPrecision: 2,
    wordAfterDecimal: 'Cents',
    status: 'active',
    isDefault: false,
  },
  {
    code: 'JPY',
    name: 'Japanese Yen',
    symbol: '¥',
    decimalPrecision: 0,
    wordAfterDecimal: 'Sen',
    status: 'active',
    isDefault: false,
  },
  {
    code: 'CHF',
    name: 'Swiss Franc',
    symbol: 'CHF',
    decimalPrecision: 2,
    wordAfterDecimal: 'Rappen',
    status: 'active',
    isDefault: false,
  },
  {
    code: 'CNY',
    name: 'Chinese Yuan Renminbi',
    symbol: '¥',
    decimalPrecision: 2,
    wordAfterDecimal: 'Fen',
    status: 'active',
    isDefault: false,
  },
  // Retired historical ISO 4217 currencies preserved as inactive master records
  {
    code: 'DEM',
    name: 'Deutsche Mark',
    symbol: 'DM',
    decimalPrecision: 2,
    wordAfterDecimal: 'Pfennig',
    status: 'inactive',
    isDefault: false,
  },
  {
    code: 'FRF',
    name: 'French Franc',
    symbol: '₣',
    decimalPrecision: 2,
    wordAfterDecimal: 'Centimes',
    status: 'inactive',
    isDefault: false,
  },
];

let currencySeedPromise = null;

/**
 * Ensures the canonical ISO 4217 Currency Master records exist in MongoDB.
 */
export async function ensureDefaultCurrencies() {
  if (!currencySeedPromise) {
    currencySeedPromise = Currency.bulkWrite(
      DEFAULT_CURRENCY_MASTER.map((entry) => ({
        updateOne: {
          filter: { code: entry.code },
          update: { $setOnInsert: entry },
          upsert: true,
        },
      }))
    ).finally(() => {
      currencySeedPromise = null;
    });
  }
  return currencySeedPromise;
}

/**
 * Lists Currency Master records and symbol ambiguity metadata.
 */
export async function listCurrencies({ includeInactive = false } = {}) {
  await ensureDefaultCurrencies();
  const query = includeInactive ? {} : { status: 'active' };
  const currencies = await Currency.find(query)
    .sort({ isDefault: -1, name: 1 })
    .lean();

  const symbolMap = {};
  for (const c of currencies) {
    if (c.status !== 'active') continue;
    if (!symbolMap[c.symbol]) symbolMap[c.symbol] = [];
    symbolMap[c.symbol].push(c.code);
  }

  return {
    currencies,
    symbolMap,
  };
}

/**
 * Resolves and strictly validates company currency fields against Currency Master.
 * Supports dependency-injected lookup for isolated unit tests.
 */
export async function validateAndResolveCompanyCurrency(
  {
    currencyCode,
    currencySymbol,
    currencyFormalName,
    decimalPlaces,
    wordRepresentingAmountAfterDecimal,
  } = {},
  { lookupByCode } = {}
) {
  const cleanCode = String(currencyCode || '').trim().toUpperCase();
  if (!cleanCode || !/^[A-Z]{3}$/.test(cleanCode)) {
    return {
      valid: false,
      code: 'INVALID_CURRENCY',
      status: 400,
      message: 'A valid 3-letter Currency Code from the Currency Master is required.',
    };
  }

  let master = null;
  if (typeof lookupByCode === 'function') {
    master = await lookupByCode(cleanCode);
  } else {
    await ensureDefaultCurrencies();
    master = await Currency.findOne({ code: cleanCode }).lean();
  }

  if (!master) {
    return {
      valid: false,
      code: 'INVALID_CURRENCY',
      status: 400,
      message: `Currency code "${cleanCode}" does not exist in the Currency Master.`,
    };
  }

  if (master.status !== 'active') {
    return {
      valid: false,
      code: 'INACTIVE_CURRENCY',
      status: 400,
      message: `Currency "${master.name} (${master.code})" is inactive and cannot be selected.`,
    };
  }

  if (currencySymbol !== undefined && currencySymbol !== null) {
    const cleanSymbol = String(currencySymbol).trim();
    if (!cleanSymbol || cleanSymbol !== master.symbol) {
      return {
        valid: false,
        code: 'CURRENCY_MISMATCH',
        status: 400,
        message: `Currency symbol "${cleanSymbol || '(empty)'}" does not match Currency Master "${master.name} (${master.code})" (expected "${master.symbol}").`,
      };
    }
  }

  if (currencyFormalName !== undefined && currencyFormalName !== null && String(currencyFormalName).trim() !== '') {
    const cleanName = String(currencyFormalName).trim().toLowerCase();
    const expectedName = master.name.trim().toLowerCase();
    const isLegacyInrAlias = master.code === 'INR' && cleanName === 'indian rupees';
    if (cleanName !== expectedName && !isLegacyInrAlias) {
      return {
        valid: false,
        code: 'CURRENCY_MISMATCH',
        status: 400,
        message: `Currency name "${String(currencyFormalName).trim()}" does not match Currency Code "${master.code}" (expected "${master.name}").`,
      };
    }
  }

  const parsedDecimals =
    decimalPlaces !== undefined && decimalPlaces !== null && decimalPlaces !== ''
      ? Number(decimalPlaces)
      : master.decimalPrecision;

  if (!Number.isInteger(parsedDecimals) || parsedDecimals < 0 || parsedDecimals > 4) {
    return {
      valid: false,
      code: 'VALIDATION_ERROR',
      status: 400,
      message: 'Currency decimal places must be an integer between 0 and 4.',
    };
  }

  return {
    valid: true,
    currency: {
      currencyCode: master.code,
      currencySymbol: master.symbol,
      currencyFormalName: master.name,
      decimalPlaces: parsedDecimals,
      wordRepresentingAmountAfterDecimal:
        wordRepresentingAmountAfterDecimal && String(wordRepresentingAmountAfterDecimal).trim()
          ? String(wordRepresentingAmountAfterDecimal).trim()
          : master.wordAfterDecimal || 'Cents',
      master,
    },
  };
}
