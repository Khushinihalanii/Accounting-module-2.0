/**
 * Financial-Year-Aware TDS Compliance Catalog & Statutory Section Resolver
 *
 * Supports:
 * - Income-tax Act, 1961 (Transactions up to 31-Mar-2026 / FY 2025-26 and earlier)
 * - Income-tax Act, 2025 (Transactions on or after 01-Apr-2026 / FY 2026-27 onwards),
 *   including Section 393(1), Table Sl. No. 6(i) for contractor payments.
 *
 * All rates and thresholds act as baseline statutory presets that are dynamically
 * overridden by active company TdsConfiguration records.
 */

export const ACT_1961 = 'IT_ACT_1961';
export const ACT_2025 = 'IT_ACT_2025';
export const ACT_2025_EFFECTIVE_DATE = new Date(Date.UTC(2026, 3, 1, 0, 0, 0, 0)); // 2026-04-01 UTC

const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

export const STATUTORY_SECTIONS_1961 = [
  {
    code: '194C_INDIVIDUAL',
    section: '194C',
    ruleNature: '194C',
    label: 'Sec 194C - Contractor (Individual / HUF)',
    description: 'Contractor / Sub-contractor payment to Individual or HUF (Income-tax Act, 1961)',
    actFramework: ACT_1961,
    actName: 'Income-tax Act, 1961',
    transactionType: 'Contract',
    partyType: 'Individual / HUF',
    rate: 1,
    singleThreshold: 30000,
    aggregateThreshold: 100000,
    nonPanRate: 20,
  },
  {
    code: '194C_OTHER',
    section: '194C',
    ruleNature: '194C',
    label: 'Sec 194C - Contractor (Company / Firm / Other)',
    description: 'Contractor / Sub-contractor payment to Company, Firm, LLP or Others (Income-tax Act, 1961)',
    actFramework: ACT_1961,
    actName: 'Income-tax Act, 1961',
    transactionType: 'Contract',
    partyType: 'Company / Firm / Other',
    rate: 2,
    singleThreshold: 30000,
    aggregateThreshold: 100000,
    nonPanRate: 20,
  },
  {
    code: '194J_TECH',
    section: '194J',
    ruleNature: '194J',
    label: 'Sec 194J - Technical Services',
    description: 'Fees for Technical Services / Call Centre (Income-tax Act, 1961)',
    actFramework: ACT_1961,
    actName: 'Income-tax Act, 1961',
    transactionType: 'Professional Fees',
    partyType: 'All',
    rate: 2,
    singleThreshold: 0,
    aggregateThreshold: 30000,
    nonPanRate: 20,
  },
  {
    code: '194J_PROF',
    section: '194J',
    ruleNature: '194J',
    label: 'Sec 194J - Professional Services / Royalty',
    description: 'Fees for Professional Services or Royalty (Income-tax Act, 1961)',
    actFramework: ACT_1961,
    actName: 'Income-tax Act, 1961',
    transactionType: 'Professional Fees',
    partyType: 'All',
    rate: 10,
    singleThreshold: 0,
    aggregateThreshold: 30000,
    nonPanRate: 20,
  },
  {
    code: '194H',
    section: '194H',
    ruleNature: '194H',
    label: 'Sec 194H - Commission / Brokerage',
    description: 'Commission or Brokerage payments (Income-tax Act, 1961)',
    actFramework: ACT_1961,
    actName: 'Income-tax Act, 1961',
    transactionType: 'Commission',
    partyType: 'All',
    rate: 5,
    singleThreshold: 0,
    aggregateThreshold: 15000,
    nonPanRate: 20,
  },
  {
    code: '194I_PLANT',
    section: '194I',
    ruleNature: '194I',
    label: 'Sec 194I(a) - Rent (Plant & Machinery)',
    description: 'Rent for Plant, Machinery or Equipment (Income-tax Act, 1961)',
    actFramework: ACT_1961,
    actName: 'Income-tax Act, 1961',
    transactionType: 'Rent',
    partyType: 'All',
    rate: 2,
    singleThreshold: 0,
    aggregateThreshold: 240000,
    nonPanRate: 20,
  },
  {
    code: '194I_LAND',
    section: '194I',
    ruleNature: '194I',
    label: 'Sec 194I(b) - Rent (Land & Building)',
    description: 'Rent for Land, Building or Furniture (Income-tax Act, 1961)',
    actFramework: ACT_1961,
    actName: 'Income-tax Act, 1961',
    transactionType: 'Rent',
    partyType: 'All',
    rate: 10,
    singleThreshold: 0,
    aggregateThreshold: 240000,
    nonPanRate: 20,
  },
  {
    code: '194Q',
    section: '194Q',
    ruleNature: '194Q',
    label: 'Sec 194Q - Purchase of Goods',
    description: 'Purchase of Goods exceeding ₹50,00,000 (Income-tax Act, 1961)',
    actFramework: ACT_1961,
    actName: 'Income-tax Act, 1961',
    transactionType: 'Purchase',
    partyType: 'All',
    rate: 0.1,
    singleThreshold: 0,
    aggregateThreshold: 5000000,
    nonPanRate: 5,
  },
  {
    code: '194A',
    section: '194A',
    ruleNature: '194A',
    label: 'Sec 194A - Interest other than Securities',
    description: 'Interest other than Interest on Securities (Income-tax Act, 1961)',
    actFramework: ACT_1961,
    actName: 'Income-tax Act, 1961',
    transactionType: 'Interest',
    partyType: 'All',
    rate: 10,
    singleThreshold: 0,
    aggregateThreshold: 40000,
    nonPanRate: 20,
  },
];

