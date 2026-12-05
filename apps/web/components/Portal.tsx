'use client';
import { createContext, useContext, useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import { useT } from '@/lib/i18n';
import { api } from '@/lib/api';
import { LangSwitch } from './LangSwitch';

export interface Me { id: string; displayName: string; activeRole: string; permissions: string[]; studentId?: string; guardianId?: string; teacherId?: string; roles: { branchId: string | null; role: { key: string; name: string } }[] }
const MeCtx = createContext<Me | null>(null);
export const useMe = () => useContext(MeCtx)!;
export const can = (me: Me, p: string) => me.permissions.includes(p);

type Item = { href: string; key: string; icon: string; soon?: boolean; perm?: string };
const NAV: Record<string, Item[]> = {
  STUDENT: [
    { href: '/student', key: 'nav.home', icon: '🏠' }, { href: '/student/timetable', key: 'nav.myClasses', icon: '📅' },
    { href: '/student/online', key: 'nav.onlineClasses', icon: '💻' }, { href: '/student/courses', key: 'nav.recordedCourses', icon: '▶️' },
    { href: '/student/assignments', key: 'nav.assignments', icon: '📝', soon: true }, { href: '/student/results', key: 'nav.results', icon: '📊', soon: true },
    { href: '/student/attendance', key: 'nav.attendance', icon: '✅' }, { href: '/student/payments', key: 'nav.payments', icon: '💳' },
    { href: '/notifications', key: 'nav.notifications', icon: '🔔' },
  ],
  PARENT: [
    { href: '/parent', key: 'nav.home', icon: '🏠' }, { href: '/parent/attendance', key: 'nav.attendance', icon: '✅' },
    { href: '/parent/timetable', key: 'nav.schedule', icon: '📅' }, { href: '/parent/online', key: 'nav.onlineClasses', icon: '💻' }, { href: '/parent/results', key: 'nav.results', icon: '📊', soon: true },
    { href: '/parent/payments', key: 'nav.payments', icon: '💳' }, { href: '/notifications', key: 'nav.notifications', icon: '🔔' },
  ],
  TEACHER: [
    { href: '/teacher', key: 'web.myTeaching', icon: '📅' }, { href: '/teacher/courses', key: 'lms.authoring', icon: '▶️' }, { href: '/teacher/online', key: 'nav.onlineClasses', icon: '💻' }, { href: '/scan', key: 'nav.scan', icon: '📷' }, { href: '/admin/attendance', key: 'nav.attendance', icon: '✅' },
    { href: '/notifications', key: 'nav.notifications', icon: '🔔' },
  ],
  STAFF: [
    { href: '/admin', key: 'nav.dashboard', icon: '🏠' }, { href: '/admin/admissions', key: 'nav.admissions', icon: '📥', perm: 'students.approve' },
    { href: '/admin/students', key: 'nav.students', icon: '🎓', perm: 'students.read' }, { href: '/admin/classes', key: 'nav.classes', icon: '🏫', perm: 'classes.read' },
    { href: '/admin/attendance', key: 'nav.attendance', icon: '✅', perm: 'attendance.read' }, { href: '/scan', key: 'nav.scan', icon: '📷', perm: 'attendance.scan' }, { href: '/admin/online', key: 'nav.onlineClasses', icon: '💻', perm: 'zoom.manage' },
    { href: '/admin/finance', key: 'nav.finance', icon: '💳', perm: 'finance.collect' }, { href: '/admin/notifications', key: 'web.deliveryLog', icon: '📨', perm: 'notifications.send' },
    { href: '/teacher/courses', key: 'nav.recordedCourses', icon: '▶️', perm: 'courses.manage' }, { href: '/admin/pages', key: 'web.pagesAdmin', icon: '🌐', perm: 'cms.manage' }, { href: '/notifications', key: 'nav.notifications', icon: '🔔' },
  ],
};
export const navFor = (role: string) => NAV[role === 'ASSISTANT_TEACHER' ? 'TEACHER' : role] ?? NAV.STAFF;
export function homeFor(role: string) {
  if (role === 'STUDENT') return '/student';
  if (role === 'PARENT') return '/parent';
  if (role === 'TEACHER' || role === 'ASSISTANT_TEACHER') return '/teacher';
  if (role === 'ATTENDANCE_OFFICER') return '/scan';
  return '/admin';
}

export function PortalShell({ title, children, roles }: { title: string; children: React.ReactNode; roles?: string[] }) {
  const t = useT(); const router = useRouter(); const path = usePathname();
  const [me, setMe] = useState<Me | null>(null);
  useEffect(() => {
    api<Me>('/auth/me').then((r) => {
      if (roles && !roles.includes(r.data.activeRole)) router.replace(homeFor(r.data.activeRole)); else setMe(r.data);
    }).catch(() => router.replace(`/login?next=${encodeURIComponent(path)}`));
  }, [path, roles, router]);
  if (!me) return <main id="main" style={{ padding: '2rem' }} aria-busy="true"><p className="muted">{t('web.loading')}</p></main>;
  const items = navFor(me.activeRole).filter((i) => !i.perm || me.permissions.includes(i.perm));
  const roleKeys = [...new Set(me.roles.map((r) => r.role.key))];
  async function logout() { await api('/auth/logout', { method: 'POST' }).catch(() => {}); router.replace('/login'); }
  async function switchRole(role: string) { await api('/auth/switch-role', { method: 'POST', body: { role } }); location.href = homeFor(role); }
  return (
    <MeCtx.Provider value={me}>
      <div className="portal">
        <aside aria-label={t('web.menu')}>
          <Link href="/" className="side-brand" style={{ marginBottom: '.75rem' }}><Image src="/brand/logo.png" alt="Sipsara Knowledge Hub" width={120} height={80} style={{ background: '#fff', borderRadius: 12, padding: 6 }} /></Link>
          {items.map((i) => i.soon
            ? <span key={i.href} className="side-extra" title={t('web.comingSoon')} aria-disabled="true" style={{ padding: '.7rem .9rem', opacity: .55, display: 'flex', gap: '.7rem', minHeight: 48, alignItems: 'center' }}><span aria-hidden>{i.icon}</span>{t(i.key)}</span>
            : <Link key={i.href} href={i.href} aria-current={path === i.href ? 'page' : undefined}><span aria-hidden>{i.icon}</span>{t(i.key)}</Link>)}
          <div className="side-extra" style={{ marginTop: 'auto', display: 'grid', gap: '.5rem' }}>
            {roleKeys.length > 1 && (
              <label style={{ color: '#E8E0FA', fontSize: '.85rem' }}>{t('web.switchRole')}
                <select value={me.activeRole} onChange={(e) => switchRole(e.target.value)} style={{ marginTop: '.3rem' }}>{roleKeys.map((k) => <option key={k} value={k}>{k.replace(/_/g, ' ')}</option>)}</select>
              </label>
            )}
            <LangSwitch className="btn btn-gold btn-sm" />
            <button className="btn btn-ghost btn-sm" style={{ color: '#fff', borderColor: 'rgba(255,255,255,.6)' }} onClick={logout}>{t('nav.logout')}</button>
          </div>
        </aside>
        <main id="main">
          <div className="top"><h1>{title}</h1><span className="muted">{me.displayName}</span>
            <span style={{ marginLeft: 'auto' }} className="row"><span className="hide-desktop"><LangSwitch /></span><button className="btn btn-ghost btn-sm hide-desktop" onClick={logout}>{t('nav.logout')}</button></span>
          </div>
          {children}
        </main>
      </div>
    </MeCtx.Provider>
  );
}
