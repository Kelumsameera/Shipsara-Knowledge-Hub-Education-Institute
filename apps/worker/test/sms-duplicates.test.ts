import { afterEach, describe, expect, it, vi } from 'vitest';
import { NotifyLkAdapter, PermanentError, UnknownResultError } from '../src/adapters';
import { closeInterruptedSms, deliverOne, SENDING } from '../src/dispatch';
import { handlers } from '../src/handlers';

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('Notify.lk results', () => {
  const send = (reply: () => Promise<Response>) => {
    vi.stubGlobal('fetch', vi.fn(reply));
    return new NotifyLkAdapter('u', 'k', 's').send('+94770000000', null, 'hi').then((r) => r.status, (e: Error) => e);
  };
  const json = (status: number, body: unknown) => async () => new Response(JSON.stringify(body), { status });
  const netError = (code: string) => async () => { throw Object.assign(new TypeError('fetch failed'), { cause: { code } }); };

  it('accepted', async () => expect(await send(json(200, { status: 'success' }))).toBe('SENT'));
  it('a timeout may already be delivered: never retried', async () =>
    expect(await send(async () => { throw new DOMException('timed out', 'TimeoutError'); })).toBeInstanceOf(UnknownResultError));
  it('a dropped connection is unknown', async () => expect(await send(netError('ECONNRESET'))).toBeInstanceOf(UnknownResultError));
  it('an unreadable answer is unknown', async () => {
    expect(await send(async () => new Response('<html>', { status: 200 }))).toBeInstanceOf(UnknownResultError);
    expect(await send(async () => new Response('<html>', { status: 502 }))).toBeInstanceOf(UnknownResultError);
  });
  it('retries only when nothing can have been sent', async () => {
    for (const reply of [netError('ENOTFOUND'), netError('ECONNREFUSED'), json(401, {}), json(429, {}), json(200, { status: 'error' })]) {
      const e = await send(reply);
      expect(e).toBeInstanceOf(Error);
      expect(e).not.toBeInstanceOf(PermanentError);
    }
  });
  it('a refused number fails at once', async () => {
    const e = await send(json(400, { message: 'bad number' }));
    expect(e).toBeInstanceOf(PermanentError);
    expect(e).not.toBeInstanceOf(UnknownResultError);
  });
});

/** One delivery row with the conditional updates deliverOne relies on. */
function fakeDelivery(over: Record<string, unknown> = {}) {
  const row: Record<string, any> = { id: 'd1', channel: 'SMS', target: '+94770000000', subject: null, body: 'hi', status: 'PROCESSING', attempts: 1, lastError: null, nextAttemptAt: new Date(Date.now() + 300_000), notification: { category: 'ATTENDANCE', event: 'ATTENDANCE_CHECK_IN', data: {} }, ...over };
  let failSaves = 0;
  const db = {
    notificationDelivery: {
      findUniqueOrThrow: async () => ({ ...row }),
      update: async ({ data }: any) => { if (data.status === 'SENT' && failSaves-- > 0) throw new Error('db down'); Object.assign(row, data); },
      updateMany: async ({ where: w, data }: any) => {
        const ok = (w.status === undefined || row.status === w.status) && (w.attempts === undefined || row.attempts === w.attempts)
          && (w.channel === undefined || row.channel === w.channel) && (w.lastError === undefined || row.lastError === w.lastError)
          && (!w.OR || row.lastError === null || row.lastError !== w.OR[1].lastError.not) && (!w.nextAttemptAt || row.nextAttemptAt <= w.nextAttemptAt.lte);
        if (ok) Object.assign(row, data);
        return { count: ok ? 1 : 0 };
      },
    },
  };
  return { row, db: db as never, failSaves: (n: number) => { failSaves = n; } };
}
const smsWith = (send: () => Promise<unknown>) => { const fn = vi.fn(send); return { fn, adapters: { SMS: { send: fn } } as never }; };
const accepted = async () => ({ status: 'SENT', provider: 'test' });

describe('one SMS is sent at most once', () => {
  it('a database error after the send does not queue it again', async () => {
    const d = fakeDelivery(); d.failSaves(1);
    const { fn, adapters } = smsWith(accepted);
    expect(await deliverOne(d.db, 'd1', adapters)).toBe('SENT');
    expect(fn).toHaveBeenCalledTimes(1);
    expect(d.row).toMatchObject({ status: 'SENT', lastError: null });
  });
  it('two senders holding the same row send it once', async () => {
    const d = fakeDelivery();
    const { fn, adapters } = smsWith(accepted);
    await Promise.all([deliverOne(d.db, 'd1', adapters), deliverOne(d.db, 'd1', adapters)]);
    expect(fn).toHaveBeenCalledTimes(1);
  });
  it('an unknown result is FAILED, not QUEUED', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const d = fakeDelivery();
    const { adapters } = smsWith(async () => { throw new UnknownResultError('timeout'); });
    expect(await deliverOne(d.db, 'd1', adapters)).toBe('FAILED');
    expect(d.row.status).toBe('FAILED');
  });
  it('a send interrupted by a restart is closed, not repeated', async () => {
    const d = fakeDelivery({ lastError: SENDING, nextAttemptAt: new Date(Date.now() - 1000) });
    const { fn, adapters } = smsWith(accepted);
    expect(await deliverOne(d.db, 'd1', adapters)).toBe('SKIPPED');
    expect(await closeInterruptedSms(d.db)).toBe(1);
    expect(fn).not.toHaveBeenCalled();
    expect(d.row.status).toBe('FAILED');
  });
  it('a row claimed but never sent is still delivered after a restart', async () => {
    const d = fakeDelivery({ attempts: 2 });
    expect(await closeInterruptedSms(d.db)).toBe(0);
    expect(await deliverOne(d.db, 'd1', smsWith(accepted).adapters)).toBe('SENT');
  });
});

