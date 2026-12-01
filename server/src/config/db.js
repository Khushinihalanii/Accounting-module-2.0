import mongoose from 'mongoose';
import { env } from './env.js';

let connectionPromise = null;
let reconnectTimer = null;
let manualDisconnect = false;

export async function connectDB(uri = env.mongodbUri) {
  manualDisconnect = false;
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
      console.log(`[Database] Connecting to MongoDB (${maskedUri})...`);

      await mongoose.connect(uri, {
        serverSelectionTimeoutMS: 15000,
        connectTimeoutMS: 15000,
        autoIndex: true,
      });

      console.log(
        `[Database] MongoDB connection established successfully [Cluster/Host: ${mongoose.connection.host}, Database: ${mongoose.connection.name}].`
      );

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

      return mongoose.connection;
    } catch (error) {
      console.error(`[Database] MongoDB connection error: ${error.message}`);
      throw error;
    }
  })().finally(() => {
    connectionPromise = null;
  });

  return connectionPromise;
}

export async function disconnectDB() {
  manualDisconnect = true;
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

mongoose.connection.on('disconnected', () => {
  console.warn('[Database] Mongoose event: Disconnected from cluster.');
  if (!manualDisconnect && !reconnectTimer && env.mongodbUri) {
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