export const STATUTORY_SECTIONS_2025 = [
  {
    code: '393(1)-6(i)-IND',
    section: 'Sec 393(1), Table Sl. No. 6(i)',
    ruleNature: '393(1) Table Sl. No. 6(i)',
    label: 'Sec 393(1), Table Sl. No. 6(i) - Contractor (Individual / HUF)',
    description: 'Contractor / Sub-contractor payment to Individual or HUF [Sl. No. 6(i).D(a), Income-tax Act, 2025]',
    actFramework: ACT_2025,
    actName: 'Income-tax Act, 2025',
    transactionType: 'Contract',
    partyType: 'Individual / HUF',
    rate: 1,
    singleThreshold: 30000,
    aggregateThreshold: 100000,
    nonPanRate: 20,
    legacyEquivalent: '194C',
  },
  {
    code: '393(1)-6(i)-OTH',
    section: 'Sec 393(1), Table Sl. No. 6(i)',
    ruleNature: '393(1) Table Sl. No. 6(i)',
    label: 'Sec 393(1), Table Sl. No. 6(i) - Contractor (Company / Firm / Other)',
    description: 'Contractor / Sub-contractor payment to Company, Firm, LLP or Others [Sl. No. 6(i).D(b), Income-tax Act, 2025]',
    actFramework: ACT_2025,
    actName: 'Income-tax Act, 2025',
    transactionType: 'Contract',
    partyType: 'Company / Firm / Other',
    rate: 2,
    singleThreshold: 30000,
    aggregateThreshold: 100000,
    nonPanRate: 20,
    legacyEquivalent: '194C',
  },
  {
    code: '393(1)-6(iii)-TECH',
    section: 'Sec 393(1), Table Sl. No. 6(iii)',
    ruleNature: '393(1) Table Sl. No. 6(iii)',
    label: 'Sec 393(1), Table Sl. No. 6(iii) - Technical Services',
    description: 'Fees for Technical Services / Call Centre (Income-tax Act, 2025)',
    actFramework: ACT_2025,
    actName: 'Income-tax Act, 2025',
    transactionType: 'Professional Fees',
    partyType: 'All',
    rate: 2,
    singleThreshold: 0,
    aggregateThreshold: 50000,
    nonPanRate: 20,
    legacyEquivalent: '194J',
  },
  {
    code: '393(1)-6(iii)-PROF',
    section: 'Sec 393(1), Table Sl. No. 6(iii)',
    ruleNature: '393(1) Table Sl. No. 6(iii)',
    label: 'Sec 393(1), Table Sl. No. 6(iii) - Professional Services / Royalty',
    description: 'Fees for Professional Services or Royalty (Income-tax Act, 2025)',
    actFramework: ACT_2025,
    actName: 'Income-tax Act, 2025',
    transactionType: 'Professional Fees',
    partyType: 'All',
    rate: 10,
    singleThreshold: 0,
    aggregateThreshold: 50000,
    nonPanRate: 20,
    legacyEquivalent: '194J',
  },
  {
    code: '393(1)-1(ii)',
    section: 'Sec 393(1), Table Sl. No. 1(ii)',
    ruleNature: '393(1) Table Sl. No. 1(ii)',
    label: 'Sec 393(1), Table Sl. No. 1(ii) - Commission / Brokerage',
    description: 'Commission or Brokerage paid by specified person (Income-tax Act, 2025)',
    actFramework: ACT_2025,
    actName: 'Income-tax Act, 2025',
    transactionType: 'Commission',
    partyType: 'All',
    rate: 2,
    singleThreshold: 0,
    aggregateThreshold: 20000,
    nonPanRate: 20,
    legacyEquivalent: '194H',
  },
  {
    code: '393(1)-2-PLANT',
    section: 'Sec 393(1), Table Sl. No. 2',
    ruleNature: '393(1) Table Sl. No. 2',
    label: 'Sec 393(1), Table Sl. No. 2 - Rent (Plant & Machinery)',
    description: 'Rent for Plant, Machinery or Equipment (Income-tax Act, 2025)',
    actFramework: ACT_2025,
    actName: 'Income-tax Act, 2025',
    transactionType: 'Rent',
    partyType: 'All',
    rate: 2,
    singleThreshold: 50000,
    aggregateThreshold: 240000,
    nonPanRate: 20,
    legacyEquivalent: '194I',
  },
  {
    code: '393(1)-2-LAND',
    section: 'Sec 393(1), Table Sl. No. 2',
    ruleNature: '393(1) Table Sl. No. 2',
    label: 'Sec 393(1), Table Sl. No. 2 - Rent (Land & Building)',
    description: 'Rent for Land, Building or Furniture (Income-tax Act, 2025)',
    actFramework: ACT_2025,
    actName: 'Income-tax Act, 2025',
    transactionType: 'Rent',
    partyType: 'All',
    rate: 10,
    singleThreshold: 50000,
    aggregateThreshold: 240000,
    nonPanRate: 20,
    legacyEquivalent: '194I',
  },
  {
    code: '393(1)-8(ii)',
    section: 'Sec 393(1), Table Sl. No. 8(ii)',
    ruleNature: '393(1) Table Sl. No. 8(ii)',
    label: 'Sec 393(1), Table Sl. No. 8(ii) - Purchase of Goods',
    description: 'Purchase of Goods exceeding ₹50,00,000 (Income-tax Act, 2025)',
    actFramework: ACT_2025,
    actName: 'Income-tax Act, 2025',
    transactionType: 'Purchase',
    partyType: 'All',
    rate: 0.1,
    singleThreshold: 0,
    aggregateThreshold: 5000000,
    nonPanRate: 5,
    legacyEquivalent: '194Q',
  },
  {
    code: '393(1)-5',
    section: 'Sec 393(1), Table Sl. No. 5',
    ruleNature: '393(1) Table Sl. No. 5',
    label: 'Sec 393(1), Table Sl. No. 5 - Interest other than Securities',
    description: 'Interest other than Interest on Securities (Income-tax Act, 2025)',
    actFramework: ACT_2025,
    actName: 'Income-tax Act, 2025',
    transactionType: 'Interest',
    partyType: 'All',
    rate: 10,
    singleThreshold: 0,
    aggregateThreshold: 40000,
    nonPanRate: 20,
    legacyEquivalent: '194A',
  },
];

