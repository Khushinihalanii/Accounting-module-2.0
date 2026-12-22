import { Router } from 'express';
import { checkDbHealth } from '../config/db.js';
import { env } from '../config/env.js';
import { successResponse } from '../utils/response.js';

const router = Router();

// GET /api/health - Application and API health
router.get('/health', (req, res) => {
  return successResponse(res, {
    status: 'healthy',
    api: 'ok',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    environment: env.nodeEnv === 'production' ? 'production' : process.env.NODE_ENV || 'development',
  });
});

// GET /api/health/db - Database connectivity status (redacts internal host/DB details publicly)
router.get('/health/db', async (req, res) => {
  const dbHealth = await checkDbHealth();

  if (dbHealth.connected) {
    return res.status(200).json({
      success: true,
      api: 'ok',
      database: 'connected',
    });
  }

  return res.status(503).json({
    success: false,
    api: 'ok',
    database: env.nodeEnv === 'production' ? 'unavailable' : dbHealth.status || 'disconnected',
    ...(env.nodeEnv !== 'production'
      ? {
          lastConnectedAt: dbHealth.lastConnectedAt || null,
          lastDisconnectedAt: dbHealth.lastDisconnectedAt || null,
          reconnectAttempts: dbHealth.reconnectAttempts || 0,
        }
      : {}),
    error: {
      code: dbHealth.lastErrorCategory || 'DATABASE_UNAVAILABLE',
      message:
        env.nodeEnv === 'production'
          ? 'Database connection is currently unavailable.'
          : dbHealth.lastErrorMessage || 'Database connection is currently unavailable.',
    },
  });
});

export default router;
