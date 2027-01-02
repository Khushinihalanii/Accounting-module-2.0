/**
 * The extra Chart of Accounts fields of the client's reference workbook.
 *
 * All of them are optional and descriptive. No report calculates with them. The client app has the same lists in client/src/utils/chartOfAccounts.js.
 */

/** Main Group of a sub-group, and the accounting nature its group must have. */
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

/** An empty status means "Not Reviewed". */
export const AUDIT_STATUSES = ['Verified & Linked', 'Serial GL Code Regenerated', 'Dummy GL Added & Serial GL'];
const NOT_REVIEWED = 'Not Reviewed';

function invalid(message, code) {
  const err = new Error(message);
  err.code = code;
  err.statusCode = 400;
  return err;
}

const cleanLine = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();

function readText(value, label, max, code) {
  const text = String(value ?? '').trim();
  if (text.length > max) throw invalid(`${label} cannot exceed ${max} characters.`, code);
  return text;
}

function readChoice(value, choices, label, code) {
  const text = cleanLine(value);
  if (!text) return '';
  const match = choices.find((choice) => choice.toLowerCase() === text.toLowerCase());
  if (!match) throw invalid(`"${text}" is not a valid ${label}.`, code);
  return match;
}

function readScheduleSign(value) {
  if (value === null || cleanLine(value) === '') return null;
  const sign = Number(value);
  if (sign !== 1 && sign !== -1) throw invalid('Schedule sign must be +1, -1 or empty.', 'INVALID_SCHEDULE_SIGN');
  return sign;
}

const LEDGER_READERS = {
  previousCode: (v) => cleanLine(readText(v, 'Previous GL code', 30, 'INVALID_PREVIOUS_CODE')),
  scheduleSign: readScheduleSign,
  balanceAlignment: (v) => readChoice(v, BALANCE_ALIGNMENTS, 'balance alignment', 'INVALID_BALANCE_ALIGNMENT'),
  subledgerType: (v) => readChoice(v, SUBLEDGER_TYPES, 'subledger / account type', 'INVALID_SUBLEDGER_TYPE'),
  auditStatus: (v) =>
    cleanLine(v).toLowerCase() === NOT_REVIEWED.toLowerCase()
      ? ''
      : readChoice(v, AUDIT_STATUSES, 'audited status', 'INVALID_AUDIT_STATUS'),
  linkageRemark: (v) => readText(v, 'Remark', 500, 'INVALID_LINKAGE_REMARK'),
  realignmentNotes: (v) => readText(v, 'Schedule realignment notes', 500, 'INVALID_REALIGNMENT_NOTES'),
};
export const LEDGER_COA_TEXT_FIELDS = Object.keys(LEDGER_READERS).filter((field) => field !== 'scheduleSign');

/** Only the fields that were sent, checked and cleaned. A field that was not sent keeps its saved value. */
export function readLedgerCoaFields(body) {
  const fields = {};
  for (const [field, read] of Object.entries(LEDGER_READERS)) {
    if (body[field] !== undefined) fields[field] = read(body[field]);
  }
  return fields;
}

export function readMainGroup(value) {
  return readChoice(value, MAIN_GROUPS, 'main group', 'INVALID_MAIN_GROUP');
}

export function readSubGroupCode(value) {
  return cleanLine(readText(value, 'Sub-group code', 20, 'INVALID_SUB_GROUP_CODE')).toUpperCase();
}

export function assertMainGroupNature(mainGroup, nature, groupName) {
  if (mainGroup && MAIN_GROUP_NATURE[mainGroup] !== nature) {
    throw invalid(
      `Main group "${mainGroup}" belongs to ${MAIN_GROUP_NATURE[mainGroup]}, but "${groupName}" is a group of ${nature}. Choose a matching main group or leave it empty.`,
      'MAIN_GROUP_MISMATCH'
    );
  }
}
