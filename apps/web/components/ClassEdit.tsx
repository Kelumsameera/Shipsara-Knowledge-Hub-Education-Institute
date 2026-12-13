'use client';
import { useEffect, useRef, useState } from 'react';
import { useT, useLocale, pick } from '@/lib/i18n';
import { api } from '@/lib/api';
import { Dialog, Input, Select, Textarea, useConfirm, useToast } from '@/components/Ui';
import { useLoad, State } from '@/components/Views';
import { ClassPicture } from '@/components/ClassPicture';
import { WeeklyTimes, scheduleError } from '@/components/Scheduling';

/** Options for a select; the class's present value is always offered, even when the list does not hold it. */
function options(rows: any[] | null, now: any, label: (r: any) => string): [string, string][] {
  const all = now && !(rows ?? []).some((r) => r.id === now.id) ? [now, ...(rows ?? [])] : rows ?? [];
  return all.map((r) => [r.id, label(r)]);
}

/** Everything about one class: card picture, weekly times and details. Picture and times save at once; details save with the button. */
export function ClassEditDialog({ classId, onClose, onChanged }: { classId: string; onClose: () => void; onChanged: () => void }) {
  const t = useT(); const l = useLocale(); const { ask, node } = useConfirm(); const dirty = useRef(false); const asking = useRef(false);
  const [k, setK] = useState(0); const [busy, setBusy] = useState(false); const [timeOpen, setTimeOpen] = useState(false);
  const { data: cls, loading, error } = useLoad<any>(`/classes/${classId}?k=${k}`, [classId, k]);
  const branches = useLoad<any[]>('/academics/branches?pageSize=100'); const subjects = useLoad<any[]>('/academics/subjects?pageSize=100');
  const grades = useLoad<any[]>('/academics/grades?pageSize=100'); const years = useLoad<any[]>('/academics/academic-years?pageSize=100'); const teachers = useLoad<any[]>('/teachers');
  const ready = [branches, subjects, grades, years, teachers].every((x) => x.data || x.error);
  const changed = () => { setK((x) => x + 1); onChanged(); };
  /** Details are saved only by the button, so closing with changes asks first. */
  async function close() {
    if (asking.current) return;
    if (!dirty.current && !timeOpen) { onClose(); return; }
    asking.current = true; const leave = await ask(t('sch.leaveUnsaved')); asking.current = false;
    if (leave) { onClose(); return; }
    const d = document.getElementById('class-edit')?.closest('dialog'); if (d && !d.open) d.showModal(); // a second Escape closes it in some browsers
  }
  return (<>
    <Dialog open wide onClose={close} title={`${t('sch.editClass')}${cls ? ` · ${pick(cls, 'name', l)}` : ''}`} footer={<>
      {timeOpen && <small className="muted" style={{ marginInlineEnd: 'auto' }}>{t('sch.timeFirst')}</small>}
      <button type="button" className="btn btn-ghost" onClick={close}>{t('dt.close')}</button>
      <button type="submit" form="class-edit" className="btn btn-primary" disabled={busy || timeOpen || !cls || !ready}>{t('sch.saveDetails')}</button>
    </>}>
      <State loading={!error && (!cls || !ready)} error={cls ? null : error}>
        {cls && <div className="stack" style={{ gap: '1.5rem' }} aria-busy={loading}>
          <ClassPicture cls={cls} onChange={changed} />
          <div className="stack">
            <WeeklyTimes cls={cls} onChanged={changed} onEditing={setTimeOpen} />
            <small className="muted">{t('sch.pictureTimes')}</small>
          </div>
          <Details cls={cls} lists={{ branches: branches.data, subjects: subjects.data, grades: grades.data, years: years.data, teachers: teachers.data }}
            setBusy={setBusy} onDirty={() => { dirty.current = true; }} onSaved={() => { onChanged(); onClose(); }} />
        </div>}
      </State>
    </Dialog>
    {node}
  </>);
}

