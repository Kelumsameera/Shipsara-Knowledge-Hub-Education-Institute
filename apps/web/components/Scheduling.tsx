'use client';
/**
 * Class scheduling UI: create class with weekly times, per-class schedule drawer (weekly times, generate, one-off
 * sessions). Everything goes through the same /classes, /schedules and /sessions API the timetable, scanner,
 * student and parent portals read, so all views stay on one set of session records.
 */
import { useEffect, useState } from 'react';
import { CalendarPlus, Pause, Pencil, Play, Plus, RefreshCw, Square, Trash2 } from 'lucide-react';
import { useLocale, useT, pick } from '@/lib/i18n';
import { api, ApiError, errorMessage } from '@/lib/api';
import { day, time12 } from '@/lib/format';
import { Dialog, Input, Select, Textarea, useToast } from '@/components/Ui';
import { useLoad, State } from '@/components/Views';
import { useMe, can } from '@/components/Portal';
import { HelpButton } from '@/components/Help';

const TZ = 'Asia/Colombo';
export const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
export const addDays = (s: string, n: number) => { const d = new Date(`${s}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const DAYS = [1, 2, 3, 4, 5, 6, 0]; // Monday first
const KINDS = ['EXTRA', 'REVISION', 'MAKEUP', 'EXAM', 'SPECIAL', 'REGULAR'] as const;

/** Plain-language scheduling errors, including which class a time clashes with. Never shows raw server text. */
export function scheduleError(e: unknown, t: (k: string, v?: Record<string, string | number>) => string) {
  if (e instanceof ApiError) {
    if (e.code === 'DUPLICATE') return t('sch.err.CODE_TAKEN');
    if (e.code === 'SCHEDULE_CONFLICT') {
      const list = Array.isArray(e.details) ? (e.details as { type: string; classCode: string }[]) : [];
      const why = [...new Set(list.map((c) => t(`sch.err.${c.type}`, { code: c.classCode })))];
      return [t('sch.err.SCHEDULE_CONFLICT'), ...why].join(' · ');
    }
    if (['END_BEFORE_START', 'RANGE_TOO_LARGE', 'REASON_REQUIRED', 'SESSION_IN_PAST', 'CAPACITY_BELOW_ENROLLED', 'CLASSROOM_OTHER_BRANCH'].includes(e.code)) return t(`sch.err.${e.code}`);
    if (e.code === 'VALIDATION' && JSON.stringify(e.details ?? '').includes('END_BEFORE_START')) return t('sch.err.END_BEFORE_START');
  }
  return errorMessage(e, t);
}

type Slot = { dayOfWeek: number; startTime: string; endTime: string; classroomId: string };
const blankSlot = (): Slot => ({ dayOfWeek: 6, startTime: '08:00', endTime: '10:00', classroomId: '' });

function SlotRows({ slots, setSlots, rooms }: { slots: Slot[]; setSlots: (s: Slot[]) => void; rooms: any[] }) {
  const t = useT(); const l = useLocale();
  const set = (i: number, p: Partial<Slot>) => setSlots(slots.map((s, j) => (j === i ? { ...s, ...p } : s)));
  return <div className="sch-slots">
    {slots.map((s, i) => (
      <div key={i} className="sch-slot">
        <Select label={t('sch.day')} value={String(s.dayOfWeek)} onChange={(e) => set(i, { dayOfWeek: Number(e.target.value) })} options={DAYS.map((d) => [String(d), day(d, l)])} />
        <Input label={t('sch.start')} type="time" value={s.startTime} onChange={(e) => set(i, { startTime: e.target.value })} required />
        <Input label={t('sch.end')} type="time" value={s.endTime} onChange={(e) => set(i, { endTime: e.target.value })} required />
        <Select label={t('sch.classroom')} value={s.classroomId} onChange={(e) => set(i, { classroomId: e.target.value })} options={[['', t('sch.noClassroom')], ...rooms.map((r) => [r.id, r.name] as [string, string])]} />
        <button type="button" className="icon-btn sch-del" aria-label={t('sch.remove')} title={t('sch.remove')} onClick={() => setSlots(slots.filter((_, j) => j !== i))}><Trash2 size={16} /></button>
      </div>))}
    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSlots([...slots, blankSlot()])}><Plus size={15} aria-hidden />{t('sch.addSlot')}</button>
  </div>;
}

/** Create a class, optionally with weekly times. Reports per-time failures instead of hiding them. */
export function NewClassDialog({ onClose, onDone }: { onClose: () => void; onDone: (classId?: string) => void }) {
  const t = useT(); const l = useLocale(); const toast = useToast();
  const branches = useMe().branches ?? [];
  const { data: subjects } = useLoad<any[]>('/academics/subjects');
  const { data: grades } = useLoad<any[]>('/academics/grades');
  const { data: years } = useLoad<any[]>('/academics/academic-years');
  const { data: teachers } = useLoad<any[]>('/teachers');
  const { data: rooms } = useLoad<any[]>('/academics/classrooms');
  const [branchId, setBranchId] = useState(''); const [slots, setSlots] = useState<Slot[]>([]);
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false); const [notes, setNotes] = useState<string[]>([]);
  const b = branchId || branches?.[0]?.id || '';
  const branchRooms = (rooms ?? []).filter((r) => r.branchId === b);
  const opt = (rows: any[] | null, label: (r: any) => string): [string, string][] => (rows ?? []).map((r) => [r.id, label(r)]);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (busy) return;
    const fd = new FormData(e.currentTarget); const v = (k: string) => String(fd.get(k) ?? '').trim();
    const generate = (e.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'generate';
    if (generate && !slots.length) { setErr(t('sch.noSlots')); return; }
    if (slots.some((s) => s.endTime <= s.startTime)) { setErr(t('sch.err.END_BEFORE_START')); return; }
    setBusy(true); setErr(null); setNotes([]);
    let cls: any;
    try {
      cls = (await api('/classes', { method: 'POST', body: {
        code: v('code'), nameEn: v('nameEn'), nameSi: v('nameSi') || null, branchId: b, subjectId: v('subjectId'), gradeId: v('gradeId') || null,
        academicYearId: v('academicYearId') || null, mode: v('mode'), capacity: Number(v('capacity')), monthlyFee: Math.round(Number(v('fee') || 0) * 100),
        teacherIds: v('teacherId') ? [v('teacherId')] : [],
        startDate: v('validFrom') || null, durationMonths: v('durationMonths') ? Number(v('durationMonths')) : null,
      } })).data;
    } catch (ex) { setErr(scheduleError(ex, t)); setBusy(false); return; }
    // The class exists now; add each weekly time and report any that could not be added.
    const failed: string[] = []; let sessions = 0, added = 0;
    for (const s of slots) {
      try {
        const r = await api(`/classes/${cls.id}/schedules`, { method: 'POST', body: { dayOfWeek: s.dayOfWeek, startTime: s.startTime, endTime: s.endTime, classroomId: s.classroomId || null, validFrom: v('validFrom') || today(), validUntil: v('validUntil') || null, generate } });
        added++; sessions += r.data.generated?.created ?? 0;
      } catch (ex) { failed.push(t('sch.slotFailed', { slot: `${day(s.dayOfWeek, l)} ${time12(s.startTime, l)}–${time12(s.endTime, l)}`, reason: scheduleError(ex, t) })); }
    }
    setBusy(false);
    toast(true, added ? t('sch.classCreatedScheduled', { slots: added, sessions }) : t('sch.classCreatedNoSchedule'));
    if (failed.length) { setNotes(failed); onDone(cls.id); return; } // keep the dialog open so the failures are read
    onDone(cls.id); onClose();
  }

  return <Dialog open wide onClose={onClose} title={t('sch.newClass')} footer={<>
    <button type="button" className="btn btn-ghost" onClick={onClose}>{t('actions.cancel')}</button>
    <button type="submit" form="new-class" className="btn btn-ghost" value="create" disabled={busy}>{t('sch.createClass')}</button>
    <button type="submit" form="new-class" className="btn btn-primary" value="generate" disabled={busy || !slots.length}><CalendarPlus size={16} aria-hidden />{t('sch.createAndGenerate')}</button>
  </>}>
    <form id="new-class" onSubmit={submit}>
      {err && <div className="alert alert-bad" role="alert">{err}</div>}
      {notes.map((n) => <div key={n} className="alert alert-warn" role="alert">{n}</div>)}
      <div className="form-grid">
        <Input name="code" label={t('sch.code')} hint={t('sch.codeHint')} required pattern="[A-Za-z0-9-]{2,30}" />
        <Input name="nameEn" label={t('sch.nameEn')} required minLength={2} />
        <Input name="nameSi" label={t('sch.nameSi')} lang="si" />
        <Select name="subjectId" label={t('sch.subject')} required options={opt(subjects, (r) => pick(r, 'name', l))} />
        <Select name="gradeId" label={t('sch.grade')} options={[['', '—'], ...opt(grades, (r) => pick(r, 'name', l))]} />
        <Select name="teacherId" label={t('sch.teacher')} options={[['', '—'], ...opt(teachers, (r) => (l === 'si' && r.fullNameSi) || r.fullName)]} />
        <Select name="branchId" label={t('sch.branch')} value={b} onChange={(e) => setBranchId(e.target.value)} options={opt(branches, (r) => (l === 'si' && r.nameSi) || r.name)} />
        <Select name="mode" label={t('sch.mode')} options={[['PHYSICAL', t('web.physical')], ['ONLINE', t('web.online')], ['HYBRID', t('web.hybrid')]]} />
        <Input name="capacity" type="number" label={t('sch.capacity')} required min={1} max={2000} defaultValue={40} />
        <Input name="fee" type="number" label={t('sch.fee')} min={0} step="0.01" defaultValue={0} />
        <Select name="academicYearId" label={t('sch.year')} options={[['', '—'], ...opt(years, (r) => r.name)]} />
        <Input name="validFrom" type="date" label={t('sch.startDate')} defaultValue={today()} />
        <Input name="validUntil" type="date" label={t('sch.endDate')} />
        <Input name="durationMonths" type="number" label={t('sch.duration')} hint={t('sch.durationHint')} min={1} max={120} />
      </div>
      <fieldset className="sch-fieldset"><legend>{t('sch.weekly')}</legend>
        <p className="muted" style={{ marginTop: 0 }}>{t('sch.weeklyHint')}</p>
        <SlotRows slots={slots} setSlots={setSlots} rooms={branchRooms} />
      </fieldset>
    </form>
  </Dialog>;
}

/** Add or edit one weekly time. Editing asks what to do with sessions already on the timetable. */
function SlotForm({ cls, slot, rooms, onDone, onCancel }: { cls: any; slot?: any; rooms: any[]; onDone: () => void; onCancel: () => void }) {
  const t = useT(); const l = useLocale(); const toast = useToast();
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  // The room already chosen is always offered, also while the list is still loading; otherwise saving would drop it.
  const all = slot?.classroom && !rooms.some((r) => r.id === slot.classroom.id) ? [slot.classroom, ...rooms] : rooms;
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (busy) return;
    const fd = new FormData(e.currentTarget); const v = (k: string) => String(fd.get(k) ?? '').trim();
    if (v('endTime') <= v('startTime')) { setErr(t('sch.err.END_BEFORE_START')); return; }
    const body: any = { dayOfWeek: Number(v('dayOfWeek')), startTime: v('startTime'), endTime: v('endTime'), classroomId: v('classroomId') || null, validFrom: v('validFrom') || today(), validUntil: v('validUntil') || null };
    setBusy(true); setErr(null);
    try {
      if (slot) { const r = await api(`/schedules/${slot.id}`, { method: 'PATCH', body: { ...body, future: v('future') || 'update' } }); const n = r.data.keptWithMeeting; toast(!n, n ? t('sch.slotSavedKept', { n }) : t('sch.slotSaved')); }
      else { const r = await api(`/classes/${cls.id}/schedules`, { method: 'POST', body: { ...body, generate: fd.get('generate') === 'on' } }); toast(true, t('sch.slotAdded', { n: r.data.generated?.created ?? 0 })); }
      onDone();
    } catch (ex) { setErr(scheduleError(ex, t)); setBusy(false); }
  }
  const d = (x?: string | null) => (x ? String(x).slice(0, 10) : '');
  return <form className="panel sch-form" onSubmit={submit}>
    <h3>{slot ? t('sch.editSlot') : t('sch.addSlot')}</h3>
    {err && <div className="alert alert-bad" role="alert">{err}</div>}
    <div className="form-grid">
      <Select name="dayOfWeek" label={t('sch.day')} defaultValue={String(slot?.dayOfWeek ?? 6)} options={DAYS.map((x) => [String(x), day(x, l)])} />
      <Input name="startTime" type="time" label={t('sch.start')} required defaultValue={slot?.startTime ?? '08:00'} />
      <Input name="endTime" type="time" label={t('sch.end')} required defaultValue={slot?.endTime ?? '10:00'} />
      <Select name="classroomId" label={t('sch.classroom')} defaultValue={slot?.classroomId ?? slot?.classroom?.id ?? ''} options={[['', t('sch.noClassroom')], ...all.map((r) => [r.id, r.name] as [string, string])]} />
      <Input name="validFrom" type="date" label={t('sch.validFrom')} defaultValue={d(slot?.validFrom) || today()} />
      <Input name="validUntil" type="date" label={t('sch.endDate')} defaultValue={d(slot?.validUntil)} />
    </div>
    {slot
      ? <fieldset className="sch-fieldset"><legend>{t('sch.futureEdit')}</legend>
          <label className="check"><input type="radio" name="future" value="update" defaultChecked /> {t('sch.futureUpdate')}</label>
          <label className="check"><input type="radio" name="future" value="keep" /> {t('sch.futureKeep')}</label>
          <small className="muted">{t('sch.futureNote')}</small></fieldset>
      : <label className="check"><input type="checkbox" name="generate" defaultChecked /> {t('sch.autoGenerate')}</label>}
    <div className="row" style={{ gap: '.5rem', marginTop: '.75rem' }}>
      <button type="button" className="btn btn-ghost" onClick={onCancel}>{t('actions.cancel')}</button>
      <button type="submit" className="btn btn-primary" disabled={busy}>{t('sch.saveSlot')}</button>
    </div>
  </form>;
}

/** Stop a weekly time, with an explicit choice for its future sessions. */
function EndSlotForm({ slot, pause = false, onDone, onCancel }: { slot: any; pause?: boolean; onDone: () => void; onCancel: () => void }) {
  const t = useT(); const toast = useToast();
  const [future, setFuture] = useState<'remove' | 'keep' | 'cancel'>('remove');
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (busy) return;
    const reason = String(new FormData(e.currentTarget).get('reason') ?? '').trim();
    if ((pause || future === 'cancel') && reason.length < 3) { setErr(t('sch.err.REASON_REQUIRED')); return; }
    setBusy(true); setErr(null);
    try { const r = await api(`/schedules/${slot.id}/${pause ? 'pause' : 'end'}`, { method: 'POST', body: { future, reason: reason || undefined } }); toast(true, t(pause ? 'sch.slotPaused' : 'sch.slotEnded', { n: r.data.affected })); onDone(); }
    catch (ex) { setErr(scheduleError(ex, t)); setBusy(false); }
  }
  return <form className="panel sch-form" onSubmit={submit}>
    <h3 className="page-title-help">{t(pause ? 'sch.pauseTitle' : 'sch.endSlot')}{pause && <HelpButton ctx="timetable.pause" />}</h3>
    {pause && <p className="muted" style={{ marginTop: 0 }}>{t('sch.pauseHint')}</p>}
    {err && <div className="alert alert-bad" role="alert">{err}</div>}
    <fieldset className="sch-fieldset"><legend>{t(pause ? 'sch.futurePause' : 'sch.futureEnd')}</legend>
      {(['remove', 'keep', 'cancel'] as const).map((f) => <label key={f} className="check"><input type="radio" name="future" checked={future === f} onChange={() => setFuture(f)} /> {t(f === 'remove' ? 'sch.futureRemove' : f === 'keep' ? 'sch.futureKeepEnd' : 'sch.futureCancel')}</label>)}
      <small className="muted">{t('sch.futureNote')}</small>
    </fieldset>
    {(pause || future === 'cancel') && <Textarea name="reason" label={t(pause ? 'sch.pauseReason' : 'sch.reason')} required minLength={3} maxLength={300} />}
    <div className="row" style={{ gap: '.5rem', marginTop: '.75rem' }}>
      <button type="button" className="btn btn-ghost" onClick={onCancel}>{t('actions.cancel')}</button>
      <button type="submit" className={`btn ${pause ? 'btn-primary' : 'btn-danger'}`} disabled={busy}>{t(pause ? 'sch.pause' : 'sch.endSlot')}</button>
    </div>
  </form>;
}

function GenerateForm({ cls, onDone }: { cls: any; onDone: () => void }) {
  const t = useT(); const l = useLocale(); const toast = useToast();
  const [res, setRes] = useState<string | null>(null); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const active = (cls.schedules ?? []).filter((s: any) => !s.validUntil || String(s.validUntil).slice(0, 10) >= today());
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (busy) return;
    const fd = new FormData(e.currentTarget); const v = (k: string) => String(fd.get(k) ?? '').trim();
    setBusy(true); setErr(null); setRes(null);
    try {
      const r = (await api(`/classes/${cls.id}/sessions/generate`, { method: 'POST', body: { from: v('from'), to: v('to'), scheduleId: v('scheduleId') || undefined } })).data;
      const text = t('sch.generateResult', { created: r.created, duplicates: r.duplicates, holidays: r.skippedHolidays });
      setRes(text); toast(true, text); onDone();
    } catch (ex) { setErr(scheduleError(ex, t)); }
    setBusy(false);
  }
  return <form className="panel sch-form" onSubmit={submit}>
    <h3><RefreshCw size={16} aria-hidden /> {t('sch.generateNow')}</h3>
    {err && <div className="alert alert-bad" role="alert">{err}</div>}
    {res && <div className="alert alert-ok" role="status">{res}</div>}
    <div className="form-grid">
      <Input name="from" type="date" label={t('sch.from')} required defaultValue={today()} />
      <Input name="to" type="date" label={t('sch.to')} required defaultValue={addDays(today(), 27)} />
      <Select name="scheduleId" label={t('sch.slots')} options={[['', t('sch.allSlots')], ...active.map((s: any) => [s.id, `${day(s.dayOfWeek, l)} ${time12(s.startTime, l)}–${time12(s.endTime, l)}`] as [string, string])]} />
    </div>
    <button type="submit" className="btn btn-primary" disabled={busy || !active.length}>{t('sch.generate')}</button>
  </form>;
}

/** One-off session (extra, revision, makeup, exam…). `classes` is given when the class is chosen in the form. */
export function ExtraSessionForm({ cls, classes, onDone, onCancel }: { cls?: any; classes?: any[]; onDone: () => void; onCancel?: () => void }) {
  const t = useT(); const l = useLocale(); const toast = useToast();
  const { data: rooms } = useLoad<any[]>('/academics/classrooms');
  const [classId, setClassId] = useState(cls?.id ?? '');
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const branchId = cls?.branchId ?? cls?.branch?.id ?? classes?.find((c) => c.id === classId)?.branchId;
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (busy) return;
    const fd = new FormData(e.currentTarget); const v = (k: string) => String(fd.get(k) ?? '').trim();
    if (!classId) { setErr(t('sch.pickClass')); return; }
    if (v('endTime') <= v('startTime')) { setErr(t('sch.err.END_BEFORE_START')); return; }
    setBusy(true); setErr(null);
    try {
      await api(`/classes/${classId}/sessions`, { method: 'POST', body: { date: v('date'), startTime: v('startTime'), endTime: v('endTime'), classroomId: v('classroomId') || null, kind: v('kind'), note: v('note') || null, notify: fd.get('notify') === 'on' } });
      toast(true, t('sch.sessionAdded')); onDone();
    } catch (ex) { setErr(scheduleError(ex, t)); setBusy(false); }
  }
  return <form className="panel sch-form" onSubmit={submit}>
    <h3><CalendarPlus size={16} aria-hidden /> {t('sch.extra')}</h3>
    <p className="muted" style={{ marginTop: 0 }}>{t('sch.extraHint')}</p>
    {err && <div className="alert alert-bad" role="alert">{err}</div>}
    <div className="form-grid">
      {classes && <Select label={t('sch.pickClass')} value={classId} onChange={(e) => setClassId(e.target.value)} required options={[['', '—'], ...classes.map((c) => [c.id, `${c.code} · ${pick(c, 'name', l)}`] as [string, string])]} />}
      <Select name="kind" label={t('sch.kind')} options={KINDS.map((k) => [k, t(`sch.kinds.${k}`)])} />
      <Input name="date" type="date" label={t('sch.date')} required defaultValue={today()} min={today()} />
      <Input name="startTime" type="time" label={t('sch.start')} required defaultValue="15:00" />
      <Input name="endTime" type="time" label={t('sch.end')} required defaultValue="17:00" />
      <Select name="classroomId" label={t('sch.classroom')} options={[['', t('sch.noClassroom')], ...(rooms ?? []).filter((r) => !branchId || r.branchId === branchId).map((r) => [r.id, r.name] as [string, string])]} />
    </div>
    <Input name="note" label={t('sch.note')} maxLength={300} />
    <label className="check"><input type="checkbox" name="notify" defaultChecked /> {t('sch.notify')}</label>
    <div className="row" style={{ gap: '.5rem', marginTop: '.75rem' }}>
      {onCancel && <button type="button" className="btn btn-ghost" onClick={onCancel}>{t('actions.cancel')}</button>}
      <button type="submit" className="btn btn-primary" disabled={busy}>{t('sch.addSession')}</button>
    </div>
  </form>;
}

/** Weekly times of one class: add, edit, pause and stop. `full` adds generating sessions and one-off sessions. */
export function WeeklyTimes({ cls, onChanged, onEditing, full = false }: { cls: any; onChanged: () => void; onEditing?: (open: boolean) => void; full?: boolean }) {
  const t = useT(); const l = useLocale(); const me = useMe(); const toast = useToast();
  const { data: rooms } = useLoad<any[]>('/academics/classrooms');
  const [mode, setMode] = useState<{ kind: 'add' | 'edit' | 'end' | 'pause' | 'extra'; slot?: any } | null>(null);
  const [resuming, setResuming] = useState(false);
  useEffect(() => onEditing?.(!!mode), [mode, onEditing]);
  async function resume(slot: any) {
    if (resuming) return; setResuming(true);
    try { const r = await api(`/schedules/${slot.id}/resume`, { method: 'POST' }); toast(true, t('sch.slotResumed', { n: r.data.created })); done(); }
    catch (ex) { toast(false, scheduleError(ex, t)); }
    setResuming(false);
  }
  const manage = can(me, 'schedules.manage'); const sessions = can(me, 'sessions.manage');
  const done = () => { setMode(null); onChanged(); };
  const branchRooms = (rooms ?? []).filter((r) => r.branchId === cls.branchId);
  const ended = (s: any) => s.validUntil && String(s.validUntil).slice(0, 10) < today();
  return <div className="stack">
    <section>
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <h3 style={{ margin: 0 }}>{t('sch.slots')}</h3>
        {manage && !mode && <button type="button" className="btn btn-primary btn-sm" onClick={() => setMode({ kind: 'add' })}><Plus size={15} aria-hidden />{t('sch.addSlot')}</button>}
      </div>
      {!cls.schedules.length ? <div className="alert alert-warn" style={{ marginTop: '.75rem' }}>{t('sch.noSlots')}</div> :
        <ul className="list sch-list">{cls.schedules.map((s: any) => (
          <li key={s.id} className="row" style={{ justifyContent: 'space-between', alignItems: 'center', gap: '.5rem', opacity: ended(s) ? 0.6 : 1 }}>
            <span><b>{day(s.dayOfWeek, l)}</b> {time12(s.startTime, l)}–{time12(s.endTime, l)}{s.classroom ? ` · ${s.classroom.name}` : ''}
              {s.pausedAt && !ended(s) && <span className="chip chip-warn" style={{ marginInlineStart: '.4rem' }} title={s.pauseReason ?? ''}>{t('sch.paused')}</span>}
              <small className="muted" style={{ display: 'block' }}>{t('sch.validFrom')} {String(s.validFrom).slice(0, 10)}{s.validUntil ? ` · ${t('sch.validUntil')} ${String(s.validUntil).slice(0, 10)}` : ''}</small></span>
            {ended(s) ? <span className="chip">{t('sch.ended')}</span> : manage && !mode && <span className="row" style={{ gap: '.25rem' }}>
              <button type="button" className="icon-btn" aria-label={t('sch.editSlot')} title={t('sch.editSlot')} onClick={() => setMode({ kind: 'edit', slot: s })}><Pencil size={16} /></button>
              {s.pausedAt
                ? <button type="button" className="icon-btn" aria-label={t('sch.resume')} title={t('sch.resume')} disabled={resuming} onClick={() => resume(s)}><Play size={16} /></button>
                : <button type="button" className="icon-btn" aria-label={t('sch.pause')} title={t('sch.pause')} onClick={() => setMode({ kind: 'pause', slot: s })}><Pause size={16} /></button>}
              <button type="button" className="icon-btn" aria-label={t('sch.endSlot')} title={t('sch.endSlot')} onClick={() => setMode({ kind: 'end', slot: s })}><Square size={16} /></button>
            </span>}
          </li>))}</ul>}
    </section>
    {mode?.kind === 'add' && <SlotForm cls={cls} rooms={branchRooms} onDone={done} onCancel={() => setMode(null)} />}
    {mode?.kind === 'edit' && <SlotForm cls={cls} slot={mode.slot} rooms={branchRooms} onDone={done} onCancel={() => setMode(null)} />}
    {mode?.kind === 'end' && <EndSlotForm slot={mode.slot} onDone={done} onCancel={() => setMode(null)} />}
    {mode?.kind === 'pause' && <EndSlotForm pause slot={mode.slot} onDone={done} onCancel={() => setMode(null)} />}
    {full && !mode && manage && cls.schedules.length > 0 && <GenerateForm cls={cls} onDone={onChanged} />}
    {full && !mode && sessions && <button type="button" className="btn btn-ghost" onClick={() => setMode({ kind: 'extra' })}><CalendarPlus size={16} aria-hidden />{t('sch.extra')}</button>}
    {mode?.kind === 'extra' && <ExtraSessionForm cls={cls} onDone={done} onCancel={() => setMode(null)} />}
  </div>;
}

/** Drawer with everything needed to put a class on the timetable. */
export function ScheduleDrawer({ classId, onClose, onChanged }: { classId: string; onClose: () => void; onChanged: () => void }) {
  const t = useT(); const l = useLocale();
  const [k, setK] = useState(0);
  const { data: cls, loading, error } = useLoad<any>(`/classes/${classId}?k=${k}`, [classId, k]);
  return <Dialog open drawer onClose={onClose} title={t('sch.drawerTitle', { name: cls ? `${cls.code} · ${pick(cls, 'name', l)}` : '' })}>
    <State loading={loading && !cls} error={error}>
      {cls && <WeeklyTimes full cls={cls} onChanged={() => { setK((x) => x + 1); onChanged(); }} />}
    </State>
  </Dialog>;
}
