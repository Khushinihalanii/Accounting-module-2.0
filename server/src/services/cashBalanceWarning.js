import AccountingGroup from '../models/AccountingGroup.js';
import Ledger from '../models/Ledger.js';
import { enrichLedgerWithBalances, getLedgerVoucherMovements } from './ledgerService.js';

async function isCashLedger(companyId, ledger) {
  if (ledger.accountType === 'Cash') return true;
  let groupId = ledger.group;
  for (let depth = 0; groupId && depth < 20; depth++) {
    const group = await AccountingGroup.findOne({ _id: groupId, company: companyId }).select('name parent').lean();
    if (!group) return false;
    if (/^cash[-\s]?in[-\s]?hand$/i.test(group.name.trim())) return true;
    groupId = group.parent;
  }
  return false;
}

/**
 * Messages for cash ledgers that this posted voucher leaves below zero. Physical cash cannot be
 * negative, so it usually means a missing receipt or a wrong amount. The voucher stays posted.
 */
export async function getNegativeCashWarnings(companyId, voucher) {
  if (voucher?.status !== 'posted') return [];
  try {
    const paidFrom = (voucher.entries || [])
      .filter((entry) => entry.type === 'Cr')
      .map((entry) => String(entry.ledger?._id || entry.ledger));
    const ledgers = await Ledger.find({ company: companyId, _id: { $in: paidFrom } })
      .select('name group accountType openingBalance openingBalanceType')
      .lean();

    const warnings = [];
    for (const ledger of ledgers) {
      if (!(await isCashLedger(companyId, ledger))) continue;
      const movements = await getLedgerVoucherMovements(companyId, { ledgerIds: [ledger._id] });
      const { closingSignedBalance } = enrichLedgerWithBalances(ledger, movements);
      if (closingSignedBalance < 0) {
        const amount = Math.abs(closingSignedBalance).toLocaleString('en-IN', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        });
        warnings.push({
          ledgerId: ledger._id,
          ledgerName: ledger.name,
          balance: closingSignedBalance,
          message: `"${ledger.name}" is now negative by ₹${amount}. Check for a missing receipt or a wrong amount.`,
        });
      }
    }
    return warnings;
  } catch (err) {
    console.warn('Could not check the cash balance:', err.message);
    return [];
  }
}
