import type { Page } from '@playwright/test';
import { test, expect, ensureUsers, type ServerHandle } from './fixtures.ts';

async function login(page: Page, server: ServerHandle, username: string): Promise<void> {
  await page.goto(`${server.baseUrl}/staff`);
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password').fill('password123');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Staff console' })).toBeVisible();
}

function ticketNumberFromLabel(label: string | null): string {
  const match = /^Ticket ([A-Z]{1,3}\d{2,})/.exec(label ?? '');
  return match ? match[1]! : '';
}

function datetimeLocalValue(msFromNow: number): string {
  const date = new Date(Date.now() + msFromNow);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

test.describe('US2 staff queue', () => {
  test('admin runs a walk-in through call, recall, start, complete and history', async ({
    page,
    server,
  }) => {
    ensureUsers(server);
    await login(page, server, 'admin');

    await page.getByRole('button', { name: 'Add walk-in' }).click();
    const addForm = page.getByRole('region', { name: 'Add walk-in' });
    await addForm.getByLabel('Visit reason').selectOption({ label: 'Check-up' });
    await addForm.getByLabel('Pet name').fill('Luna');
    await addForm.getByLabel('Owner name').fill('Maria');
    await addForm.getByRole('button', { name: 'Add to queue' }).click();

    const waiting = page.getByRole('button', { name: /^Ticket [A-Z]{1,3}\d{2,} Luna$/ });
    await expect(waiting).toBeVisible();
    const number = ticketNumberFromLabel(await waiting.getAttribute('aria-label'));
    expect(number).toMatch(/^[A-Z]{1,3}\d{2,}$/);

    await page.getByRole('button', { name: 'Call next' }).click();
    await expect(page.getByText('No one is waiting.')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Rooms' })).toContainText(
      `Room 1: Ticket ${number} · Luna (Called)`,
    );

    await page.getByRole('button', { name: `Ticket ${number} Luna` }).click();
    const detail = page.getByRole('region', { name: 'Ticket details' });
    await expect(detail.getByRole('heading', { name: `Ticket ${number}` })).toBeVisible();

    await detail.getByRole('button', { name: 'Recall' }).click();
    await expect(detail).toContainText('Recalled → Called');

    await detail.getByRole('button', { name: 'Visitor arrived: start service' }).click();
    await expect(detail).toContainText('Status: In service');
    await detail.getByRole('button', { name: 'Complete' }).click();
    await expect(detail).toContainText('Status: Completed');
    await expect(page.getByRole('region', { name: "Today's tickets" })).toContainText(
      `Ticket ${number} · Luna · Completed`,
    );
  });

  test('role differences: clinical cannot add walk-ins or cancel tickets; receptionist can', async ({
    page,
    server,
    request,
  }) => {
    ensureUsers(server);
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

    await login(page, server, 'clin');
    await expect(page.getByRole('button', { name: /^Ticket [A-Z]{1,3}\d{2,} Luna$/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add walk-in' })).toHaveCount(0);

    await page.getByRole('button', { name: 'Call next' }).click();
    await page.getByRole('button', { name: `Ticket ${number} Luna` }).click();
    const detail = page.getByRole('region', { name: 'Ticket details' });
    await expect(detail.getByRole('button', { name: 'Visitor arrived: start service' })).toBeVisible();
    await expect(detail.getByRole('button', { name: 'Cancel' })).toHaveCount(0);

    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.getByLabel('Username').fill('recep');
    await page.getByLabel('Password').fill('password123');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('heading', { name: 'Staff console' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add walk-in' })).toBeVisible();

    await page.getByRole('button', { name: `Ticket ${number} Luna` }).click();
    const detail2 = page.getByRole('region', { name: 'Ticket details' });
    await expect(detail2.getByRole('button', { name: 'Cancel' })).toBeVisible();
    await expect(detail2.getByRole('button', { name: 'Visitor arrived: start service' })).toBeVisible();
    await detail2.getByRole('button', { name: 'Visitor arrived: start service' }).click();
    await expect(detail2).toContainText('Status: In service');
  });

  test('two staff contexts calling next at once claim distinct tickets via the occupied warning', async ({
    browser,
    server,
    request,
  }) => {
    ensureUsers(server);
    for (const pet of ['Luna', 'Milo']) {
      const res = await request.post(`${server.baseUrl}/api/kiosk/tickets`, {
        data: { requestId: crypto.randomUUID(), visitReasonId: 1, petName: pet, ownerName: 'Owner' },
      });
      expect(res.status()).toBe(201);
    }

    const contextA = await browser.newContext();
    const contextB = await browser.newContext();
    const pageA = await contextA.newPage();
    const pageB = await contextB.newPage();
    await login(pageA, server, 'recep');
    await login(pageB, server, 'admin');

    await expect(pageA.getByRole('button', { name: /^Ticket [A-Z]{1,3}\d{2,} (Luna|Milo)$/ })).toHaveCount(2);
    await Promise.all([
      pageA.getByRole('button', { name: 'Call next' }).click(),
      pageB.getByRole('button', { name: 'Call next' }).click(),
    ]);

    await expect
      .poll(
        async () =>
          (await pageA.getByRole('dialog').count()) + (await pageB.getByRole('dialog').count()),
      )
      .toBeGreaterThan(0);
    const dialogPage = (await pageA.getByRole('dialog').count()) > 0 ? pageA : pageB;
    await expect(dialogPage.getByRole('dialog')).toContainText('Room 1');
    await dialogPage.getByRole('button', { name: 'Call anyway' }).click();
    await expect(dialogPage.getByRole('dialog')).toHaveCount(0);

    const loginRes = await request.post(`${server.baseUrl}/api/auth/login`, {
      data: { username: 'recep', password: 'password123' },
    });
    expect(loginRes.ok()).toBe(true);
    const queueRes = await request.get(`${server.baseUrl}/api/queue`);
    expect(queueRes.ok()).toBe(true);
    const queue = await queueRes.json();
    expect(queue.waitingCount).toBe(0);
    const active = queue.rooms[0].activeTickets as Array<{ number: string; status: string }>;
    expect(active.map((t) => t.status)).toEqual(['called', 'called']);
    expect(new Set(active.map((t) => t.number)).size).toBe(2);

    await contextA.close();
    await contextB.close();
  });

  test('admin manages rooms, visit reasons, users, and settings through /admin', async ({
    page,
    server,
    request,
  }) => {
    ensureUsers(server);
    await page.goto(`${server.baseUrl}/admin`);
    await page.getByLabel('Username').fill('admin');
    await page.getByLabel('Password').fill('password123');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('heading', { name: 'Admin' })).toBeVisible();

    await page.getByRole('button', { name: 'Rooms' }).click();
    await page.getByLabel('Room name').fill('Room 2');
    await page.getByLabel('Room type (optional)').fill('Vaccination');
    await page.getByRole('button', { name: 'Add room' }).click();
    await expect(page.getByText('Room 2 · Vaccination · active')).toBeVisible();

    await page.getByRole('button', { name: 'Visit reasons' }).click();
    await page.getByLabel('New reason').fill('Dental');
    await page.getByRole('button', { name: 'Add reason' }).click();
    await expect(page.getByText('Dental · active')).toBeVisible();

    await page.getByRole('button', { name: 'Users' }).click();
    await page.getByLabel('Username').fill('tech');
    await page.getByLabel('Display name').fill('Tech User');
    await page.getByLabel('Role', { exact: true }).selectOption('clinical');
    await page.getByLabel('Password').fill('password123');
    await page.getByRole('button', { name: 'Add user' }).click();
    await expect(page.getByText('tech · Tech User · clinical · active')).toBeVisible();

    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(page.getByLabel('Clinic timezone')).toHaveValue('UTC');
    await page.getByLabel('Announcements enabled').uncheck();
    await page.getByRole('button', { name: 'Save settings' }).click();
    await expect(page.getByText('Settings saved.')).toBeVisible();

    const login = await request.post(`${server.baseUrl}/api/auth/login`, {
      data: { username: 'admin', password: 'password123' },
    });
    expect(login.ok()).toBe(true);
    const settingsRes = await request.get(`${server.baseUrl}/api/admin/settings`);
    expect(settingsRes.ok()).toBe(true);
    expect((await settingsRes.json()).settings.announcements_enabled).toBe('false');
  });

  test('staff creates an appointment, kiosk checks in by code, and urgent marking reorders the queue', async ({
    page,
    server,
    request,
  }) => {
    ensureUsers(server);
    await login(page, server, 'recep');
    const panel = page.getByRole('region', { name: 'Appointments' });
    await expect(panel).toBeVisible();
    await panel.getByLabel('Scheduled at').fill(datetimeLocalValue(24 * 3600 * 1000));
    await panel.getByLabel('Pet name').fill('ApptPet');
    await panel.getByLabel('Owner name').fill('ApptOwner');
    await panel.getByLabel('Visit reason').selectOption({ label: 'Check-up' });
    await panel.getByRole('button', { name: 'Add appointment' }).click();
    const appointmentRow = panel.locator('li', { hasText: 'ApptPet · Booked' });
    await expect(appointmentRow).toBeVisible();
    const generatedCode = /([A-Z0-9]{4,12}) · ApptPet · Booked/.exec(
      (await appointmentRow.textContent()) ?? '',
    )?.[1];
    expect(generatedCode).toMatch(/^CHE[A-Z0-9]{4}$/);

    const walk = await request.post(`${server.baseUrl}/api/kiosk/tickets`, {
      data: { requestId: crypto.randomUUID(), visitReasonId: 1, petName: 'WalkPet', ownerName: 'WalkOwner' },
    });
    expect(walk.status()).toBe(201);
    const walkNumber = (await walk.json()).ticket.number as string;

    const kioskPage = await page.context().newPage();
    await kioskPage.goto(`${server.baseUrl}/kiosk`);
    await kioskPage.getByRole('button', { name: 'I have an appointment' }).click();
    await kioskPage.getByLabel('Appointment code').fill(generatedCode!.toLowerCase());
    await kioskPage.getByRole('button', { name: 'Check in' }).click();
    await expect(kioskPage.getByRole('heading', { name: /^Ticket [A-Z]{1,3}\d{2,}$/ })).toBeVisible();
    await kioskPage.close();

    const waitingList = page.getByRole('list', { name: 'Waiting tickets' });
    await expect(waitingList.getByRole('button', { name: /ApptPet$/ })).toBeVisible();
    await expect(waitingList.getByRole('button').first()).toHaveAttribute('aria-label', /ApptPet$/);

    await page.getByRole('button', { name: `Ticket ${walkNumber} WalkPet` }).click();
    const detail = page.getByRole('region', { name: 'Ticket details' });
    await detail.getByLabel('Urgent reason').fill('Emergency');
    await detail.getByRole('button', { name: 'Mark urgent' }).click();
    await expect(detail.getByRole('button', { name: 'Return to standard' })).toBeVisible();
    await expect(waitingList.getByRole('button').first()).toHaveAttribute(
      'aria-label',
      new RegExp(`^Ticket ${walkNumber} WalkPet$`),
    );
  });

  test('transfers tickets, warns on occupied rooms, and keeps deactivated-room history', async ({
    page,
    server,
    request,
  }) => {
    ensureUsers(server);
    const adminLogin = await request.post(`${server.baseUrl}/api/auth/login`, {
      data: { username: 'admin', password: 'password123' },
    });
    expect(adminLogin.ok()).toBe(true);
    const room2Res = await request.post(`${server.baseUrl}/api/admin/rooms`, {
      data: { name: 'Room 2' },
    });
    expect(room2Res.status()).toBe(201);
    const room2Id = (await room2Res.json()).room.id as number;
    const room3Res = await request.post(`${server.baseUrl}/api/admin/rooms`, {
      data: { name: 'Room 3' },
    });
    expect(room3Res.status()).toBe(201);
    const room3Id = (await room3Res.json()).room.id as number;
    const deactivate3 = await request.patch(`${server.baseUrl}/api/admin/rooms/${room3Id}`, {
      data: { active: false },
    });
    expect(deactivate3.ok()).toBe(true);

    for (const pet of ['Luna', 'Milo']) {
      const res = await request.post(`${server.baseUrl}/api/kiosk/tickets`, {
        data: { requestId: crypto.randomUUID(), visitReasonId: 1, petName: pet, ownerName: 'Owner' },
      });
      expect(res.status()).toBe(201);
    }

    await login(page, server, 'clin');

    await page.getByLabel('Room', { exact: true }).selectOption({ label: 'Room 1' });
    await page.getByRole('button', { name: 'Call next' }).click();
    await page.getByRole('button', { name: 'Ticket C01 Luna' }).click();
    let detail = page.getByRole('region', { name: 'Ticket details' });
    await detail.getByRole('button', { name: 'Transfer' }).click();
    let dialog = page.getByRole('dialog');
    await dialog.getByLabel('Transfer to').selectOption({ label: 'Room 2' });
    await dialog.getByRole('button', { name: 'Transfer' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(detail).toContainText('Room: Room 2');
    await expect(detail).toContainText('Transferred → Called · Room 2');

    await page.getByLabel('Room', { exact: true }).selectOption({ label: 'Room 1' });
    await page.getByRole('button', { name: 'Call next' }).click();
    await page.getByRole('button', { name: 'Ticket C02 Milo' }).click();
    detail = page.getByRole('region', { name: 'Ticket details' });
    await expect(detail).toContainText('Status: Called');
    await detail.getByRole('button', { name: 'Transfer' }).click();
    dialog = page.getByRole('dialog');
    await dialog.getByLabel('Transfer to').selectOption({ label: 'Room 2' });
    await dialog.getByRole('button', { name: 'Transfer' }).click();
    await expect(dialog).toContainText('Room 2 already has tickets');
    await expect(dialog).toContainText('Ticket C01 · Luna (Called)');
    await dialog.getByRole('button', { name: 'Transfer anyway' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(detail).toContainText('Room: Room 2');

    await detail.getByRole('button', { name: 'Visitor arrived: start service' }).click();
    await expect(detail).toContainText('Status: In service');
    await detail.getByRole('button', { name: 'Transfer' }).click();
    dialog = page.getByRole('dialog');
    await dialog.getByLabel('Transfer to').selectOption({ label: 'Room 1' });
    await dialog.getByRole('button', { name: 'Transfer' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(detail).toContainText('Room: Room 1');
    await expect(detail).toContainText('Transferred → In service · Room 1');

    await detail.getByRole('button', { name: 'Transfer' }).click();
    dialog = page.getByRole('dialog');
    await expect(dialog.getByLabel('Transfer to')).toBeVisible();
    await expect(dialog.getByRole('option', { name: 'Room 3' })).toHaveCount(0);
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toHaveCount(0);

    const deactivate2 = await request.patch(`${server.baseUrl}/api/admin/rooms/${room2Id}`, {
      data: { active: false },
    });
    expect(deactivate2.ok()).toBe(true);

    await page.getByRole('button', { name: 'Ticket C01 Luna' }).click();
    const lunaDetail = page.getByRole('region', { name: 'Ticket details' });
    await expect(lunaDetail).toContainText('Room: Room 2');
    await expect(lunaDetail).toContainText('Called → Called · Room 1');
    await expect(lunaDetail).toContainText('Transferred → Called · Room 2');
    await expect(page.getByLabel('Room', { exact: true })).not.toContainText('Room 2');
  });
});
