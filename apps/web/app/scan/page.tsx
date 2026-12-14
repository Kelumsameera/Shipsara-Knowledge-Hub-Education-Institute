'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocale, useT, pick } from '@/lib/i18n';
import { api, ApiError, errorMessage, fetchPrivateBlob } from '@/lib/api';
import Link from 'next/link';
import { PortalShell, useMe, can } from '@/components/Portal';
import { useLoad, State, AttendanceChip } from '@/components/Views';
import { fmtDate, fmtTime } from '@/lib/format';
import { readQueue, writeQueue, QueuedScan } from '@/lib/offlineQueue';
import { REFUSED, SYNC_BATCH, serialQueue, settle, type RejectedScan } from './scanSync';

declare global { interface Window { BarcodeDetector?: any; webkitAudioContext?: typeof AudioContext } }

const changeQueue = serialQueue(readQueue, writeQueue);
type Scan = { kind: 'ok' | 'warn' | 'bad'; text: string; d?: any; photo?: string | null };

/** Short WebAudio tones: one high beep = recorded, two mid = duplicate/review, one low = rejected. */
function beep(kind: Scan['kind']) {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext; if (!Ctx) return;
    const ctx = new Ctx(); const tones = kind === 'ok' ? [[880, 0]] : kind === 'warn' ? [[620, 0], [620, .18]] : [[220, 0]];
    for (const [f, at] of tones) {
      const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = f; o.type = 'sine';
      g.gain.setValueAtTime(.0001, ctx.currentTime + at); g.gain.exponentialRampToValueAtTime(.25, ctx.currentTime + at + .02); g.gain.exponentialRampToValueAtTime(.0001, ctx.currentTime + at + (kind === 'bad' ? .45 : .14));
      o.connect(g).connect(ctx.destination); o.start(ctx.currentTime + at); o.stop(ctx.currentTime + at + .5);
    }
    setTimeout(() => ctx.close(), 1200);
    if (kind !== 'ok') navigator.vibrate?.(kind === 'bad' ? [200] : [80, 60, 80]);
  } catch { /* audio not allowed */ }
}

/** Decode a QR from an image or video frame: native BarcodeDetector first, jsQR fallback (iPhone Safari, Firefox). */
async function decodeFrame(src: CanvasImageSource & { width?: number; height?: number }, w: number, h: number, canvas: HTMLCanvasElement, detector: any): Promise<string | undefined> {
  if (detector) { try { const c = (await detector.detect(src))[0]?.rawValue; if (c) return c; } catch { /* fall through */ } }
  const ctx = canvas.getContext('2d', { willReadFrequently: true }); if (!ctx || !w || !h) return undefined;
  const scale = Math.min(1, 800 / Math.max(w, h));
  canvas.width = Math.round(w * scale); canvas.height = Math.round(h * scale);
  ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
  const jsQR = (await import('jsqr')).default;
  return jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, { inversionAttempts: 'attemptBoth' })?.data || undefined;
}

