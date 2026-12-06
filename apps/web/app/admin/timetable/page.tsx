'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { CalendarPlus, ChevronLeft, ChevronRight, List, MapPin, ScanLine, Video, LayoutGrid } from 'lucide-react';
import { useLocale, useT } from '@/lib/i18n';
import { api, errorMessage } from '@/lib/api';
import { PortalShell, useMe, can } from '@/components/Portal';
import { Dialog, Input, Textarea, useToast } from '@/components/Ui';
import { useLoad, State } from '@/components/Views';
import { ExtraSessionForm } from '@/components/Scheduling';

const TZ = 'Asia/Colombo';
const ymd = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const hm = (d: Date) => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
/** Calendar arithmetic on YYYY-MM-DD strings (noon UTC avoids any DST/offset edge). */
const addDays = (s: string, n: number) => { const d = new Date(`${s}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const monday = (s: string) => addDays(s, -((new Date(`${s}T12:00:00Z`).getUTCDay() + 6) % 7));
const TONE: Record<string, string> = { LIVE: 'chip-ok', READY: 'chip-ok', CANCELLED: 'chip-bad', RESCHEDULED: 'chip-warn', COMPLETED: '' };

function SessionDialog({ s, onClose, onDone }: { s: any; onClose: () => void; onDone: () => void }) {
  const t = useT(); const l = useLocale(); const me = useMe(); const toast = useToast();
  const [mode, setMode] = useState<'view' | 'cancel' | 'move'>('view'); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const start = new Date(s.startsAt), end = new Date(s.endsAt);
  const editable = can(me, 'sessions.manage') && ['SCHEDULED', 'READY'].includes(s.status) && end.getTime() > Date.now();
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr(null); const fd = new FormData(e.currentTarget); const v = (k: string) => String(fd.get(k) ?? '').trim();
    if (v('reason').length < 3) { setErr(t('ath.reasonHint')); return; }
    setBusy(true);
    try {
      if (mode === 'cancel') { await api(`/sessions/${s.id}/cancel`, { method: 'POST', body: { reason: v('reason') } }); toast(true, t('tt.cancelled')); }
      else { await api(`/sessions/${s.id}/reschedule`, { method: 'POST', body: { date: v('date'), startTime: v('startTime'), endTime: v('endTime'), reason: v('reason') } }); toast(true, t('tt.moved')); }
      onDone();
    } catch (ex) { setErr(errorMessage(ex, t)); setBusy(false); }
  }
  const title = `${s.class.code} · ${l === 'si' ? s.class.nameSi || s.class.nameEn : s.class.nameEn}`;
  return (
    <Dialog open onClose={onClose} title={title}
      footer={mode === 'view'
        ? <><Link className="btn btn-ghost" href={`/admin/classes?q=${encodeURIComponent(s.class.code)}`}>{t('tt.openClass')}</Link>
            {can(me, 'attendance.scan') && ['SCHEDULED', 'READY', 'LIVE'].includes(s.status) && ymd(start) === ymd(new Date()) && <Link className="btn btn-ghost" href="/scan"><ScanLine size={15} aria-hidden />{t('sch.openScanner')}</Link>}
            {can(me, 'attendance.read') && start.getTime() < Date.now() && <Link className="btn btn-ghost" href={`/admin/attendance/history?classId=${s.class.id}`}>{t('sch.viewAttendance')}</Link>}
            {editable && <><button type="button" className="btn btn-ghost" onClick={() => setMode('move')}>{t('tt.reschedule')}</button><button type="button" className="btn btn-danger" onClick={() => setMode('cancel')}>{t('tt.cancelSession')}</button></>}</>
        : <><button type="button" className="btn btn-ghost" onClick={() => { setMode('view'); setErr(null); }}>{t('actions.cancel')}</button><button form="tt-f" className={`btn ${mode === 'cancel' ? 'btn-danger' : 'btn-primary'}`} disabled={busy}>{t(mode === 'cancel' ? 'tt.cancelSession' : 'tt.reschedule')}</button></>}>
      <p style={{ marginTop: 0 }}>{new Intl.DateTimeFormat(l === 'si' ? 'si-LK' : 'en-LK', { timeZone: TZ, dateStyle: 'full' }).format(start)} · {hm(start)}–{hm(end)} <span className={`chip ${TONE[s.status] ?? ''}`}>{t(`tt.st.${s.status}`)}</span></p>
      <p className="muted" style={{ display: 'flex', gap: '.4rem', alignItems: 'center' }}>{s.class.mode === 'ONLINE' ? <><Video size={15} aria-hidden />{t('tt.online')}</> : <><MapPin size={15} aria-hidden />{s.classroom?.name ?? '—'}</>}</p>
      {s.kind && s.kind !== 'REGULAR' && <p><span className="chip chip-warn">{t(`sch.kinds.${s.kind}`)}</span></p>}
      {s.note && <p className="muted">{s.note}</p>}
      {s.cancelReason && <p className="alert alert-warn">{s.cancelReason}</p>}
      {mode !== 'view' && <form id="tt-f" onSubmit={submit} noValidate>
        {err && <div className="alert alert-bad" role="alert">{err}</div>}
        {mode === 'move' && <div className="form-grid">
          <Input name="date" type="date" label={t('tt.date')} required defaultValue={ymd(start)} />
          <Input name="startTime" type="time" label={t('tt.start')} required defaultValue={hm(start)} />
          <Input name="endTime" type="time" label={t('tt.end')} required defaultValue={hm(end)} />
        </div>}
        <Textarea name="reason" label={t('tt.reason')} placeholder={t('ath.reasonHint')} required minLength={3} maxLength={300} />
      </form>}
    </Dialog>
  );
}

function Week() {
  const t = useT(); const l = useLocale();
  const me = useMe();
  const [start, setStart] = useState(() => monday(ymd(new Date()))); const [classId, setClassId] = useState(''); const [open, setOpen] = useState<any>(null); const [k, setK] = useState(0);
  const [view, setView] = useState<'week' | 'list'>('week'); const [adding, setAdding] = useState(false);
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(start, i)), [start]);
  const { data: classes } = useLoad<any[]>('/classes?pageSize=100');
  const { data, loading, error } = useLoad<any[]>(`/sessions?from=${encodeURIComponent(`${start}T00:00:00+05:30`)}&to=${encodeURIComponent(`${addDays(start, 7)}T00:00:00+05:30`)}${classId ? `&classId=${classId}` : ''}&k=${k}`, [start, classId, k]);
  const byDay = useMemo(() => { const m = new Map<string, any[]>(); for (const s of data ?? []) { const d = ymd(new Date(s.startsAt)); m.set(d, [...(m.get(d) ?? []), s]); } return m; }, [data]);
  const today = ymd(new Date());
  const dayLabel = (d: string) => new Intl.DateTimeFormat(l === 'si' ? 'si-LK' : 'en-LK', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(`${d}T12:00:00Z`));
  return (<>
    <div className="row" style={{ gap: '.5rem', marginBottom: '1rem', flexWrap: 'wrap', alignItems: 'center' }}>
      <button type="button" className="icon-btn" onClick={() => setStart(addDays(start, -7))} aria-label={t('tt.prev')}><ChevronLeft size={18} /></button>
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setStart(monday(today))} disabled={start === monday(today)}>{t('tt.thisWeek')}</button>
      <button type="button" className="icon-btn" onClick={() => setStart(addDays(start, 7))} aria-label={t('tt.next')}><ChevronRight size={18} /></button>
      <b aria-live="polite" style={{ marginInline: '.5rem' }}>{dayLabel(days[0])} – {dayLabel(days[6])}</b>
      <select className="dt-filter" value={classId} onChange={(e) => setClassId(e.target.value)} aria-label={t('nav.classes')} style={{ marginInlineStart: 'auto' }}>
        <option value="">{t('tt.allClasses')}</option>
        {(classes ?? []).map((c) => <option key={c.id} value={c.id}>{c.code} · {l === 'si' ? c.nameSi || c.nameEn : c.nameEn}</option>)}
      </select>
      <div className="seg" role="group" aria-label={t('ui.n.timetable')}>
        <button type="button" aria-pressed={view === 'week'} onClick={() => setView('week')} aria-label={t('sch.weekView')} title={t('sch.weekView')}><LayoutGrid size={15} aria-hidden /></button>
        <button type="button" aria-pressed={view === 'list'} onClick={() => setView('list')} aria-label={t('sch.listView')} title={t('sch.listView')}><List size={15} aria-hidden /></button>
      </div>
      {can(me, 'sessions.manage') && <button type="button" className="btn btn-primary btn-sm" onClick={() => setAdding(true)}><CalendarPlus size={15} aria-hidden />{t('sch.addSession')}</button>}
    </div>
    {adding && <Dialog open wide onClose={() => setAdding(false)} title={t('sch.extra')}>
      <ExtraSessionForm classes={classes ?? []} onDone={() => { setAdding(false); setK(k + 1); }} onCancel={() => setAdding(false)} />
    </Dialog>}
    <State loading={loading && !data} error={error}>
      {view === 'list' ? <ul className="list tt-list">{(data ?? []).length === 0 ? <li className="muted">{t('tt.none')}</li> : (data ?? []).map((s) => (
        <li key={s.id}><button type="button" className="tt-s" data-status={s.status} onClick={() => setOpen(s)} style={{ width: '100%', textAlign: 'start' }}>
          <span className="tt-time">{dayLabel(ymd(new Date(s.startsAt)))} · {hm(new Date(s.startsAt))}–{hm(new Date(s.endsAt))}</span>
          <b>{s.class.code}</b> <span className="tt-name">{l === 'si' ? s.class.nameSi || s.class.nameEn : s.class.nameEn}</span>
          <span className="tt-meta">{s.class.mode === 'ONLINE' ? t('tt.online') : s.classroom?.name ?? ''}{s.kind && s.kind !== 'REGULAR' ? ` · ${t(`sch.kinds.${s.kind}`)}` : ''}{s.status !== 'SCHEDULED' ? ` · ${t(`tt.st.${s.status}`)}` : ''}</span>
        </button></li>))}</ul> :
      <div className="tt-week">
        {days.map((d) => (
          <section key={d} className="tt-day" data-today={d === today} aria-label={dayLabel(d)}>
            <h3>{dayLabel(d)}</h3>
            {(byDay.get(d) ?? []).length === 0 ? <p className="muted tt-none">{t('tt.none')}</p> :
              byDay.get(d)!.map((s) => (
                <button key={s.id} type="button" className="tt-s" data-status={s.status} onClick={() => setOpen(s)}>
                  <span className="tt-time">{hm(new Date(s.startsAt))}–{hm(new Date(s.endsAt))}</span>
                  <b>{s.class.code}</b><span className="tt-name">{l === 'si' ? s.class.nameSi || s.class.nameEn : s.class.nameEn}</span>
                  <span className="tt-meta">{s.class.mode === 'ONLINE' ? t('tt.online') : s.classroom?.name ?? ''}{s.kind && s.kind !== 'REGULAR' && <> · {t(`sch.kinds.${s.kind}`)}</>}{s.status !== 'SCHEDULED' && <> · {t(`tt.st.${s.status}`)}</>}</span>
                </button>))}
          </section>))}
      </div>}
    </State>
    {open && <SessionDialog s={open} onClose={() => setOpen(null)} onDone={() => { setOpen(null); setK(k + 1); }} />}
  </>);
}
export default function Page() { const t = useT(); return <PortalShell title={t('ui.n.timetable')} subtitle={t('tt.hint')}><Week /></PortalShell>; }
