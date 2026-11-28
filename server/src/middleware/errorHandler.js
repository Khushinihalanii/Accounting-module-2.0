import { errorResponse } from '../utils/response.js';
import { env } from '../config/env.js';

export function errorHandler(err, req, res, next) {
  // If headers already sent, delegate to standard Express handler
  if (res.headersSent) {
    return next(err);
  }

  // Handle Mongoose Validation Error
  if (err.name === 'ValidationError') {
    const details = {};
    for (const [key, val] of Object.entries(err.errors)) {
      details[key] = val.message;
    }
    const errorMessages = Object.values(details);
    const message = errorMessages.length > 0 ? errorMessages.join('; ') : 'Validation error occurred.';
    return errorResponse(res, message, 'VALIDATION_ERROR', 400, details);
  }

  // Handle Mongoose CastError (invalid ObjectId or format)
  if (err.name === 'CastError') {
    const fieldName = err.path === '_id' ? (err.model?.modelName ? `${err.model.modelName} ID` : 'ID') : err.path;
    const valueStr = err.value !== undefined && typeof err.value !== 'object' ? ` (received: "${err.value}")` : '';
    return errorResponse(res, `Invalid format for field '${fieldName}'${valueStr}. Expected a valid 24-character hexadecimal ID.`, 'INVALID_ID', 400);
  }

  // Handle MongoDB Duplicate Key Error (E11000)
  if (err.code === 11000) {
    const field = Object.keys(err.keyPattern || {})[0] || 'record';
    return errorResponse(res, `A record with this ${field} already exists.`, 'DUPLICATE_RECORD', 409);
  }

  // Handle MongoDB Network / SSL / IP-Whitelist Server Selection Errors
  if (
    err.name === 'MongoServerSelectionError' ||
    err.name === 'MongoNetworkError' ||
    (err.message && (err.message.includes('SSL routines') || err.message.includes('SSL alert') || err.message.includes('whitelisted')))
  ) {
    console.error(`[Database Error] ${req.method} ${req.originalUrl}:`, err.message);
    const friendlyMessage =
      'Database connection failed. If using MongoDB Atlas, your current IP address is not whitelisted in Atlas Network Access, or the cluster is temporarily unreachable.';
    return errorResponse(res, friendlyMessage, 'DATABASE_CONNECTION_ERROR', 503);
  }

  // Handle JWT Errors
  if (err.name === 'JsonWebTokenError') {
    return errorResponse(res, 'Invalid authentication token.', 'UNAUTHORIZED', 401);
  }
  if (err.name === 'TokenExpiredError') {
    return errorResponse(res, 'Authentication token has expired.', 'TOKEN_EXPIRED', 401);
  }

  // Custom App Error
  const statusCode = err.statusCode || 500;
  const errorCode = err.code || 'INTERNAL_SERVER_ERROR';
  const message = env.nodeEnv === 'production' && statusCode === 500
    ? 'An unexpected internal server error occurred.'
    : err.message || 'Internal server error';

  if (statusCode >= 500) {
    console.error(`[Unhandled Error] ${req.method} ${req.originalUrl}:`, err);
  }

  return errorResponse(res, message, errorCode, statusCode);
}
