import { describe, it, expect, vi, afterEach } from 'vitest';
import { relaySign, relayVerify, sealSmtp, openSmtp, isRelayRecipient, smtpSecure, classifySmtpError, RELAY_MAX_SKEW_MS } from '@skh/config/dist/mailRelay';
import { RelayEmailAdapter, PermanentError } from '../src/adapters';

const SECRET = 'x'.repeat(48);
const smtp = { host: 'smtp.example.test', port: 465, secure: true, user: 'u', pass: 'p@ss', from: 'office@example.test', fromName: 'Office' };

describe('mail relay signatures', () => {
  const body = '{"a":1}', ts = Date.now();
  it('accepts a valid signature', () => expect(relayVerify(SECRET, String(ts), relaySign(SECRET, ts, body), body)).toBeNull());
  it('rejects unsigned requests', () => expect(relayVerify(SECRET, null, null, body)).toBe('UNSIGNED'));
  it('rejects a tampered body', () => expect(relayVerify(SECRET, String(ts), relaySign(SECRET, ts, body), '{"a":2}')).toBe('BAD_SIGNATURE'));
  it('rejects a wrong secret', () => expect(relayVerify(SECRET, String(ts), relaySign('y'.repeat(48), ts, body), body)).toBe('BAD_SIGNATURE'));
  it('rejects expired and future timestamps', () => {
    const old = ts - RELAY_MAX_SKEW_MS - 1000;
    expect(relayVerify(SECRET, String(old), relaySign(SECRET, old, body), body)).toBe('EXPIRED');
    const fut = ts + RELAY_MAX_SKEW_MS + 1000;
    expect(relayVerify(SECRET, String(fut), relaySign(SECRET, fut, body), body)).toBe('EXPIRED');
  });
  it('rejects a changed timestamp with the old signature', () => expect(relayVerify(SECRET, String(ts + 1), relaySign(SECRET, ts, body), body)).toBe('BAD_SIGNATURE'));
  it('refuses to run with a short or missing secret', () => expect(relayVerify('short', String(ts), relaySign('short', ts, body), body)).toBe('NOT_CONFIGURED'));
});

describe('sealed SMTP settings', () => {
  it('round-trips and is not readable in transit', () => {
    const sealed = sealSmtp(SECRET, smtp);
    expect(sealed).not.toContain('p@ss');
    expect(openSmtp(SECRET, sealed)).toEqual(smtp);
  });
  it('cannot be opened with another secret', () => expect(() => openSmtp('z'.repeat(48), sealSmtp(SECRET, smtp))).toThrow());
});

describe('validation helpers', () => {
  it('accepts one plain address only', () => {
    expect(isRelayRecipient('student@example.lk')).toBe(true);
    for (const bad of ['a@b', 'x@y.com, z@w.com', 'Name <x@y.com>', 'x@y.com\r\nBcc: z@w.com', '']) expect(isRelayRecipient(bad)).toBe(false);
  });
  it('lets the standard port decide between implicit TLS and STARTTLS', () => {
    expect(smtpSecure('false', 465)).toBe(true);
    expect(smtpSecure('true', 587)).toBe(false); // STARTTLS; the transport sets requireTLS
    expect(smtpSecure('True', 2465)).toBe(true);
    expect(smtpSecure('no', 2465)).toBe(false);
  });
  it('classifies SMTP failures', () => {
    expect(classifySmtpError({ code: 'EAUTH', responseCode: 535 })).toBe('AUTH_FAILED');
    expect(classifySmtpError({ code: 'EDNS', message: 'getaddrinfo ENOTFOUND x' })).toBe('DNS_FAILED');
    expect(classifySmtpError({ code: 'ETIMEDOUT', message: 'Connection timeout' })).toBe('TIMEOUT');
    expect(classifySmtpError({ code: 'ESOCKET', message: 'wrong version number' })).toBe('TLS_FAILED');
  });
});

describe('RelayEmailAdapter', () => {
  afterEach(() => vi.unstubAllGlobals());
  const reply = (status: number, j: unknown) => vi.fn().mockResolvedValue({ ok: status < 300, status, json: async () => j });

  it('signs the request, seals SMTP settings and reuses the delivery id as idempotency key', async () => {
    const f = reply(200, { ok: true, messageId: '<m1>' });
    vi.stubGlobal('fetch', f);
    const r = await new RelayEmailAdapter('https://web.test', SECRET, smtp).send('a@example.lk', 'Hi', 'Body', 'delivery:123');
    expect(r).toMatchObject({ status: 'SENT', provider: 'smtp-via-vercel', providerMsgId: '<m1>' });
    const [url, init] = f.mock.calls[0];
    expect(url).toBe('https://web.test/api/internal/email/send');
    expect(init.body).not.toContain('p@ss');
    expect(JSON.parse(init.body).id).toBe('delivery:123');
    expect(relayVerify(SECRET, init.headers['x-skh-timestamp'], init.headers['x-skh-signature'], init.body)).toBeNull();
  });
  it('treats auth failures as permanent and timeouts as retryable', async () => {
    vi.stubGlobal('fetch', reply(502, { ok: false, code: 'AUTH_FAILED', permanent: true }));
    await expect(new RelayEmailAdapter('https://web.test', SECRET, smtp).send('a@example.lk', 'Hi', 'Body', 'k1')).rejects.toBeInstanceOf(PermanentError);
    vi.stubGlobal('fetch', reply(502, { ok: false, code: 'TIMEOUT', permanent: false }));
    const e = await new RelayEmailAdapter('https://web.test', SECRET, smtp).send('a@example.lk', 'Hi', 'Body', 'k2').catch((x) => x);
    expect(e).toBeInstanceOf(Error);
    expect(e).not.toBeInstanceOf(PermanentError);
  });
});
