import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load .env from server root; override shell-level stale values outside automated test runs
dotenv.config({
  path: path.resolve(__dirname, '../../.env'),
  override: process.env.NODE_ENV !== 'test' && !process.env.MONGODB_URI_TEST,
});

const requiredEnvVars = ['MONGODB_URI', 'JWT_SECRET'];

export function getMongoTargetSummary(uri = process.env.MONGODB_URI || '') {
  if (!uri || typeof uri !== 'string') {
    return { host: 'unconfigured', databaseName: 'unconfigured', isAtlas: false, isTls: false };
  }
  const match = uri.match(/^(mongodb(?:\+srv)?):\/\/(?:[^@]+@)?([^/?]+)\/([^?]*)/i);
  const protocol = match ? match[1].toLowerCase() : '';
  const hostsRaw = match ? match[2] : 'unknown';
  const primaryHost = hostsRaw.split(',')[0].replace(/:\d+$/, '');
  const databaseName = match && match[3] ? match[3].replace(/^\/+/, '') : 'default';
  const isAtlas = hostsRaw.includes('mongodb.net') || protocol === 'mongodb+srv';
  const isTls = protocol === 'mongodb+srv' || /[?&](?:ssl|tls)=true/i.test(uri);
  return { host: primaryHost, databaseName, isAtlas, isTls };
}

export function validateEnv() {
  const missing = requiredEnvVars.filter((key) => !process.env[key]);
  if (missing.length > 0) {
    const errorMsg = `FATAL CONFIGURATION ERROR: Missing required environment variable(s): ${missing.join(', ')}`;
    console.error(errorMsg);
    throw new Error(errorMsg);
  }
  const target = getMongoTargetSummary(process.env.MONGODB_URI);
  if (!target.databaseName || target.databaseName === 'default') {
    throw new Error('FATAL CONFIGURATION ERROR: MONGODB_URI must explicitly specify the target database name.');
  }
}

export function isBreederTestMastersEnabled() {
  return process.env.BREEDER_ALLOW_TEST_MASTERS !== 'false';
}

export const env = {
  port: parseInt(process.env.PORT, 10) || 5000,
  nodeEnv: process.env.NODE_ENV || 'development',
  mongodbUri: process.env.MONGODB_URI,
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  jwtSecret: process.env.JWT_SECRET,
  sessionSecret: process.env.SESSION_SECRET || 'fids_session_secret_default_fallback_2026',
  superAdminSetupKey: process.env.SUPER_ADMIN_SETUP_KEY || '',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '24h',
  breederAllowTestMasters: isBreederTestMastersEnabled(),
};
