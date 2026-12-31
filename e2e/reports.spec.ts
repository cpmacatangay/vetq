import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test, expect, ensureUsers } from './fixtures.ts';

const CSV_HEADER =
  'day,number,type,priority,visitReason,petName,ownerName,status,roomName,createdAt,calledAt,serviceStartedAt,completedAt,waitMinutes,serviceMinutes';

test.describe('US7 reports, audit, and deletion', () => {
  test('reconciles the daily summary, exports CSV, and records audit + deletion', async ({
    page,
    server,
    request,
  }) => {
    ensureUsers(server);
    const loginRes = await request.post(`${server.baseUrl}/api/auth/login`, {
      data: { username: 'admin', password: 'password123' },
    });
    expect(loginRes.ok()).toBe(true);

    const petNames = ['Luna, Jr.', 'Milo', 'Coco', 'Toby', 'Bella', 'Duke'];
    const ticketIds: number[] = [];
    for (const petName of petNames) {
      const res = await request.post(`${server.baseUrl}/api/tickets`, {
        data: { visitReasonId: 1, petName, ownerName: petName === 'Luna, Jr.' ? 'Maria "M" Santos' : 'Owner' },
      });
      expect(res.status()).toBe(201);
      ticketIds.push((await res.json()).ticket.id as number);
    }
    const [t1, t2, t3, t4, t5] = ticketIds as [number, number, number, number, number];

    const callNext = async () => {
      const res = await request.post(`${server.baseUrl}/api/queue/call-next`, { data: { roomId: 1 } });
      expect(res.ok()).toBe(true);
    };
    const action = async (id: number, name: string) => {
      const res = await request.post(`${server.baseUrl}/api/tickets/${id}/${name}`, { data: {} });
      expect(res.ok()).toBe(true);
    };

    await callNext();
    await action(t1, 'start');
    await action(t1, 'complete');
    await callNext();
    await action(t2, 'skip');
    await callNext();
    await action(t3, 'no-show');
    await action(t4, 'cancel');
    await callNext();
    await action(t5, 'start');

    await page.goto(`${server.baseUrl}/staff`);
    await page.getByLabel('Username').fill('admin');
    await page.getByLabel('Password').fill('password123');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('heading', { name: 'Staff console' })).toBeVisible();

    const reports = page.getByRole('region', { name: 'Reports' });
    await expect(reports).toBeVisible();
    for (const line of [
      'Issued: 6',
      'Completed: 1',
      'Skipped: 1',
      'No-show: 1',
      'Cancelled: 1',
      'Unfinished: 2',
    ]) {
      await expect(reports.getByText(line, { exact: true })).toBeVisible();
    }

    const today = new Date().toISOString().slice(0, 10);
    await reports.getByLabel('From').fill(today);
    await reports.getByLabel('To').fill(today);
    await expect(reports.getByRole('heading', { name: 'Range summary' })).toBeVisible();
    await expect(reports.getByText('Range issued: 6', { exact: true })).toBeVisible();
    await expect(reports.getByText('Range unfinished: 2', { exact: true })).toBeVisible();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      reports.getByRole('link', { name: 'Export CSV' }).click(),
    ]);
    expect(download.suggestedFilename()).toBe(`vetq-tickets-${today}-${today}.csv`);
    const csvPath = await download.path();
    const content = readFileSync(csvPath, 'utf8');
    expect(content.charCodeAt(0)).toBe(0xfeff);
    const lines = content
      .slice(1)
      .split('\n')
      .filter((line) => line.length > 0);
    expect(lines[0]).toBe(CSV_HEADER);
    expect(lines).toHaveLength(7);
    expect(content).toContain('"Luna, Jr."');
    expect(content).toContain('"Maria ""M"" Santos"');

    await page.goto(`${server.baseUrl}/admin`);
    await expect(page.getByRole('heading', { name: 'Admin' })).toBeVisible();
    await page.getByRole('button', { name: 'Audit' }).click();
    const audit = page.getByRole('region', { name: 'Audit log' });
    await expect(audit.getByText(/Ticket called · ticket/).first()).toBeVisible();
    await expect(audit.getByText(/Ticket completed · ticket/).first()).toBeVisible();

    await audit.getByLabel('Action').selectOption({ label: 'Ticket skipped' });
    await audit.getByRole('button', { name: 'Apply filters' }).click();
    await expect(audit.getByRole('list', { name: 'Audit entries' })).toContainText('Ticket skipped');
    await expect(audit.getByText(/Ticket completed · ticket/)).toHaveCount(0);

    const del = page.getByRole('region', { name: 'Delete ticket history' });
    await del.getByLabel('Ticket ID to delete').fill(String(t1));
    await expect(del.getByRole('button', { name: 'Delete ticket' })).toBeDisabled();
    await del.getByLabel('I confirm deleting this ticket history').check();
    await del.getByRole('button', { name: 'Delete ticket' }).click();
    await expect(del.getByRole('status')).toHaveText(`Deleted ticket ${t1}.`);

    const deletedAudit = await request.get(
      `${server.baseUrl}/api/admin/audit-log?action=tickets_deleted`,
    );
    expect(deletedAudit.ok()).toBe(true);
    const deletedAuditBody = await deletedAudit.json();
    expect(deletedAuditBody.total).toBe(1);
    expect(deletedAuditBody.entries[0].entityId).toBe(String(t1));

    const gone = await request.get(`${server.baseUrl}/api/tickets/${t1}`);
    expect(gone.status()).toBe(404);
  });

  test('answers a 12-month summary and CSV export within 2 seconds for 55,000 tickets (SC-011)', async ({
    server,
    request,
  }) => {
    ensureUsers(server);
    const loginRes = await request.post(`${server.baseUrl}/api/auth/login`, {
      data: { username: 'admin', password: 'password123' },
    });
    expect(loginRes.ok()).toBe(true);

    const db = new DatabaseSync(`${server.dataDir}/vetq.db`);
    db.exec('PRAGMA busy_timeout = 5000; BEGIN IMMEDIATE;');
    const insert = db.prepare(
      `INSERT INTO tickets
         (day, number, code, type, priority, visit_reason, pet_name, owner_name, status, room_id,
          arrival_seq, created_at, service_started_at, completed_at, updated_at)
       VALUES (?, ?, ?, 'walk_in', 'standard', 'Consultation', 'Bulk', 'Owner', ?, NULL, ?, ?, ?, ?, ?)`,
    );
    const start = Date.UTC(2026, 0, 1);
    const dayNumbers = new Map<string, number>();
    for (let i = 0; i < 55_000; i += 1) {
      const date = new Date(start + (i % 365) * 24 * 3600 * 1000);
      const day = date.toISOString().slice(0, 10);
      const number = (dayNumbers.get(day) ?? 0) + 1;
      dayNumbers.set(day, number);
      const completed = i % 3 === 0;
      insert.run(
        day,
        number,
        `C${String(number).padStart(2, '0')}`,
        completed ? 'completed' : 'waiting',
        i + 1,
        `${day}T08:00:00.000Z`,
        completed ? `${day}T08:10:00.000Z` : null,
        completed ? `${day}T08:20:00.000Z` : null,
        `${day}T08:00:00.000Z`,
      );
    }
    db.exec('COMMIT;');
    db.close();

    const summaryStart = Date.now();
    const summaryRes = await request.get(
      `${server.baseUrl}/api/reports/summary?from=2026-01-01&to=2026-12-31`,
    );
    const summaryMs = Date.now() - summaryStart;
    expect(summaryRes.ok()).toBe(true);
    expect(summaryMs).toBeLessThan(2000);
    const summary = await summaryRes.json();
    expect(summary.days).toHaveLength(365);
    expect(summary.totals.issued).toBe(55_000);

    const csvStart = Date.now();
    const csvRes = await request.get(
      `${server.baseUrl}/api/reports/export.csv?from=2026-01-01&to=2026-12-31`,
    );
    const csvMs = Date.now() - csvStart;
    expect(csvRes.ok()).toBe(true);
    expect(csvMs).toBeLessThan(2000);
    const csvText = await csvRes.text();
    expect(csvText.charCodeAt(0)).toBe(0xfeff);
    expect(csvText.split('\n').filter((line) => line.length > 0)).toHaveLength(55_001);
  });
});
