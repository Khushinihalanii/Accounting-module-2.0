import dotenv from 'dotenv';
import crypto from 'node:crypto';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load .env from server root; never override production, Render, or automated test env vars
dotenv.config({
  path: path.resolve(__dirname, '../../.env'),
  override:
    process.env.NODE_ENV !== 'production' &&
    process.env.NODE_ENV !== 'test' &&
    !process.env.MONGODB_URI_TEST &&
    !process.env.RENDER,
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

export function parseOriginList(...values) {
  return Array.from(
    new Set(
      values
        .flatMap((v) => String(v || '').split(','))
        .map((origin) => origin.trim().replace(/\/+$/, ''))
        .filter(Boolean)
    )
  );
}

/**
 * Super Admin creation over HTTP exists only for the automated test suite.
 * It is off by default, always off in production, and validateEnv() refuses to
 * start a real server while the flag is set. Use `npm run setup:admin` instead.
 */
export function isTestOnlyWebSuperAdminSetupEnabled() {
  return (
    process.env.TEST_ONLY_WEB_SUPER_ADMIN_SETUP === 'true' &&
    process.env.NODE_ENV !== 'production'
  );
}

export function validateEnv() {
  if (process.env.TEST_ONLY_WEB_SUPER_ADMIN_SETUP) {
    throw new Error(
      'FATAL CONFIGURATION ERROR: TEST_ONLY_WEB_SUPER_ADMIN_SETUP is reserved for automated tests and must not be set on a running server.'
    );
  }
  const missing = requiredEnvVars.filter((key) => !process.env[key]?.trim());
  if (missing.length > 0) {
    const errorMsg = `FATAL CONFIGURATION ERROR: Missing required environment variable(s): ${missing.join(', ')}`;
    console.error(errorMsg);
    throw new Error(errorMsg);
  }
  const uri = process.env.MONGODB_URI.trim();
  if (!/^mongodb(?:\+srv)?:\/\//i.test(uri)) {
    throw new Error('FATAL CONFIGURATION ERROR: MONGODB_URI must start with mongodb:// or mongodb+srv://.');
  }
  const target = getMongoTargetSummary(uri);
  if (!target.databaseName || target.databaseName === 'default') {
    throw new Error('FATAL CONFIGURATION ERROR: MONGODB_URI must explicitly specify the target database name.');
  }
  if (target.isAtlas && /[?&](?:tls=false|ssl=false|tlsAllowInvalidCertificates=true)/i.test(uri)) {
    throw new Error('FATAL CONFIGURATION ERROR: TLS/SSL certificate validation cannot be disabled for MongoDB Atlas connections.');
  }
  if (process.env.NODE_ENV === 'production') {
    if (process.env.JWT_SECRET.trim().length < 32) {
      throw new Error('FATAL CONFIGURATION ERROR: JWT_SECRET must be at least 32 characters in production.');
    }
    if (!process.env.CLIENT_ORIGIN && !process.env.CORS_ALLOWED_ORIGINS) {
      console.warn(
        '[Config Warning] CLIENT_ORIGIN is not set in production. Cross-origin browser requests will be rejected by CORS.'
      );
    }
    if (!process.env.SESSION_SECRET) {
      console.warn('[Config Warning] SESSION_SECRET is not set in production; using an ephemeral cryptographically random runtime secret.');
    }
  }
}

export function isBreederTestMastersEnabled() {
  return process.env.BREEDER_ALLOW_TEST_MASTERS === 'true';
}

const configuredOrigins = parseOriginList(process.env.CLIENT_ORIGIN, process.env.CORS_ALLOWED_ORIGINS);

export const env = {
  port: parseInt(process.env.PORT, 10) || 5000,
  nodeEnv: process.env.NODE_ENV || 'development',
  mongodbUri: process.env.MONGODB_URI ? process.env.MONGODB_URI.trim() : '',
  clientOrigin: configuredOrigins[0] || (process.env.NODE_ENV === 'production' ? '' : 'http://localhost:5173'),
  clientOrigins:
    configuredOrigins.length > 0
      ? configuredOrigins
      : process.env.NODE_ENV === 'production'
        ? []
        : ['http://localhost:5173'],
  jwtSecret: process.env.JWT_SECRET,
  sessionSecret: process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex'),
  otpTokenSecret: process.env.OTP_TOKEN_SECRET || '',
  superAdminSetupKey: process.env.SUPER_ADMIN_SETUP_KEY || '',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '24h',
  breederAllowTestMasters: isBreederTestMastersEnabled(),
};