/** Enough of a transaction for the attendance handlers and notify(). */
function fakeTx(guardians: { userId: string; phone: string | null; smsOff?: boolean }[]) {
  const notifications: any[] = [], deliveries: any[] = [];
  const tx = {
    student: { findUniqueOrThrow: async () => ({ id: 's1', userId: null, preferredName: 'Nimal', fullNameEn: 'Nimal', fullNameSi: null }) },
    classSession: { findUniqueOrThrow: async () => ({ id: 'x1', startsAt: new Date(), class: { nameEn: 'Maths', nameSi: null } }) },
    studentGuardian: { findMany: async () => guardians.map((g) => ({ guardian: { phone: g.phone, user: { id: g.userId, locale: 'en', email: null } } })) },
    device: { findMany: async () => [] },
    user: { findUnique: async () => ({ locale: 'en', status: 'ACTIVE', email: null }) },
    notificationPreference: { findMany: async ({ where }: any) => (guardians.find((g) => g.userId === where.userId)?.smsOff ? [{ channel: 'SMS', enabled: false }] : []) },
    notificationTemplate: { findUnique: async () => null },
    systemSetting: { findUnique: async () => null },
    notification: {
      findUnique: async ({ where }: any) => notifications.find((n) => n.dedupeKey === where.dedupeKey) ?? null,
      create: async ({ data }: any) => { const n = { id: `n${notifications.length}`, ...data }; notifications.push(n); return n; },
    },
    notificationDelivery: {
      create: async ({ data }: any) => { deliveries.push(data); },
      count: async ({ where }: any) => deliveries.filter((d) => d.notificationId === where.notificationId && d.channel === 'SMS' && d.status !== 'SKIPPED').length,
    },
  };
  return { tx: tx as never, notifications, sms: () => deliveries.filter((d) => d.channel === 'SMS' && d.status === 'QUEUED').map((d) => d.target) };
}

describe('guardians who share a phone', () => {
  const p = { eventId: 'att:x1:s1:IN', studentId: 's1', sessionId: 'x1', at: new Date().toISOString() };
  for (const type of ['attendance.check_in', 'attendance.check_out', 'attendance.absent']) {
    it(`${type}: one SMS per phone, in-app for every guardian`, async () => {
      const f = fakeTx([{ userId: 'a', phone: '+94771' }, { userId: 'b', phone: '+94771' }, { userId: 'c', phone: '+94772' }]);
      await handlers[type](f.tx, p);
      expect(f.sms()).toEqual(['+94771', '+94772']);
      expect(f.notifications).toHaveLength(3);
      await handlers[type](f.tx, p); // the same event processed again
      expect(f.sms()).toHaveLength(2);
    });
  }
  it('the second guardian still gets the SMS when the first switched SMS off', async () => {
    const f = fakeTx([{ userId: 'a', phone: '+94771', smsOff: true }, { userId: 'b', phone: '+94771' }]);
    await handlers['attendance.check_in'](f.tx, p);
    expect(f.sms()).toEqual(['+94771']);
  });
});

describe('student approval', () => {
  const approve = async (over: { studentPhone?: string | null; parentInvited?: boolean } = {}) => {
    const deliveries: any[] = [];
    const tx = {
      student: { findUniqueOrThrow: async () => ({ id: 's1', userId: 'su', phone: over.studentPhone ?? null, email: null, preferredName: 'Nimal', fullNameEn: 'Nimal', fullNameSi: null, guardians: [{ isPrimary: true, guardian: { userId: 'pu', phone: '+94771', email: null } }] }) },
      user: { findUniqueOrThrow: async ({ where }: any) => ({ id: where.id, locale: 'en', phone: null, email: null }), findUnique: async () => ({ locale: 'en', status: 'ACTIVE', email: null }) },
      notificationPreference: { findMany: async () => [] }, notificationTemplate: { findUnique: async () => null }, systemSetting: { findUnique: async () => null },
      notification: { findUnique: async () => null, create: async ({ data }: any) => ({ id: data.dedupeKey, ...data }) },
      notificationDelivery: { create: async ({ data }: any) => { deliveries.push(data); } },
    };
    const invites = [{ userId: 'su', token: 'STU' }, ...(over.parentInvited === false ? [] : [{ userId: 'pu', token: 'PAR' }])];
    await handlers['student.approved'](tx as never, { studentId: 's1', studentNo: 'SKH-1', invites });
    return deliveries.filter((d) => d.channel === 'SMS');
  };
  it('one SMS with both links when the student has no phone', async () => {
    const sms = await approve();
    expect(sms).toHaveLength(1);
    expect(sms[0].body).toContain('token=PAR');
    expect(sms[0].body).toContain('token=STU');
    expect(sms[0].body.replace(/https?:\/\/\S+token=\S+/g, '')).not.toMatch(/STU|PAR/); // both links are scrubbed after sending
  });
  it('separate messages when the student has a phone', async () => expect((await approve({ studentPhone: '+94779' })).map((d) => d.target)).toEqual(['+94779', '+94771']));
  it('a parent who already has an account still receives the student link', async () => {
    const sms = await approve({ parentInvited: false });
    expect(sms).toHaveLength(1);
    expect(sms[0].body).toContain('token=STU');
  });
});
