import dns from 'node:dns';
// Prefer IPv4 stack on Windows to prevent dual-stack IPv6 NAT64 handshake drops
try {
  dns.setDefaultResultOrder('ipv4first');
} catch {}

import app from './app.js';
import { env, validateEnv } from './config/env.js';
import { connectDB } from './config/db.js';

async function startServer() {
  try {
    // 1. Validate environment configuration
    validateEnv();

    // 2. Establish connection to MongoDB / Atlas
    await connectDB();

    // 3. Start HTTP server
    const server = app.listen(env.port, '0.0.0.0', () => {
      console.log(`====================================================`);
      console.log(` FIDS Accounting ERP Server running on port ${env.port}`);
      console.log(` Environment: ${env.nodeEnv}`);
      console.log(` Health Check: http://localhost:${env.port}/api/health`);
      console.log(` Database Check: http://localhost:${env.port}/api/health/db`);
      console.log(`====================================================`);
    });

    server.on('error', (err) => {
      if (err.code === 'EADDRINUSE') {
        console.error(`\n[Server Error] Port ${env.port} is already in use by another running process.`);
        console.error(`[Server Error] To free port ${env.port} in PowerShell, run:`);
        console.error(`  Get-Process -Id (Get-NetTCPConnection -LocalPort ${env.port}).OwningProcess | Stop-Process -Force\n`);
      } else {
        console.error('[Server Error]:', err.message);
      }
      process.exit(1);
    });

    // Handle graceful shutdown
    const handleShutdown = async (signal) => {
      console.log(`\nReceived ${signal}. Gracefully shutting down...`);
      server.close(async () => {
        console.log('HTTP server closed.');
        try {
          const { disconnectDB } = await import('./config/db.js');
          await disconnectDB();
        } catch (err) {
          console.error('Error during database disconnect:', err.message);
        }
        process.exit(0);
      });
    };

    process.on('SIGTERM', () => handleShutdown('SIGTERM'));
    process.on('SIGINT', () => handleShutdown('SIGINT'));
  } catch (error) {
    console.error('Failed to start server:', error.message);
    process.exit(1);
  }
}

startServer();
