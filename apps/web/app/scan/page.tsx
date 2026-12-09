'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocale, useT, pick } from '@/lib/i18n';
import { api, ApiError, errorMessage } from '@/lib/api';
import Link from 'next/link';
import { PortalShell, useMe, can } from '@/components/Portal';
import { useLoad, State, AttendanceChip } from '@/components/Views';
import { fmtTime } from '@/lib/format';
import { readQueue, writeQueue, QueuedScan } from '@/lib/offlineQueue';

declare global { interface Window { BarcodeDetector?: any } }

function Scanner() {
  const t = useT(); const l = useLocale(); const me = useMe();
  const { data: sessions, loading, error, reload } = useLoad<any[]>('/attendance/sessions/active');
  const [sid, setSid] = useState(''); const [dir, setDir] = useState<'IN' | 'OUT'>('IN'); const [input, setInput] = useState('');
  const [result, setResult] = useState<{ kind: 'ok' | 'warn' | 'bad'; text: string } | null>(null);
  const [queued, setQueued] = useState(0); const [camera, setCamera] = useState(false); const [roster, setRoster] = useState<any[]>([]);
  const videoRef = useRef<HTMLVideoElement>(null); const busy = useRef(false); const lastCode = useRef({ code: '', at: 0 });
  const session = sessions?.find((s) => s.id === sid);

  const loadRoster = useCallback(() => { if (sid) api(`/attendance/sessions/${sid}/roster`).then((r) => setRoster(r.data)).catch(() => {}); }, [sid]);
  useEffect(loadRoster, [loadRoster]);
  useEffect(() => { readQueue().then((q) => setQueued(q.length)); }, []);

  const sync = useCallback(async () => {
    const q = await readQueue(); if (!q.length || !navigator.onLine) return;
    try {
      const r = await api<any[]>('/attendance/sync', { method: 'POST', body: { events: q } });
      // Keep only events that failed for network-like reasons; drop accepted/duplicate/rejected ones.
      const keep = q.filter((e) => { const x = r.data.find((y) => y.idempotencyKey === e.idempotencyKey); return !x; });
      await writeQueue(keep); setQueued(keep.length); if (!keep.length) setResult({ kind: 'ok', text: t('web.synced') }); loadRoster();
    } catch { /* still offline */ }
  }, [t, loadRoster]);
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
      setResult({ kind: d.status === 'RECORDED' ? 'ok' : 'warn', text: `${d.studentName} (${d.studentNo}) — ${d.status === 'RECORDED' ? t('web.recorded') : d.status === 'DUPLICATE' ? t('web.duplicate') : t('web.pendingReview')} · ${t(`attendanceStatus.${d.attendanceStatus}`)} · ${fmtTime(d.at, l)}` });
      loadRoster();
    } catch (e) {
      if (!(e instanceof ApiError)) {
        // Network failure: queue encrypted on this device; never claim the parent was notified.
        const q = [...(await readQueue()), ev]; await writeQueue(q); setQueued(q.length);
        setResult({ kind: 'warn', text: t('web.offlineQueued', { n: q.length }) });
      } else setResult({ kind: 'bad', text: errorMessage(e, t) });
    }
    setInput(''); busy.current = false;
  }, [sid, dir, t, l, loadRoster]);

  useEffect(() => {
    if (!camera) return;
    let stream: MediaStream | null = null, stop = false;
    (async () => {
      // Native BarcodeDetector where available (Chrome/Android); jsQR fallback for iPhone Safari and Firefox.
      const detector = window.BarcodeDetector ? new window.BarcodeDetector({ formats: ['qr_code'] }) : null;
      const jsQR = detector ? null : (await import('jsqr')).default;
      const canvas = document.createElement('canvas'); const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!detector && !ctx) { setResult({ kind: 'bad', text: t('web.cameraUnsupported') }); setCamera(false); return; }
      if (!navigator.mediaDevices?.getUserMedia) { setResult({ kind: 'bad', text: t('web.cameraUnsupported') }); setCamera(false); return; }
      try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }); } catch { setCamera(false); return; }
      const v = videoRef.current!; v.srcObject = stream; v.setAttribute('playsinline', 'true'); v.muted = true; await v.play();
      while (!stop) {
        try {
          let c: string | undefined;
          if (detector) c = (await detector.detect(v))[0]?.rawValue;
          else if (jsQR && ctx && v.videoWidth) {
            const scale = Math.min(1, 640 / v.videoWidth);
            canvas.width = Math.round(v.videoWidth * scale); canvas.height = Math.round(v.videoHeight * scale);
            ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
            c = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, { inversionAttempts: 'dontInvert' })?.data || undefined;
          }
          // Ignore the same code for 4 seconds so one card held up isn't sent repeatedly.
          if (c && !(c === lastCode.current.code && Date.now() - lastCode.current.at < 4000)) { lastCode.current = { code: c, at: Date.now() }; await submit(c); }
        } catch { /* frame not ready */ }
        await new Promise((r) => setTimeout(r, 250));
      }
    })();
    return () => { stop = true; stream?.getTracks().forEach((tr) => tr.stop()); };
  }, [camera, submit, t]);

  async function markAbsent(studentId: string) {
    const reason = prompt(t('web.absentReason'))?.trim();
    if (!reason || reason.length < 3) return;
    try { await api(`/attendance/sessions/${sid}/correct`, { method: 'POST', body: { studentId, status: 'ABSENT', reason } }); loadRoster(); }
    catch (e) { setResult({ kind: 'bad', text: errorMessage(e, t) }); }
  }

  async function toggleOpen(open: boolean) {
    try { await api(`/attendance/sessions/${sid}/${open ? 'open' : 'close'}`, { method: 'POST' }); reload(); loadRoster(); }
    catch (e) { setResult({ kind: 'bad', text: errorMessage(e, t) }); }
  }

  return (
    <State loading={loading} error={error} empty={!sessions?.length} emptyText={<div className="panel" style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '.6rem' }}>
      <strong>{t('web.noSessions')}</strong><span className="muted">{t('web.noSessionsHint')}</span>
      {can(me, 'classes.manage') && <Link className="btn btn-primary" href="/admin/timetable">{t('web.openTimetable')}</Link>}
    </div>}>
      <div className="stack">
        {queued > 0 && <div className="alert alert-warn" role="status">{t('web.offlineQueued', { n: queued })}</div>}
        <div className="panel">
          <label htmlFor="sess">{t('web.chooseSession')}</label>
          <select id="sess" value={sid} onChange={(e) => setSid(e.target.value)}>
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
            <div role="radiogroup" aria-label="Direction" className="row">
              <button role="radio" aria-checked={dir === 'IN'} className={`btn ${dir === 'IN' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setDir('IN')}>⬇ {t('actions.checkIn')}</button>
              <button role="radio" aria-checked={dir === 'OUT'} className={`btn ${dir === 'OUT' ? 'btn-gold' : 'btn-ghost'}`} onClick={() => setDir('OUT')}>⬆ {t('actions.checkOut')}</button>
            </div>
            <form className="row" onSubmit={(e) => { e.preventDefault(); submit(input); }}>
              <div style={{ flex: '1 1 240px' }}><label htmlFor="code" className="sr-only">{t('web.enterId')}</label>
                <input id="code" value={input} onChange={(e) => setInput(e.target.value)} placeholder={t('web.enterId')} autoComplete="off" autoFocus /></div>
              <button className="btn btn-primary">{dir === 'IN' ? t('actions.checkIn') : t('actions.checkOut')}</button>
              <button type="button" className="btn btn-ghost" onClick={() => setCamera(!camera)}>📷 {camera ? t('web.cameraStop') : t('web.cameraStart')}</button>
            </form>
            {camera && <video ref={videoRef} muted playsInline style={{ width: '100%', maxWidth: 420, borderRadius: 16, background: '#000' }} />}
            {result && <div role="status" aria-live="assertive" className={`scan-result alert-${result.kind}`}>{result.kind === 'ok' ? '✓ ' : result.kind === 'warn' ? '⚠ ' : '✗ '}{result.text}</div>}
          </div>
        )}
        {sid && (
          <div className="panel">
            <h2 style={{ fontSize: 'var(--fs-4)' }}>{t('web.roster')} ({roster.filter((r) => r.attendance).length}/{roster.length})</h2>
            {session?.attendanceOpen
              ? <p className="muted" style={{ marginTop: 0 }}><b>{t('web.manualMark')}:</b> {t('web.manualMarkHint')}</p>
              : <p className="muted" style={{ marginTop: 0 }}>{t('web.openToMark')}</p>}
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
  );
}
export default function Page() { const t = useT(); return <PortalShell title={t('web.scanTitle')}><Scanner /></PortalShell>; }
