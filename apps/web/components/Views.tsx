'use client';
import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { useLocale, useT, pick } from '@/lib/i18n';
import { api, errorMessage } from '@/lib/api';
import { fmtDate, fmtTime, modeKey } from '@/lib/format';

/** Generic loader with loading, error and empty states. */
export function useLoad<T>(path: string | null, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null); const [error, setError] = useState<unknown>(null); const [loading, setLoading] = useState(true);
  const reload = () => { if (!path) return; setLoading(true); api<T>(path).then((r) => { setData(r.data); setError(null); }).catch(setError).finally(() => setLoading(false)); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(reload, [path, ...deps]);
  return { data, error, loading, reload };
}
export function State({ loading, error, empty, emptyText, children }: { loading: boolean; error: unknown; empty?: boolean; emptyText?: React.ReactNode; children: React.ReactNode }) {
  const t = useT();
  if (loading) return <p className="muted" aria-busy="true">{t('web.loading')}</p>;
  if (error) return <div className="alert alert-bad" role="alert">{errorMessage(error, t)}</div>;
  if (empty) return typeof emptyText === 'string' || emptyText == null ? <p className="muted">{emptyText}</p> : <>{emptyText}</>;
  return <>{children}</>;
}

const STATUS_STYLE: Record<string, [string, string]> = {
  PRESENT: ['chip-ok', '✓'], CHECKED_IN: ['chip-ok', '✓'], CHECKED_OUT: ['chip-ok', '✓'], LATE: ['chip-warn', '⏱'], EARLY_DEPARTURE: ['chip-warn', '↩'],
  MISSING_CHECKOUT: ['chip-warn', '?'], PENDING_VERIFICATION: ['chip-warn', '…'], ABSENT: ['chip-bad', '✗'], EXCUSED: ['', '✉'], CORRECTED: ['', '✎'], NOT_MARKED: ['', '—'],
};
export function AttendanceChip({ status }: { status: string }) {
  const t = useT(); const [cls, icon] = STATUS_STYLE[status] ?? ['', '•'];
  return <span className={`chip ${cls}`}><span aria-hidden>{icon}</span>{t(`attendanceStatus.${status}`)}</span>;
}

export function SessionList({ sessions, showAttendance }: { sessions: any[]; showAttendance?: boolean }) {
  const t = useT(); const l = useLocale();
  return (
    <ul className="list">
      {sessions.map((s) => (
        <li key={s.id} className="row" style={{ justifyContent: 'space-between' }}>
          <div>
            <strong>{pick(s.class, 'name', l)}</strong>
            <div className="muted">{fmtDate(s.startsAt, l)} · {fmtTime(s.startsAt, l)}–{fmtTime(s.endsAt, l)}{s.classroom?.name ? ` · ${s.classroom.name}` : ''} · {t(modeKey(s.class.mode))}</div>
            {s.substituteTeacher && <div className="muted">{t('tt.substitute')}: {s.substituteTeacher.fullName}</div>}
            {s.note && <div className="muted">{s.note}</div>}
            {['CANCELLED', 'RESCHEDULED'].includes(s.status) && s.cancelReason && <div className="muted">{t('tt.reason')}: {s.cancelReason}</div>}
          </div>
          <div className="row">
            {s.status === 'CANCELLED' && <span className="chip chip-bad">✗ {t('notificationTitles.CLASS_CANCELLED')}</span>}
            {s.status === 'RESCHEDULED' && <span className="chip chip-warn">↪ {t('notificationTitles.CLASS_RESCHEDULED')}</span>}
            {showAttendance && s.attendance && <AttendanceChip status={s.attendance.status} />}
            {showAttendance && s.attendance?.checkInAt && !s.attendance.checkOutAt && <span className="muted">{t('web.inClass', { time: fmtTime(s.attendance.checkInAt, l) })}</span>}
            {showAttendance && s.attendance?.checkOutAt && <span className="muted">{t('web.leftAt', { time: fmtTime(s.attendance.checkOutAt, l) })}</span>}
          </div>
        </li>
      ))}
    </ul>
  );
}

