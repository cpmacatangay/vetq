import { test, expect } from './fixtures.ts';

test.describe('US1 kiosk walk-in ticketing', () => {
  test('completes the 3-tap walk-in flow and refreshes within 2 seconds of a queue change', async ({
    page,
    server,
    request,
  }) => {
    await page.goto(`${server.baseUrl}/kiosk`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('VetQ Clinic');

    const started = Date.now();
    await page.getByRole('button', { name: 'Take a ticket' }).click(); // tap 1
    await page.getByRole('button', { name: 'Check-up' }).click(); // tap 2
    for (const ch of 'luna') {
      await page.getByRole('button', { name: `key ${ch}` }).click();
    }
    await page.getByRole('button', { name: 'Next field' }).click();
    for (const ch of 'maria') {
      await page.getByRole('button', { name: `key ${ch}` }).click();
    }
    await page.getByRole('button', { name: 'Get my ticket' }).click(); // tap 3

    const heading = page.getByRole('heading', { name: /^Ticket [A-Z]{1,3}\d{2,}$/ });
    await expect(heading).toBeVisible();
    expect(Date.now() - started).toBeLessThan(30_000);
    await expect(page.getByText('You are next')).toBeVisible();
    await expect(page.getByText(/^Estimated wait:/)).toBeVisible();
    const code = (((await heading.textContent()) ?? '').replace(/^Ticket\s+/, '')).trim();
    expect(code).toMatch(/^[A-Z]{1,3}\d{2,}$/);

    const refreshed = page.waitForRequest(
      (req) =>
        req.method() === 'GET' &&
        req.url().endsWith(`/api/kiosk/tickets/${encodeURIComponent(code)}`),
      { timeout: 2000 },
    );
    const other = await request.post(`${server.baseUrl}/api/kiosk/tickets`, {
      data: {
        requestId: crypto.randomUUID(),
        visitReasonId: 1,
        petName: 'Milo',
        ownerName: 'Ana',
      },
    });
    expect(other.status()).toBe(201);
    await refreshed;
  });

  test('double-submitting the confirmation issues exactly one ticket', async ({
    page,
    server,
    request,
  }) => {
    await page.goto(`${server.baseUrl}/kiosk`);
    await page.getByRole('button', { name: 'Take a ticket' }).click();
    await page.getByRole('button', { name: 'Consultation' }).click();
    for (const ch of 'luna') {
      await page.getByRole('button', { name: `key ${ch}` }).click();
    }
    await page.getByRole('button', { name: 'Next field' }).click();
    for (const ch of 'maria') {
      await page.getByRole('button', { name: `key ${ch}` }).click();
    }
    await page.getByRole('button', { name: 'Get my ticket' }).dblclick();

    const heading = page.getByRole('heading', { name: /^Ticket [A-Z]{1,3}\d{2,}$/ });
    await expect(heading).toBeVisible();
    const code = (((await heading.textContent()) ?? '').replace(/^Ticket\s+/, '')).trim();
    const nextCode = code.replace(/(\d+)$/, (_m, digits: string) =>
      String(Number(digits) + 1).padStart(digits.length, '0'),
    );
    const next = await request.get(`${server.baseUrl}/api/kiosk/tickets/${nextCode}`);
    expect(next.status()).toBe(404);
  });

  test('returns to the home screen after 60 seconds of inactivity', async ({ page, server }) => {
    await page.clock.install();
    await page.goto(`${server.baseUrl}/kiosk`);
    await page.getByRole('button', { name: 'Take a ticket' }).click();
    await page.getByRole('button', { name: 'Consultation' }).click();
    await expect(page.getByLabel('Pet name')).toBeVisible();
    await page.clock.fastForward(61_000);
    await expect(page.getByRole('button', { name: 'Take a ticket' })).toBeVisible();
    await expect(page.getByLabel('Pet name')).toHaveCount(0);
  });

  test('Check my ticket shows status with no names and refreshes live', async ({
    page,
    server,
    request,
  }) => {
    const created = await request.post(`${server.baseUrl}/api/kiosk/tickets`, {
      data: {
        requestId: crypto.randomUUID(),
        visitReasonId: 1,
        petName: 'Luna',
        ownerName: 'Maria',
      },
    });
    expect(created.status()).toBe(201);
    const number = (await created.json()).ticket.number as string;

    await page.goto(`${server.baseUrl}/kiosk`);
    await page.getByRole('button', { name: 'Check my ticket' }).click();
    for (const ch of number) {
      const label = /\d/.test(ch) ? `digit ${ch}` : `letter ${ch}`;
      await page.getByRole('button', { name: label }).click();
    }
    await page.getByRole('button', { name: 'Check' }).click();
    await expect(page.getByText('Waiting')).toBeVisible();
    await expect(page.getByText(/^(You are next|Position \d+)$/)).toBeVisible();
    await expect(page.getByText('Luna')).toHaveCount(0);
    await expect(page.getByText('Maria')).toHaveCount(0);

    const refreshed = page.waitForRequest(
      (req) => req.method() === 'GET' && req.url().endsWith(`/api/kiosk/tickets/${number}`),
      { timeout: 2000 },
    );
    const other = await request.post(`${server.baseUrl}/api/kiosk/tickets`, {
      data: {
        requestId: crypto.randomUUID(),
        visitReasonId: 1,
        petName: 'Milo',
        ownerName: 'Ana',
      },
    });
    expect(other.status()).toBe(201);
    await refreshed;
  });
});
