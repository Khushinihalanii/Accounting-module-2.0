import dns from 'node:dns';
import mongoose from 'mongoose';
import { execFileSync } from 'node:child_process';
import { env, getMongoTargetSummary } from './env.js';

if (!process.env.RENDER && !process.env.VERCEL && process.env.NODE_ENV !== 'production') {
  // Let Node.js use the OS DNS resolver and address order so IPv6/NAT64 networks work properly.
  // Direct SRV resolution fallback (resolveSrvFallback) handles networks where SRV lookups fail.
}

const READY_STATE_LABELS = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

const PING_CACHE_TTL_MS = 5000;
const PING_TIMEOUT_MS = 4000;
const RECONNECT_DELAYS_MS = [5000, 10000, 15000, 30000, 60000];

let connectionPromise = null;
let explicitDisconnect = false;
let reconnectTimer = null;
let activeUri = null;
let startupMigrationsDoneForUri = null;

const dbState = {
  lastErrorCategory: null,
  lastErrorMessage: null,
  lastErrorAt: 0,
  lastConnectedAt: null,
  lastDisconnectedAt: null,
  lastPingAt: 0,
  consecutivePingFailures: 0,
  reconnectAttempts: 0,
};

/**
 * Extracts nested error messages from MongooseServerSelectionError server topology maps safely.
 */
function extractTopologyErrors(err) {
  const parts = [err?.message, err?.cause?.message];
  const servers = err?.reason?.servers;
  if (servers && typeof servers.values === 'function') {
    for (const desc of servers.values()) {
      if (desc?.error?.message) parts.push(desc.error.message);
      if (desc?.error?.cause?.message) parts.push(desc.error.cause.message);
    }
  }
  return parts.filter(Boolean).join(' | ');
}

/**
 * Masks username and password in MongoDB connection strings before logging.
 */
export function maskMongoUri(uri) {
  if (!uri || typeof uri !== 'string') return '';
  return uri.replace(/\/\/([^/@]+)@/, '//***:***@');
}

/**
 * Classifies Mongoose/driver errors into safe operational diagnostic categories without exposing secrets.
 */
export function classifyDbError(err) {
  const msg = extractTopologyErrors(err) || String(err || '');
  const code = String(err?.code || err?.cause?.code || '');
  const lower = msg.toLowerCase();

  if (
    lower.includes('ssl alert number 80') ||
    lower.includes('tlsv1 alert internal error') ||
    lower.includes('whitelist') ||
    code === 'ERR_SSL_TLSV1_ALERT_INTERNAL_ERROR'
  ) {
    return {
      category: 'ATLAS_IP_NOT_WHITELISTED',
      message:
        'Database connection refused by MongoDB Atlas TLS check. Ensure your current network IP is whitelisted in Atlas Network Access.',
    };
  }

  if (lower.includes('authentication failed') || lower.includes('bad auth') || code === '18') {
    return {
      category: 'AUTH_FAILED',
      message: 'Database authentication failed. Please verify the configured database credentials.',
    };
  }

  if (
    lower.includes('enotfound') ||
    lower.includes('querysrv') ||
    lower.includes('eai_again') ||
    code === 'ENOTFOUND' ||
    code === 'EREFUSED'
  ) {
    return {
      category: 'DNS_RESOLUTION_FAILED',
      message: 'Unable to resolve the MongoDB host address via DNS. Check network connectivity.',
    };
  }

  if (lower.includes('econnrefused') || code === 'ECONNREFUSED') {
    return {
      category: 'CONNECTION_REFUSED',
      message:
        'Database connection refused by target MongoDB host. Ensure MongoDB is running or configured to point to MongoDB Atlas.',
    };
  }

  if (
    lower.includes('timed out') ||
    lower.includes('etimedout') ||
    lower.includes('server selection') ||
    err?.name === 'MongooseServerSelectionError'
  ) {
    return {
      category: 'DATABASE_TIMEOUT',
      message:
        'Database connection timed out while reaching MongoDB. If using MongoDB Atlas, verify IP whitelisting and network access.',
    };
  }

  return {
    category: 'CONNECTION_ERROR',
    message: 'Database connection is temporarily unavailable. Reconnection is in progress.',
  };
}