/**
 * Parse transaction date into UTC-normalized year/month/day to avoid local timezone drift
 * around 31-Mar / 01-Apr boundary.
 */
export function parseComplianceDate(dateInput = new Date()) {
  if (dateInput instanceof Date && !isNaN(dateInput.getTime())) {
    return dateInput;
  }
  if (typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2}/.test(dateInput.trim())) {
    const [y, m, d] = dateInput.trim().slice(0, 10).split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0));
  }
  const parsed = new Date(dateInput);
  return isNaN(parsed.getTime()) ? new Date() : parsed;
}

/**
 * Determine Indian Financial Year and governing Income-tax Act for a given date.
 * - On or before 31-Mar-2026: Income-tax Act, 1961
 * - On or after 01-Apr-2026: Income-tax Act, 2025
 */
export function getFinancialYearInfo(dateInput = new Date()) {
  const dt = parseComplianceDate(dateInput);
  const year = dt.getUTCFullYear();
  const month = dt.getUTCMonth(); // 0-indexed: 0=Jan, 2=Mar, 3=Apr
  const startYear = month >= 3 ? year : year - 1;
  const endYear = startYear + 1;
  const financialYear = `${startYear}-${String(endYear).slice(-2)}`;
  const fyStart = new Date(Date.UTC(startYear, 3, 1, 0, 0, 0, 0));
  const fyEnd = new Date(Date.UTC(endYear, 2, 31, 23, 59, 59, 999));
  const isPost2025Act = startYear >= 2026;

  return {
    date: dt,
    dateIso: dt.toISOString().slice(0, 10),
    financialYear,
    startYear,
    endYear,
    fyStart,
    fyEnd,
    actFramework: isPost2025Act ? ACT_2025 : ACT_1961,
    actName: isPost2025Act ? 'Income-tax Act, 2025' : 'Income-tax Act, 1961',
    isPost2025Act,
  };
}

