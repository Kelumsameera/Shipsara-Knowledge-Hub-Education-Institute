import { NextResponse } from 'next/server';
import type { RelayTest } from '@skh/config/src/mailRelay';
import { verifyRelayRequest, transport, errorCode, log } from '../../../../../lib/mailRelay.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

/** Connects, negotiates TLS and authenticates. Does not send mail, so success is "CONNECTED", not "DELIVERED". */
export async function POST(req: Request) {
  const v = await verifyRelayRequest<RelayTest>(req);
  if (!v.ok) { log('rejected', { route: 'test', code: v.code }); return NextResponse.json({ ok: false, code: v.code }, { status: v.status }); }
  const started = Date.now();
  try {
    await transport(v.smtp).verify();
    log('verified', { ms: Date.now() - started, port: v.smtp.port, secure: v.smtp.secure });
    return NextResponse.json({ ok: true, code: 'CONNECTED', detail: `${v.smtp.port}/${v.smtp.secure ? 'TLS' : 'STARTTLS'} · ${Date.now() - started} ms` });
  } catch (e) {
    const code = errorCode(e);
    log('verify_failed', { code, ms: Date.now() - started });
    return NextResponse.json({ ok: false, code, detail: (e as Error).message.replace(/\S+@\S+/g, '[address]').slice(0, 160) });
  }
}