function recordDbError(err) {
  const classified = classifyDbError(err);
  const preserveRecentAtlasBlock =
    dbState.lastErrorCategory === 'ATLAS_IP_NOT_WHITELISTED' &&
    Date.now() - dbState.lastErrorAt < 20000 &&
    (classified.category === 'DATABASE_TIMEOUT' || classified.category === 'CONNECTION_ERROR');

  if (!preserveRecentAtlasBlock) {
    dbState.lastErrorCategory = classified.category;
    dbState.lastErrorMessage = classified.message;
  }
  dbState.lastErrorAt = Date.now();
  return {
    category: dbState.lastErrorCategory || classified.category,
    message: dbState.lastErrorMessage || classified.message,
  };
}

function getEffectiveUri(uriOverride) {
  const raw = uriOverride || activeUri || process.env.MONGODB_URI || env.mongodbUri || '';
  return typeof raw === 'string' ? raw.trim() : '';
}

async function resolveSrvFallback(uri) {
  if (!uri || !uri.startsWith('mongodb+srv://')) return null;
  const match = uri.match(/^mongodb\+srv:\/\/([^@]+)@([^/?]+)(\/[^?]*)?(\?.*)?$/);
  if (!match) return null;
  const [, auth, host, db = '', query = ''] = match;
  try {
    let hosts = [];
    try {
      const records = await Promise.race([
        dns.promises.resolveSrv(`_mongodb._tcp.${host}`),
        new Promise((_, reject) => setTimeout(() => reject(new Error('SRV timeout')), 4000)),
      ]);
      hosts = (records || []).map((r) => `${String(r.name).replace(/\.$/, '')}:${r.port || 27017}`);
    } catch {
      if (process.platform === 'win32' && /^[A-Za-z0-9.-]+$/.test(host)) {
        const out = execFileSync('nslookup', ['-type=SRV', `_mongodb._tcp.${host}`], {
          timeout: 4000,
          shell: false,
        }).toString();
        const lines = out.split(/\r?\n/);
        for (const line of lines) {
          const m = line.match(/svr hostname\s*=\s*([^\s]+)/i);
          if (m) hosts.push(m[1].replace(/\.$/, '') + ':27017');
        }
      }
    }
    if (hosts.length === 0) return null;
    const searchParams = new URLSearchParams(query.startsWith('?') ? query.slice(1) : query);
    if (!searchParams.has('ssl') && !searchParams.has('tls')) searchParams.set('tls', 'true');
    if (!searchParams.has('authSource')) searchParams.set('authSource', 'admin');
    return `mongodb://${auth}@${hosts.join(',')}${db || '/'}?${searchParams.toString()}`;
  } catch {
    return null;
  }
}

async function runStartupIndexMigrations(targetUri) {
  if (startupMigrationsDoneForUri === targetUri) {
    return;
  }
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

  try {
    const { ensureDefaultRoles } = await import(
      '../services/bootstrapService.js'
    );
    await ensureDefaultRoles();
  } catch (roleSyncErr) {
    console.warn('[Database] Default role sync warning:', roleSyncErr.message);
  }

  try {
    if (process.env.SKIP_PARTY_SYNC_ON_BOOT !== 'true') {
      const { reconcileExistingPartyAccounts } = await import(
        '../services/partySyncService.js'
      );
      const syncSummary = await reconcileExistingPartyAccounts();
      const totalChanged =
        syncSummary.createdCustomers +
        syncSummary.createdVendors +
        syncSummary.linkedExistingCustomers +
        syncSummary.linkedExistingVendors;
      if (totalChanged > 0) {
        console.log(
          `[Party Sync Migration] Reconciled existing accounts -> Created: ${syncSummary.createdCustomers} customer(s), ${syncSummary.createdVendors} vendor(s); Linked: ${syncSummary.linkedExistingCustomers} customer(s), ${syncSummary.linkedExistingVendors} vendor(s).`
        );
      }
    }
  } catch (partySyncErr) {
    console.warn('[Database] Existing party-ledger reconciliation warning:', partySyncErr.message);
  }

  startupMigrationsDoneForUri = targetUri;
}

