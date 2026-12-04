import { Router } from 'express';
import { checkDbHealth } from '../config/db.js';
import { successResponse, errorResponse } from '../utils/response.js';

const router = Router();

// GET /api/health - Application and API health
router.get('/health', (req, res) => {
  return successResponse(res, {
    status: 'healthy',
    api: 'ok',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    environment: process.env.NODE_ENV || 'development',
  });
});

// GET /api/health/db - Database connectivity status
router.get('/health/db', async (req, res) => {
  const dbHealth = await checkDbHealth();

  if (dbHealth.connected) {
    return res.status(200).json({
      success: true,
      api: 'ok',
      database: 'connected',
      databaseName: dbHealth.databaseName,
      host: dbHealth.host,
    });
  }

  return res.status(503).json({
    success: false,
    api: 'ok',
    database: dbHealth.status || 'disconnected',
    lastConnectedAt: dbHealth.lastConnectedAt || null,
    lastDisconnectedAt: dbHealth.lastDisconnectedAt || null,
    reconnectAttempts: dbHealth.reconnectAttempts || 0,
    error: {
      code: dbHealth.lastErrorCategory || 'DATABASE_UNAVAILABLE',
      message: dbHealth.lastErrorMessage || 'Database connection is currently unavailable.',
    },
  });
});

export default router;
