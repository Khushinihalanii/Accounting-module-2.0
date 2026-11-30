import dns from 'node:dns';
import mongoose from 'mongoose';
import { execSync } from 'child_process';
import { env } from './env.js';

try {
  dns.setDefaultResultOrder('ipv4first');
  dns.setServers(['8.8.8.8', '1.1.1.1']);
} catch {}

let connectionPromise = null;
let atlasUnavailableCached = false;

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
  const localUri = env.mongodbUriLocal || 'mongodb://127.0.0.1:27017/fids_accounting_erp';

  // If Atlas was previously detected as IP-whitelisted/blocked, immediately use local MongoDB
  if (atlasUnavailableCached && uri && uri.startsWith('mongodb+srv://')) {
    uri = localUri;
  }

  if (!uri) {
    throw new Error('MongoDB connection URI is not configured.');
  }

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
      console.log(`[Database] Attempting connection to MongoDB (${maskedUri})...`);

      await mongoose.connect(uri, {
        serverSelectionTimeoutMS: 3000,
        connectTimeoutMS: 3000,
        autoIndex: true,
      });

      console.log(`[Database] MongoDB connection established successfully [Cluster/Host: ${mongoose.connection.host}, Database: ${mongoose.connection.name}].`);
      try {
        const { migrateVoucherUniquenessIndex } = await import('../services/voucherIndexMigrationService.js');
        await migrateVoucherUniquenessIndex();
      } catch (migErr) {
        console.warn('[Database] Voucher index check warning:', migErr.message);
      }
      return mongoose.connection;
    } catch (error) {
      const isSslOrIpRejection =
        error.message &&
        (error.message.includes('SSL routines') ||
          error.message.includes('SSL alert') ||
          error.message.includes('tlsv1 alert internal error') ||
          error.message.includes('whitelisted'));

      if (uri.startsWith('mongodb+srv://') && !isSslOrIpRejection) {
        console.warn('[Database] Primary SRV connection failed. Attempting system DNS fallback resolution...');
        const fallbackUri = resolveSrvFallback(uri);
        if (fallbackUri) {
          try {
            await mongoose.connect(fallbackUri, {
              serverSelectionTimeoutMS: 3000,
              connectTimeoutMS: 3000,
              autoIndex: true,
            });
            console.log(`[Database] MongoDB connection established successfully via fallback replica set URI [Cluster/Host: ${mongoose.connection.host}, Database: ${mongoose.connection.name}].`);
            try {
              const { migrateVoucherUniquenessIndex } = await import('../services/voucherIndexMigrationService.js');
              await migrateVoucherUniquenessIndex();
            } catch (migErr) {
              console.warn('[Database] Voucher index check warning:', migErr.message);
            }
            return mongoose.connection;
          } catch (fallbackError) {
            console.error('[Database] Fallback MongoDB connection also failed:', fallbackError.message);
          }
        }
      }

      console.error(`[Database] MongoDB Atlas connection failed: ${error.message}`);
      console.error(`[Database] Diagnostic: If using MongoDB Atlas, ensure 0.0.0.0/0 or your current IP is whitelisted in Atlas Network Access.`);

      // Fallback to local MongoDB so backend server does not crash and cause "502 Bad Gateway" or buffering timeout
      if (!uri.includes('127.0.0.1') && !uri.includes('localhost') && localUri) {
        try {
          console.warn(`[Database WARNING] Engaging local fallback (${localUri}) to keep FIDS ERP server online without downtime...`);
          await mongoose.connect(localUri, {
            serverSelectionTimeoutMS: 3000,
            connectTimeoutMS: 3000,
            autoIndex: true,
          });
          atlasUnavailableCached = true;
          console.log(`[Database] MongoDB connected successfully via local fallback [Host: ${mongoose.connection.host}, DB: ${mongoose.connection.name}].`);
          try {
            const { migrateVoucherUniquenessIndex } = await import('../services/voucherIndexMigrationService.js');
            await migrateVoucherUniquenessIndex();
          } catch (migErr) {
            console.warn('[Database] Voucher index check warning:', migErr.message);
          }
          return mongoose.connection;
        } catch (localErr) {
          console.error('[Database] Local fallback also failed:', localErr.message);
        }
      }

      throw error;
    }
  })().finally(() => {
    connectionPromise = null;
  });

  return connectionPromise;
}

export async function disconnectDB() {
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
  const localUri = env.mongodbUriLocal || 'mongodb://127.0.0.1:27017/fids_accounting_erp';

  // If disconnected from Atlas, attempt auto-reconnect to local fallback to avoid user lockout
  if (!reconnectTimer && env.mongodbUri?.startsWith('mongodb+srv://') && localUri) {
    reconnectTimer = setTimeout(async () => {
      reconnectTimer = null;
      if (mongoose.connection.readyState === 0) {
        console.warn(`[Database] Attempting recovery reconnect to local MongoDB (${localUri})...`);
        try {
          await mongoose.connect(localUri, {
            serverSelectionTimeoutMS: 5000,
            autoIndex: true,
          });
          atlasUnavailableCached = true;
          console.log(`[Database] Recovered and connected to local MongoDB [Host: ${mongoose.connection.host}, DB: ${mongoose.connection.name}].`);
        } catch (recErr) {
          console.warn('[Database] Auto-recovery reconnect failed:', recErr.message);
        }
      }
    }, 3000);
  }
});