/**
 * Schedules a bounded-backoff background reconnect attempt when disconnected unexpectedly.
 */
export function scheduleReconnect() {
  const uri = getEffectiveUri();
  if (explicitDisconnect || !uri || reconnectTimer || connectionPromise) {
    return;
  }
  if (mongoose.connection.readyState === 1 || mongoose.connection.readyState === 2) {
    return;
  }
  // Authentication errors require valid credentials before retrying automatically
  if (dbState.lastErrorCategory === 'AUTH_FAILED') {
    return;
  }

  const delayIdx = Math.min(dbState.reconnectAttempts, RECONNECT_DELAYS_MS.length - 1);
  const delayMs = RECONNECT_DELAYS_MS[delayIdx];
  dbState.reconnectAttempts += 1;

  console.warn(
    `[Database] Scheduling reconnect attempt #${dbState.reconnectAttempts} in ${Math.round(delayMs / 1000)}s...`
  );

  reconnectTimer = setTimeout(async () => {
    reconnectTimer = null;
    if (explicitDisconnect || mongoose.connection.readyState === 1 || connectionPromise) {
      return;
    }
    console.warn(`[Database] Attempting reconnect to MongoDB (#${dbState.reconnectAttempts})...`);
    try {
      await connectDB(uri);
    } catch (recErr) {
      console.warn('[Database] Reconnect attempt failed:', recErr.message);
      scheduleReconnect();
    }
  }, delayMs);

  // Do not block Node.js process exit if running scripts or tests
  if (typeof reconnectTimer.unref === 'function') {
    reconnectTimer.unref();
  }
}

function clearReconnectTimer() {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
}

/**
 * Verifies the live MongoDB connection cleanly, preventing stale readyState === 1 false positives.
 */
