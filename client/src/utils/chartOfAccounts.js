/**
 * The 17 Chart of Accounts fields of the client's reference workbook.
 *
 * Group-level values (Main Group, Sub-Group Code, Schedule / Note ID) are kept once on the accounting group and only
 * shown here. The lists match server/src/utils/chartOfAccounts.js. Nothing in this file calculates a balance.
 */

export const MAIN_GROUP_NATURE = {
  "SHARE HOLDER'S FUND": 'Liabilities',
  'NON CURRENT LIABILITIES': 'Liabilities',
  'CURRENT LIABILITIES': 'Liabilities',
  'NON CURRENT ASSETS': 'Assets',
  'CURRENT ASSETS': 'Assets',
  'DIRECT INCOME': 'Income',
  'INDIRECT INCOME': 'Income',
  'DIRECT EXPENSES': 'Expenses',
  'INDIRECT EXPENSES': 'Expenses',
};
export const MAIN_GROUPS = Object.keys(MAIN_GROUP_NATURE);

export const PRIMARY_GROUPS = ['EQUITY', 'LIABILITIES', 'ASSETS', 'INCOME', 'EXPENSES'];

export const BALANCE_ALIGNMENTS = [
  'ALIGNED WITH SCHEDULE / NOTE',
  'NEGATIVE / CONTRA BALANCE (-1)',
  'DUMMY GL — CREDIT BALANCES OF TRADE RECEIVABLES',
  'DUMMY GL — CREDIT BALANCES OF SUNDRY CREDITORS',
  'DUMMY GL — CREDIT BALANCES OF GROWER ACCOUNT',
  'DUMMY GL — DEBIT BALANCES OF GROWER ACCOUNT',
  'DUMMY GL — DEBIT BALANCES OF TRADE PAYABLES',
  'DUMMY GL — DEBIT BALANCES OF CREDITORS FOR EXPENSES / SUNDRY CREDITORS',
];

export const SUBLEDGER_TYPES = [
  'GL CONTROL',
  'SUB LEDGER',
  'EMPLOYEE ACCOUNT',
  'MEMBER ACCOUNT',
  'BANK ACCOUNT',
  'SERVICE PROVIDER ACCOUNT',
  'BUYERS',
  'DEBTORS',
  'CREDITORS',
  'SUPPLIERS',
  'BUYERS / DEBTORS CONTRA',
  'SUPPLIERS CONTRA',
  'CREDITORS CONTRA',
];

export const AUDIT_STATUSES = ['Verified & Linked', 'Serial GL Code Regenerated', 'Dummy GL Added & Serial GL'];
export const NOT_REVIEWED = 'Not Reviewed';

const idOf = (ref) => (ref ? String(ref._id || ref) : '');
const naturalCompare = (a, b) => String(a).localeCompare(String(b), 'en', { numeric: true, sensitivity: 'base' });

export const sideName = (side) => (side === 'Dr' ? 'DEBIT' : side === 'Cr' ? 'CREDIT' : '');
export const signText = (sign) => (sign === 1 ? '+1' : sign === -1 ? '-1' : '');

/** Assets and expenses are debit groups, everything else is a credit group. */
export const sideOfNature = (nature) => (nature === 'Assets' || nature === 'Expenses' ? 'Dr' : 'Cr');
export const statementOfNature = (nature) => (nature === 'Income' || nature === 'Expenses' ? 'P&L' : 'BS');

/** The sign that follows from the sides: -1 only when the GL's normal balance is opposite to its sub-group. */
export const expectedSign = (normalBalance, subGroupNormal) => (!normalBalance || normalBalance === subGroupNormal ? 1 : -1);

export function flattenGroups(roots) {
  return (roots || []).flatMap((node) => [node, ...flattenGroups(node.subgroups)]);
}

