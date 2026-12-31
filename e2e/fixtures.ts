import { test as base, expect, type APIRequestContext } from '@playwright/test';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));

export interface ServerHandle {
  baseUrl: string;
  dataDir: string;
  port: number;
  stop: () => Promise<void>;
}

export function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const address = srv.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

async function waitForHealth(baseUrl: string, timeoutMs = 15_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (res.ok) return;
    } catch (err) {
      lastError = err;
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Server did not become healthy at ${baseUrl}: ${String(lastError)}`);
}

export async function startServer(
  opts: { dataDir?: string; port?: number } = {},
): Promise<ServerHandle> {
  const port = opts.port ?? (await freePort());
  const dataDir = opts.dataDir ?? mkdtempSync(join(tmpdir(), 'vetq-e2e-'));
  const child: ChildProcess = spawn(process.execPath, ['server/src/index.ts'], {
    cwd: repoRoot,
    env: {
      ...process.env,
      PORT: String(port),
      DATA_DIR: dataDir,
      CLINIC_TZ: process.env.CLINIC_TZ ?? 'UTC',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stderr = '';
  child.stderr?.on('data', (d) => {
    stderr += String(d);
  });
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    await waitForHealth(baseUrl);
  } catch (err) {
    child.kill();
    throw new Error(`${String(err)}\nServer stderr:\n${stderr}`);
  }
  return {
    baseUrl,
    dataDir,
    port,
    stop: async () => {
      if (child.exitCode === null) {
        child.kill();
        await new Promise<void>((resolve) => {
          child.once('exit', () => resolve());
          setTimeout(() => {
            child.kill('SIGKILL');
            resolve();
          }, 3000);
        });
      }
      if (!opts.dataDir) rmSync(dataDir, { recursive: true, force: true });
    },
  };
}

export async function apiLogin(
  request: APIRequestContext,
  baseUrl: string,
  username: string,
  password: string,
): Promise<void> {
  const res = await request.post(`${baseUrl}/api/auth/login`, { data: { username, password } });
  if (!res.ok()) throw new Error(`Login failed: ${res.status()} ${await res.text()}`);
}

export function ensureUsers(server: ServerHandle): void {
  const users: Array<[string, string, string]> = [
    ['admin', 'admin', 'Admin User'],
    ['recep', 'receptionist', 'Recep User'],
    ['clin', 'clinical', 'Clinical User'],
  ];
  for (const [username, role, name] of users) {
    const result = spawnSync(
      process.execPath,
      [
        'server/scripts/create-admin.ts',
        '--username',
        username,
        '--password',
        'password123',
        '--role',
        role,
        '--name',
        name,
      ],
      {
        cwd: repoRoot,
        env: { ...process.env, DATA_DIR: server.dataDir, CLINIC_TZ: 'UTC' },
        encoding: 'utf8',
      },
    );
    expect(result.status, result.stderr).toBe(0);
  }
}

export const test = base.extend<{ server: ServerHandle }, {}>({
  server: async ({}, use) => {
    const server = await startServer();
    await use(server);
    await server.stop();
  },
});

export { expect };
