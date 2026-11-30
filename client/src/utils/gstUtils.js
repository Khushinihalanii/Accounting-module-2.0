/**
 * Indian GST State Codes & Name Mapping (as per GST Council & CBIC)
 */
export const GST_STATE_MAP = [
  { code: '01', name: 'Jammu and Kashmir', abbr: ['JK', 'J&K'] },
  { code: '02', name: 'Himachal Pradesh', abbr: ['HP'] },
  { code: '03', name: 'Punjab', abbr: ['PB'] },
  { code: '04', name: 'Chandigarh', abbr: ['CH'] },
  { code: '05', name: 'Uttarakhand', abbr: ['UK', 'UA'] },
  { code: '06', name: 'Haryana', abbr: ['HR'] },
  { code: '07', name: 'Delhi', abbr: ['DL'] },
  { code: '08', name: 'Rajasthan', abbr: ['RJ'] },
  { code: '09', name: 'Uttar Pradesh', abbr: ['UP'] },
  { code: '10', name: 'Bihar', abbr: ['BR', 'BH'] },
  { code: '11', name: 'Sikkim', abbr: ['SK'] },
  { code: '12', name: 'Arunachal Pradesh', abbr: ['AR'] },
  { code: '13', name: 'Nagaland', abbr: ['NL'] },
  { code: '14', name: 'Manipur', abbr: ['MN'] },
  { code: '15', name: 'Mizoram', abbr: ['MZ'] },
  { code: '16', name: 'Tripura', abbr: ['TR'] },
  { code: '17', name: 'Meghalaya', abbr: ['ML'] },
  { code: '18', name: 'Assam', abbr: ['AS'] },
  { code: '19', name: 'West Bengal', abbr: ['WB'] },
  { code: '20', name: 'Jharkhand', abbr: ['JH'] },
  { code: '21', name: 'Odisha', abbr: ['OD', 'OR'] },
  { code: '22', name: 'Chhattisgarh', abbr: ['CG', 'CT'] },
  { code: '23', name: 'Madhya Pradesh', abbr: ['MP'] },
  { code: '24', name: 'Gujarat', abbr: ['GJ'] },
  { code: '26', name: 'Dadra and Nagar Haveli and Daman and Diu', abbr: ['DNHDD', 'DD', 'DN'] },
  { code: '27', name: 'Maharashtra', abbr: ['MH'] },
  { code: '29', name: 'Karnataka', abbr: ['KA'] },
  { code: '30', name: 'Goa', abbr: ['GA'] },
  { code: '31', name: 'Lakshadweep', abbr: ['LD'] },
  { code: '32', name: 'Kerala', abbr: ['KL'] },
  { code: '33', name: 'Tamil Nadu', abbr: ['TN'] },
  { code: '34', name: 'Puducherry', abbr: ['PY'] },
  { code: '35', name: 'Andaman and Nicobar Islands', abbr: ['AN'] },
  { code: '36', name: 'Telangana', abbr: ['TS', 'TG'] },
  { code: '37', name: 'Andhra Pradesh', abbr: ['AP'] },
  { code: '38', name: 'Ladakh', abbr: ['LA'] },
  { code: '97', name: 'Other Territory', abbr: ['OT'] },
];

/**
 * Normalizes an Indian state name, abbreviation, or GSTIN prefix into a canonical state object.
 * Checks stateStr first so an unregistered supplier's state is never incorrectly overridden by GSTIN fallback.
 *
 * @param {string} stateStr - State name or abbreviation (e.g. "Madhya Pradesh", "MP", "23")
 * @param {string} gstinStr - 15-character GSTIN (optional)
 * @returns {{ code: string, name: string }} Normalized state code and name
 */
export function normalizeIndianState(stateStr = '', gstinStr = '') {
  let rawState = stateStr;
  if (rawState && typeof rawState === 'object') {
    rawState = rawState.name || rawState.code || (Array.isArray(rawState.abbr) ? rawState.abbr[0] : '') || '';
  }
  const cleanState = (rawState || '').trim();
  const cleanGstin = (typeof gstinStr === 'string' ? gstinStr : '').trim().toUpperCase();

  // 1. If state string is provided, match by state name, abbreviation, or GST state code
  if (cleanState) {
    // Match 2-digit state code directly
    if (/^\d{2}$/.test(cleanState)) {
      const match = GST_STATE_MAP.find((s) => s.code === cleanState);
      if (match) {
        return { code: match.code, name: match.name };
      }
    }

    const rawClean = cleanState.toLowerCase().replace(/[^a-z0-9]/g, '');

    // Exact match on normalized state name
    let match = GST_STATE_MAP.find((s) => {
      const sNameNorm = s.name.toLowerCase().replace(/[^a-z0-9]/g, '');
      return sNameNorm === rawClean;
    });
    if (match) {
      return { code: match.code, name: match.name };
    }

    // Match by abbreviation (e.g. MP, MH, DL, etc.)
    match = GST_STATE_MAP.find((s) => {
      return s.abbr.some((a) => a.toLowerCase().replace(/[^a-z0-9]/g, '') === rawClean);
    });
    if (match) {
      return { code: match.code, name: match.name };
    }

    // Substring match
    match = GST_STATE_MAP.find((s) => {
      const sNameNorm = s.name.toLowerCase().replace(/[^a-z0-9]/g, '');
      return sNameNorm.includes(rawClean) || rawClean.includes(sNameNorm);
    });
    if (match) {
      return { code: match.code, name: match.name };
    }
  }

  // 2. If state string is absent or not recognized, fallback to GSTIN 2-digit code
  if (cleanGstin.length >= 2) {
    const code = cleanGstin.slice(0, 2);
    if (/^\d{2}$/.test(code)) {
      const match = GST_STATE_MAP.find((s) => s.code === code);
      if (match) {
        return { code: match.code, name: match.name };
      }
    }
  }

  // 3. Fallback: return cleaned state string
  return { code: '', name: cleanState };
}

/**
 * Determines whether supply is Intra-State (CGST + SGST) or Inter-State (IGST).
 * Returns 'inter' if states or GSTIN state codes differ, 'intra' if same or undetermined.
 *
 * @param {string} companyState
 * @param {string} partyState
 * @param {string} companyGstin
 * @param {string} partyGstin
 * @returns {'intra' | 'inter'}
 */
export function determineGstSupplyType(companyState, partyState, companyGstin = '', partyGstin = '') {
  const normComp = normalizeIndianState(companyState, companyGstin);
  const normParty = normalizeIndianState(partyState, partyGstin);

  // If party or company state is not specified, cannot establish inter-state; default to intra-state
  if (!normParty.code && !normParty.name) {
    return 'intra';
  }
  if (!normComp.code && !normComp.name) {
    return 'intra';
  }

  // 1. Compare by GST State Code if both available
  if (normComp.code && normParty.code) {
    return normComp.code === normParty.code ? 'intra' : 'inter';
  }

  // 2. Compare by Normalized Name
  const compKey = normComp.name.toLowerCase().replace(/[^a-z0-9]/g, '');
  const partyKey = normParty.name.toLowerCase().replace(/[^a-z0-9]/g, '');

  if (compKey && partyKey) {
    return compKey === partyKey ? 'intra' : 'inter';
  }

  return 'intra';
}