/** What the group of a GL gives to fields 2 to 6 and 11. A value missing on the group comes from the nearest parent. */
export function describeGroup(groupsById, groupId) {
  const chain = [];
  for (let group = groupsById.get(idOf(groupId)); group && !chain.includes(group); group = groupsById.get(idOf(group.parent))) {
    chain.push(group);
  }
  if (!chain.length) return null;

  const nearest = (field) => {
    const from = chain.find((group) => String(group[field] || '').trim());
    return { value: from ? String(from[field]).trim() : '', from: from && from !== chain[0] ? from.name : '' };
  };
  const [group] = chain;
  const main = nearest('mainGroup');
  const code = nearest('subGroupCode');
  const schedule = nearest('scheduleNumber');
  const isEquity =
    group.nature === 'Liabilities' &&
    (main.value ? main.value === "SHARE HOLDER'S FUND" : chain[chain.length - 1].name.trim().toLowerCase() === 'capital account');

  return {
    groupId: String(group._id),
    subGroup: group.name,
    nature: group.nature,
    primaryGroup: isEquity ? 'EQUITY' : String(group.nature || '').toUpperCase(),
    mainGroup: main.value,
    mainGroupFrom: main.from,
    statement: statementOfNature(group.nature),
    subGroupCode: code.value,
    subGroupCodeFrom: code.from,
    scheduleId: schedule.value,
    scheduleFrom: schedule.from,
    subGroupNormal: sideOfNature(group.nature),
  };
}

export const mainGroupText = (info) => (info ? `${info.mainGroup || 'Not set'} (${info.statement})` : '');

const EMPTY_GROUP = {
  groupId: '', subGroup: '', nature: '', primaryGroup: '', mainGroup: '', mainGroupFrom: '', statement: '',
  subGroupCode: '', subGroupCodeFrom: '', scheduleId: '', scheduleFrom: '', subGroupNormal: '',
};

/** One row per GL in statement order: primary group, sub-group code, sub-group, GL code. */
export function buildGlRows(roots) {
  const groups = flattenGroups(roots);
  const groupsById = new Map(groups.map((group) => [String(group._id), group]));
  const rows = groups.flatMap((group) => {
    const info = describeGroup(groupsById, group._id) || EMPTY_GROUP;
    return (group.ledgers || []).map((ledger) => {
      const ownSchedule = String(ledger.scheduleNumber || '').trim();
      return {
        ...info,
        // The ledger of the tree carries only the id of its group; the ledger forms need the group itself
        ledger: { ...ledger, group: { _id: group._id, name: group.name, nature: group.nature, parent: group.parent, affectsGrossProfit: group.affectsGrossProfit } },
        scheduleId: ownSchedule || info.scheduleId,
        scheduleFrom: ownSchedule ? 'this GL' : info.scheduleFrom,
        ownSchedule: Boolean(ownSchedule),
        glCode: ledger.code || '',
        glName: ledger.name || '',
        previousCode: ledger.previousCode || '',
        normalBalance: ledger.normalBalance || '',
        scheduleSign: ledger.scheduleSign ?? null,
        balanceAlignment: ledger.balanceAlignment || '',
        subledgerType: ledger.subledgerType || '',
        auditStatus: ledger.auditStatus || '',
        linkageRemark: ledger.linkageRemark || '',
        realignmentNotes: ledger.realignmentNotes || '',
      };
    });
  });

  const emptyLast = (a, b) => (!a ? 1 : 0) - (!b ? 1 : 0) || naturalCompare(a, b);
  return rows.sort(
    (a, b) =>
      PRIMARY_GROUPS.indexOf(a.primaryGroup) - PRIMARY_GROUPS.indexOf(b.primaryGroup) ||
      emptyLast(a.subGroupCode, b.subGroupCode) ||
      naturalCompare(a.subGroup, b.subGroup) ||
      emptyLast(a.glCode, b.glCode) ||
      naturalCompare(a.glName, b.glName)
  );
}

