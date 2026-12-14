'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { CalendarDays, CalendarPlus, CalendarRange, ChevronLeft, ChevronRight, DoorClosed, DoorOpen, List, MapPin, ScanLine, Video, LayoutGrid } from 'lucide-react';
import { useLocale, useT } from '@/lib/i18n';
import { api, errorMessage } from '@/lib/api';
import { PortalShell, useMe, can } from '@/components/Portal';
import { Dialog, Input, Textarea, useToast } from '@/components/Ui';
import { useLoad, State } from '@/components/Views';
import { ExtraSessionForm } from '@/components/Scheduling';
import { HelpButton } from '@/components/Help';
import { calDay } from '@/lib/format';

const TZ = 'Asia/Colombo';
const ymd = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const hm = (d: Date) => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
/** Calendar arithmetic on YYYY-MM-DD strings (noon UTC avoids any DST/offset edge). */
const addDays = (s: string, n: number) => { const d = new Date(`${s}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const monthStart = (s: string) => `${s.slice(0, 7)}-01`;
const addMonths = (s: string, n: number) => { const d = new Date(`${monthStart(s)}T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 10); };
const monday = (s: string) => addDays(s, -((new Date(`${s}T12:00:00Z`).getUTCDay() + 6) % 7));
const TONE: Record<string, string> = { LIVE: 'chip-ok', READY: 'chip-ok', CANCELLED: 'chip-bad', RESCHEDULED: 'chip-warn', COMPLETED: '' };

function SessionDialog({ s, onClose, onDone }: { s: any; onClose: () => void; onDone: () => void }) {
  const t = useT(); const l = useLocale(); const me = useMe(); const toast = useToast();
  const [mode, setMode] = useState<'view' | 'cancel' | 'move'>('view'); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const start = new Date(s.startsAt), end = new Date(s.endsAt);
  const live = !['CANCELLED', 'RESCHEDULED', 'COMPLETED'].includes(s.status);
  const canAttend = can(me, 'attendance.scan') && live && ymd(start) === ymd(new Date());
  const canHost = s.class.mode === 'ONLINE' && !!s.zoomMeeting && can(me, 'zoom.manage') && live && end.getTime() > Date.now();
  async function quick(fn: () => Promise<string | void>) {
    setBusy(true); setErr(null);
    try { const msg = await fn(); if (msg) toast(true, msg); } catch (ex) { setErr(errorMessage(ex, t)); } finally { setBusy(false); }
  }
  const toggleAttendance = () => quick(async () => { await api(`/attendance/sessions/${s.id}/${s.attendanceOpen ? 'close' : 'open'}`, { method: 'POST' }); const m = t(s.attendanceOpen ? 'tt.attClosed' : 'tt.attOpened'); onDone(); return m; });
  const startOnline = () => quick(async () => { const r = await api<any>(`/sessions/${s.id}/host`); if (r.data.isDev) return t('online.devNotice'); window.open(r.data.startUrl, '_blank', 'noopener'); });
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
            {(can(me, 'attendance.scan') || can(me, 'attendance.correct')) && <Link className="btn btn-primary" href={`/admin/attendance/manual?sessionId=${s.id}&classId=${s.class.id}&date=${ymd(start)}`}>{t('ui.n.manualAttendance')}</Link>}
            {can(me, 'attendance.scan') && ['SCHEDULED', 'READY', 'LIVE'].includes(s.status) && ymd(start) === ymd(new Date()) && <Link className="btn btn-ghost" href="/scan"><ScanLine size={15} aria-hidden />{t('sch.openScanner')}</Link>}
            {canAttend && <button type="button" className="btn btn-ghost" disabled={busy} onClick={toggleAttendance}>{s.attendanceOpen ? <DoorClosed size={15} aria-hidden /> : <DoorOpen size={15} aria-hidden />}{t(s.attendanceOpen ? 'tt.closeAttendance' : 'tt.openAttendance')}</button>}
            {canHost && <button type="button" className="btn btn-primary" disabled={busy} onClick={startOnline}><Video size={15} aria-hidden />{t('tt.startOnline')}</button>}
            {can(me, 'attendance.read') && start.getTime() < Date.now() && <Link className="btn btn-ghost" href={`/admin/attendance/history?classId=${s.class.id}`}>{t('sch.viewAttendance')}</Link>}
            {editable && <><button type="button" className="btn btn-ghost" onClick={() => setMode('move')}>{t('tt.reschedule')}</button><button type="button" className="btn btn-danger" onClick={() => setMode('cancel')}>{t('tt.cancelSession')}</button></>}</>
        : <><button type="button" className="btn btn-ghost" onClick={() => { setMode('view'); setErr(null); }}>{t('actions.cancel')}</button><button type="submit" form="tt-f" className={`btn ${mode === 'cancel' ? 'btn-danger' : 'btn-primary'}`} disabled={busy}>{t(mode === 'cancel' ? 'tt.cancelSession' : 'tt.reschedule')}</button></>}>
      <p style={{ marginTop: 0 }}>{calDay(ymd(start), l, 'full')} · {hm(start)}–{hm(end)} <span className={`chip ${TONE[s.status] ?? ''}`}>{t(`tt.st.${s.status}`)}</span></p>
      <p className="muted" style={{ display: 'flex', gap: '.4rem', alignItems: 'center' }}>{s.class.mode === 'ONLINE' ? <><Video size={15} aria-hidden />{t('tt.online')}</> : <><MapPin size={15} aria-hidden />{s.classroom?.name ?? '—'}</>}</p>
      {s.substituteTeacher
        ? <p className="muted"><span className="chip chip-warn">{t('tt.substitute')}</span> {s.substituteTeacher.fullName} <HelpButton ctx="timetable.substitute" /></p>
        : s.class.teachers?.length > 0 && <p className="muted">{s.class.teachers.map((x: any) => x.teacher.fullName).join(', ')}</p>}
      {canAttend && <p><span className={`chip ${s.attendanceOpen ? 'chip-ok' : ''}`}>{t(s.attendanceOpen ? 'tt.attOpen' : 'tt.attClosedState')}</span></p>}
      {mode === 'view' && err && <div className="alert alert-bad" role="alert">{err}</div>}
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

