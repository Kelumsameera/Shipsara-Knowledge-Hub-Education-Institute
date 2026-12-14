'use client';
import Link from 'next/link';
import { useState } from 'react';
import { can, PortalShell, useMe } from '@/components/Portal';
import { type Purpose, type StaffVisit, useVisits } from '@/components/VisitHistory';
import { api, errorMessage } from '@/lib/api';
import { colomboYmd, fmtDate, fmtTime } from '@/lib/format';
import { pick, useLocale, useT } from '@/lib/i18n';
import { downloadCsv } from '@/lib/reportCsv';
import { VisitScanner } from './VisitScanner';
import { VisitSettings, Correction } from './VisitSettings';
import './visits.css';

type Live = {
  now: string;
  inside: StaffVisit[];
  missing: StaffVisit[];
  counts: {
    inside: number;
    arrivals: number;
    departures: number;
    missingCheckOuts: number;
    byType: (Purpose & { inside: number })[];
  };
};
type Summary = {
  daily: { date: string; visits: number; minutes: number }[];
  byType: (Purpose & { visits: number; minutes: number })[];
  totals: { totalMinutes: number };
};

function Records({ live, types }: { live: boolean; types: Purpose[] }) {
  const t = useT(),
    l = useLocale(),
    me = useMe();
  const today = colomboYmd(new Date());
  const [from, setFrom] = useState(today),
    [to, setTo] = useState(today),
    [branch, setBranch] = useState(''),
    [purpose, setPurpose] = useState('');
  const [search, setSearch] = useState(''),
    [page, setPage] = useState(1),
    [missing, setMissing] = useState(false);
  const [editing, edit] = useState<StaffVisit | null>(null),
    [error, setError] = useState(''),
    [exporting, setExporting] = useState(false);
  const branches = useVisits<{ id: string; name: string; nameSi: string | null }[]>('/visits/branches');
  const base = new URLSearchParams({ from: from + 'T00:00:00+05:30', to: to + 'T00:00:00+05:30' });
  if (branch) base.set('branchId', branch);
  if (purpose) base.set('visitTypeId', purpose);
  if (search.trim()) base.set('q', search.trim());
  const url = '/visits/records?' + base + '&pageSize=50&page=';
  const result = useVisits<Live | StaffVisit[]>(
    live ? '/visits/live' + (branch ? '?branchId=' + branch : '') : url + page,
    live ? 10000 : 0,
  );
  const stats = Array.isArray(result.data) ? null : result.data;
  const rows = Array.isArray(result.data)
    ? result.data
    : (missing ? stats?.missing : stats?.inside)?.filter(
        (r) =>
          (!purpose || r.visitType.id === purpose) &&
          [r.student.studentNo, r.student.fullNameEn, r.student.fullNameSi]
            .join(' ')
            .toLowerCase()
            .includes(search.trim().toLowerCase()),
      );
  const stamp = (time: string) => fmtDate(time, l) + ' ' + fmtTime(time, l);
  const duration = (r: StaffVisit) =>
    r.durationMinutes ??
    (r.status === 'ACTIVE' ? Math.floor((Date.now() - Date.parse(r.checkedInAt)) / 60000) : 0);
  const messages = (r: StaffVisit) =>
    r.sms.channels.map((c) => t('notificationTitles.' + c.event) + ' · ' + t('visits.' + c.status)).join(' / ') ||
    t('visits.NONE');
  const columns = [
    {
      header: t('visits.student'),
      csv: (r: StaffVisit) => pick(r.student, 'fullName', l) + ' · ' + r.student.studentNo,
    },
    {
      header: t('visits.branch'),
      csv: (r: StaffVisit) =>
        [l === 'si' ? r.branch.nameSi || r.branch.name : r.branch.name, r.location].filter(Boolean).join(' · '),
    },
    {
      header: t('visits.purpose'),
      csv: (r: StaffVisit) =>
        r.activities
          .map(
            (a) =>
              pick(a.visitType, 'name', l) +
              ' ' +
              fmtTime(a.startedAt, l) +
              ' – ' +
              (a.endedAt ? fmtTime(a.endedAt, l) : '…'),
          )
          .join(' / '),
    },
    { header: t('visits.arrival'), csv: (r: StaffVisit) => stamp(r.checkedInAt) },
    {
      header: t('visits.departure'),
      csv: (r: StaffVisit) =>
        r.status === 'CLOSED' && r.checkedOutAt ? stamp(r.checkedOutAt) : t('visits.' + r.status),
    },
    { header: t('visits.duration'), csv: (r: StaffVisit) => duration(r) + ' ' + t('visits.minutes') },
    { header: 'SMS', csv: messages },
  ];
  async function exportRows() {
    setExporting(true);
    setError('');
    try {
      const all: StaffVisit[] = live ? [...(rows ?? [])] : [];
      if (!live)
        for (let n = 1; n <= Math.ceil((result.total ?? 0) / 50); n++)
          all.push(...(await api<StaffVisit[]>(url + n)).data);
      downloadCsv('visits-' + today + '.csv', columns, all);
    } catch (e) {
      setError(errorMessage(e, t));
    } finally {
      setExporting(false);
    }
  }
  return (
    <section className="panel stack">
      {stats && (
        <>
          <div className="visit-counts">
            {(['inside', 'arrivals', 'departures'] as const).map((key) => (
              <div key={key}>
                {t('visits.' + key)}
                <strong>{stats.counts[key]}</strong>
              </div>
            ))}
            <button className="btn btn-ghost" aria-pressed={missing} onClick={() => setMissing(!missing)}>
              {t('visits.missing')} · {stats.counts.missingCheckOuts}
            </button>
          </div>
          <div className="row">
            {stats.counts.byType.map((p) => (
              <span key={p.code}>
                {pick(p, 'name', l)} <b>{p.inside}</b>
              </span>
            ))}
          </div>
          <small>
            {t('visits.refresh')} · {fmtTime(stats.now, l)}
          </small>
        </>
      )}
      <div className="visit-fields" onChange={() => setPage(1)}>
        {!live && (
          <>
            <label>
              {t('visits.from')}
              <input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
            </label>
            <label>
              {t('visits.to')}
              <input type="date" min={from} value={to} onChange={(e) => setTo(e.target.value)} />
            </label>
          </>
        )}
        <label>
          {t('visits.branch')}
          <select value={branch} onChange={(e) => setBranch(e.target.value)}>
            <option value="">{t('visits.all')}</option>
            {branches.data?.map((b) => (
              <option key={b.id} value={b.id}>
                {l === 'si' ? b.nameSi || b.name : b.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('visits.purpose')}
          <select value={purpose} onChange={(e) => setPurpose(e.target.value)}>
            <option value="">{t('visits.all')}</option>
            {types.map((p) => (
              <option key={p.id} value={p.id}>
                {pick(p, 'name', l)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('visits.student')}
          <input type="search" maxLength={80} value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
      </div>
      {!live && <Totals path={'/visits/reports/summary?' + base} />}
      {editing && (
        <Correction
          row={editing}
          close={() => {
            edit(null);
            result.refresh();
          }}
        />
      )}
      {error && <p role="alert">{error}</p>}
      {!rows ? (
        <p role="status">{t(result.failed ? 'visits.failed' : 'web.loading')}</p>
      ) : !rows.length ? (
        <p>{t('visits.none')}</p>
      ) : (
        <>
          <div className="row">
            {can(me, 'reports.export') && (
              <button className="btn btn-ghost" disabled={exporting} onClick={exportRows}>
                {t('visits.export')}
              </button>
            )}
            {!live && (
              <>
                <button className="btn btn-ghost" disabled={page === 1} onClick={() => setPage(page - 1)}>
                  {t('visits.prev')}
                </button>
                {page} / {Math.ceil((result.total ?? 0) / 50)}
                <button
                  className="btn btn-ghost"
                  disabled={page * 50 >= (result.total ?? 0)}
                  onClick={() => setPage(page + 1)}
                >
                  {t('visits.next')}
                </button>
              </>
            )}
          </div>
          <div className="visit-scroll" tabIndex={0}>
            <table>
              <thead>
                <tr>
                  {columns.map((c) => (
                    <th key={c.header}>{c.header}</th>
                  ))}
                  {can(me, 'visits.manage') && <th>{t('visits.correct')}</th>}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    {columns.map((c) => (
                      <td key={c.header}>{c.csv(r)}</td>
                    ))}
                    {can(me, 'visits.manage') && (
                      <td>
                        {r.status !== 'CANCELLED' && (
                          <button className="btn btn-ghost" onClick={() => edit(r)}>
                            {t('visits.correct')}
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

function Totals({ path }: { path: string }) {
  const { data, failed } = useVisits<Summary>(path),
    l = useLocale(),
    t = useT();
  if (!data) return failed ? <p role="alert">{t('visits.failed')}</p> : null;
  return (
    <details>
      <summary>
        {t('visits.summary')} · {data.totals.totalMinutes} {t('visits.minutes')}
      </summary>
      {data.daily.map((r) => (
        <p key={r.date}>
          {r.date} · {r.visits} · {r.minutes} {t('visits.minutes')}
        </p>
      ))}
      {data.byType.map((p) => (
        <p key={p.code}>
          {pick(p, 'name', l)} · {p.visits} · {p.minutes} {t('visits.minutes')}
        </p>
      ))}
    </details>
  );
}

function Console() {
  const me = useMe(),
    t = useT();
  const [view, setView] = useState(can(me, 'visits.scan') ? 'scan' : 'live');
  const types = useVisits<Purpose[]>('/visits/types?includeInactive=true');
  if (!can(me, 'visits.read')) return <p role="alert">{t('errors.forbidden')}</p>;
  return (
    <div className="stack visits">
      <nav className="row">
        {[
          ...(can(me, 'visits.scan') ? ['scan'] : []),
          'live',
          'history',
          ...(can(me, 'visits.manage') ? ['settings'] : []),
        ].map((id) => (
          <button
            key={id}
            className={'btn ' + (id === view ? 'btn-primary' : 'btn-ghost')}
            aria-pressed={id === view}
            onClick={() => setView(id)}
          >
            {t('visits.' + id)}
          </button>
        ))}
        <Link className="btn btn-ghost" href="/scan">
          {t('visits.classes')}
        </Link>
      </nav>
      {!types.data ? (
        <p>{t(types.failed ? 'visits.failed' : 'web.loading')}</p>
      ) : view === 'scan' ? (
        <VisitScanner types={types.data.filter((p) => p.isActive)} />
      ) : view === 'settings' ? (
        <VisitSettings types={types.data} refresh={types.refresh} />
      ) : (
        <Records key={view} live={view === 'live'} types={types.data} />
      )}
    </div>
  );
}
export default function Page() {
  const t = useT();
  return (
    <PortalShell title={t('visits.title')}>
      <Console />
    </PortalShell>
  );
}
