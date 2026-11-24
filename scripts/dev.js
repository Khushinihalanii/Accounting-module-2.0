import { spawn, execSync } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

console.log('=====================================================');
console.log(' Starting FIDS Accounting ERP (Backend + Frontend)...');
console.log('=====================================================');

const serverProc = spawn(npmCmd, ['run', 'dev'], {
  cwd: path.join(rootDir, 'server'),
  stdio: 'inherit',
  shell: true,
});

const clientProc = spawn(npmCmd, ['run', 'dev'], {
  cwd: path.join(rootDir, 'client'),
  stdio: 'inherit',
  shell: true,
});

const cleanup = () => {
  if (isWin) {
    try {
      if (serverProc.pid) execSync(`taskkill /F /T /PID ${serverProc.pid}`, { stdio: 'ignore' });
    } catch {}
    try {
      if (clientProc.pid) execSync(`taskkill /F /T /PID ${clientProc.pid}`, { stdio: 'ignore' });
    } catch {}
  } else {
    try { serverProc.kill(); } catch {}
    try { clientProc.kill(); } catch {}
  }
  process.exit();
};

process.on('SIGINT', cleanup);
process.on('SIGTERM', cleanup);
