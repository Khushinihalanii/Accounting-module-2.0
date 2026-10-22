import mongoose from 'mongoose';
import { env } from './env.js';

let isConnecting = false;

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
      serverSelectionTimeoutMS: 5000,
      connectTimeoutMS: 10000,
      autoIndex: true,
    });

    console.log('[Database] MongoDB connection established successfully.');
    return mongoose.connection;
  } catch (error) {
    console.error('[Database] MongoDB connection failed:', error.message);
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
      databaseName: mongoose.connection.name || 'fids_accounting_erp',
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