export function isLegacy1961Section(sectionStr = '') {
  const s = String(sectionStr || '').trim().toUpperCase();
  if (!s) return false;
  return /^(SEC(TION)?\s*)?(192|193|194[A-Z0-9_() -]*|195)\b/.test(s);
}

export function is2025ActSection(sectionStr = '') {
  const s = String(sectionStr || '').trim().toUpperCase();
  if (!s) return false;
  return /\b(392|393|394)\b/.test(s) || s.includes('393(');
}

export function getStatutorySectionsForDate(dateInput = new Date()) {
  const fy = getFinancialYearInfo(dateInput);
  return fy.isPost2025Act ? STATUTORY_SECTIONS_2025 : STATUTORY_SECTIONS_1961;
}

/**
 * Validate that a TDS section obeys Financial Year / Act compliance.
 * Specifically disallows Section 194C (and legacy 194-series sections) for post-31-Mar-2026 dates,
 * and disallows 2025 Act Section 393(1) for pre-01-Apr-2026 dates.
 */
export function validateTdsSectionForDate(sectionCode = '', dateInput = new Date()) {
  const fy = getFinancialYearInfo(dateInput);
  const raw = String(sectionCode || '').trim();
  if (!raw || raw.toUpperCase() === 'CUSTOM') {
    return { valid: true, fy };
  }

  if (fy.isPost2025Act && isLegacy1961Section(raw)) {
    const is194C = /194C/i.test(raw);
    const err = new Error(
      is194C
        ? `Section 194C cannot be used for transactions dated on or after 01-Apr-2026 (FY ${fy.financialYear}). Use Income-tax Act, 2025 Section 393(1), Table Sl. No. 6(i) for contractor payments.`
        : `Legacy section "${raw}" under Income-tax Act, 1961 cannot be used for transactions dated on or after 01-Apr-2026 (FY ${fy.financialYear}). Use the corresponding Income-tax Act, 2025 Section 393(1) provision.`
    );
    err.code = 'LEGACY_TDS_SECTION_NOT_ALLOWED';
    err.statusCode = 400;
    throw err;
  }

  if (!fy.isPost2025Act && is2025ActSection(raw)) {
    const err = new Error(
      `Income-tax Act, 2025 section "${raw}" applies only on or after 01-Apr-2026. Use Income-tax Act, 1961 provisions (such as Section 194C) for FY ${fy.financialYear}.`
    );
    err.code = 'FUTURE_TDS_SECTION_NOT_APPLICABLE';
    err.statusCode = 400;
    throw err;
  }

  return { valid: true, fy };
}

export function validatePanNumber(pan = '') {
  const normalized = String(pan || '').trim().toUpperCase();
  if (!normalized) {
    return { normalized: '', isPresent: false, isValid: false, entityHint: '' };
  }
  const isValid = PAN_REGEX.test(normalized);
  const fourthChar = normalized.charAt(3);
  let entityHint = '';
  if (isValid) {
    if (fourthChar === 'P' || fourthChar === 'H') {
      entityHint = 'Individual / HUF';
    } else if (['C', 'F', 'A', 'B', 'T', 'J', 'L', 'G'].includes(fourthChar)) {
      entityHint = 'Company / Firm / Other';
    }
  }
  return { normalized, isPresent: true, isValid, entityHint };
}

export function resolveVendorPartyType({
  explicitPartyType = '',
  pan = '',
  vendorMaster = null,
  contractorMaster = null,
} = {}) {
  const cleanExplicit = String(explicitPartyType || '').trim();
  if (cleanExplicit === 'Individual / HUF' || cleanExplicit === 'Company / Firm / Other') {
    return cleanExplicit;
  }

  const panInfo = validatePanNumber(pan);
  if (panInfo.entityHint) {
    return panInfo.entityHint;
  }

  const contractorType = String(contractorMaster?.contractorType || '').trim();
  if (['Individual', 'HUF', 'Proprietorship'].includes(contractorType)) {
    return 'Individual / HUF';
  }
  if (['Company', 'Partnership', 'LLP', 'Society/Trust'].includes(contractorType)) {
    return 'Company / Firm / Other';
  }

  const vendorType = String(vendorMaster?.vendorType || '').trim();
  if (/individual|huf|proprietor/i.test(vendorType)) {
    return 'Individual / HUF';
  }

  return 'Company / Firm / Other';
}
