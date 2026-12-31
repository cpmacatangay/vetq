import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';

const url = process.env.DISPLAY_URL || 'http://localhost:5173/display';
const dryRun = process.argv.includes('--dry-run');
const candidates = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
].filter(Boolean);
const exe = candidates.find((candidate) => existsSync(candidate));
if (!exe) {
  console.error('Chrome or Edge was not found. Set CHROME_PATH to its executable.');
  process.exit(1);
}
const args = ['--autoplay-policy=no-user-gesture-required', `--app=${url}`];
if (dryRun) {
  console.log(exe, args.join(' '));
  process.exit(0);
}
const child = spawn(exe, args, { detached: true, stdio: 'ignore' });
child.unref();
console.log(`Opened display ${url} with automatic audio.`);
