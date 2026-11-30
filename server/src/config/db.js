import dns from 'node:dns';
import mongoose from 'mongoose';
import { execSync } from 'child_process';
import { env } from './env.js';

try {
  dns.setDefaultResultOrder('ipv4first');
  dns.setServers(['8.8.8.8', '1.1.1.1']);
} catch {}

let connectionPromise = null;
let explicitDisconnect = false;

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

async function runStartupIndexMigrations() {
  try {
    const { migrateVoucherUniquenessIndex } = await import(
      '../services/voucherIndexMigrationService.js'
    );
    await migrateVoucherUniquenessIndex();
  } catch (migErr) {
    console.warn('[Database] Voucher index check warning:', migErr.message);
  }

  try {
    const { ensureMasterSequenceIndexes } = await import(
      '../services/codeGeneratorService.js'
    );
    await ensureMasterSequenceIndexes();
  } catch (seqErr) {
    console.warn('[Database] MasterSequence index check warning:', seqErr.message);
  }
}

export async function connectDB(uri = env.mongodbUri) {
  if (!uri) {
    throw new Error('MongoDB connection URI is not configured.');
  }

  explicitDisconnect = false;

  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  if (connectionPromise) {
    return connectionPromise;
  }

  connectionPromise = (async () => {
    try {
      // Mask credentials when logging
      const maskedUri = uri.replace(/\/\/[^@]+@/, '//***:***@');
      console.log(`[Database] Connecting to MongoDB (${maskedUri})...`);

      await mongoose.connect(uri, {
        serverSelectionTimeoutMS: 15000,
        connectTimeoutMS: 15000,
        autoIndex: true,
      });

      console.log(
        `[Database] MongoDB connection established successfully [Cluster/Host: ${mongoose.connection.host}, Database: ${mongoose.connection.name}].`
      );

      await runStartupIndexMigrations();

      return mongoose.connection;
    } catch (error) {
      if (uri.startsWith('mongodb+srv://')) {
        console.warn('[Database] Primary SRV connection failed. Attempting system DNS fallback resolution...');
        const fallbackUri = resolveSrvFallback(uri);
        if (fallbackUri) {
          try {
            await mongoose.connect(fallbackUri, {
              serverSelectionTimeoutMS: 15000,
              connectTimeoutMS: 15000,
              autoIndex: true,
            });
            console.log(
              `[Database] MongoDB connection established via fallback replica set URI [Cluster/Host: ${mongoose.connection.host}, Database: ${mongoose.connection.name}].`
            );
            await runStartupIndexMigrations();
            return mongoose.connection;
          } catch (fallbackError) {
            console.error('[Database] Fallback MongoDB connection also failed:', fallbackError.message);
          }
        }
      }
      console.error(`[Database] MongoDB connection error: ${error.message}`);
      throw error;
    }
  })().finally(() => {
    connectionPromise = null;
  });

  return connectionPromise;
}

export async function disconnectDB() {
  explicitDisconnect = true;
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    console.log('[Database] MongoDB connection closed.');
  }
}

export async function checkDbHealth() {
  const readyState = mongoose.connection.readyState;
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

let reconnectTimer = null;
mongoose.connection.on('disconnected', () => {
  console.warn('[Database] Mongoose event: Disconnected from cluster.');
  if (!explicitDisconnect && !reconnectTimer && env.mongodbUri) {
    reconnectTimer = setTimeout(async () => {
      reconnectTimer = null;
      if (mongoose.connection.readyState === 0) {
        console.warn('[Database] Attempting reconnect to MongoDB...');
        try {
          await connectDB();
        } catch (recErr) {
          console.warn('[Database] Reconnect attempt failed:', recErr.message);
        }
      }
    }, 5000);
  }
});
