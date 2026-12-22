import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

const JWT_ISSUER = 'fids-erp';
const JWT_AUDIENCE = 'fids-erp-api';

/**
 * Computes a deterministic signature of a user's populated roles and their permission/status versions.
 * Changing permissions, status, or role assignments invalidates previously issued tokens.
 */
export function computeRolesVersionSignature(roles = []) {
  if (!Array.isArray(roles) || roles.length === 0) return '';
  const parts = [];
  for (const r of roles) {
    if (!r || typeof r !== 'object' || !r._id) return null;
    parts.push(`${r._id.toString()}:${Number(r.permissionsVersion || 0)}:${r.status || 'active'}`);
  }
  return parts.sort().join('|');
}

export function generateToken(user) {
  const payload = {
    id: user._id.toString(),
    email: user.email,
    tv: Number(user.tokenVersion || 0),
  };
  const rv = computeRolesVersionSignature(user.roles);
  if (rv !== null) {
    payload.rv = rv;
  }

  return jwt.sign(payload, env.jwtSecret, {
    algorithm: 'HS256',
    issuer: JWT_ISSUER,
    audience: JWT_AUDIENCE,
    jwtid: crypto.randomUUID(),
    expiresIn: env.jwtExpiresIn,
  });
}

export function verifyToken(token) {
  return jwt.verify(token, env.jwtSecret, {
    algorithms: ['HS256'],
    issuer: JWT_ISSUER,
    audience: JWT_AUDIENCE,
  });
}
