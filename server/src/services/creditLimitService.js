import Ledger from '../models/Ledger.js';
import { checkCreditLimit, getTradePartyNature, recordCreditLimitOverride } from './outstandingService.js';

/**
 * Apply party credit limits to the entries of a voucher that is about to be posted.
 * Amounts are summed per ledger, so splitting a sale over several rows does not avoid the limit.
 *
 * @param {string|ObjectId} companyId
 * @param {Array<{ledger: any, type: 'Dr'|'Cr', amount: number}>} entries
 * @param {object} options
 * @param {Date} [options.voucherDate]
 * @param {string|ObjectId} [options.excludeVoucherId] - posted voucher that these entries replace
 * @param {{requested?: boolean, reason?: string, permitted?: boolean}} [options.override]
 * @returns {Promise<{warnings: Array, overrides: Array<{ledgerId, amount, check, reason}>}>}
 *   `overrides` must be written with recordCreditLimitOverride once the voucher is saved.
 */
export async function enforceCreditLimits(
  companyId,
  entries = [],
  { voucherDate = new Date(), excludeVoucherId = null, override = {} } = {}
) {
  const warnings = [];
  const overrides = [];

  const netDrByLedger = new Map();
  for (const entry of entries || []) {
    const ledgerId = entry?.ledger?._id || entry?.ledger;
    if (!ledgerId) continue;
    const amount = Number(entry.amount) || 0;
    const key = String(ledgerId);
    netDrByLedger.set(key, (netDrByLedger.get(key) || 0) + (entry.type === 'Cr' ? -amount : amount));
  }
  if (netDrByLedger.size === 0) return { warnings, overrides };

  const limitedLedgers = await Ledger.find({
    _id: { $in: [...netDrByLedger.keys()] },
    company: companyId,
    creditLimit: { $gt: 0 },
  })
    .select('accountType group')
    .lean();

  for (const ledger of limitedLedgers) {
    const nature = await getTradePartyNature(ledger);
    if (!nature) continue;
    const netDr = netDrByLedger.get(String(ledger._id));
    const increase = Math.round((nature === 'payable' ? -netDr : netDr) * 100) / 100;
    if (increase <= 0) continue;

    const check = await checkCreditLimit(companyId, ledger._id, increase, voucherDate, { excludeVoucherId });
    if (!check.requiresOverride) {
      if (check.warning) warnings.push(check);
      continue;
    }

    const reason = String(override?.reason || '').trim();
    let refusal = '';
    if (!check.allowCreditOverride) {
      refusal = 'Overriding the limit is switched off for this party.';
    } else if (!override?.requested || !reason) {
      refusal = 'An authorized override with reason is required to post this transaction.';
    } else if (!override.permitted) {
      refusal = 'You do not have permission to override credit limits.';
    }
    if (refusal) {
      const err = new Error(
        `Credit limit exceeded for "${check.ledgerName}". Limit: ₹${check.creditLimit}, Current Outstanding: ₹${check.currentOutstanding}, Projected: ₹${check.projectedOutstanding}, Exceeded by: ₹${check.exceededAmount}. ${refusal}`
      );
      err.code = 'CREDIT_LIMIT_EXCEEDED';
      err.statusCode = 400;
      err.creditLimitDetails = check;
      throw err;
    }

    overrides.push({ ledgerId: ledger._id, amount: increase, check, reason });
  }

  return { warnings, overrides };
}

export { recordCreditLimitOverride };
export default enforceCreditLimits;
