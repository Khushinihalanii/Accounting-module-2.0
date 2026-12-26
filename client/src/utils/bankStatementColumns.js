const WITHDRAWAL = /\b(debits?|withdrawals?|withdrawn|dr|money out|paid out)\b/;
const DEPOSIT = /\b(credits?|deposits?|cr|money in|paid in)\b/;

/**
 * Finds which column of a bank statement holds what, matching whole words only
 * ("cr" must not match "Description"). Columns that are not in the file are ''.
 */
export function detectStatementColumns(headers) {
  const columns = headers.map((name) => ({
    name,
    text: name.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).join(' '),
  }));
  const used = new Set();
  const pick = (matches) => {
    const found = columns.find((c) => c.name && !used.has(c.name) && matches(c.text));
    if (found) used.add(found.name);
    return found?.name || '';
  };

  const date = pick((t) => /\bdate\b/.test(t)) || headers[0] || '';
  used.add(date);
  // A "Dr/Cr" column says which side an amount is on; it is not an amount itself
  const type = pick((t) => (WITHDRAWAL.test(t) && DEPOSIT.test(t)) || /^(transaction |txn )?type$/.test(t));
  const withdrawal = pick((t) => WITHDRAWAL.test(t));
  const deposit = pick((t) => DEPOSIT.test(t));
  const balance = pick((t) => /\b(balance|bal)\b/.test(t));
  const amount = !withdrawal && !deposit ? pick((t) => /\b(amount|amt)\b/.test(t)) : '';
  const referenceNumber = pick((t) => /\b(ref|reference|cheque|chq|utr|trans id|transaction id|instrument)\b/.test(t));
  const narration = pick((t) => /\b(narration|description|desc|particulars?|remarks?|details?)\b/.test(t));

  return { date, narration, referenceNumber, withdrawal, deposit, balance, amount, type };
}
