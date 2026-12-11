'use client';
import { useEffect } from 'react';
import { useLocale, useT, pick } from '@/lib/i18n';
import { PortalShell } from '@/components/Portal';
import { useLoad, State } from '@/components/Views';
import { fmtTime } from '@/lib/format';

/** Live monitor; refreshes every 30 seconds. Classroom check-out is not the same as leaving the institute. */
function Live() {
  const t = useT(); const l = useLocale();
  const { data, loading, error, reload } = useLoad<any[]>('/attendance/live');
  useEffect(() => { const i = setInterval(reload, 30_000); return () => clearInterval(i); });
  return (
    <div className="panel"><State loading={loading} error={error} empty={!data?.length} emptyText={t('dashboard.noClassesToday')}>
      <table className="cards"><thead><tr><th>⏱</th><th>{t('nav.classes')}</th><th>{t('web.expected')}</th><th>{t('web.statInClass')}</th><th>{t('web.late')}</th><th>{t('attendanceStatus.CHECKED_OUT')}</th><th>{t('web.absent')}</th></tr></thead>
        <tbody>{data?.map((s) => <tr key={s.id}>
          <td data-label="⏱">{fmtTime(s.startsAt, l)}–{fmtTime(s.endsAt, l)} {s.attendanceOpen && <span className="chip chip-ok">● open</span>}</td>
          <td data-label={t('nav.classes')}>{pick(s.class, 'name', l)}{s.classroom ? ` · ${s.classroom}` : ''}</td>
          <td data-label={t('web.expected')}>{s.expected}</td><td data-label={t('web.statInClass')}>{s.counts.inClass}</td><td data-label={t('web.late')}>{s.counts.late}</td>
          <td data-label={t('attendanceStatus.CHECKED_OUT')}>{s.counts.checkedOut}{s.counts.missingCheckout ? ` (+${s.counts.missingCheckout} ?)` : ''}</td><td data-label={t('web.absent')}>{s.counts.absent}</td></tr>)}</tbody></table>
    </State></div>
  );
}
export default function Page() { const t = useT(); return <PortalShell title={t('web.liveAttendance')} help="attendance.mark"><Live /></PortalShell>; }
