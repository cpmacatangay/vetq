import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { APIRequestContext } from '@playwright/test';
import { test, expect, startServer, ensureUsers, type ServerHandle } from './fixtures.ts';

async function startWithRetry(dataDir: string, port: number): Promise<ServerHandle> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      return await startServer({ dataDir, port });
    } catch (err) {
      lastError = err;
      await new Promise((resolve) => setTimeout(resolve, 400));
    }
  }
  throw lastError;
}

async function loginViaApi(request: APIRequestContext, baseUrl: string): Promise<void> {
  const res = await request.post(`${baseUrl}/api/auth/login`, {
    data: { username: 'admin', password: 'password123' },
  });
  expect(res.ok()).toBe(true);
}

test.describe('Resilience', () => {
  test('staff screen goes read-only offline, ignores failed actions, and resyncs on reconnect', async ({
    page,
    request,
  }) => {
    const dataDir = mkdtempSync(join(tmpdir(), 'vetq-resilience-'));
    let handle = await startServer({ dataDir });
    try {
      ensureUsers(handle);
      const first = await request.post(`${handle.baseUrl}/api/kiosk/tickets`, {
        data: { requestId: crypto.randomUUID(), visitReasonId: 1, petName: 'Luna', ownerName: 'Owner' },
      });
      expect(first.status()).toBe(201);

      await page.goto(`${handle.baseUrl}/staff`);
      await page.getByLabel('Username').fill('admin');
      await page.getByLabel('Password').fill('password123');
      await page.getByRole('button', { name: 'Sign in' }).click();
      await expect(page.getByRole('heading', { name: 'Staff console' })).toBeVisible();
      const callNext = page.getByRole('button', { name: 'Call next' });
      await expect(callNext).toBeEnabled();
      await expect(page.getByRole('button', { name: 'Ticket C01 Luna' })).toBeVisible();

      await page.route('**/api/queue/call-next', (route) => route.abort());
      await callNext.click();
      await expect(page.getByRole('alert')).toBeVisible();
      await page.unroute('**/api/queue/call-next');
      await expect(page.getByRole('button', { name: 'Ticket C01 Luna' })).toBeVisible();
      await expect(page.getByText('No one is waiting.')).toHaveCount(0);

      await callNext.click();
      await expect(page.getByText('No one is waiting.')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Ticket C01 Luna' })).toBeVisible();

      const second = await request.post(`${handle.baseUrl}/api/kiosk/tickets`, {
        data: { requestId: crypto.randomUUID(), visitReasonId: 1, petName: 'Milo', ownerName: 'Owner' },
      });
      expect(second.status()).toBe(201);
      await expect(page.getByRole('button', { name: 'Ticket C02 Milo' })).toBeVisible();
      await expect(callNext).toBeEnabled();

      await page.context().setOffline(true);
      await page.evaluate(() => window.dispatchEvent(new Event('offline')));
      await expect(page.getByText('Reconnecting…')).toBeVisible();
      await expect(callNext).toBeDisabled();
      await expect(page.getByRole('button', { name: 'Add walk-in' })).toBeDisabled();

      const third = await request.post(`${handle.baseUrl}/api/kiosk/tickets`, {
        data: { requestId: crypto.randomUUID(), visitReasonId: 1, petName: 'Coco', ownerName: 'Owner' },
      });
      expect(third.status()).toBe(201);
      await expect(page.getByRole('button', { name: 'Ticket C03 Coco' })).toHaveCount(0);

      await page.context().setOffline(false);
      await page.evaluate(() => window.dispatchEvent(new Event('online')));
      await expect(callNext).toBeEnabled({ timeout: 8000 });
      await expect(page.getByRole('button', { name: 'Ticket C03 Coco' })).toBeVisible({ timeout: 8000 });
      await expect(page.getByText('Reconnecting…')).toHaveCount(0);
    } finally {
      await handle.stop();
      rmSync(dataDir, { recursive: true, force: true });
    }
  });

  test('server restart resyncs open screens and reload preserves the session and data', async ({
    page,
    request,
  }) => {
    const dataDir = mkdtempSync(join(tmpdir(), 'vetq-resilience-'));
    let handle = await startServer({ dataDir });
    try {
      ensureUsers(handle);
      const created = await request.post(`${handle.baseUrl}/api/kiosk/tickets`, {
        data: { requestId: crypto.randomUUID(), visitReasonId: 1, petName: 'Luna', ownerName: 'Owner' },
      });
      expect(created.status()).toBe(201);
      const port = handle.port;

      await page.goto(`${handle.baseUrl}/staff`);
      await page.getByLabel('Username').fill('admin');
      await page.getByLabel('Password').fill('password123');
      await page.getByRole('button', { name: 'Sign in' }).click();
      await expect(page.getByRole('heading', { name: 'Staff console' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Call next' })).toBeEnabled();
      await expect(page.getByRole('button', { name: 'Ticket C01 Luna' })).toBeVisible();
      const today = new Date().toISOString().slice(0, 10);
      expect(existsSync(join(dataDir, 'backups', `vetq-${today}.db`))).toBe(true);

      await handle.stop();
      await expect(page.getByText('Reconnecting…')).toBeVisible({ timeout: 5000 });

      handle = await startWithRetry(dataDir, port);
      const second = await request.post(`${handle.baseUrl}/api/kiosk/tickets`, {
        data: { requestId: crypto.randomUUID(), visitReasonId: 1, petName: 'Milo', ownerName: 'Owner' },
      });
      expect(second.status()).toBe(201);

      await expect(page.getByRole('button', { name: 'Ticket C01 Luna' })).toBeVisible({ timeout: 10_000 });
      await expect(page.getByRole('button', { name: 'Ticket C02 Milo' })).toBeVisible({ timeout: 10_000 });
      await expect(page.getByText('Reconnecting…')).toHaveCount(0, { timeout: 10_000 });
      await expect(page.getByRole('button', { name: 'Call next' })).toBeEnabled();

      await page.reload();
      await expect(page.getByRole('heading', { name: 'Staff console' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Ticket C01 Luna' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Ticket C02 Milo' })).toBeVisible();
    } finally {
      await handle.stop();
      rmSync(dataDir, { recursive: true, force: true });
    }
  });

  test('archives unfinished previous-day tickets at startup and resets the daily ticket number', async ({
    request,
  }) => {
    const dataDir = mkdtempSync(join(tmpdir(), 'vetq-resilience-'));
    let handle = await startServer({ dataDir });
    try {
      ensureUsers(handle);
      await loginViaApi(request, handle.baseUrl);
      for (const petName of ['Luna', 'Milo']) {
        const res = await request.post(`${handle.baseUrl}/api/kiosk/tickets`, {
          data: { requestId: crypto.randomUUID(), visitReasonId: 1, petName, ownerName: 'Owner' },
        });
        expect(res.status()).toBe(201);
      }
      const port = handle.port;
      await handle.stop();

      const today = new Date().toISOString().slice(0, 10);
      const yesterday = new Date(Date.now() - 24 * 3600 * 1000).toISOString().slice(0, 10);
      const db = new DatabaseSync(join(dataDir, 'vetq.db'));
      db.exec('PRAGMA busy_timeout = 5000;');
      db.exec(`UPDATE tickets SET day = '${yesterday}';`);
      db.exec(`UPDATE ticket_counter SET day = '${yesterday}';`);
      db.exec(`UPDATE ticket_prefix_counter SET day = '${yesterday}';`);
      db.close();

      handle = await startWithRetry(dataDir, port);
      await loginViaApi(request, handle.baseUrl);

      const queueBefore = await request.get(`${handle.baseUrl}/api/queue`);
      expect(queueBefore.ok()).toBe(true);
      expect((await queueBefore.json()).waitingCount).toBe(0);

      const history = await request.get(`${handle.baseUrl}/api/tickets?day=${yesterday}`);
      expect(history.ok()).toBe(true);
      expect((await history.json()).tickets).toHaveLength(2);

      const report = await request.get(`${handle.baseUrl}/api/reports/daily?date=${yesterday}`);
      expect(report.ok()).toBe(true);
      expect(await report.json()).toMatchObject({ issued: 2, unfinished: 2 });

      const newTicket = await request.post(`${handle.baseUrl}/api/kiosk/tickets`, {
        data: { requestId: crypto.randomUUID(), visitReasonId: 1, petName: 'NewDay', ownerName: 'Owner' },
      });
      expect(newTicket.status()).toBe(201);
      expect(await newTicket.json()).toMatchObject({
        ticket: { number: 'C01', day: today },
      });

      const queueAfter = await request.get(`${handle.baseUrl}/api/queue`);
      const queue = await queueAfter.json();
      expect(queue.waitingCount).toBe(1);
      expect(queue.waiting[0]).toMatchObject({ number: 'C01', petName: 'NewDay' });
      expect(existsSync(join(dataDir, 'backups', `vetq-${today}.db`))).toBe(true);
    } finally {
      await handle.stop();
      rmSync(dataDir, { recursive: true, force: true });
    }
  });
});
