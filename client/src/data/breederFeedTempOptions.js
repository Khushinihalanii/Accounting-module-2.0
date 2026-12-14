/**
 * Isolated temporary frontend-only Feed Item & Godown options for UI form development
 * when Inventory master APIs are inaccessible or unpopulated.
 *
 * Never send `isTempOption: true` IDs to production MongoDB endpoints.
 */

export const TEMP_FEED_ITEM_OPTIONS = [
  {
    _id: 'TEMP_FEED_01',
    code: 'FEED-001',
    name: 'Breeder Starter Mash',
    defaultUnit: 'Kg',
    isTempOption: true,
  },
  {
    _id: 'TEMP_FEED_02',
    code: 'FEED-002',
    name: 'Breeder Layer Pelleted Feed',
    defaultUnit: 'Kg',
    isTempOption: true,
  },
];

export const TEMP_GODOWN_OPTIONS = [
  {
    _id: 'TEMP_GODOWN_01',
    code: 'GDN-001',
    name: 'Finished Feed Godown',
    isTempOption: true,
  },
  {
    _id: 'TEMP_GODOWN_02',
    code: 'GDN-002',
    name: 'Farm Central Feed Store',
    isTempOption: true,
  },
];