export async function verifyDbReady({ activePing = false, timeoutMs = PING_TIMEOUT_MS } = {}) {
  const readyState = mongoose.connection.readyState;
  if (readyState !== 1 || !mongoose.connection.db) {
    return false;
  }

  const isCacheFresh = Date.now() - dbState.lastPingAt < PING_CACHE_TTL_MS;
  if (!activePing && isCacheFresh) {
    return true;
  }

  let timeoutId = null;
  try {
    await Promise.race([
      mongoose.connection.db.admin().ping(),
      new Promise((_, reject) => {
        timeoutId = setTimeout(() => reject(new Error('MongoDB ping timed out.')), timeoutMs);
      }),
    ]);
    dbState.lastPingAt = Date.now();
    dbState.consecutivePingFailures = 0;
    dbState.lastErrorCategory = null;
    dbState.lastErrorMessage = null;
    return true;
  } catch (pingErr) {
    const classified = classifyDbError(pingErr);
    dbState.lastPingAt = 0;
    dbState.consecutivePingFailures += 1;
    dbState.lastErrorCategory = classified.category;
    dbState.lastErrorMessage = classified.message;
    console.error('[Database] Stale or broken connection detected during ping:', pingErr.message);

    // Tear down broken socket cleanly after repeated failed pings or explicit disconnects
    if (!explicitDisconnect && dbState.consecutivePingFailures >= 2) {
      mongoose.disconnect().catch(() => {});
      scheduleReconnect();
    }
    return false;
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

/**
 * Returns non-sensitive readiness snapshot for middleware diagnostics.
 */
export function getDbReadinessInfo() {
  const readyState = mongoose.connection.readyState;
  return {
    readyState,
    status: READY_STATE_LABELS[readyState] || 'unknown',
    isConnecting: Boolean(connectionPromise) || readyState === 2,
    explicitDisconnect,
    lastErrorCategory: dbState.lastErrorCategory,
    lastErrorMessage: dbState.lastErrorMessage,
    lastConnectedAt: dbState.lastConnectedAt,
    lastDisconnectedAt: dbState.lastDisconnectedAt,
    reconnectAttempts: dbState.reconnectAttempts,
  };
}

/**
 * Waits briefly if a connection attempt is already in flight.
 */
export async function waitForInFlightConnection(maxWaitMs = 1500) {
  if (!connectionPromise) {
    return verifyDbReady({ activePing: false });
  }
  let timer = null;
  try {
    await Promise.race([
      connectionPromise.catch(() => null),
      new Promise((resolve) => {
        timer = setTimeout(resolve, maxWaitMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
  return verifyDbReady({ activePing: false });
}

export async function connectDB(uri = getEffectiveUri()) {
  const normalizedUri = typeof uri === 'string' ? uri.trim() : '';
  if (!normalizedUri) {
    throw new Error('MongoDB connection URI is not configured.');
  }
  if (!/^mongodb(?:\+srv)?:\/\//i.test(normalizedUri)) {
    throw new Error('MongoDB connection URI must start with mongodb:// or mongodb+srv://.');
  }

  explicitDisconnect = false;
  activeUri = normalizedUri;
  clearReconnectTimer();

  // Single-flight guard must run before async readyState checks
  if (connectionPromise) {
    return connectionPromise;
  }

  if (mongoose.connection.readyState === 1) {
    const alive = await verifyDbReady({ activePing: true });
    if (alive) {
      return mongoose.connection;
    }
    await mongoose.disconnect().catch(() => {});
  }

  const target = getMongoTargetSummary(normalizedUri);
  const isLocalHost = ['127.0.0.1', 'localhost', '::1'].includes(String(target.host || '').toLowerCase());
  const connectOptions = {
    serverSelectionTimeoutMS: 8000,
    connectTimeoutMS: 8000,
    socketTimeoutMS: 45000,
    heartbeatFrequencyMS: 10000,
    maxPoolSize: process.env.VERCEL ? 5 : 20,
    autoIndex: env.nodeEnv !== 'production',
    ...(target.isAtlas || (!isLocalHost && target.isTls) ? { tls: true } : {}),
  };

  connectionPromise = (async () => {
    try {
      console.log(
        `[Database] Connecting to MongoDB [Host: ${target.host}, Database: ${target.databaseName}, TLS: ${target.isTls ? 'enabled' : 'disabled'}, Atlas: ${target.isAtlas ? 'yes' : 'no'}]...`
      );

      await mongoose.connect(normalizedUri, connectOptions);

      dbState.lastConnectedAt = new Date().toISOString();
      dbState.lastPingAt = Date.now();
      dbState.consecutivePingFailures = 0;
      dbState.reconnectAttempts = 0;
      dbState.lastErrorCategory = null;
      dbState.lastErrorMessage = null;

      console.log(
        `[Database] Connection status: CONNECTED | Host: ${mongoose.connection.host} | Database: ${mongoose.connection.name}`
      );

      await runStartupIndexMigrations(normalizedUri);
      return mongoose.connection;
    } catch (error) {
      const classified = recordDbError(error);

      if (normalizedUri.startsWith('mongodb+srv://') && classified.category === 'DNS_RESOLUTION_FAILED') {
        console.warn('[Database] Primary SRV DNS resolution failed. Attempting direct SRV fallback resolution...');
        const fallbackUri = await resolveSrvFallback(normalizedUri);
        if (fallbackUri) {
          try {
            await mongoose.connect(fallbackUri, connectOptions);
            dbState.lastConnectedAt = new Date().toISOString();
            dbState.lastPingAt = Date.now();
            dbState.consecutivePingFailures = 0;
            dbState.reconnectAttempts = 0;
            dbState.lastErrorCategory = null;
            dbState.lastErrorMessage = null;

            console.log(
              `[Database] Connection status: CONNECTED (SRV resolved) | Host: ${mongoose.connection.host} | Database: ${mongoose.connection.name}`
            );
            await runStartupIndexMigrations(normalizedUri);
            return mongoose.connection;
          } catch (fallbackError) {
            const classifiedFallback = recordDbError(fallbackError);
            console.error(
              `[Database] Connection status: ERROR (${classifiedFallback.category}) | Host: ${target.host} | Database: ${target.databaseName} | Error: ${maskMongoUri(fallbackError.message)}`
            );
          }
        }
      }

      dbState.lastPingAt = 0;
      console.error(
        `[Database] Connection status: ERROR (${classified.category}) | Host: ${target.host} | Database: ${target.databaseName} | Error: ${maskMongoUri(error.message)}`
      );
      throw error;
    }
  })().finally(() => {
    connectionPromise = null;
  });

  return connectionPromise;
}

export async function disconnectDB() {
  explicitDisconnect = true;
  clearReconnectTimer();
  dbState.lastPingAt = 0;
  startupMigrationsDoneForUri = null;
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    console.log('[Database] MongoDB connection closed.');
  }
}

export async function checkDbHealth() {
  const readyState = mongoose.connection.readyState;

  if (readyState !== 1) {
    return {
      status: READY_STATE_LABELS[readyState] || 'unknown',
      connected: false,
      lastConnectedAt: dbState.lastConnectedAt,
      lastDisconnectedAt: dbState.lastDisconnectedAt,
      lastErrorCategory: dbState.lastErrorCategory,
      lastErrorMessage: dbState.lastErrorMessage,
      reconnectAttempts: dbState.reconnectAttempts,
    };
  }

  const pingOk = await verifyDbReady({ activePing: true });
  if (pingOk) {
    return {
      status: 'connected',
      connected: true,
      databaseName: mongoose.connection.name,
      host: mongoose.connection.host,
      lastConnectedAt: dbState.lastConnectedAt,
      lastErrorCategory: null,
      lastErrorMessage: null,
      reconnectAttempts: dbState.reconnectAttempts,
    };
  }

  return {
    status: 'error',
    connected: false,
    lastConnectedAt: dbState.lastConnectedAt,
    lastDisconnectedAt: dbState.lastDisconnectedAt,
    lastErrorCategory: dbState.lastErrorCategory || 'CONNECTION_ERROR',
    lastErrorMessage: dbState.lastErrorMessage || 'Database health ping failed.',
    reconnectAttempts: dbState.reconnectAttempts,
  };
}

mongoose.connection.on('connecting', () => {
  console.log('[Database] Mongoose event: Connecting to cluster...');
});

mongoose.connection.on('connected', () => {
  dbState.lastConnectedAt = new Date().toISOString();
  dbState.lastPingAt = Date.now();
  dbState.reconnectAttempts = 0;
  dbState.lastErrorCategory = null;
  dbState.lastErrorMessage = null;
  console.log('[Database] Mongoose event: Connected to cluster.');
});

mongoose.connection.on('reconnected', () => {
  dbState.lastConnectedAt = new Date().toISOString();
  dbState.lastPingAt = Date.now();
  dbState.reconnectAttempts = 0;
  dbState.lastErrorCategory = null;
  dbState.lastErrorMessage = null;
  clearReconnectTimer();
  console.log('[Database] Mongoose event: Reconnected to cluster.');
});

mongoose.connection.on('disconnecting', () => {
  console.warn('[Database] Mongoose event: Disconnecting from cluster...');
});

mongoose.connection.on('error', (err) => {
  const classified = recordDbError(err);
  console.error(`[Database] Mongoose event: Connection error (${classified.category}):`, err.message);
});

mongoose.connection.on('disconnected', () => {
  dbState.lastDisconnectedAt = new Date().toISOString();
  dbState.lastPingAt = 0;
  console.warn('[Database] Mongoose event: Disconnected from cluster.');
  scheduleReconnect();
});

mongoose.connection.on('close', () => {
  dbState.lastPingAt = 0;
  console.warn('[Database] Mongoose event: Connection closed.');
});