type View = 'day' | 'week' | 'month' | 'list';
function Week() {
  const t = useT(); const l = useLocale();
  const me = useMe();
  const today = ymd(new Date());
  const [anchor, setAnchor] = useState(today); const [open, setOpen] = useState<any>(null); const [k, setK] = useState(0);
  const [view, setView] = useState<View>('week'); const [adding, setAdding] = useState(false);
  const [f, setF] = useState({ classId: '', teacherId: '', classroomId: '', branchId: '' });
  const setFilter = (key: keyof typeof f) => (e: React.ChangeEvent<HTMLSelectElement>) => setF({ ...f, [key]: e.target.value });
  /** Visible range [from, to) as Colombo dates for the current view. */
  const [from, to] = useMemo(() => {
    if (view === 'day') return [anchor, addDays(anchor, 1)];
    if (view === 'month') { const m0 = monday(monthStart(anchor)); const m1 = addMonths(anchor, 1); return [m0, addDays(monday(addDays(m1, -1)), 7)]; }
    return [monday(anchor), addDays(monday(anchor), 7)];
  }, [view, anchor]);
  const step = (n: number) => setAnchor(view === 'day' ? addDays(anchor, n) : view === 'month' ? addMonths(anchor, n) : addDays(anchor, 7 * n));
  const days = useMemo(() => { const out: string[] = []; for (let d = from; d < to; d = addDays(d, 1)) out.push(d); return out; }, [from, to]);
  const { data: classes } = useLoad<any[]>('/classes?pageSize=100');
  const { data: teachers } = useLoad<any[]>(can(me, 'teachers.read') ? '/teachers?pageSize=100' : null);
  const { data: rooms } = useLoad<any[]>('/academics/classrooms?pageSize=100');
  const branches: { id: string; name: string; nameSi?: string | null }[] = (me as any)?.branches ?? [];
  const qs = Object.entries(f).filter(([, v]) => v).map(([key, v]) => `&${key}=${v}`).join('');
  const { data, loading, error } = useLoad<any[]>(`/sessions?from=${encodeURIComponent(`${from}T00:00:00+05:30`)}&to=${encodeURIComponent(`${to}T00:00:00+05:30`)}${qs}&k=${k}`, [from, to, qs, k]);
  const byDay = useMemo(() => { const m = new Map<string, any[]>(); for (const s of data ?? []) { const d = ymd(new Date(s.startsAt)); m.set(d, [...(m.get(d) ?? []), s]); } return m; }, [data]);
  const dayLabel = (d: string) => calDay(d, l);
  const title = view === 'day' ? calDay(anchor, l, 'full')
    : view === 'month' ? calDay(monthStart(anchor), l, 'month')
    : `${dayLabel(days[0])} – ${dayLabel(days[days.length - 1])}`;
  const isCurrent = view === 'day' ? anchor === today : view === 'month' ? monthStart(anchor) === monthStart(today) : monday(anchor) === monday(today);
  const name = (c: any) => l === 'si' ? c.nameSi || c.nameEn : c.nameEn;
  const meta = (s: any) => <>{s.class.mode === 'ONLINE' ? t('tt.online') : s.classroom?.name ?? ''}{s.kind && s.kind !== 'REGULAR' && <> · {t(`sch.kinds.${s.kind}`)}</>}{s.substituteTeacher && <> · {t('tt.substitute')}: {s.substituteTeacher.fullName}</>}{s.status !== 'SCHEDULED' && <> · {t(`tt.st.${s.status}`)}</>}{s.attendanceOpen && <> · {t('tt.attOpen')}</>}</>;
  const card = (s: any, withDay = false) => (
    <button key={s.id} type="button" className="tt-s" data-status={s.status} onClick={() => setOpen(s)} style={withDay ? { width: '100%', textAlign: 'start' } : undefined}>
      <span className="tt-time">{withDay && `${dayLabel(ymd(new Date(s.startsAt)))} · `}{hm(new Date(s.startsAt))}–{hm(new Date(s.endsAt))}</span>
      <b>{s.class.code}</b> <span className="tt-name">{name(s.class)}</span>
      <span className="tt-meta">{meta(s)}</span>
    </button>);
  const views: [View, any, string][] = [['day', CalendarDays, 'tt.dayView'], ['week', LayoutGrid, 'sch.weekView'], ['month', CalendarRange, 'tt.monthView'], ['list', List, 'sch.listView']];
  const curMonth = anchor.slice(0, 7);
  return (<>
    <div className="row" style={{ gap: '.5rem', marginBottom: '.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
      <button type="button" className="icon-btn" onClick={() => step(-1)} aria-label={t('tt.prev')}><ChevronLeft size={18} /></button>
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAnchor(today)} disabled={isCurrent}>{t('tt.today')}</button>
      <button type="button" className="icon-btn" onClick={() => step(1)} aria-label={t('tt.next')}><ChevronRight size={18} /></button>
      <b aria-live="polite" style={{ marginInline: '.5rem' }}>{title}</b>
      <div className="seg" role="group" aria-label={t('ui.n.timetable')} style={{ marginInlineStart: 'auto' }}>
        {views.map(([v, Icon, key]) => <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} aria-label={t(key)} title={t(key)}><Icon size={15} aria-hidden /></button>)}
      </div>
      {can(me, 'sessions.manage') && <button type="button" className="btn btn-primary btn-sm" onClick={() => setAdding(true)}><CalendarPlus size={15} aria-hidden />{t('sch.addSession')}</button>}
    </div>
    <div className="row" style={{ gap: '.5rem', marginBottom: '1rem', flexWrap: 'wrap' }}>
      <select className="dt-filter" value={f.classId} onChange={setFilter('classId')} aria-label={t('nav.classes')}>
        <option value="">{t('tt.allClasses')}</option>
        {(classes ?? []).map((c) => <option key={c.id} value={c.id}>{c.code} · {name(c)}</option>)}
      </select>
      {(teachers ?? []).length > 0 && <select className="dt-filter" value={f.teacherId} onChange={setFilter('teacherId')} aria-label={t('tt.teacher')}>
        <option value="">{t('tt.allTeachers')}</option>
        {teachers!.map((x) => <option key={x.id} value={x.id}>{x.fullName}</option>)}
      </select>}
      {(rooms ?? []).length > 0 && <select className="dt-filter" value={f.classroomId} onChange={setFilter('classroomId')} aria-label={t('tt.room')}>
        <option value="">{t('tt.allRooms')}</option>
        {rooms!.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
      </select>}
      {branches.length > 1 && <select className="dt-filter" value={f.branchId} onChange={setFilter('branchId')} aria-label={t('tt.branch')}>
        <option value="">{t('tt.allBranches')}</option>
        {branches.map((b) => <option key={b.id} value={b.id}>{l === 'si' ? b.nameSi || b.name : b.name}</option>)}
      </select>}
      {Object.values(f).some(Boolean) && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setF({ classId: '', teacherId: '', classroomId: '', branchId: '' })}>{t('tt.clearFilters')}</button>}
    </div>
    {adding && <Dialog open wide onClose={() => setAdding(false)} title={t('sch.extra')}>
      <ExtraSessionForm classes={classes ?? []} onDone={() => { setAdding(false); setK(k + 1); }} onCancel={() => setAdding(false)} />
    </Dialog>}
    <State loading={loading && !data} error={error}>
      {view === 'list' ? <ul className="list tt-list">{(data ?? []).length === 0 ? <li className="muted">{t('tt.none')}</li> : (data ?? []).map((s) => <li key={s.id}>{card(s, true)}</li>)}</ul>
      : view === 'day' ? <section className="tt-day" data-today={anchor === today} aria-label={title}>
          {(byDay.get(anchor) ?? []).length === 0 ? <p className="muted tt-none">{t('tt.none')}</p> : byDay.get(anchor)!.map((s) => card(s))}
        </section>
      : view === 'month' ? <div className="tt-month" role="grid" aria-label={title} style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: '.35rem' }}>
          {days.map((d) => { const list = byDay.get(d) ?? []; const out = d.slice(0, 7) !== curMonth; return (
            <div key={d} role="gridcell" className="tt-day" data-today={d === today} style={{ minHeight: 96, opacity: out ? 0.55 : 1, padding: '.35rem' }}>
              <button type="button" className="btn btn-ghost btn-sm" style={{ padding: '0 .25rem' }} onClick={() => { setAnchor(d); setView('day'); }} aria-label={dayLabel(d)}>{Number(d.slice(8))}</button>
              {list.slice(0, 3).map((s) => <button key={s.id} type="button" className="tt-s" data-status={s.status} onClick={() => setOpen(s)} style={{ fontSize: '.75rem', padding: '.15rem .3rem' }}><span className="tt-time">{hm(new Date(s.startsAt))}</span> <b>{s.class.code}</b></button>)}
              {list.length > 3 && <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setAnchor(d); setView('day'); }}>{t('tt.more', { n: list.length - 3 })}</button>}
            </div>); })}
        </div>
      : <div className="tt-week">
        {days.map((d) => (
          <section key={d} className="tt-day" data-today={d === today} aria-label={dayLabel(d)}>
            <h3>{dayLabel(d)}</h3>
            {(byDay.get(d) ?? []).length === 0 ? <p className="muted tt-none">{t('tt.none')}</p> : byDay.get(d)!.map((s) => card(s))}
          </section>))}
      </div>}
    </State>
    {open && <SessionDialog s={open} onClose={() => setOpen(null)} onDone={() => { setOpen(null); setK(k + 1); }} />}
  </>);
}
export default function Page() { const t = useT(); return <PortalShell title={t('ui.n.timetable')} help="timetable.weekly" subtitle={t('tt.hint')}><Week /></PortalShell>; }
