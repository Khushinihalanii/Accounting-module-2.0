import http from 'node:http';
import { execSync } from 'node:child_process';

import app from './app.js';
import { env, validateEnv, getMongoTargetSummary } from './config/env.js';
import { connectDB, scheduleReconnect, classifyDbError } from './config/db.js';
import { hasSuperAdmin } from './services/bootstrapService.js';

function killProcessOnPort(port) {
  if (process.platform !== 'win32') return;
  try {
    const out = execSync('netstat -ano -p tcp', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    const lines = out.split(/\r?\n/);
    const myPid = process.pid;
    const myPpid = process.ppid;
    const portRegex = new RegExp(`:${port}\\s`);
    for (const line of lines) {
      if (portRegex.test(line) && line.includes('LISTENING')) {
        const parts = line.trim().split(/\s+/);
        const pid = parseInt(parts[parts.length - 1], 10);
        // Protect self, parent watcher process, and system processes from termination
        if (pid && pid !== myPid && pid !== myPpid && pid > 4) {
          try {
            process.kill(pid, 'SIGKILL');
          } catch {
            try {
              execSync(`taskkill /F /PID ${pid}`, { stdio: 'ignore' });
            } catch {}
          }
        }
      }
    }
  } catch {}
}

function listenWithRetry(appInstance, port, maxRetries = 10, retryDelay = 1000) {
  return new Promise((resolve, reject) => {
    let attempts = 0;

    function tryListen() {
      attempts++;
      const server = http.createServer(appInstance);

      // Track active sockets to quickly destroy keep-alive sockets on reload
      const sockets = new Set();
      server.on('connection', (socket) => {
        sockets.add(socket);
        socket.once('close', () => sockets.delete(socket));
      });
      server._activeSockets = sockets;

      server.on('error', async (err) => {
        try {
          for (const s of sockets) s.destroy();
          server.close();
        } catch {}

        if (err.code === 'EADDRINUSE') {
          if (attempts <= maxRetries) {
            console.warn(`[Server] Port ${port} is busy. Clearing port and retrying in ${retryDelay}ms (attempt ${attempts}/${maxRetries})...`);
            killProcessOnPort(port);
            setTimeout(tryListen, retryDelay);
          } else {
            console.error(`\n[Server Error] Port ${port} is already in use by another running process.`);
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

// Global safety guards so unexpected runtime errors never crash the Node process
process.on('uncaughtException', (err) => {
  console.error('[Server UncaughtException]', err?.message || err);
});
process.on('unhandledRejection', (reason) => {
  console.error('[Server UnhandledRejection]', reason?.message || reason);
});

async function startServer() {
  try {
    // 1. Validate environment configuration
    validateEnv();

    // 2. Clear any stale zombie process holding port 5000 before binding
    killProcessOnPort(env.port);

    // 3. Connect to MongoDB cleanly before opening HTTP traffic to auth/ERP routes
    let dbReadyAtStartup = false;
    try {
      await connectDB();
      dbReadyAtStartup = true;
    } catch (dbErr) {
      const classified = classifyDbError(dbErr);
      console.error(`[Database] Initial connection failed (${classified.category}): ${classified.message}`);
      scheduleReconnect();
    }

    // 4. Start HTTP server (ensureDbReady strictly rejects /api/auth/* with 503 if DB is still recovering)
    const server = await listenWithRetry(app, env.port);

    const dbTarget = getMongoTargetSummary(env.mongodbUri);
    console.log(`====================================================`);
    console.log(` FIDS Accounting ERP Server running on 0.0.0.0:${env.port}`);
    console.log(` Environment: ${env.nodeEnv}`);
    console.log(` Database Ready: ${dbReadyAtStartup ? 'YES' : 'NO (background reconnection active; auth routes gated with 503)'}`);
    console.log(` Database Host: ${dbTarget.host} | Database Name: ${dbTarget.databaseName}`);
    if (env.nodeEnv !== 'production') {
      console.log(` Health Check: http://localhost:${env.port}/api/health`);
      console.log(` Database Check: http://localhost:${env.port}/api/health/db`);
    }
    console.log(`====================================================`);

    if (dbReadyAtStartup) {
      try {
        if (!(await hasSuperAdmin())) {
          console.warn(
            `[Security Warning] No Super Admin exists in database "${dbTarget.databaseName}". Verify MONGODB_URI points to the correct database before running "npm run setup:admin".`
          );
        }
      } catch (checkErr) {
        console.warn('[Security Warning] Super Admin check could not be completed:', checkErr.message);
      }
    }

    // Handle graceful shutdown
    const handleShutdown = async (signal) => {
      console.log(`\nReceived ${signal}. Gracefully shutting down...`);
      if (server._activeSockets) {
        for (const s of server._activeSockets) {
          try { s.destroy(); } catch {}
        }
      }
      server.close(async () => {
        console.log('HTTP server closed.');
        try {
          const { disconnectDB } = await import('./config/db.js');
          await disconnectDB();
        } catch (err) {
          console.error('Error during database disconnect:', err.message);
        }
        if (signal === 'SIGUSR2') {
          process.kill(process.pid, 'SIGUSR2');
        } else {
          process.exit(0);
        }
      });
    };

    process.on('SIGTERM', () => handleShutdown('SIGTERM'));
    process.on('SIGINT', () => handleShutdown('SIGINT'));
    process.once('SIGUSR2', () => handleShutdown('SIGUSR2'));
  } catch (error) {
    console.error('Failed to start server:', error.message);
    process.exit(1);
  }
}

startServer();
