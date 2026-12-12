'use client';
import { useMemo, useState } from 'react';
import { CalendarClock, CalendarPlus, Pencil, Plus } from 'lucide-react';
import { useLocale, useT, pick } from '@/lib/i18n';
import { api } from '@/lib/api';
import { PortalShell, useMe, can } from '@/components/Portal';
import { useLoad, State } from '@/components/Views';
import { useConfirm, useToast } from '@/components/Ui';
import { NewClassDialog, ScheduleDrawer, scheduleError, today } from '@/components/Scheduling';
import { ClassEditDialog } from '@/components/ClassEdit';
import { day, money, modeKey, time12 } from '@/lib/format';

const TONE: Record<string, string> = { OK: 'chip-ok', NO_SCHEDULE: 'chip-warn', NO_SESSIONS: 'chip-warn', PAUSED: 'chip-warn', SCHEDULE_ENDED: '', INACTIVE: '' };

function Classes() {
  const t = useT(); const l = useLocale(); const me = useMe(); const toast = useToast(); const { ask, node } = useConfirm();
  const [k, setK] = useState(0); const [creating, setCreating] = useState(false); const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState<any>(null);
  const [onlyProblems, setOnlyProblems] = useState(false); const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState(''); const [q, setQ] = useState('');
  const { data, loading, error } = useLoad<any[]>(`/classes?pageSize=100${q ? `&q=${encodeURIComponent(q)}` : ''}&k=${k}`, [k, q]);
  const { data: status } = useLoad<any[]>(`/scheduling/status?k=${k}`, [k]);
  const byId = useMemo(() => new Map((status ?? []).map((s) => [s.id, s])), [status]);
  const rows = (data ?? []).filter((c) => !onlyProblems || ['NO_SCHEDULE', 'NO_SESSIONS'].includes(byId.get(c.id)?.state));
  const problems = (status ?? []).filter((s) => ['NO_SCHEDULE', 'NO_SESSIONS'].includes(s.state)).length;
  const refresh = () => setK((x) => x + 1);

  async function generateMissing() {
    if (!(await ask(t('sch.generateMissingConfirm'), false))) return;
    setBusy(true);
    try { const r = (await api('/scheduling/generate-missing', { method: 'POST' })).data; toast(true, t('sch.generatedMissing', r)); refresh(); }
    catch (e) { toast(false, scheduleError(e, t)); }
    setBusy(false);
  }

  return (<>
    <div className="row" style={{ gap: '.5rem', marginBottom: '1rem', alignItems: 'center', flexWrap: 'wrap' }}>
      {can(me, 'classes.manage') && <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}><Plus size={16} aria-hidden />{t('sch.newClass')}</button>}
      {can(me, 'schedules.manage') && <button type="button" className="btn btn-ghost" onClick={generateMissing} disabled={busy}><CalendarPlus size={16} aria-hidden />{t('sch.generateMissing')}</button>}
      <form role="search" className="dt-search" style={{ marginInlineStart: 'auto' }} onSubmit={(e) => { e.preventDefault(); setQ(draft.trim()); }}>
        <label className="sr-only" htmlFor="cls-q">{t('dt.search')}</label>
        <input id="cls-q" type="search" value={draft} onChange={(e) => { setDraft(e.target.value); if (!e.target.value) setQ(''); }} placeholder={t('dt.search')} />
      </form>
      <label className="check" style={{ alignItems: 'center' }}>
        <input type="checkbox" checked={onlyProblems} onChange={(e) => setOnlyProblems(e.target.checked)} /> {t('sch.onlyProblems')}{problems ? ` (${problems})` : ''}
      </label>
    </div>
    {!q && (data?.length ?? 0) >= 100 && <p className="muted" style={{ marginBottom: '.5rem' }}>{t('sch.listCapped')}</p>}
    <div className="panel"><State loading={loading && !data} error={error} empty={!rows.length} emptyText={t('web.noClasses')}>
      <table className="cards"><thead><tr><th>Code</th><th>{t('nav.classes')}</th><th>{t('web.teacherBy')}</th><th>{t('nav.schedule')}</th><th>👥</th><th>{t('web.perMonth')}</th><th><span className="sr-only">{t('sch.schedule')}</span></th></tr></thead>
        <tbody>{rows.map((c) => {
          const st = byId.get(c.id); const slots = c.schedules.filter((s: any) => !s.validUntil || String(s.validUntil).slice(0, 10) >= today());
          return <tr key={c.id}>
            <td data-label="Code">{c.code}</td>
            <td data-label={t('nav.classes')}>{pick(c, 'name', l)} <span className="chip">{t(modeKey(c.mode))}</span>{c.isPublic && c.isActive && <> <span className="chip chip-ok">{t('adm.public')}</span></>}</td>
            <td data-label={t('web.teacherBy')}>{c.teachers.map((x: any) => x.teacher.fullName).join(', ') || '—'}</td>
            <td data-label={t('nav.schedule')}>
              {slots.map((s: any, i: number) => <div key={i}>{day(s.dayOfWeek, l)} {time12(s.startTime, l)}–{time12(s.endTime, l)}</div>)}
              {st && <span className={`chip ${TONE[st.state] ?? ''}`} style={{ marginTop: '.25rem' }}>{st.state === 'OK' ? t('sch.upcoming', { n: st.upcomingSessions }) : t(`sch.state.${st.state}`)}</span>}
            </td>
            <td data-label="👥">{c.activeEnrollments}/{c.capacity}</td><td data-label={t('web.perMonth')}>{c.monthlyFee > 0 ? money(c.monthlyFee, l) : <span className="chip chip-warn">{t('sch.noFee')}</span>}</td>
            <td><span className="row" style={{ gap: '.25rem' }}>{can(me, 'classes.manage') && <button type="button" className="btn btn-sm btn-ghost" onClick={() => setEditing(c)}><Pencil size={15} aria-hidden />{t('sch.editFee')}</button>}
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setOpen(c.id)}><CalendarClock size={15} aria-hidden />{t('sch.schedule')}</button></span></td>
          </tr>;
        })}</tbody></table>
    </State></div>
    {creating && <NewClassDialog onClose={() => setCreating(false)} onDone={(id) => { refresh(); if (id) setOpen(null); }} />}
    {editing && <ClassEditDialog cls={editing} onClose={() => setEditing(null)} onDone={() => { setEditing(null); refresh(); }} />}
    {open && <ScheduleDrawer classId={open} onClose={() => setOpen(null)} onChanged={refresh} />}
    {node}
  </>);
}
export default function Page() { const t = useT(); return <PortalShell title={t('web.classesAdmin')} help="classes.create"><Classes /></PortalShell>; }
