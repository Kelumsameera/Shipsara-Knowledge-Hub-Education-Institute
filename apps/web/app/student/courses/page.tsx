'use client';
import Link from 'next/link';
import { useLocale, useT, pick } from '@/lib/i18n';
import { fmtDate } from '@/lib/format';
import { PortalShell } from '@/components/Portal';
import { useLoad, State } from '@/components/Views';

function Courses() {
  const t = useT(); const l = useLocale();
  const { data, loading, error } = useLoad<any[]>('/me/courses');
  return (
    <State loading={loading} error={error} empty={!data?.length} emptyText={t('lms.noCourses')}>
      <ul className="grid" style={{ listStyle: 'none', padding: 0 }}>
        {data?.map((c) => {
          const pct = c.lessons ? Math.round((c.completed / c.lessons) * 100) : 0;
          return (
            <li key={c.id} className="panel stack">
              <h2 style={{ margin: 0, fontSize: '1.15rem' }}>{pick(c, 'title', l)}</h2>
              <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={t('lms.lessons', { done: c.completed, total: c.lessons })} style={{ height: 8, borderRadius: 4, background: '#ece6f8' }}>
                <div style={{ width: `${pct}%`, height: '100%', borderRadius: 4, background: 'var(--gold, #D4AF37)' }} />
              </div>
              <p className="muted" style={{ margin: 0 }}>{t('lms.lessons', { done: c.completed, total: c.lessons })}{c.validUntil ? ` · ${t('lms.validUntil', { date: fmtDate(c.validUntil, l) })}` : ''}</p>
              <Link className="btn btn-primary" href={`/learn/${c.slug}`}>{c.completed ? t('lms.continue') : t('lms.start')}</Link>
            </li>
          );
        })}
      </ul>
    </State>
  );
}
export default function Page() { const t = useT(); return <PortalShell title={t('lms.myCourses')} roles={['STUDENT']}><Courses /></PortalShell>; }
