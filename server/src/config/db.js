import dns from 'node:dns';
import mongoose from 'mongoose';
import { execSync } from 'child_process';
import { env } from './env.js';

try {
  dns.setDefaultResultOrder('ipv4first');
  dns.setServers(['8.8.8.8', '1.1.1.1']);
} catch {}

let isConnecting = false;

function resolveSrvFallback(uri) {
  if (!uri || !uri.startsWith('mongodb+srv://')) return null;
  const match = uri.match(/^mongodb\+srv:\/\/([^@]+)@([^/?]+)(\/[^?]*)?(\?.*)?$/);
  if (!match) return null;
  const [, auth, host, db = '', query = ''] = match;
  try {
    const out = execSync(`nslookup -type=SRV _mongodb._tcp.${host}`, { timeout: 5000 }).toString();
    const hosts = [];
    const lines = out.split(/\r?\n/);
    for (const line of lines) {
      const m = line.match(/svr hostname\s*=\s*([^\s]+)/i);
      if (m) hosts.push(m[1].replace(/\.$/, '') + ':27017');
    }
    if (hosts.length === 0) return null;
    const searchParams = new URLSearchParams(query.startsWith('?') ? query.slice(1) : query);
    if (!searchParams.has('ssl')) searchParams.set('ssl', 'true');
    if (!searchParams.has('authSource')) searchParams.set('authSource', 'admin');
    return `mongodb://${auth}@${hosts.join(',')}${db || '/'}?${searchParams.toString()}`;
  } catch {
    return null;
  }
}

export async function connectDB(uri = env.mongodbUri) {
  if (!uri) {
    throw new Error('MongoDB connection URI is not configured.');
  }

  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  if (isConnecting) {
    return;
  }

  isConnecting = true;

  try {
    // Mask credentials when logging
    const maskedUri = uri.replace(/\/\/[^@]+@/, '//***:***@');
    console.log(`[Database] Attempting connection to MongoDB (${maskedUri})...`);

    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 10000,
      connectTimeoutMS: 10000,
      autoIndex: true,
    });

    console.log(`[Database] MongoDB connection established successfully [Cluster/Host: ${mongoose.connection.host}, Database: ${mongoose.connection.name}].`);
    try {
      const { migrateVoucherUniquenessIndex } = await import('../services/voucherIndexMigrationService.js');
      await migrateVoucherUniquenessIndex();
    } catch (migErr) {
      console.warn('[Database] Voucher index check warning:', migErr.message);
    }
    try {
      const { ensureMasterSequenceIndexes } = await import('../services/codeGeneratorService.js');
      await ensureMasterSequenceIndexes();
    } catch (seqErr) {
      console.warn('[Database] MasterSequence index check warning:', seqErr.message);
    }
    return mongoose.connection;
  } catch (error) {
    if (uri.startsWith('mongodb+srv://')) {
      console.warn('[Database] Primary SRV connection failed. Attempting system DNS fallback resolution...');
      const fallbackUri = resolveSrvFallback(uri);
      if (fallbackUri) {
        try {
          await mongoose.connect(fallbackUri, {
            serverSelectionTimeoutMS: 10000,
            connectTimeoutMS: 10000,
            autoIndex: true,
          });
          console.log(`[Database] MongoDB connection established successfully via fallback replica set URI [Cluster/Host: ${mongoose.connection.host}, Database: ${mongoose.connection.name}].`);
          try {
            const { migrateVoucherUniquenessIndex } = await import('../services/voucherIndexMigrationService.js');
            await migrateVoucherUniquenessIndex();
          } catch (migErr) {
            console.warn('[Database] Voucher index check warning:', migErr.message);
          }
          try {
            const { ensureMasterSequenceIndexes } = await import('../services/codeGeneratorService.js');
            await ensureMasterSequenceIndexes();
          } catch (seqErr) {
            console.warn('[Database] MasterSequence index check warning:', seqErr.message);
          }
          return mongoose.connection;
        } catch (fallbackError) {
          console.error('[Database] Fallback MongoDB connection also failed:', fallbackError.message);
        }
      }
    }
    console.error(`[Database] MongoDB Atlas connection failed: ${error.message}`);
    console.error(`[Database] Diagnostic: If using MongoDB Atlas, ensure your IP is whitelisted in Atlas Network Access.`);
    throw error;
  } finally {
    isConnecting = false;
  }
}

export async function disconnectDB() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    console.log('[Database] MongoDB connection closed.');
  }
}

export async function checkDbHealth() {
  const readyState = mongoose.connection.readyState;
  // readyState: 0 = disconnected, 1 = connected, 2 = connecting, 3 = disconnecting
  const states = {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting',
  };

  if (readyState !== 1) {
    return {
      status: states[readyState] || 'unknown',
      connected: false,
    };
  }

  try {
    // Perform a lightweight ping operation
    if (mongoose.connection.db) {
      await mongoose.connection.db.admin().ping();
    }
    return {
      status: 'connected',
      connected: true,
      databaseName: mongoose.connection.name,
      host: mongoose.connection.host,
    };
  } catch (pingError) {
    return {
      status: 'error',
      connected: false,
      message: pingError.message,
    };
  }
}

mongoose.connection.on('connected', () => {
  console.log('[Database] Mongoose event: Connected to cluster.');
});

mongoose.connection.on('error', (err) => {
  console.error('[Database] Mongoose event: Connection error:', err.message);
});

mongoose.connection.on('disconnected', () => {
  console.warn('[Database] Mongoose event: Disconnected from cluster.');
});
