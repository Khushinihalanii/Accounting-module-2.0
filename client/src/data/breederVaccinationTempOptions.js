/**
 * Isolated temporary frontend-only Medicine / Vaccine Item options for UI form development
 * when Inventory Stock Item APIs are inaccessible or unpopulated.
 *
 * Never send `isTempOption: true` IDs to production MongoDB endpoints.
 */

export const TEMP_MEDICINE_ITEM_OPTIONS = [
  {
    _id: 'TEMP_MED_01',
    code: 'VAC-NDV-01',
    name: 'Newcastle Disease (Lasota) Live Vaccine',
    uomSymbol: 'Doses',
    hasConfiguredUom: false,
    isTempOption: true,
  },
  {
    _id: 'TEMP_MED_02',
    code: 'MED-VIT-01',
    name: 'Multivitamin & Electrolyte Oral Solution',
    uomSymbol: 'mL',
    hasConfiguredUom: false,
    isTempOption: true,
  },
];