function Details({ cls, lists, setBusy, onDirty, onSaved }: { cls: any; lists: Record<'branches' | 'subjects' | 'grades' | 'years' | 'teachers', any[] | null>; setBusy: (b: boolean) => void; onDirty: () => void; onSaved: () => void }) {
  const t = useT(); const l = useLocale(); const toast = useToast();
  // The class as it was when this form opened: only fields the user changed here are sent.
  const [was] = useState(() => ({ ...cls, startDate: cls.startDate?.slice(0, 10) ?? null }));
  const assigned: any[] = [...was.teachers].sort((a: any, b: any) => Number(b.isPrimary) - Number(a.isPrimary)).map((x: any) => x.teacher);
  const [teacherIds, setTeachers] = useState<string[]>(assigned.map((x) => x.id));
  const [isActive, setActive] = useState<boolean>(was.isActive); const [isPublic, setPublic] = useState<boolean>(was.isPublic);
  const [err, setErr] = useState(''); const errRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (err) errRef.current?.focus(); }, [err]); // the button is always on screen, the message may not be
  const teachers = [...(lists.teachers ?? []), ...assigned.filter((x) => !(lists.teachers ?? []).some((r) => r.id === x.id))];

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget); const v = (n: string) => String(fd.get(n) ?? '').trim();
    const next: Record<string, unknown> = {
      code: v('code').toUpperCase(), nameEn: v('nameEn'), nameSi: v('nameSi') || null, subjectId: v('subjectId'), gradeId: v('gradeId') || null, branchId: v('branchId'),
      academicYearId: v('academicYearId') || null, mode: v('mode'), medium: v('medium'), capacity: Number(v('capacity')), monthlyFee: Math.round(Number(v('fee') || 0) * 100),
      descriptionEn: v('descriptionEn') || null, descriptionSi: v('descriptionSi') || null, isActive, isPublic,
      startDate: v('startDate') || null, durationMonths: v('durationMonths') ? Number(v('durationMonths')) : null,
    };
    const body: Record<string, unknown> = Object.fromEntries(Object.entries(next).filter(([key, value]) => value !== (was[key] || (typeof value === 'number' ? 0 : typeof value === 'boolean' ? false : null))));
    if (teacherIds.join() !== assigned.map((x) => x.id).join()) body.teacherIds = teacherIds;
    if (!Object.keys(body).length) { onSaved(); return; }
    setBusy(true); setErr('');
    try { await api(`/classes/${was.id}`, { method: 'PATCH', body }); toast(true, t('dt.saved')); onSaved(); }
    catch (ex) { setErr(scheduleError(ex, t)); }
    setBusy(false);
  }
  return (
    <form id="class-edit" className="stack" onSubmit={save} onChange={onDirty}>
      <h3 style={{ margin: 0 }}>{t('sch.details')}</h3>
      <div className="form-grid">
        <Input name="nameEn" label={t('sch.nameEn')} required minLength={2} maxLength={120} defaultValue={was.nameEn} />
        <Input name="nameSi" label={t('sch.nameSi')} lang="si" maxLength={120} defaultValue={was.nameSi ?? ''} />
        <Select name="subjectId" label={t('sch.subject')} required defaultValue={was.subjectId} options={options(lists.subjects, was.subject, (r) => pick(r, 'name', l))} />
        <Select name="gradeId" label={t('sch.grade')} defaultValue={was.gradeId ?? ''} options={[['', '—'], ...options(lists.grades, was.grade, (r) => pick(r, 'name', l))]} />
        <Select name="branchId" label={t('sch.branch')} required defaultValue={was.branchId} options={options(lists.branches, was.branch, (r) => (l === 'si' && r.nameSi) || r.name)} />
        <Select name="mode" label={t('sch.mode')} defaultValue={was.mode} options={[['PHYSICAL', t('web.physical')], ['ONLINE', t('web.online')], ['HYBRID', t('web.hybrid')]]} />
        <Select name="medium" label={t('sch.medium')} defaultValue={was.medium} options={['SINHALA', 'ENGLISH', 'TAMIL'].map((m) => [m, t(`sch.mediums.${m}`)])} />
        <Input name="capacity" type="number" label={t('sch.capacity')} required min={1} max={2000} defaultValue={was.capacity} />
        <Input name="fee" inputMode="decimal" label={t('sch.feeRs')} pattern="\d{0,6}(\.\d{1,2})?" placeholder="1500" hint={t('sch.feeHint')} defaultValue={was.monthlyFee ? String(was.monthlyFee / 100) : ''} />
        <Select name="academicYearId" label={t('sch.year')} defaultValue={was.academicYearId ?? ''} options={[['', '—'], ...options(lists.years, was.academicYear, (r) => r.name)]} />
        <Input name="startDate" type="date" label={t('sch.courseStart')} hint={t('sch.courseStartHint')} defaultValue={was.startDate ?? ''} />
        <Input name="durationMonths" type="number" label={t('sch.duration')} hint={t('sch.durationHint')} min={1} max={120} defaultValue={was.durationMonths ?? ''} />
        <Input name="code" label={t('sch.code')} hint={t('sch.codeHint')} required pattern="[A-Za-z0-9\-]{2,30}" defaultValue={was.code} />
      </div>
      <fieldset className="sch-fieldset"><legend>{t('sch.teachers')}</legend>
        {!teachers.length && <p className="muted" style={{ margin: 0 }}>—</p>}
        {teachers.map((r) => <label key={r.id} className="check"><input type="checkbox" checked={teacherIds.includes(r.id)} disabled={!teacherIds.includes(r.id) && teacherIds.length >= 10}
          onChange={(e) => setTeachers(e.target.checked ? [...teacherIds, r.id] : teacherIds.filter((x) => x !== r.id))} /> {(l === 'si' && r.fullNameSi) || r.fullName}</label>)}
      </fieldset>
      <div className="form-grid">
        <Textarea name="descriptionEn" label={t('sch.noteEn')} rows={3} maxLength={300} defaultValue={was.descriptionEn ?? ''} />
        <Textarea name="descriptionSi" label={t('sch.noteSi')} lang="si" rows={3} maxLength={300} defaultValue={was.descriptionSi ?? ''} />
      </div>
      <label className="check"><input type="checkbox" checked={isPublic} onChange={(e) => setPublic(e.target.checked)} /> {t('adm.publicHint')}</label>
      <label className="check"><input type="checkbox" checked={isActive} onChange={(e) => setActive(e.target.checked)} /> {t('sch.activeHint')}</label>
      {was.isActive && !isActive && <p className="alert alert-warn" style={{ margin: 0 }}>{t('sch.offWarning')}</p>}
      {isPublic && !isActive && <p className="alert alert-warn" style={{ margin: 0 }}>{t('sch.inactiveHidden')}</p>}
      {err && <div ref={errRef} tabIndex={-1} className="alert alert-bad" role="alert">{err}</div>}
    </form>
  );
}
