'use client';
import { useLocale, useT, pick } from '@/lib/i18n';
import { PortalShell } from '@/components/Portal';
import { useLoad, State } from '@/components/Views';
import { day, money, modeKey, time12 } from '@/lib/format';

function Classes() {
  const t = useT(); const l = useLocale();
  const { data, loading, error } = useLoad<any[]>('/classes?pageSize=100');
  return (
    <div className="panel"><State loading={loading} error={error} empty={!data?.length} emptyText={t('web.noClasses')}>
      <table className="cards"><thead><tr><th>Code</th><th>{t('nav.classes')}</th><th>{t('web.teacherBy')}</th><th>{t('nav.schedule')}</th><th>👥</th><th>{t('web.perMonth')}</th></tr></thead>
        <tbody>{data?.map((c) => <tr key={c.id}>
          <td data-label="Code">{c.code}</td><td data-label={t('nav.classes')}>{pick(c, 'name', l)} <span className="chip">{t(modeKey(c.mode))}</span></td>
          <td data-label={t('web.teacherBy')}>{c.teachers.map((x: any) => x.teacher.fullName).join(', ') || '—'}</td>
          <td data-label={t('nav.schedule')}>{c.schedules.map((s: any, i: number) => <div key={i}>{day(s.dayOfWeek, l)} {time12(s.startTime, l)}</div>)}</td>
          <td data-label="👥">{c.activeEnrollments}/{c.capacity}</td><td data-label={t('web.perMonth')}>{money(c.monthlyFee, l)}</td></tr>)}</tbody></table>
    </State></div>
  );
}
export default function Page() { const t = useT(); return <PortalShell title={t('web.classesAdmin')}><Classes /></PortalShell>; }