/** True when the saved Schedule Sign is not the expected one. */
export const signDiffers = (row) =>
  row.scheduleSign !== null && row.scheduleSign !== expectedSign(row.normalBalance, row.subGroupNormal);

/** The client's columns, in the client's order. S.No. is the position in the list and is never saved. */
export const COA_COLUMNS = [
  { key: 'serial', label: 'S.No.', value: (row, serial) => serial },
  { key: 'primaryGroup', label: 'Primary Group', value: (row) => row.primaryGroup },
  { key: 'mainGroup', label: 'Main Group (BS/P&L)', value: mainGroupText },
  { key: 'subGroupCode', label: 'Sub-Group Code', value: (row) => row.subGroupCode },
  { key: 'subGroup', label: 'Sub-Group (Schedule Title)', value: (row) => row.subGroup },
  { key: 'scheduleId', label: 'Schedule/Note ID', value: (row) => row.scheduleId },
  { key: 'glCode', label: 'GL Code', value: (row) => row.glCode },
  { key: 'previousCode', label: 'Previous GL Code', value: (row) => row.previousCode },
  { key: 'glName', label: 'GL Account Name', value: (row) => row.glName },
  { key: 'normalBalance', label: 'Normal Balance', value: (row) => sideName(row.normalBalance) },
  { key: 'subGroupNormal', label: 'Sub Group Normal', value: (row) => sideName(row.subGroupNormal) },
  { key: 'scheduleSign', label: 'Schedule Sign (-1 Contra)', value: (row) => signText(row.scheduleSign) },
  { key: 'balanceAlignment', label: 'Balance Alignment', value: (row) => row.balanceAlignment },
  { key: 'subledgerType', label: 'Subledger / Account Type', value: (row) => row.subledgerType },
  { key: 'auditStatus', label: 'Audited Status', value: (row) => row.auditStatus || NOT_REVIEWED },
  { key: 'linkageRemark', label: 'Remark / Balance Linkage Logic', value: (row) => row.linkageRemark },
  { key: 'realignmentNotes', label: 'Schedule Realignment Notes', value: (row) => row.realignmentNotes },
];

export const NO_VALUE = '__none__';
export const EMPTY_COA_FILTERS = { glCode: '', glName: '', primaryGroup: '', mainGroup: '', subGroup: '', scheduleId: '' };

/** `search` looks in every column; the other filters look in their own column and work together. */
export function filterGlRows(rows, filters = {}, search = '') {
  const wanted = { ...EMPTY_COA_FILTERS, ...filters };
  const has = (text, term) => String(text || '').toLowerCase().includes(term.trim().toLowerCase());
  const same = (value, choice) => !choice || (choice === NO_VALUE ? !value : value === choice);

  return rows.filter(
    (row) =>
      has(row.glCode, wanted.glCode) &&
      has(row.glName, wanted.glName) &&
      same(row.primaryGroup, wanted.primaryGroup) &&
      (['BS', 'P&L'].includes(wanted.mainGroup) ? row.statement === wanted.mainGroup : same(row.mainGroup, wanted.mainGroup)) &&
      same(row.groupId, wanted.subGroup) &&
      same(row.scheduleId, wanted.scheduleId) &&
      (!search.trim() || has(row.ledger.alias, search) || COA_COLUMNS.slice(1).some((column) => has(column.value(row), search)))
  );
}

/** The sub-groups and schedules that are really in use, for the two filter lists. */
export function glFilterOptions(rows) {
  const subGroups = new Map();
  rows.forEach((row) => subGroups.set(row.groupId, [row.subGroupCode, row.subGroup].filter(Boolean).join(' - ')));
  return {
    subGroups: [...subGroups].map(([value, label]) => ({ value, label })).sort((a, b) => naturalCompare(a.label, b.label)),
    schedules: [...new Set(rows.map((row) => row.scheduleId).filter(Boolean))].sort(naturalCompare),
  };
}
