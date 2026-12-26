/**
 * Gives every supplier and buyer saved earlier its ledger in the Chart of Accounts.
 *
 *   node src/scripts/reconcilePartyLedgers.js                      report only, nothing is changed
 *   node src/scripts/reconcilePartyLedgers.js --company=<id>       one company
 *   node src/scripts/reconcilePartyLedgers.js --company=<id> --apply   make the changes
 *
 * Existing ledgers are linked where they match; a ledger is created only when none matches.
 * Doubtful cases are listed under "review" and are never changed. No ledger or party is deleted.
 */
import mongoose from 'mongoose';
import Company from '../models/Company.js';
import { env, getMongoTargetSummary } from '../config/env.js';
import { reconcilePartyLedgers } from '../services/partyLedgerService.js';

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const companyId = args.find((arg) => arg.startsWith('--company='))?.split('=')[1] || '';
const unknown = args.filter((arg) => arg !== '--apply' && !arg.startsWith('--company='));

async function main() {
  if (unknown.length) throw new Error(`Unknown option: ${unknown.join(', ')}`);
  if (companyId && !mongoose.Types.ObjectId.isValid(companyId)) throw new Error('--company needs a valid company id.');
  if (apply && !companyId) throw new Error('--apply works on one company at a time. Add --company=<id>.');

  // Connects directly, so none of the server's start-up steps run
  const uri = process.env.MONGODB_URI || env.mongodbUri;
  const target = getMongoTargetSummary(uri);
  await mongoose.connect(uri, { autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 8000 });
  console.log(`Database: ${target.databaseName}. Mode: ${apply ? 'APPLY CHANGES' : 'REPORT ONLY'}`);

  const companies = await Company.find(companyId ? { _id: companyId } : {}).select('name').sort({ name: 1 }).lean();
  if (!companies.length) throw new Error('No company found.');
  for (const company of companies) {
    const report = await reconcilePartyLedgers(company._id, { dryRun: !apply });
    console.log(`\n=== ${company.name} (${company._id})`);
    console.log(
      `Checked ${report.checked} | already linked ${report.alreadyLinked} | ${apply ? 'linked' : 'to link'} ${report.linked.length} | ` +
        `${apply ? 'created' : 'to create'} ${report.created.length} | inactive ${report.skippedInactive.length} | ` +
        `review ${report.review.length} | errors ${report.errors.length}`
    );
    for (const list of ['linked', 'created', 'skippedInactive', 'review', 'errors']) {
      for (const row of report[list]) console.log(`  [${list}] ${JSON.stringify(row)}`);
    }
    const { Dr, Cr } = report.openingBalancesAdded;
    if (Dr || Cr) console.log(`  Opening balances on new ledgers: ${Dr} Dr, ${Cr} Cr`);
  }
}

main()
  .catch((err) => {
    console.error('Reconciliation stopped:', err.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
