import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const clientDir = fileURLToPath(new URL('../client', import.meta.url));
const viteBin = fileURLToPath(new URL('../node_modules/vite/bin/vite.js', import.meta.url));
const procs = [
  spawn(process.execPath, ['--watch', 'server/src/index.ts'], { stdio: 'inherit', env: process.env }),
  spawn(process.execPath, [viteBin], { cwd: clientDir, stdio: 'inherit', env: process.env }),
];

let shuttingDown = false;
function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const p of procs) {
    if (!p.killed) p.kill();
  }
  process.exitCode = code;
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
for (const p of procs) {
  p.on('exit', (code) => {
    if (code && code !== 0) shutdown(code);
  });
}