function Scanner() {
  const t = useT(); const l = useLocale(); const me = useMe();
  const { data: sessions, loading, error, reload } = useLoad<any[]>('/attendance/sessions/active');
  const [sid, setSid] = useState(''); const [dir, setDir] = useState<'IN' | 'OUT'>('IN'); const [input, setInput] = useState('');
  const [result, setResultRaw] = useState<Scan | null>(null);
  const [facing, setFacing] = useState<'environment' | 'user'>('environment');
  const fileRef = useRef<HTMLInputElement>(null);
  const setResult = useCallback((r: Scan | null) => { setResultRaw((old) => { if (old?.photo) URL.revokeObjectURL(old.photo); return r; }); if (r) beep(r.kind); }, []);
  const [queued, setQueued] = useState(0); const [held, setHeld] = useState(false); const [rejected, setRejected] = useState<RejectedScan[]>([]); const syncing = useRef(false); const [camera, setCamera] = useState(false);
  const [rosterRevision, setRosterRevision] = useState(0);
  const [rosterResult, setRosterResult] = useState<{ key: string; rows: any[]; error: unknown } | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null); const busy = useRef(false); const lastCode = useRef({ code: '', at: 0 });
  const session = sessions?.find((s) => s.id === sid);

  const rosterSessionId = session?.id;
  const rosterKey = `${rosterSessionId ?? ''}:${rosterRevision}`;
  const currentRoster = rosterResult?.key === rosterKey ? rosterResult : null;
  const roster = currentRoster?.rows ?? [];
  const loadRoster = useCallback(() => setRosterRevision((revision) => revision + 1), []);
  useEffect(() => {
    if (!rosterSessionId) return;
    let current = true;
    api<any[]>(`/attendance/sessions/${rosterSessionId}/roster`).then(({ data }) => {
      if (current) setRosterResult({ key: rosterKey, rows: data, error: null });
    }).catch((error: unknown) => {
      if (current) setRosterResult({ key: rosterKey, rows: [], error });
    });
    return () => { current = false; };
  }, [rosterKey, rosterSessionId]);
  useEffect(() => { readQueue().then((q) => setQueued(q.length)); }, []);

  const sync = useCallback(async () => {
    if (syncing.current || !navigator.onLine) return;
    syncing.current = true;
    try {
      const all = await readQueue(); if (!all.length) return;
      let left = all.length, refused = 0;
      for (let i = 0; i < all.length; i += SYNC_BATCH) {
        const batch = all.slice(i, i + SYNC_BATCH);
        const r = await api<any[]>('/attendance/sync', { method: 'POST', body: { events: batch } });
        // Accepted scans and final refusals leave the queue; anything else (server error) is sent again later.
        const done = settle(batch, r.data); const gone = new Set([...done.sent, ...done.rejected.map((x) => x.event.idempotencyKey)]);
        if (done.rejected.length) { refused += done.rejected.length; setRejected((old) => [...old, ...done.rejected]); beep('bad'); }
        left = (await changeQueue((q) => q.filter((e) => !gone.has(e.idempotencyKey)))).length; setQueued(left);
      }
      setHeld(left > 0); if (!left && !refused) setResult({ kind: 'ok', text: t('web.synced') });
      loadRoster();
    } catch (e) { setHeld(e instanceof ApiError); /* a network failure means we are still offline */ }
    finally { syncing.current = false; }
  }, [t, loadRoster, setResult]);
  useEffect(() => { window.addEventListener('online', sync); const i = setInterval(sync, 30_000); sync(); return () => { window.removeEventListener('online', sync); clearInterval(i); }; }, [sync]);

  const submit = useCallback(async (raw: string, d0?: 'IN' | 'OUT') => {
    const direction = d0 ?? dir;
    const code = raw.trim(); if (!code || !sid || busy.current) return;
    busy.current = true;
    const isQr = /^(D1|C1)\./.test(code);
    const ev: QueuedScan = { sessionId: sid, ...(isQr ? { qr: code } : { studentNo: code.toUpperCase() }), direction, idempotencyKey: crypto.randomUUID(), deviceTime: new Date().toISOString() };
    try {
      const r = await api('/attendance/scan', { method: 'POST', body: ev });
      const d = r.data;
      const kind: Scan['kind'] = d.status === 'RECORDED' ? 'ok' : 'warn';
      const text = d.status === 'RECORDED' ? t('web.recorded') : d.status === 'DUPLICATE' ? t('web.duplicateWarn') : d.status === 'TOO_SOON' ? t('web.tooSoonWarn', { n: d.minStayMinutes ?? 2, time: new Date(d.checkOutAllowedAt).toLocaleTimeString(l === 'si' ? 'si-LK' : 'en-LK', { timeZone: 'Asia/Colombo', hour: '2-digit', minute: '2-digit' }) }) : t('web.pendingReview');
      setResult({ kind, text, d, photo: null });
      if (d.hasPhoto && d.studentId) fetchPrivateBlob(`/api/v1/attendance/sessions/${sid}/students/${d.studentId}/photo`).then((b) => { const u = URL.createObjectURL(b); setResultRaw((cur) => { if (cur && cur.d === d) return { ...cur, photo: u }; URL.revokeObjectURL(u); return cur; }); }).catch(() => {});
      loadRoster();
    } catch (e) {
      if (!(e instanceof ApiError)) {
        // Network failure: queue encrypted on this device; never claim the parent was notified.
        try {
          const q = await changeQueue((old) => [...old, ev]); setQueued(q.length); setHeld(false);
          setResult({ kind: 'warn', text: t('web.offlineQueued', { n: q.length }) });
        } catch { setResult({ kind: 'bad', text: t('web.scanNotSaved') }); }
      } else setResult({ kind: 'bad', text: Object.hasOwn(REFUSED, e.code) ? t(REFUSED[e.code]) : errorMessage(e, t) });
    }
    setInput(''); busy.current = false;
  }, [sid, dir, t, l, loadRoster, setResult]);

  useEffect(() => {
    if (!camera) return;
    let stream: MediaStream | null = null, stop = false;
    const release = () => { stop = true; stream?.getTracks().forEach((tr) => tr.stop()); stream = null; };
    // Free the camera when the tab is hidden (phone locked / app switched); the user restarts it.
    const onHide = () => { if (document.hidden) { release(); setCamera(false); } };
    document.addEventListener('visibilitychange', onHide);
    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) { setResult({ kind: 'bad', text: t('web.cameraUnsupported') }); setCamera(false); return; }
      const detector = window.BarcodeDetector ? new window.BarcodeDetector({ formats: ['qr_code'] }) : null;
      const canvas = document.createElement('canvas');
      try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing } }, audio: false }); }
      catch (e) {
        const n = (e as DOMException)?.name;
        setResult({ kind: 'bad', text: n === 'NotAllowedError' || n === 'SecurityError' ? t('web.cameraDenied') : n === 'NotFoundError' || n === 'OverconstrainedError' ? t('web.cameraNotFound') : t('web.cameraUnsupported') });
        setCamera(false); return;
      }
      if (stop) { stream.getTracks().forEach((tr) => tr.stop()); return; }
      const v = videoRef.current!; v.srcObject = stream; v.setAttribute('playsinline', 'true'); v.muted = true;
      try { await v.play(); } catch { /* autoplay blocked until tap; frames still decode once playing */ }
      while (!stop) {
        try {
          if (!busy.current && v.readyState >= 2) {
            const c = await decodeFrame(v, v.videoWidth, v.videoHeight, canvas, detector);
            // Ignore the same code for 4 seconds so one card held up isn't sent repeatedly.
            if (c && !(c === lastCode.current.code && Date.now() - lastCode.current.at < 4000)) { lastCode.current = { code: c, at: Date.now() }; await submit(c); }
          }
        } catch { /* frame not ready */ }
        await new Promise((r) => setTimeout(r, 250));
      }
    })();
    return () => { document.removeEventListener('visibilitychange', onHide); release(); };
  }, [camera, facing, submit, t, setResult]);

  async function scanImage(file: File | undefined) {
    if (!file) return;
    try {
      const bmp = await createImageBitmap(file);
      const detector = window.BarcodeDetector ? new window.BarcodeDetector({ formats: ['qr_code'] }) : null;
      const c = await decodeFrame(bmp, bmp.width, bmp.height, document.createElement('canvas'), detector);
      bmp.close?.();
      if (c) await submit(c); else setResult({ kind: 'bad', text: t('web.noQrInImage') });
    } catch { setResult({ kind: 'bad', text: t('web.noQrInImage') }); }
    if (fileRef.current) fileRef.current.value = '';
  }

  async function markAbsent(studentId: string) {
    const reason = prompt(t('web.absentReason'))?.trim();
    if (!reason || reason.length < 3) return;
    try { await api(`/attendance/sessions/${sid}/correct`, { method: 'POST', body: { studentId, status: 'ABSENT', reason } }); loadRoster(); }
    catch (e) { setResult({ kind: 'bad', text: errorMessage(e, t) }); }
  }

  async function toggleOpen(open: boolean) {
    try { await api(`/attendance/sessions/${sid}/${open ? 'open' : 'close'}`, { method: 'POST' }); if (!open) setCamera(false); reload(); loadRoster(); }
    catch (e) { setResult({ kind: 'bad', text: errorMessage(e, t) }); }
  }

  return (
    <>
    {rejected.length > 0 && <div className="alert alert-bad" role="alert" style={{ marginBottom: '1rem' }}>
      <strong>{t('web.scansRejected', { n: rejected.length })}</strong>
      <ul>{rejected.map(({ event: e, reason }) => <li key={e.idempotencyKey}>{e.studentNo ?? t('web.scanQrCard')} · {e.direction === 'IN' ? t('actions.checkIn') : t('actions.checkOut')} · {fmtDate(e.deviceTime, l)} {fmtTime(e.deviceTime, l)}: {t(reason)}</li>)}</ul>
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRejected([])}>{t('web.scansRejectedOk')}</button>
    </div>}
    {queued > 0 && <div className="alert alert-warn" role="status" style={{ marginBottom: '1rem' }}>{t(held ? 'web.scansHeld' : 'web.offlineQueued', { n: queued })}</div>}
    <State loading={loading && !sessions} error={sessions ? null : error} empty={!sessions?.length} emptyText={<div className="panel" style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '.6rem' }}>
      <strong>{t('web.noSessions')}</strong><span className="muted">{t('web.noSessionsHint')}</span>
      {can(me, 'classes.manage') && <Link className="btn btn-primary" href="/admin/timetable">{t('web.openTimetable')}</Link>}
    </div>}>
      <div className="stack">
        <div className="panel">
          <label htmlFor="sess">{t('web.chooseSession')}</label>
          <select id="sess" value={sid} onChange={(e) => { setSid(e.target.value); setResult(null); loadRoster(); }}>
            <option value="">—</option>
            {sessions?.map((s) => <option key={s.id} value={s.id}>{fmtTime(s.startsAt, l)} · {pick(s.class, 'name', l)}{s.classroom ? ` · ${s.classroom.name}` : ''}{s.attendanceOpen ? ' ✓' : ''}</option>)}
          </select>
          {session && (
            <div className="row" style={{ marginTop: '1rem' }}>
              {session.attendanceOpen
                ? <button className="btn btn-danger" onClick={() => confirm(t('web.closeAttendance') + '?') && toggleOpen(false)}>{t('web.closeAttendance')}</button>
                : <button className="btn btn-primary" onClick={() => toggleOpen(true)}>{t('web.openAttendance')}</button>}
            </div>
          )}
        </div>
        {session?.attendanceOpen && (
          <div className="panel stack">
            <div role="radiogroup" aria-label={t('web.scanDirection')} className="row">
              <button role="radio" aria-checked={dir === 'IN'} className={`btn ${dir === 'IN' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setDir('IN')}>⬇ {t('actions.checkIn')}</button>
              <button role="radio" aria-checked={dir === 'OUT'} className={`btn ${dir === 'OUT' ? 'btn-gold' : 'btn-ghost'}`} onClick={() => setDir('OUT')}>⬆ {t('actions.checkOut')}</button>
            </div>
            <form className="row" onSubmit={(e) => { e.preventDefault(); submit(input); }}>
              <div style={{ flex: '1 1 240px' }}><label htmlFor="code" className="sr-only">{t('web.enterId')}</label>
                <input id="code" value={input} onChange={(e) => setInput(e.target.value)} placeholder={t('web.enterId')} autoComplete="off" autoFocus /></div>
              <button className="btn btn-primary">{dir === 'IN' ? t('actions.checkIn') : t('actions.checkOut')}</button>
            </form>
            <div className="row" style={{ gap: '.5rem', flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-ghost" onClick={() => setCamera(!camera)}>📷 {camera ? t('web.cameraStop') : t('web.cameraStart')}</button>
              {camera && <button type="button" className="btn btn-ghost" onClick={() => setFacing(facing === 'environment' ? 'user' : 'environment')}>🔄 {t('web.cameraSwitch')}</button>}
              <button type="button" className="btn btn-ghost" onClick={() => fileRef.current?.click()}>🖼 {t('web.scanImage')}</button>
              <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => void scanImage(e.target.files?.[0])} />
            </div>
            {camera && <video ref={videoRef} muted playsInline className="scan-video" style={{ transform: facing === 'user' ? 'scaleX(-1)' : undefined }} />}
            {result && <ScanCard r={result} />}
          </div>
        )}
        {session && (
          <div className="panel">
            <h2 style={{ fontSize: 'var(--fs-4)' }}>{t('web.roster')} ({roster.filter((r) => r.attendance).length}/{roster.length})</h2>
            {session?.attendanceOpen
              ? <p className="muted" style={{ marginTop: 0 }}><b>{t('web.manualMark')}:</b> {t('web.manualMarkHint')}</p>
              : <p className="muted" style={{ marginTop: 0 }}>{t('web.openToMark')}</p>}
            <State loading={!currentRoster} error={currentRoster?.error}>{null}</State>
            <ul className="list">{roster.map((r) => (
              <li key={r.id} className="row" style={{ justifyContent: 'space-between', gap: '.5rem' }}>
                <span>{r.preferredName ?? (l === 'si' ? r.fullNameSi || r.fullNameEn : r.fullNameEn)} <span className="muted">{r.studentNo}</span></span>
                <span className="row" style={{ gap: '.4rem', alignItems: 'center' }}>
                  {r.attendance ? <AttendanceChip status={r.attendance.status} /> : <span className="chip">{t('web.notInClass')}</span>}
                  {session?.attendanceOpen && r.studentNo && <>
                    <button type="button" className="btn btn-sm btn-primary" onClick={() => submit(r.studentNo, 'IN')}>{t('actions.checkIn')}</button>
                    <button type="button" className="btn btn-sm btn-ghost" onClick={() => submit(r.studentNo, 'OUT')}>{t('actions.checkOut')}</button>
                    {can(me, 'attendance.correct') && <button type="button" className="btn btn-sm btn-danger" onClick={() => markAbsent(r.id)}>{t('web.markAbsent')}</button>}
                  </>}
                </span>
              </li>))}</ul>
          </div>
        )}
      </div>
    </State>
    </>
  );
}
function ScanCard({ r }: { r: Scan }) {
  const t = useT(); const l = useLocale(); const d = r.d;
  if (!d) return <div role="status" aria-live="assertive" className={`scan-result alert-${r.kind}`}>{r.kind === 'warn' ? '⚠ ' : '✗ '}{r.text}</div>;
  const n = d.notification;
  return (
    <div role="status" aria-live="assertive" className={`scan-card scan-card-${r.kind}`}>
      <div className="scan-card-photo">{r.photo ? <img src={r.photo} alt="" /> : <span aria-hidden>{(d.studentName || '?').slice(0, 1)}</span>}</div>
      <div className="scan-card-body">
        <div className="scan-card-status">{r.kind === 'ok' ? '✓' : '⚠'} {d.status === 'DUPLICATE' || d.status === 'TOO_SOON' ? r.text : d.direction === 'OUT' ? t('web.scanCheckedOut') : t('web.scanCheckedIn')}</div>
        <strong className="scan-card-name">{d.studentName}</strong>
        <div className="muted">{d.studentNo}{d.className ? ` · ${l === 'si' ? d.classNameSi || d.className : d.className}` : ''}</div>
        <div className="muted">{t(`attendanceStatus.${d.attendanceStatus}`)} · {fmtTime(d.at, l)}</div>
        {d.status === 'PENDING_REVIEW' && <div>{r.text}</div>}
        {n && <div className="scan-card-notify">{n.status === 'SENT' ? t('web.notifySent', { n: n.parents }) : n.status === 'NONE' ? t('web.notifyNone') : t('web.notifyQueued')}{n.external ? ` · ${t('web.notifyExternal', { n: n.external })}` : ''}</div>}
      </div>
    </div>
  );
}

export default function Page() { const t = useT(); return <PortalShell title={t('web.scanTitle')} help="attendance.scan"><Scanner /></PortalShell>; }
