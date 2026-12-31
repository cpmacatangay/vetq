import type { Page } from '@playwright/test';
import { test, expect, ensureUsers } from './fixtures.ts';

interface LayoutMetrics {
  innerWidth: number;
  innerHeight: number;
  scrollWidth: number;
  scrollHeight: number;
  small: string[];
  horizontalClipped: string[];
  verticalClipped: string[];
}

async function layoutMetrics(page: Page): Promise<LayoutMetrics> {
  return page.evaluate(() => {
    const interactive = Array.from(
      document.querySelectorAll<HTMLElement>('button, input, select, a'),
    );
    const visible = interactive.filter((el) => {
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') return false;
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    });
    const label = (el: HTMLElement) =>
      `${el.tagName}:${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 30)}`;
    return {
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      scrollWidth: document.documentElement.scrollWidth,
      scrollHeight: document.documentElement.scrollHeight,
      small: visible
        .filter((el) => {
          const rect = el.getBoundingClientRect();
          return rect.width < 47.5 || rect.height < 47.5;
        })
        .map(
          (el) =>
            `${label(el)} ${Math.round(el.getBoundingClientRect().width)}x${Math.round(el.getBoundingClientRect().height)}`,
        ),
      horizontalClipped: visible
        .filter((el) => {
          const rect = el.getBoundingClientRect();
          return rect.left < -0.5 || rect.right > window.innerWidth + 0.5;
        })
        .map(label),
      verticalClipped: visible
        .filter((el) => {
          const rect = el.getBoundingClientRect();
          return rect.top < -0.5 || rect.bottom > window.innerHeight + 0.5;
        })
        .map(label),
    };
  });
}

async function expectVisitorScreenFits(page: Page): Promise<void> {
  const metrics = await layoutMetrics(page);
  expect(metrics.scrollWidth, 'horizontal overflow').toBeLessThanOrEqual(metrics.innerWidth);
  expect(metrics.scrollHeight, 'vertical overflow').toBeLessThanOrEqual(metrics.innerHeight + 1);
  expect(metrics.small, 'small touch targets').toEqual([]);
  expect(metrics.horizontalClipped, 'horizontally clipped controls').toEqual([]);
  expect(metrics.verticalClipped, 'vertically clipped controls').toEqual([]);
}

async function expectTabletLayoutFits(page: Page): Promise<void> {
  const metrics = await layoutMetrics(page);
  expect(metrics.scrollWidth, 'horizontal overflow').toBeLessThanOrEqual(metrics.innerWidth);
  expect(metrics.small, 'small touch targets').toEqual([]);
  expect(metrics.horizontalClipped, 'horizontally clipped controls').toEqual([]);
}

test.describe('US5 orientation and accessibility', () => {
  test('kiosk fits both orientations with ≥48 px targets and preserves input across a resize', async ({
    page,
    server,
  }) => {
    await page.goto(`${server.baseUrl}/kiosk`);
    const root = page.locator('.kiosk-root');
    const initial = test.info().project.name;
    await expect(root).toHaveAttribute('data-orientation', initial);
    await expectVisitorScreenFits(page);

    await page.getByRole('button', { name: 'Take a ticket' }).click();
    await expectVisitorScreenFits(page);
    await page.getByRole('button', { name: 'Check-up' }).click();
    for (const ch of 'luna') {
      await page.getByRole('button', { name: `key ${ch}` }).click();
    }
    await expect(page.getByLabel('Pet name')).toHaveValue('luna');
    await expectVisitorScreenFits(page);

    const viewport = page.viewportSize()!;
    await page.setViewportSize({ width: viewport.height, height: viewport.width });
    await expect(root).toHaveAttribute('data-orientation', initial === 'portrait' ? 'landscape' : 'portrait');
    await expect(page.getByLabel('Pet name')).toHaveValue('luna');
    await expectVisitorScreenFits(page);

    await page.setViewportSize(viewport);
    await expect(root).toHaveAttribute('data-orientation', initial);
    await expect(page.getByLabel('Pet name')).toHaveValue('luna');
  });

  test('display fits both orientations with large legible called text', async ({
    page,
    server,
    request,
  }) => {
    ensureUsers(server);
    const login = await request.post(`${server.baseUrl}/api/auth/login`, {
      data: { username: 'recep', password: 'password123' },
    });
    expect(login.ok()).toBe(true);
    const ticket = await request.post(`${server.baseUrl}/api/kiosk/tickets`, {
      data: {
        requestId: crypto.randomUUID(),
        visitReasonId: 1,
        petName: 'Luna',
        ownerName: 'Maria Secret',
      },
    });
    expect(ticket.status()).toBe(201);
    const called = await request.post(`${server.baseUrl}/api/queue/call-next`, {
      data: { roomId: 1 },
    });
    expect(called.ok()).toBe(true);

    await page.goto(`${server.baseUrl}/display`);
    await expect(page.getByText('Ticket C01')).toBeVisible();
    const root = page.locator('.display-screen');
    const initial = test.info().project.name;
    await expect(root).toHaveAttribute('data-orientation', initial);
    await expectVisitorScreenFits(page);
    const fontSize = await page
      .locator('.display-ticket-number')
      .first()
      .evaluate((el) => parseFloat(window.getComputedStyle(el).fontSize));
    expect(fontSize).toBeGreaterThanOrEqual(40);

    const viewport = page.viewportSize()!;
    await page.setViewportSize({ width: viewport.height, height: viewport.width });
    await expect(root).toHaveAttribute('data-orientation', initial === 'portrait' ? 'landscape' : 'portrait');
    await expectVisitorScreenFits(page);
    const rotatedFont = await page
      .locator('.display-ticket-number')
      .first()
      .evaluate((el) => parseFloat(window.getComputedStyle(el).fontSize));
    expect(rotatedFont).toBeGreaterThanOrEqual(40);
  });

  test('staff and admin screens stay usable at tablet width with visible focus and reduced motion', async ({
    page,
    server,
  }) => {
    ensureUsers(server);
    await page.setViewportSize({ width: 820, height: 1180 });
    await page.goto(`${server.baseUrl}/staff`);
    await expect(page.getByLabel('Username')).toBeVisible();

    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('login-username');
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('login-password');
    const focus = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement;
      const style = window.getComputedStyle(el);
      return { width: parseFloat(style.outlineWidth), style: style.outlineStyle };
    });
    expect(focus.width).toBeGreaterThanOrEqual(2);
    expect(focus.style).not.toBe('none');
    await expectTabletLayoutFits(page);

    await page.getByLabel('Username').fill('admin');
    await page.getByLabel('Password').fill('password123');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('heading', { name: 'Staff console' })).toBeVisible();
    await expectTabletLayoutFits(page);

    await page.goto(`${server.baseUrl}/admin`);
    await expect(page.getByRole('heading', { name: 'Admin' })).toBeVisible();
    await expectTabletLayoutFits(page);
    expect(
      await page.evaluate(() => document.querySelectorAll('[role="button"]:not(button)').length),
    ).toBe(0);

    await page.emulateMedia({ reducedMotion: 'reduce' });
    const duration = await page.evaluate(() => {
      const element = document.querySelector('button');
      return element ? parseFloat(window.getComputedStyle(element).transitionDuration) : 0;
    });
    expect(duration).toBeLessThanOrEqual(0.001);
  });
});
