import { test, expect, ensureUsers } from './fixtures.ts';

declare global {
  interface Window {
    __spoken?: Array<{ text: string; lang: string }>;
  }
}

function stubSpeech() {
  return () => {
    window.__spoken = [];
    class FakeUtterance {
      text: string;
      lang = '';
      constructor(text: string) {
        this.text = text;
      }
    }
    const synth = {
      speak: (utterance: FakeUtterance) => {
        if (utterance.text) window.__spoken!.push({ text: utterance.text, lang: utterance.lang });
      },
      getVoices: () => [{ name: 'Fake Voice', lang: 'en-US' }],
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      cancel: () => undefined,
      pause: () => undefined,
      resume: () => undefined,
      speaking: false,
      pending: false,
      paused: false,
    };
    Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', {
      value: FakeUtterance,
      configurable: true,
    });
  };
}

test.describe('US3 public display', () => {
  test('updates within 2 seconds, announces once per call and recall, and hides private data', async ({
    page,
    server,
    request,
  }) => {
    ensureUsers(server);
    const login = await request.post(`${server.baseUrl}/api/auth/login`, {
      data: { username: 'recep', password: 'password123' },
    });
    expect(login.ok()).toBe(true);

    await page.addInitScript(stubSpeech());
    await page.goto(`${server.baseUrl}/display`);
    await expect(page.getByRole('heading', { level: 1, name: 'Now serving' })).toBeVisible();
    await expect(page.getByText('No one is being called right now.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Enable sound' })).toHaveCount(0);

    const created = await request.post(`${server.baseUrl}/api/kiosk/tickets`, {
      data: {
        requestId: crypto.randomUUID(),
        visitReasonId: 1,
        petName: 'Luna',
        ownerName: 'Maria Secret',
      },
    });
    expect(created.status()).toBe(201);

    const started = Date.now();
    const called = await request.post(`${server.baseUrl}/api/queue/call-next`, {
      data: { roomId: 1 },
    });
    expect(called.ok()).toBe(true);
    const ticket = (await called.json()).ticket as { id: number; number: string };

    await expect(page.getByText(`Ticket ${ticket.number}`)).toBeVisible();
    expect(Date.now() - started).toBeLessThan(2000);
    await expect(page.getByText('Luna')).toBeVisible();
    await expect(page.getByText('Room 1').first()).toBeVisible();
    await expect
      .poll(async () => (await page.evaluate(() => window.__spoken?.length ?? 0)))
      .toBe(1);
    const spoken = await page.evaluate(() => window.__spoken ?? []);
    expect(spoken[0]).toEqual({ text: `Ticket ${ticket.number}, Room 1`, lang: 'en-US' });

    const recall = await request.post(`${server.baseUrl}/api/tickets/${ticket.id}/recall`);
    expect(recall.ok()).toBe(true);
    await expect
      .poll(async () => (await page.evaluate(() => window.__spoken?.length ?? 0)))
      .toBe(2);
    const spokenAfterRecall = await page.evaluate(() => window.__spoken ?? []);
    expect(spokenAfterRecall[1]).toEqual({ text: `Ticket ${ticket.number}, Room 1`, lang: 'en-US' });

    const bodyText = await page.locator('body').innerText();
    expect(bodyText).not.toContain('Maria Secret');
    expect(bodyText).not.toContain('Consultation');
    expect(spokenAfterRecall.map((s) => s.text).join(' ')).not.toContain('Luna');
    expect(spokenAfterRecall.map((s) => s.text).join(' ')).not.toContain('Maria');
  });

  test('shows the Audio muted badge when announcements are disabled on the server', async ({
    page,
    server,
  }) => {
    await page.addInitScript(stubSpeech());
    await page.route('**/api/public/board', (route) =>
      route.fulfill({
        json: {
          revision: 1,
          announcementsEnabled: false,
          called: [],
          next: [],
          updatedAt: '2026-12-31T00:00:00.000Z',
        },
      }),
    );
    await page.goto(`${server.baseUrl}/display`);
    await expect(page.getByText('Audio muted')).toBeVisible();
  });
});
