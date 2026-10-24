/**
 * Deterministic accounting nature classification rules.
 * Following Tally.ERP 9 and standard Indian GAAP principles.
 */

// Specific prioritized patterns for deterministic inference
const LIABILITY_PATTERNS = [
  /\b(share\s*capital|equity|reserves?\s*(&|\+|and)?\s*surplus|capital\s*account|retained\s*earnings?)\b/i,
  /\b(loans?\s*(\(|\[)?liability(\)|\])?|borrowings?|overdrafts?|\bod\b|\bocc\b|term\s*loans?|secured\s*loans?|unsecured\s*loans?)\b/i,
  /\b(creditors?|trade\s*payables?|accounts?\s*payable|bills?\s*payable|vendor\s*payables?)\b/i,
  /\b(duties?\s*(&|\+|and)?\s*taxes?|\bgst\b|\btds\b|\btcs\b|\bvat\b|excise|customs?\s*duty|service\s*tax)\b/i,
  /\b(provisions?|current\s*liabilit(y|ies)|suspense(\s*a\/?c)?)\b/i,
];

const ASSET_PATTERNS = [
  /\b(fixed\s*assets?|current\s*assets?|tangible\s*assets?|intangible\s*assets?)\b/i,
  /\b(cash(-|\s*)in(-|\s*)hand|cash\s*accounts?|bank\s*accounts?|petty\s*cash|liquid\s*funds?)\b/i,
  /\b(sundry\s*debtors?|trade\s*receivables?|accounts?\s*receivable|bills?\s*receivable|customer\s*receivables?)\b/i,
  /\b(deposits?\s*\(asset\)|fixed\s*deposits?|\bfd\b|\brd\b|security\s*deposits?|investments?|shares?\s*investment|mutual\s*funds?|bonds?)\b/i,
  /\b(stock(-|\s*)in(-|\s*)trade|inventor(y|ies)|closing\s*stock|raw\s*materials?|finished\s*goods?|work\s*in\s*progress|\bwip\b)\b/i,
  /\b(plant\s*(&|\+|and)?\s*machinery|land\s*(&|\+|and)?\s*building|office\s*equipments?|furniture\s*(&|\+|and)?\s*fixtures?|vehicles?|computers?)\b/i,
  /\b(prepaid|advances?\s*\(asset\)|loans?\s*(&|\+|and)?\s*advances?\s*\(asset\)|patents?|trademarks?|goodwill)\b/i,
];

const INCOME_PATTERNS = [
  /\b(sales?\s*accounts?|direct\s*incomes?|indirect\s*incomes?|operating\s*revenues?)\b/i,
  /\b(sales?\b|turnover|gross\s*receipts?|billing|professional\s*fees?|consulting\s*fees?)\b/i,
  /\b(commission\s*received|discount\s*received|interest\s*received|dividend\s*received|rent\s*received)\b/i,
  /\b(gain\s*on\s*sale|export\s*incentives?|scrap\s*sales?|other\s*income)\b/i,
];

const EXPENSE_PATTERNS = [
  /\b(purchase\s*accounts?|direct\s*expenses?|indirect\s*expenses?|manufacturing\s*expenses?|operating\s*expenses?)\b/i,
  /\b(purchases?\b|freight|cartage|carriage|customs?\s*clearing|factory\s*expenses?|power\s*(&|\+|and)?\s*fuel)\b/i,
  /\b(salaries?|wages?|staff\s*welfare|rent\s*(paid|expense)?|depreciation|amortization)\b/i,
  /\b(printing\s*(&|\+|and)?\s*stationery|travell?ing|advertis(ing|ement)|marketing|repairs?\s*(&|\+|and)?\s*maintenance)\b/i,
  /\b(audit\s*fees?|legal\s*expenses?|bank\s*charges?|interest\s*(paid|expense)?|insurance\s*(paid|expense)?)\b/i,
  /\b(office\s*expenses?|administrative\s*expenses?|selling\s*expenses?|distribution\s*expenses?)\b/i,
];

/**
 * Infer accounting nature strictly from a group name using deterministic accounting rules.
 * Returns 'Assets' | 'Liabilities' | 'Income' | 'Expenses' | null (ambiguous)
 */
export function inferAccountingNature(name) {
  if (!name || typeof name !== 'string') return null;
  const cleanName = name.trim();
  if (!cleanName) return null;

  const matches = {
    Liabilities: LIABILITY_PATTERNS.some((p) => p.test(cleanName)),
    Assets: ASSET_PATTERNS.some((p) => p.test(cleanName)),
    Income: INCOME_PATTERNS.some((p) => p.test(cleanName)),
    Expenses: EXPENSE_PATTERNS.some((p) => p.test(cleanName)),
  };

  const matchedNatures = Object.entries(matches)
    .filter(([_, matched]) => matched)
    .map(([nature]) => nature);

  // Unambiguous single match
  if (matchedNatures.length === 1) {
    return matchedNatures[0];
  }

  // Conflict or no match -> ambiguous (requires explicit confirmation)
  return null;
}

/**
 * Resolves accounting nature and affectsGrossProfit for a group being created or classified.
 *
 * @param {Object|null} parentDoc - Parent AccountingGroup doc or null for Primary
 * @param {string} groupName - Group name
 * @param {string|null} explicitNature - User-specified nature if provided
 * @param {boolean|null} explicitAffectsGross - User-specified affectsGrossProfit if provided
 * @returns {Object} Resolution result: { nature, affectsGrossProfit, inherited, source, isAmbiguous }
 */
export function resolveGroupClassification(parentDoc, groupName, explicitNature = null, explicitAffectsGross = null) {
  // 1. When parent is an existing group, child strictly inherits parent's classification
  if (parentDoc) {
    return {
      nature: parentDoc.nature,
      affectsGrossProfit: Boolean(parentDoc.affectsGrossProfit),
      inherited: true,
      source: 'parent',
      isAmbiguous: false,
    };
  }

  // 2. When Primary (no parent), check if explicit valid nature was supplied
  const VALID_NATURES = ['Assets', 'Liabilities', 'Income', 'Expenses'];
  if (explicitNature && VALID_NATURES.includes(explicitNature)) {
    const affectsGross =
      (explicitNature === 'Income' || explicitNature === 'Expenses')
        ? Boolean(explicitAffectsGross)
        : false;

    return {
      nature: explicitNature,
      affectsGrossProfit: affectsGross,
      inherited: false,
      source: 'explicit',
      isAmbiguous: false,
    };
  }

  // 3. Otherwise, run deterministic inference
  const inferred = inferAccountingNature(groupName);
  if (inferred) {
    return {
      nature: inferred,
      affectsGrossProfit: Boolean(explicitAffectsGross),
      inherited: false,
      source: 'inferred',
      isAmbiguous: false,
    };
  }

  // 4. Ambiguous name -> Do not silently assign Expenses! Safe fallback.
  return {
    nature: null,
    affectsGrossProfit: false,
    inherited: false,
    source: 'ambiguous',
    isAmbiguous: true,
  };
}
