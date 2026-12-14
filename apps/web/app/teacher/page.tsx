'use client';
import { AnnouncementFeed } from '@/components/Views';
import Link from 'next/link';
import { useState } from 'react';
import { useLocale, useT, pick } from '@/lib/i18n';
import { PortalShell } from '@/components/Portal';
import { useLoad, State, SessionList } from '@/components/Views';

function Teaching() {
  const t = useT(); const l = useLocale();
  const from = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10), to = new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10);
  const sessions = useLoad<any[]>(`/me/teaching?from=${from}&to=${to}`);
  const classes = useLoad<any[]>('/classes?pageSize=100&mine=true');
  const [open, setOpen] = useState<string | null>(null);
  const roster = useLoad<any[]>(open ? `/classes/${open}/roster` : null, [open]);
  return (
    <div className="stack">
      <section className="panel" style={{ display: 'flex', flexWrap: 'wrap', gap: '.6rem', alignItems: 'center', justifyContent: 'space-between' }}>
        <div><strong style={{ fontSize: '1rem' }}>{t('ui.n.manualAttendance')}</strong><div className="muted" style={{ fontSize: '.85rem' }}>{t('ath.manualSubtitle')}</div></div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.5rem' }}>
          <Link className="btn btn-primary" href="/admin/attendance/manual">{t('ui.qa.manualAttendance')}</Link>
          <Link className="btn btn-ghost" href="/scan">{t('nav.scan')}</Link>
          <Link className="btn btn-ghost" href="/admin/attendance/reports">{t('ui.n.attendanceReports')}</Link>
        </div>
      </section>
      <section className="panel"><h2 style={{ fontSize: 'var(--fs-4)' }}>{t('web.myTeaching')}</h2>
        <State loading={sessions.loading} error={sessions.error} empty={!sessions.data?.length} emptyText={t('web.nextNone')}><SessionList sessions={sessions.data ?? []} /></State></section>
      <section className="panel"><h2 style={{ fontSize: 'var(--fs-4)' }}>{t('nav.classes')}</h2>
        <State loading={classes.loading} error={classes.error} empty={!classes.data?.length} emptyText={t('web.noClasses')}>
          <ul className="list">{classes.data?.map((c) => (
            <li key={c.id}>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <span><strong>{pick(c, 'name', l)}</strong> <span className="muted">{c.code} · {c.activeEnrollments}/{c.capacity}</span></span>
                <button className="btn btn-ghost btn-sm" aria-expanded={open === c.id} onClick={() => setOpen(open === c.id ? null : c.id)}>{t('web.roster')}</button>
              </div>
              {open === c.id && <State loading={roster.loading} error={roster.error} empty={!roster.data?.length} emptyText="—">
                <ol style={{ marginTop: '.5rem' }}>{roster.data?.map((r) => <li key={r.id}>{r.student.preferredName ?? (l === 'si' ? r.student.fullNameSi || r.student.fullNameEn : r.student.fullNameEn)} <span className="muted">{r.student.studentNo}</span> {r.status === 'WAITLISTED' && <span className="chip chip-warn">⏳ {t('web.waitlisted')}</span>}</li>)}</ol>
              </State>}
            </li>))}</ul>
        </State></section>
    </div>
  );
}
export default function Page() { const t = useT(); return <PortalShell title={t('web.myTeaching')} roles={['TEACHER', 'ASSISTANT_TEACHER']}><AnnouncementFeed /><Teaching /></PortalShell>; }
