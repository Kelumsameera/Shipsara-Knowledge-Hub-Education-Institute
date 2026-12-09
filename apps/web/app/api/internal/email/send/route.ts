import { NextResponse } from 'next/server';
import { isRelayRecipient, type RelaySend } from '@skh/config/src/mailRelay';
import { verifyRelayRequest, transport, idempotency, errorCode, log } from '../../../../../lib/mailRelay.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(req: Request) {
  const v = await verifyRelayRequest<RelaySend>(req);
  if (!v.ok) { log('rejected', { route: 'send', code: v.code }); return NextResponse.json({ ok: false, code: v.code }, { status: v.status }); }
  const { body, smtp } = v;
  if (!body.id || !/^[\w:.-]{8,120}$/.test(body.id)) return NextResponse.json({ ok: false, code: 'BAD_ID' }, { status: 400 });
  if (!isRelayRecipient(body.to)) return NextResponse.json({ ok: false, code: 'BAD_RECIPIENT' }, { status: 400 });
  if (!body.subject || body.subject.length > 300 || !body.text || body.text.length > 200_000) return NextResponse.json({ ok: false, code: 'BAD_CONTENT' }, { status: 400 });
  const prior = idempotency.get(body.id);
  if (prior) return NextResponse.json({ ok: true, duplicate: true, messageId: prior.messageId });
  const started = Date.now();
  try {
    // Sender is fixed by the institute's saved settings, never by the request.
    const info = await transport(smtp).sendMail({
      from: { name: smtp.fromName || 'Sipsara Knowledge Hub', address: smtp.from }, replyTo: smtp.replyTo || undefined,
      to: body.to, subject: body.subject, text: body.text, html: body.html,
    });
    idempotency.set(body.id, info.messageId);
    log('sent', { id: body.id, ms: Date.now() - started, accepted: info.accepted?.length ?? 0, rejected: info.rejected?.length ?? 0 });
    if (!info.accepted?.length) return NextResponse.json({ ok: false, code: 'REJECTED', permanent: true }, { status: 502 });
    return NextResponse.json({ ok: true, messageId: info.messageId });
  } catch (e) {
    const code = errorCode(e);
    log('failed', { id: body.id, code, ms: Date.now() - started });
    // AUTH/REJECTED will not fix themselves; network errors are retried by the worker.
    return NextResponse.json({ ok: false, code, permanent: code === 'AUTH_FAILED' || code === 'REJECTED' }, { status: 502 });
  }
}
