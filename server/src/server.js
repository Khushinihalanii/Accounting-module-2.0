import dns from 'node:dns';
import http from 'node:http';
// Prefer IPv4 stack on Windows to prevent dual-stack IPv6 NAT64 handshake drops
try {
  dns.setDefaultResultOrder('ipv4first');
} catch {}

import app from './app.js';
import { env, validateEnv } from './config/env.js';
import { connectDB } from './config/db.js';

function listenWithRetry(appInstance, port, maxRetries = 5, retryDelay = 1000) {
  return new Promise((resolve, reject) => {
    let attempts = 0;

    function tryListen() {
      attempts++;
      const server = http.createServer(appInstance);

      server.on('error', async (err) => {
        try {
          server.close();
        } catch {}

        if (err.code === 'EADDRINUSE') {
          if (attempts <= maxRetries) {
            console.warn(`[Server] Port ${port} is busy. Retrying in ${retryDelay}ms (attempt ${attempts}/${maxRetries})...`);
            if (process.platform === 'win32' && attempts >= 2) {
              try {
                const { execSync } = await import('node:child_process');
                execSync(
                  `powershell -NoProfile -Command "Get-NetTCPConnection -LocalPort ${port} -ErrorAction SilentlyContinue | ForEach-Object { if ($_.OwningProcess -ne ${process.pid}) { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue } }"`,
                  { stdio: 'ignore' }
                );
              } catch {}
            }
            setTimeout(tryListen, retryDelay);
          } else {
            console.error(`\n[Server Error] Port ${port} is already in use by another running process.`);
            console.error(`[Server Error] To free port ${port} in PowerShell, run:`);
            console.error(`  Get-Process -Id (Get-NetTCPConnection -LocalPort ${port}).OwningProcess | Stop-Process -Force\n`);
            reject(err);
          }
        } else {
          reject(err);
        }
      });

      server.listen(port, '0.0.0.0', () => {
        resolve(server);
      });
    }

    tryListen();
  });
}

async function startServer() {
  try {
    // 1. Validate environment configuration
    validateEnv();

    // 2. Establish connection to MongoDB / Atlas
    await connectDB();

    // 3. Start HTTP server with resilient retry
    const server = await listenWithRetry(app, env.port);

    console.log(`====================================================`);
    console.log(` FIDS Accounting ERP Server running on port ${env.port}`);
    console.log(` Environment: ${env.nodeEnv}`);
    console.log(` Health Check: http://localhost:${env.port}/api/health`);
    console.log(` Database Check: http://localhost:${env.port}/api/health/db`);
    console.log(`====================================================`);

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
