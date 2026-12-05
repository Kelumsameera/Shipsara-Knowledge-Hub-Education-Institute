'use client';
import Link from 'next/link';
import { useT } from '@/lib/i18n';
import { PortalShell } from '@/components/Portal';
import { useLoad, State } from '@/components/Views';

function Dashboard() {
  const t = useT();
  const { data, loading, error } = useLoad<any>('/admin/stats');
  const tiles: [string, number | undefined, string?][] = data ? [
    ['web.statStudents', data.activeStudents, '/admin/students'], ['web.statApplicants', data.pendingApprovals, '/admin/admissions'], ['web.statToday', data.todayClasses, '/admin/attendance'],
    ['web.statInClass', data.attendanceToday.checkedIn, '/admin/attendance'], ['web.missingCheckout', data.attendanceToday.missingCheckout, '/admin/attendance'],
    ['web.statTeachers', data.teachers], ['web.statParents', data.parents], ['web.statFailed', data.notifications.failed30d, '/admin/notifications'],
  ] : [];
  return (
    <State loading={loading} error={error}>
      <div className="grid">{tiles.map(([k, v, href]) => {
        const body = <div className="stat"><b>{v ?? 0}</b><span>{t(k)}</span></div>;
        return href ? <Link key={k} href={href} className="panel" style={{ textDecoration: 'none', color: 'inherit' }}>{body}</Link> : <div key={k} className="panel">{body}</div>;
      })}</div>
    </State>
  );
}
export default function Page() { const t = useT(); return <PortalShell title={t('nav.dashboard')}><Dashboard /></PortalShell>; }
