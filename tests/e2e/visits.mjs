import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { isolatedApi } from './_guard.mjs';
import { setTimeout as sleep } from 'node:timers/promises';

const API = await isolatedApi();
const url = new URL(process.env.DATABASE_URL);
if (
  !['127.0.0.1', 'localhost'].includes(url.hostname) ||
  url.pathname !== '/skh_test_' + process.env.SKH_E2E_MARKER
)
  throw Error('Local run required');
const { PrismaClient } = createRequire(new URL('../../packages/database/package.json', import.meta.url))(
  '@prisma/client',
);
const { deliverOne } = createRequire(import.meta.url)('../../apps/worker/dist/dispatch.js');
const db = new PrismaClient({ datasourceUrl: url.href });
let pass = 0,
  fail = 0;
function check(name, ok) {
  if (ok) pass++;
  else fail++;
  console.log(ok ? 'PASS' : 'FAIL', name);
}
async function call(method, path, token, body) {
  const r = await fetch(API + path, {
    method,
    headers: {
      'content-type': 'application/json',
      'x-client': 'mobile',
      ...(token ? { authorization: 'Bearer ' + token } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, body: await r.json() };
}
const login = async (id, pw = 'Shipsara@2026') =>
  (await call('POST', '/auth/login', null, { identifier: id, password: pw })).body?.data?.accessToken;
const [admin, scanner, parent, student, teacher] = await Promise.all(
  [
    'admin@dev.skh.local',
    'scanner@dev.skh.local',
    'parent@dev.skh.local',
    'SKH-2026-000001',
    'teacher@dev.skh.local',
  ].map((id) => login(id)),
);
const post = (path, b, token = scanner) => call('POST', '/visits/' + path, token, b);
const get = (path, token = scanner) => call('GET', '/visits/' + path, token);
const studentNo = 'SKH-2026-000001';
const s = await db.student.findUniqueOrThrow({ where: { studentNo } });
const qr = 'C1.' + s.qrSecret;
const types = (await get('types')).body.data;
check('ten default purposes', types?.length >= 10);
const type = (code) => types.find((p) => p.code === code).id;
const summaryCount = () => db.attendanceSummary.count({ where: { studentId: s.id } });
const before = await summaryCount();
const orig = (await call('GET', '/admin/settings', admin)).body.data['settings.visits'];
const settings = (body) => call('PUT', '/admin/settings/settings.visits', admin, body);
try {
  check('parent denied dashboard', (await get('live', parent)).status === 403);
  check('unassigned teacher denied lookup', (await post('lookup', { qr }, teacher)).status === 403);
  check(
    'student denied recording',
    (
      await post(
        'manual',
        { studentId: s.id, action: 'CHECK_OUT', reason: 'Test only', idempotencyKey: randomUUID() },
        student,
      )
    ).status === 403,
  );
  check(
    'search by name',
    (await get('search?q=Sample')).body.data.some((x) => x.studentNo === studentNo),
  );
  const digital = (await call('GET', '/attendance/my-qr', student)).body.data.qr;
  check(
    'digital QR resolves active student',
    (await post('lookup', { qr: digital })).body.data?.student.id === s.id,
  );
  check(
    'ID-only scan requires manual workflow',
    (await post('scan', { studentNo, action: 'CHECK_OUT', idempotencyKey: randomUUID() })).status === 400,
  );
  const entry = {
    qr,
    action: 'CHECK_IN',
    location: 'Test lab',
    visitTypeId: type('PRACTICAL'),
    idempotencyKey: randomUUID(),
  };
  const results = await Promise.all([
    post('scan', entry),
    post('scan', { ...entry, idempotencyKey: randomUUID() }),
  ]);
  check(
    'concurrent practical check-ins yield one active visit',
    results.filter((r) => r.body.data?.status === 'RECORDED').length === 1 &&
      results.some((r) => r.body.data?.status === 'DUPLICATE'),
  );
  const id = results.find((r) => r.body.data?.status === 'RECORDED').body.data.visitId;
  check('replay is safe', (await post('scan', entry)).body.data?.status === 'DUPLICATE');
  check(
    'minimum stay enforced',
    (await post('scan', { qr, action: 'CHECK_OUT', idempotencyKey: randomUUID() })).body.data?.status ===
      'TOO_SOON',
  );
  check('admin can set minimum stay', (await settings({ ...orig, minimumStayMinutes: 0 })).status === 200);
  const manual = (action, code) => ({
    studentId: s.id,
    action,
    visitTypeId: code ? type(code) : undefined,
    location: 'Test room',
    reason: 'Test camera unavailable',
    idempotencyKey: randomUUID(),
  });
  check('manual reason required', (await post('manual', { ...manual('CHECK_OUT'), reason: '' })).status === 400);
  check(
    'activity changes inside visit',
    (await post('manual', manual('CHANGE_TYPE', 'SELF_STUDY'))).body.data?.status === 'CHANGED',
  );
  check(
    'single arrival outbox without departure',
    (await db.outboxEvent.count({ where: { dedupeKey: { startsWith: 'visit:' + id + ':' } } })) === 1,
  );
  const live = (await get('live')).body.data;
  check(
    'live presence and activity trail',
    live.inside.some((v) => v.id === id && v.activities.length === 2 && v.visitType.code === 'SELF_STUDY'),
  );
  const history = 'students/' + s.id + '/history';
  const family = (await get(history, parent)).body.data;
  check(
    'linked parent sees presence without staff notes',
    family?.some((v) => v.id === id && !('note' in v) && !('staffId' in v.activities[0])),
  );
  const other = await db.student.create({
    data: { branchId: s.branchId, fullNameEn: 'Unlinked fixture', dateOfBirth: new Date('2010-01-01') },
  });
  check(
    'parent denied unrelated student',
    [403, 404].includes((await get('students/' + other.id + '/history', parent)).status),
  );
  check(
    'correction requires confirmation',
    (await post(id + '/correct', { location: 'Changed', reason: 'Correction' }, admin)).status === 400,
  );
  check(
    'confirmed correction audited',
    (await post(id + '/correct', { location: 'Changed', reason: 'Correction', confirm: true }, admin)).status <
      300 && (await db.visitEvent.count({ where: { visitId: id, type: 'CORRECTION' } })) === 1,
  );
  const outs = await Promise.all(
    [1, 2].map(() => post('scan', { qr, action: 'CHECK_OUT', idempotencyKey: randomUUID() })),
  );
  check(
    'only one simultaneous departure',
    outs.filter((r) => r.body.data?.status === 'RECORDED').length === 1 &&
      outs.filter((r) => r.status === 409).length === 1,
  );
  const self = await post('manual', manual('CHECK_IN', 'SELF_STUDY'));
  check('manual self study without a class', self.body.data?.status === 'RECORDED');
  check('manual departure', (await post('manual', manual('CHECK_OUT'))).body.data?.status === 'RECORDED');
  check('class attendance unchanged', before === (await summaryCount()));
  const report = (
    await get(
      'reports/summary?from=' +
        new Date(Date.now() - 86400000).toISOString() +
        '&to=' +
        new Date().toISOString() +
        '&studentId=' +
        s.id,
    )
  ).body.data;
  check(
    'report counts both activity types',
    report?.byType.some((p) => p.code === 'PRACTICAL') &&
      report.byType.some((p) => p.code === 'SELF_STUDY' && p.visits === 2),
  );
  const ids = [id, self.body.data?.visitId].filter(Boolean);
  const deliveries = () =>
    db.notificationDelivery.findMany({
      where: {
        channel: 'SMS',
        notification: { OR: ids.map((visitId) => ({ data: { path: ['visitId'], equals: visitId } })) },
      },
    });
  let sms = [];
  for (let n = 0; n < 30; n++) {
    sms = await deliveries();
    if (sms.length === 4 && sms.every((d) => d.status === 'DEV_LOGGED')) break;
    await sleep(250);
  }
  check(
    'one test SMS per physical transition, no unresolved placeholders',
    sms.length === 4 &&
      sms.every((d) => d.status === 'DEV_LOGGED' && !d.body.includes('{{') && !d.body.includes(s.qrSecret)),
  );
  if (sms.length) {
    const testNote = await db.notification.create({
      data: { event: 'RETRY_TEST', category: 'ATTENDANCE', title: 'Test', body: 'Test' },
    });
    const d = await db.notificationDelivery.create({
      data: {
        notificationId: testNote.id,
        channel: 'SMS',
        target: 'test-only',
        body: 'Retry fixture',
        status: 'PROCESSING',
        attempts: 1,
        nextAttemptAt: new Date(Date.now() + 300000),
      },
    });
    const keys = [];
    const adapter = {
      SMS: {
        send: async (_t, _s, _b, key) => {
          keys.push(key);
          if (keys.length === 1) throw Error('test outage');
          return { status: 'DELIVERED', provider: 'test' };
        },
      },
    };
    check('outage queues retry', (await deliverOne(db, d.id, adapter)) === 'RETRY');
    const queued = await db.notificationDelivery.findUniqueOrThrow({ where: { id: d.id } });
    check('backoff persisted', queued.status === 'QUEUED' && queued.nextAttemptAt > new Date());
    await db.notificationDelivery.update({ where: { id: d.id }, data: { status: 'PROCESSING', attempts: 2 } });
    check('retry reuses provider key', (await deliverOne(db, d.id, adapter)) === 'SENT' && keys[0] === keys[1]);
  }
} finally {
  await settings(orig);
  await db.$disconnect();
}
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
