'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { fmtDate, fmtTime } from '@/lib/format';
import { useT, useLocale, pick } from '@/lib/i18n';

export type Purpose = { id: string; code: string; nameEn: string; nameSi: string; isActive: boolean };
export type Visit = {
  id: string;
  status: 'ACTIVE' | 'CLOSED' | 'CANCELLED';
  checkedInAt: string;
  checkedOutAt: string | null;
  durationMinutes: number | null;
  visitType: Purpose;
  branch: { id: string; name: string; nameSi: string | null };
  activities: { id: string; visitType: Purpose; startedAt: string; endedAt: string | null }[];
};
export type StaffVisit = Visit & {
  studentId: string;
  student: { studentNo: string; fullNameEn: string; fullNameSi: string | null };
  location: string | null;
  sms: { status: string; channels: { status: string; event: string }[] };
};

export function useVisits<T>(path: string, interval = 0) {
  const [state, set] = useState<{ path: string; data?: T; failed?: boolean; total?: number }>({ path });
  const [version, bump] = useState(0);
  useEffect(() => {
    let stopped = false,
      timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const r = await api<T>(path);
        if (!stopped) set({ path, data: r.data, total: r.meta?.total });
      } catch {
        if (!stopped) set({ path, failed: true });
      }
      if (!stopped && interval) timer = setTimeout(load, interval);
    }
    void load();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [path, interval, version]);
  return { ...(state.path === path ? state : {}), refresh: () => bump((x) => x + 1) };
}

export function VisitHistory({ studentId }: { studentId: string }) {
  const t = useT(),
    l = useLocale();
  const { data, failed } = useVisits<Visit[]>('/visits/students/' + studentId + '/history', 30000);
  const [filter, setFilter] = useState('');
  const types = new Map(
    data?.flatMap((v) => v.activities.map((a) => [a.visitType.id, pick(a.visitType, 'name', l)] as const)),
  );
  const current = data?.find((v) => v.status === 'ACTIVE');
  const rows = data?.filter((v) => !filter || v.activities.some((a) => a.visitType.id === filter));
  return (
    <section className="panel stack">
      <h2>{t('visits.title')}</h2>
      {!data ? (
        <p role="status">{t(failed ? 'visits.failed' : 'web.loading')}</p>
      ) : (
        <>
          <strong>
            {current
              ? [t('visits.inside'), pick(current.visitType, 'name', l), fmtTime(current.checkedInAt, l)].join(
                  ' · ',
                )
              : t('visits.outside')}
          </strong>
          <label>
            {t('visits.purpose')}
            <select value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="">{t('visits.all')}</option>
              {[...types].map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {!rows?.length && <p>{t('visits.none')}</p>}
          {rows?.map((v) => (
            <details key={v.id}>
              <summary>
                {fmtDate(v.checkedInAt, l)} · {fmtTime(v.checkedInAt, l)} –{' '}
                {v.checkedOutAt ? fmtTime(v.checkedOutAt, l) : t('visits.inside')} ·{' '}
                {v.durationMinutes ?? Math.floor((Date.now() - Date.parse(v.checkedInAt)) / 60000)}{' '}
                {t('visits.minutes')}
              </summary>
              <ol>
                {v.activities.map((a) => (
                  <li key={a.id}>
                    {pick(a.visitType, 'name', l)} · {fmtTime(a.startedAt, l)} –{' '}
                    {a.endedAt ? fmtTime(a.endedAt, l) : t('visits.inside')}
                  </li>
                ))}
              </ol>
            </details>
          ))}
        </>
      )}
    </section>
  );
}
