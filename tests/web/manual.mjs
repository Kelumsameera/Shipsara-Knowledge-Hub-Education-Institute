import { createRequire } from 'node:module';
import { visitor, check, shot, overflow, done, signInPage } from './_browser.mjs';
const url = new URL(process.env.DATABASE_URL);
if (
  !['127.0.0.1', 'localhost'].includes(url.hostname) ||
  url.pathname !== '/skh_test_' + process.env.SKH_E2E_MARKER
)
  throw Error('Isolated test only');
const { PrismaClient } = createRequire(new URL('../../packages/database/package.json', import.meta.url))(
  '@prisma/client',
);
const db = new PrismaClient({ datasourceUrl: url.href });
const { context, page } = await visitor({ width: 1366, height: 768 });
page.setDefaultTimeout(14000);
try {
  const { branchId, subjectId } = await db.class.findFirstOrThrow();
  const cls = await db.class.create({
    data: { branchId, subjectId, code: 'LAB-07', nameEn: 'Robotics • Grade 7', capacity: 25 },
  });
  const now = Date.now(),
    start = new Date(now - 10 * 60000),
    end = new Date(now + 50 * 60000);
  const session = await db.classSession.create({
    data: { classId: cls.id, startsAt: start, endsAt: end, attendanceOpen: true, status: 'READY' },
  });
  const empty = await db.class.create({
    data: { branchId, subjectId, code: 'EMPTY-07', nameEn: 'Empty test session', capacity: 25 },
  });
  const other = await db.classSession.create({ data: { classId: empty.id, startsAt: start, endsAt: end } });
  const ids = [];
  for (const [i, name] of [
    'Amaya Silva',
    'Binura Perera',
    'Chamodi Fernando',
    'Dineth Senanayake',
    'Esandi Jayasuriya',
    'Fathima Ali',
    'Gihan de Silva',
    'Hiruni Ratnayake',
    'Ineligible Future',
    'Ineligible Ended',
  ].entries()) {
    const student = await db.student.create({
      data: {
        branchId,
        studentNo: 'DEMO-07-00' + (i + 1),
        status: 'ACTIVE',
        fullNameEn: name,
        dateOfBirth: new Date('2013-01-01'),
      },
    });
    ids.push(student.id);
    await db.enrollment.create({
      data: {
        studentId: student.id,
        classId: cls.id,
        enrolledAt: i === 8 ? new Date(now + 3600000) : new Date(now - 86400000),
        endedAt: i === 9 ? new Date(now - 7200000) : null,
      },
    });
  }
  await signInPage(page, 'admin@dev.skh.local', '/admin/attendance/manual?sessionId=' + session.id);
  const rows = page.locator('.register-table tbody tr');
  const save = page.locator('[data-save]');
  const field = (name) => page.locator(`[data-field=${name}]`);
  const all = (name) => page.locator(`[data-all=${name}]`);
  const count = (status) => page.locator(`.register-counts [data-status=${status}] b`).innerText();
  const pressed = (status) => page.locator(`.${status}[aria-pressed=true]`).count();
  await rows.first().waitFor();
  check('eight eligible, unmarked students loaded', (await rows.count()) === 8);
  check('branch and class synced', (await field('branch').inputValue()) === branchId && (await field('class').inputValue()) === cls.id);
  await field('session').selectOption(other.id);
  await page.getByText(/No students are enrolled/).waitFor();
  check('empty state and class sync', (await field('class').inputValue()) === empty.id);
  await page.locator('[data-add-student]').click();
  await page.locator('dialog[open] input[type=search]').fill('Gihan');
  await page.locator('dialog[open] .add-to-class li', { hasText: 'Gihan' }).getByRole('button').click();
  await page.locator('dialog[open] .add-to-class li', { hasText: 'Gihan' }).waitFor({ state: 'detached' });
  await page.locator('dialog[open] .btn-primary').click();
  await rows.first().waitFor();
  check('a student is added from the empty class', (await rows.count()) === 1);
  await field('class').selectOption(cls.id);
  await rows.first().waitFor();
  check('choosing a class lists its students', (await rows.count()) === 8);
  await field('session').selectOption(session.id);
  await rows.first().waitFor();
  await page.locator('.register-search input').fill('no-match');
  check('empty search is distinct', await page.getByText(/No students match/).isVisible());
  await page.locator('.register-search input').fill('');
  await page.locator('.register-table thead input').check();
  await all('SELECTED').click();
  await page.locator('dialog[open] select').selectOption('LATE');
  await page.locator('[data-bulk-apply]').click();
  check('bulk selected late', (await pressed('LATE')) === 8);
  await all('ABSENT').click();
  check('mark all absent', (await pressed('ABSENT')) === 8);
  await all('CLEAR').click();
  check('reset removes all marks', (await count('NOT_MARKED')) === '8');
  await all('PRESENT').click();
  check('mark all present', (await pressed('PRESENT')) === 8);
  await rows.nth(1).locator('.LATE').click();
  await rows.nth(2).locator('.ABSENT').click();
  await rows.nth(2).locator('.reg-c-note button').click();
  await page.locator('dialog[open] textarea').fill('Parent called');
  await page.locator('dialog[open] .btn-primary').click();
  await rows.nth(3).locator('.EXCUSED').click();
  await rows.nth(5).locator('.PRESENT').click();
  check('clicking a mark again removes it', (await count('NOT_MARKED')) === '1' && (await count('PRESENT_GROUP')) === '4');
  await rows.nth(5).locator('.PRESENT').click();
  check('live totals', (await count('PRESENT_GROUP')) === '5' && (await count('LATE')) === '1' && (await count('ABSENT')) === '1' && (await count('EXCUSED')) === '1');
  const saved = page.waitForResponse((r) => r.url().endsWith('/manual') && r.request().method() === 'POST');
  await save.click();
  check('save attendance', (await saved).ok());
  await page.locator('.reg-saved').waitFor();
  check('remark is stored', (await db.attendanceEvent.count({ where: { sessionId: session.id, reason: 'Parent called' } })) === 1);
  await page.locator('.register-table tr[data-dirty=false]').first().waitFor();
  check(
    'no false check-in or family event',
    (await db.attendanceSummary.count({ where: { sessionId: session.id, checkInAt: null, checkOutAt: null } })) ===
      8 &&
      (await db.outboxEvent.count({
        where: { dedupeKey: { startsWith: 'attendance:att:' + session.id + ':' } },
      })) === 0,
  );
  await rows.nth(4).locator('.LATE').click();
  await save.click();
  await page.locator('dialog[open] textarea').first().waitFor();
  check('saved attendance requires confirmation', true);
  await page.locator('dialog[open] button.btn-ghost').last().click();
  for (const width of [1366, 390, 320, 768, 1024]) {
    await page.setViewportSize({ width, height: width === 1366 ? 768 : 844 });
    await page.evaluate(async () => {
      await document.fonts.ready;
      window.scrollTo(0, 0);
    });
    await page.waitForTimeout(200);
    const wide = await overflow(page);
    check('fits ' + width, !wide.length, wide.join(' '));
    const small = await page.locator('.register-sheet :is(button, select, input:not([type=checkbox]))').evaluateAll((list) =>
      // Compact with a mouse on a computer, finger-sized below that width.
      list.filter((x) => x.offsetParent && x.getBoundingClientRect().height < (innerWidth >= 1024 ? 33.5 : 43.5)).length);
    check('controls are large enough ' + width, small === 0, String(small));
    if (width === 390 || width === 1366) await shot(page, 'manual-' + width);
  }
  await page.setViewportSize({ width: 1366, height: 768 });
  await rows.nth(4).locator('.PRESENT').click();
  await page.locator('[data-submit]').click();
  const close = page.waitForResponse((r) => r.url().endsWith('/close'));
  await page.locator('dialog[open] button:not(.btn-ghost):not(.icon-btn)').last().click();
  check('confirmed finalize', (await close).ok());
  check(
    'manual present survives finalization',
    (await db.attendanceSummary.count({ where: { sessionId: session.id, status: 'PRESENT' } })) === 5,
  );
  const yesterday = new Date(Date.now() + 19_800_000 - 86_400_000).toISOString().slice(0, 10);
  const onDay = { classId: cls.id, startsAt: { gte: new Date(yesterday + 'T00:00:00+05:30'), lt: new Date(Date.parse(yesterday + 'T00:00:00+05:30') + 86_400_000) } };
  await db.classSession.deleteMany({ where: { ...onDay, attendanceEvents: { none: {} } } });
  await page.locator('.reg-filters input[type=date]').fill(yesterday);
  await page.getByText(/No session is on the timetable/).waitFor();
  await rows.first().waitFor();
  // Nine: the student whose enrollment ended today was still in the class yesterday.
  check('students shown on a day without a session', (await rows.count()) === 9, String(await rows.count()));
  await all('PRESENT').click();
  const recorded = page.waitForResponse((r) => r.url().endsWith('/manual') && r.request().method() === 'POST');
  await save.click();
  check('saved without a timetabled session', (await recorded).ok());
  await page.locator('.reg-saved').waitFor();
  check('marks stay after the save', (await pressed('PRESENT')) === 9, String(await pressed('PRESENT')));
  check('one session recorded', (await db.classSession.count({ where: onDay })) === 1);
  // The class was over before this student was added to it. Nobody scanned a card.
  const early = await db.class.create({ data: { branchId, subjectId, code: 'EARLY-07', nameEn: 'Finished class', capacity: 25 } });
  const midnight = Date.parse(new Date(Date.now() + 19_800_000).toISOString().slice(0, 10) + 'T00:00:00+05:30');
  await db.classSession.create({ data: { classId: early.id, startsAt: new Date(midnight + 1000), endsAt: new Date(midnight + 60_000) } });
  await db.enrollment.create({ data: { classId: early.id, studentId: ids[0] } });
  await page.goto(new URL('/admin/attendance/manual', page.url()).href);
  await field('class').selectOption(early.id);
  await rows.first().waitFor();
  check('student added after the class is listed without a scan', (await rows.count()) === 1);
  await rows.first().locator('.PRESENT').click();
  const late = page.waitForResponse((r) => r.url().endsWith('/manual') && r.request().method() === 'POST');
  await save.click();
  check('and can be marked by hand', (await late).ok());
  check('no script errors', !page.problems.length);
} catch (e) {
  console.log('route', new URL(page.url()).pathname);
  await shot(page, 'manual-diagnostic', false);
  check('manual workflow', false, e.message.split('\n').slice(0, 4).join(' '));
} finally {
  await db.$disconnect();
  await context.close();
  await done();
}
