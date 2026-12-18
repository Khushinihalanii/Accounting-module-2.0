const isDryRun = process.argv.includes('--dry-run');
process.env.SKIP_PARTY_SYNC_ON_BOOT = 'true';

const { connectDB, disconnectDB } = await import('../config/db.js');
const { reconcileExistingPartyAccounts } = await import('../services/partySyncService.js');

async function main() {
  try {
    await connectDB();
    const summary = await reconcileExistingPartyAccounts(null, { dryRun: isDryRun });
    console.log('[Party Reconciliation Result]', JSON.stringify(summary, null, 2));
  } finally {
    await disconnectDB();
  }
}

main().catch((err) => {
  console.error('[Party Reconciliation Failed]', err);
  process.exit(1);
});
