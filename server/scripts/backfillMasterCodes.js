import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { runCodeBackfillAndVerify } from '../src/services/codeBackfillService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  await connectDB();

  try {
    const result = await runCodeBackfillAndVerify({ dryRun });
    console.log(JSON.stringify(result, null, 2));
  } finally {
    await disconnectDB();
  }
}

main().catch((err) => {
  console.error('Backfill failed:', err);
  process.exit(1);
});