export function Timetable({ studentId }: { studentId: string }) {
  const t = useT();
  // Dates are Colombo calendar days (a UTC date is a day behind between 00:00 and 05:30 in Sri Lanka).
  const day = (offset: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(new Date(Date.now() + offset * 86_400_000));
  const q = `from=${encodeURIComponent(`${day(-1)}T00:00:00+05:30`)}&to=${encodeURIComponent(`${day(21)}T23:59:59+05:30`)}`;
  const { data, loading, error } = useLoad<any[]>(`/students/${studentId}/timetable?${q}`, [studentId]);
  return <div className="panel"><State loading={loading} error={error} empty={!data?.length} emptyText={t('web.nextNone')}><SessionList sessions={data ?? []} /></State></div>;
}

export function AttendanceHistory({ studentId }: { studentId: string }) {
  const t = useT(); const l = useLocale();
  const { data, loading, error } = useLoad<any[]>(`/attendance/students/${studentId}`, [studentId]);
  return (
    <div className="panel">
      <State loading={loading} error={error} empty={!data?.length} emptyText={t('web.todayNone')}>
        <table className="cards">
          <thead><tr><th>{l === 'si' ? 'දිනය' : 'Date'}</th><th>{t('nav.classes')}</th><th>{t('nav.attendance')}</th><th>{t('ath.source')}</th><th>⏱</th><th>{t('ath.duration')}</th></tr></thead>
          <tbody>{data?.map((r) => (
            <tr key={r.id}>
              <td data-label="📅">{fmtDate(r.session.startsAt, l)}</td>
              <td data-label={t('nav.classes')}>{pick(r.session.class, 'name', l)}</td>
              <td data-label={t('nav.attendance')}><AttendanceChip status={r.status} /></td>
              <td data-label={t('ath.source')}>{r.source ? <span className="chip">{r.source === 'MIXED' ? t('ath.sourceMixed') : r.source === 'QR' ? t('ath.sourceQr') : t('ath.sourceManual')}</span> : '—'}</td>
              <td data-label="⏱">{r.checkInAt ? fmtTime(r.checkInAt, l) : '—'}{r.checkOutAt ? ` → ${fmtTime(r.checkOutAt, l)}` : ''}</td>
              <td data-label={t('ath.duration')}>{typeof r.durationMinutes === 'number' ? t('ath.durationMins', { m: r.durationMinutes }) : '—'}</td>
            </tr>))}</tbody>
        </table>
      </State>
    </div>
  );
}

export function QrCard({ studentNo }: { studentNo: string | null }) {
  const t = useT(); const [src, setSrc] = useState(''); const [err, setErr] = useState('');
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      try {
        const r = await api<{ qr: string; expiresAt: string }>('/attendance/my-qr');
        setSrc(await QRCode.toDataURL(r.data.qr, { margin: 1, width: 240, color: { dark: '#310D70', light: '#FFFFFF' } })); setErr('');
        timer = setTimeout(load, Math.max(10_000, new Date(r.data.expiresAt).getTime() - Date.now() - 10_000));
      } catch (e) { setErr(errorMessage(e, t)); timer = setTimeout(load, 15_000); }
    };
    load(); return () => clearTimeout(timer);
  }, [t]);
  return (
    <div className="qr-card">
      <h2 style={{ fontSize: 'var(--fs-4)' }}>{t('web.myQr')}</h2>
      {src ? <img src={src} alt={`QR ${studentNo ?? ''}`} /> : <div style={{ height: 240 }} className="muted">{err || t('web.loading')}</div>}
      <p style={{ fontWeight: 800, fontSize: 'var(--fs-4)', margin: '.5rem 0 0' }}>{studentNo}</p>
      <p className="muted" style={{ fontSize: 'var(--fs-1)' }}>{t('web.qrHelp')}</p>
    </div>
  );
}

export function StudentHome({ studentId, showQr }: { studentId: string; showQr?: boolean }) {
  const t = useT(); const l = useLocale();
  const { data, loading, error } = useLoad<any>(`/me/students/${studentId}/summary`, [studentId]);
  return (
    <State loading={loading} error={error}>
      {data && (
        <div className="stack">
          <div className="row" style={{ alignItems: 'flex-start', gap: '1.25rem' }}>
            <div className="stack" style={{ flex: '1 1 420px' }}>
              <section className="panel" aria-labelledby="today">
                <h2 id="today" style={{ fontSize: 'var(--fs-4)' }}>{t('dashboard.todayClasses')}</h2>
                {data.today.length ? <SessionList sessions={data.today} showAttendance /> : <p className="muted">{t('dashboard.noClassesToday')}</p>}
              </section>
              <section className="panel" aria-labelledby="next">
                <h2 id="next" style={{ fontSize: 'var(--fs-4)' }}>{t('dashboard.nextClass')}</h2>
                {data.next ? <SessionList sessions={[data.next]} /> : <p className="muted">{t('web.nextNone')}</p>}
              </section>
              <section className="panel-soft" aria-labelledby="att">
                <h2 id="att" style={{ fontSize: 'var(--fs-4)' }}>{t('dashboard.attendanceSummary')}</h2>
                <p style={{ fontSize: 'var(--fs-4)', fontWeight: 700, margin: 0 }}>{t('web.attendanceMonth', { a: data.month.attended, t: data.month.total })}</p>
                {data.month.late > 0 && <p className="muted">{t('web.lateCount', { n: data.month.late })}</p>}
              </section>
            </div>
            {showQr && data.student.status === 'ACTIVE' && <QrCard studentNo={data.student.studentNo} />}
          </div>
          <section className="panel" aria-labelledby="enr">
            <h2 id="enr" style={{ fontSize: 'var(--fs-4)' }}>{t('nav.myClasses')}</h2>
            <ul className="list">{data.student.enrollments.map((e: any) => <li key={e.class.id} className="row" style={{ justifyContent: 'space-between' }}><span>{pick(e.class, 'name', l)}</span>{e.status === 'WAITLISTED' ? <span className="chip chip-warn">⏳ {t('web.waitlisted')}</span> : <span className="chip">{t(modeKey(e.class.mode))}</span>}</li>)}</ul>
          </section>
        </div>
      )}
    </State>
  );
}

/** Announcements addressed to the signed-in user (role, branch and classes resolved by the API). */
export function AnnouncementFeed() {
  const t = useT(); const l = useLocale();
  const { data, loading, error } = useLoad<any[]>('/me/announcements');
  if (!loading && !error && !data?.length) return null;
  return (
    <section className="panel" aria-labelledby="ann-h">
      <h2 id="ann-h">{t('com.feed')}</h2>
      <State loading={loading} error={error} empty={!data?.length} emptyText={t('com.none')}>
        <ul className="list">{data?.map((a) => (
          <li key={a.id} className={a.isEmergency ? 'alert alert-bad' : undefined}>
            <strong>{a.isEmergency && `${t('com.emergency')}: `}{l === 'si' ? a.titleSi || a.titleEn : a.titleEn}</strong>
            <div className="muted" style={{ fontSize: '.8rem' }}>{fmtDate(a.publishAt, l)}</div>
            <p style={{ margin: '.25rem 0 0', whiteSpace: 'pre-line' }}>{l === 'si' ? a.bodySi || a.bodyEn : a.bodyEn}</p>
          </li>))}</ul>
      </State>
    </section>
  );
}
