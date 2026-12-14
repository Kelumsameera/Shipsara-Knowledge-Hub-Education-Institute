'use client';

import { useMemo, useState } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import { errorMessage } from '@/lib/api';
import { colomboYmd, fmtDate, fmtTime } from '@/lib/format';
import { pick, useLocale, useT } from '@/lib/i18n';
import { PortalShell } from '@/components/Portal';
import { Input, Select } from '@/components/Ui';
import { useLoad } from '@/components/Views';

type Cell = (r: any) => React.ReactNode;
type Col = { key: string; header: string; cell: Cell; csv?: (r: any) => string | number };
type Summary = {
  totals: {
    totalRecords: number; attended: number; present: number; late: number; absent: number;
    excused: number; qrMarked: number; manualMarked: number; mixedMarked: number;
    percentage: number | null; avgDurationMinutes: number | null;
  };
  daily: any[]; monthly: any[]; byClass: any[]; byStudent: any[];
  lateArrivals: any[]; absences: any[]; checkInOuts: any[];
};

const statusClass = (s?: string | null) => s === 'PRESENT' || s === 'CHECKED_IN' || s === 'CHECKED_OUT'
  ? 'chip-ok'
  : s === 'LATE' || s === 'EARLY_DEPARTURE' || s === 'PENDING_VERIFICATION'
    ? 'chip-warn'
    : s === 'ABSENT' ? 'chip-bad' : '';

function sourceLabel(t: (k: string, v?: Record<string, string | number>) => string, s?: string | null) {
  if (s === 'QR') return t('ath.sourceQr');
  if (s === 'MANUAL') return t('ath.sourceManual');
  if (s === 'MIXED') return t('ath.sourceMixed');
  return '—';
}

function downloadCsv(name: string, cols: Col[], rows: any[]) {
  const quote = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const head = cols.map((c) => quote(c.header)).join(',');
  const body = rows.map((r) => cols.map((c) => quote(c.csv ? c.csv(r) : '')).join(',')).join('\r\n');
  const blob = new Blob([`\uFEFF${head}\r\n${body}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

function ReportTable({ cols, rows, empty }: { cols: Col[]; rows: any[]; empty: string }) {
  if (!rows.length) return <p className="muted" style={{ margin: '.6rem 0' }}>{empty}</p>;
  return (
    <div className="table-scroll">
      <table className="tbl">
        <thead><tr>{cols.map((c) => <th key={c.key}>{c.header}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={r.id ?? r.studentId ?? r.classId ?? r.date ?? r.month ?? i}>
          {cols.map((c) => <td key={c.key} data-label={c.header}>{c.cell(r)}</td>)}
        </tr>)}</tbody>
      </table>
    </div>
  );
}

function AttendanceReports() {
  const t = useT();
  const l = useLocale();
  const [from, setFrom] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 29);
    return colomboYmd(d);
  });
  const [to, setTo] = useState(() => colomboYmd(new Date()));
  const [branchId, setBranchId] = useState('');
  const [classId, setClassId] = useState('');
  const [tab, setTab] = useState('daily');
  const [classDetail, setClassDetail] = useState('');

  const query = new URLSearchParams({ from, to });
  if (branchId) query.set('branchId', branchId);
  if (classId) query.set('classId', classId);
  const { data, error, loading, reload } = useLoad<Summary>(`/attendance/reports/summary?${query.toString()}`, [query.toString()]);

  const { data: branches } = useLoad<any[]>('/academics/branches');
  const { data: classes } = useLoad<any[]>('/classes?pageSize=100');
  const filteredClasses = useMemo(() => (classes ?? []).filter((c) => !branchId || c.branchId === branchId), [classes, branchId]);

  const detailPath = classDetail ? `/attendance/reports/classes/${classDetail}?from=${from}&to=${to}` : null;
  const detail = useLoad<any>(detailPath);
  const name = (o: any) => pick(o, 'name', l);

  const dateCell = (iso: string) => fmtDate(iso, l);
  const rate = (v?: number | null) => v == null ? '—' : `${v}%`;
  const mins = (v?: number | null) => v == null ? '—' : t('ath.durationMins', { m: v });

  const countCols = (temporalKey: string, temporalHeader: string): Col[] => [
    { key: temporalKey, header: temporalHeader, cell: (r) => dateCell(r[temporalKey]), csv: (r) => r[temporalKey] },
    { key: 'total', header: t('ath.reportTotal'), cell: (r) => r.total, csv: (r) => r.total },
    { key: 'attended', header: t('ath.reportAttended'), cell: (r) => r.attended, csv: (r) => r.attended },
    { key: 'present', header: t('attendanceStatus.PRESENT'), cell: (r) => r.present ?? 0, csv: (r) => r.present ?? 0 },
    { key: 'late', header: t('attendanceStatus.LATE'), cell: (r) => r.late, csv: (r) => r.late },
    { key: 'absent', header: t('attendanceStatus.ABSENT'), cell: (r) => r.absent, csv: (r) => r.absent },
    { key: 'excused', header: t('attendanceStatus.EXCUSED'), cell: (r) => r.excused, csv: (r) => r.excused },
    { key: 'qr', header: t('ath.qrRecords'), cell: (r) => r.qr, csv: (r) => r.qr },
    { key: 'manual', header: t('ath.manualRecords'), cell: (r) => r.manual, csv: (r) => r.manual },
    { key: 'percentage', header: t('ath.attendanceRate'), cell: (r) => rate(r.percentage), csv: (r) => r.percentage ?? '' },
  ];

  const itemCols = (): Col[] => [
    { key: 'when', header: t('ath.reportTime'), cell: (r) => `${dateCell(r.startsAt)} · ${fmtTime(r.startsAt, l)}`, csv: (r) => r.startsAt },
    { key: 'class', header: t('nav.classes'), cell: (r) => `${r.class.code} · ${name(r.class)}`, csv: (r) => r.class.code },
    { key: 'student', header: t('fin.student'), cell: (r) => `${r.student.fullNameEn} (${r.student.studentNo ?? '—'})`, csv: (r) => `${r.student.fullNameEn} (${r.student.studentNo ?? ''})` },
    { key: 'status', header: t('dt.status'), cell: (r) => <span className={`chip ${statusClass(r.status)}`}>{t(`attendanceStatus.${r.status}`)}</span>, csv: (r) => r.status },
    { key: 'source', header: t('ath.reportSource'), cell: (r) => sourceLabel(t, r.source), csv: (r) => r.source ?? '' },
    { key: 'duration', header: t('ath.duration'), cell: (r) => mins(r.durationMinutes), csv: (r) => r.durationMinutes ?? '' },
  ];

  const tabs: Array<{ key: string; label: string; cols: Col[]; rows: any[] }> = [
    { key: 'daily', label: t('ath.reportDaily'), cols: countCols('date', t('ath.reportDate')), rows: data?.daily ?? [] },
    { key: 'monthly', label: t('ath.reportMonthly'), cols: countCols('month', t('ath.reportMonth')), rows: data?.monthly ?? [] },
    {
      key: 'class', label: t('ath.reportByClass'), rows: data?.byClass ?? [],
      cols: [
        ...countCols('code', t('nav.classes')).slice(1).map((c) => ({
          ...c,
          cell: (r: any) => c.key === 'code'
            ? <button type="button" className="btn btn-ghost btn-sm" onClick={() => setClassDetail(r.classId)}>{r.code} · {name(r)}</button>
            : c.cell(r),
          csv: (r: any) => c.key === 'code' ? `${r.code} ${r.nameEn}` : (c.csv?.(r) ?? ''),
        })),
      ],
    },
    {
      key: 'student', label: t('ath.reportByStudent'), rows: data?.byStudent ?? [],
      cols: [
        ...countCols('fullNameEn', t('fin.student')).slice(1).map((c) => ({
          ...c,
          cell: (r: any) => c.key === 'fullNameEn'
            ? <span>{r.fullNameEn} <span className="muted">{r.studentNo ?? ''}</span></span>
            : c.cell(r),
          csv: (r: any) => c.key === 'fullNameEn' ? `${r.fullNameEn} (${r.studentNo ?? ''})` : (c.csv?.(r) ?? ''),
        })),
      ],
    },
    { key: 'late', label: t('ath.reportLate'), cols: itemCols(), rows: data?.lateArrivals ?? [] },
    { key: 'absences', label: t('ath.reportAbsences'), cols: itemCols(), rows: data?.absences ?? [] },
    { key: 'checkInOut', label: t('ath.reportCheckInOut'), cols: itemCols(), rows: data?.checkInOuts ?? [] },
  ];
  const active = tabs.find((x) => x.key === tab) ?? tabs[0];

  const detailCols: Col[] = detail.data ? [
    { key: 'student', header: t('fin.student'), cell: (r) => <span>{r.fullNameEn} <span className="muted">{r.studentNo ?? ''}</span></span>, csv: (r) => `${r.fullNameEn} (${r.studentNo ?? ''})` },
    { key: 'present', header: t('ath.reportAttended'), cell: (r) => r.present, csv: (r) => r.present },
    { key: 'percentage', header: t('ath.attendanceRate'), cell: (r) => rate(r.percentage), csv: (r) => r.percentage ?? '' },
    { key: 'qr', header: t('ath.qrRecords'), cell: (r) => r.qrCount, csv: (r) => r.qrCount },
    { key: 'manual', header: t('ath.manualRecords'), cell: (r) => r.manualCount, csv: (r) => r.manualCount },
    ...(detail.data.sessions ?? []).map((s: any): Col => ({
      key: s.id,
      header: fmtDate(s.startsAt, l),
      cell: (r) => {
        const st = r.statuses?.[s.id];
        const src = r.sources?.[s.id];
        return <span className={`chip ${statusClass(st)}`} title={src ? sourceLabel(t, src) : undefined}>{st ? t(`attendanceStatus.${st}`) : t('attendanceStatus.NOT_MARKED')}</span>;
      },
      csv: (r) => r.statuses?.[s.id] ?? 'NOT_MARKED',
    })),
  ] : [];

  return (
    <div className="stack">
      <section className="panel stack">
        <div className="ma-selectors">
          <Input label={t('ath.reportFrom')} type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
          <Input label={t('ath.reportTo')} type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
          <Select label={t('ath.selectBranch')} value={branchId} onChange={(e) => { setBranchId(e.target.value); setClassId(''); setClassDetail(''); }}
            options={[['', t('ath.allBranches')], ...(branches ?? []).map((b): [string, string] => [b.id, name(b)])]} />
          <Select label={t('ath.selectClass')} value={classId} onChange={(e) => { setClassId(e.target.value); setClassDetail(''); }}
            options={[['', t('ath.allClasses')], ...filteredClasses.map((c): [string, string] => [c.id, `${c.code} · ${name(c)}`])]} />
          <button type="button" className="btn btn-ghost" onClick={() => void reload()} disabled={loading}>
            <RefreshCw size={15} aria-hidden />{t('dt.refresh')}
          </button>
        </div>
      </section>

      {loading && <p className="muted">{t('dt.loading')}</p>}
      {!!error && <div className="alert alert-bad" role="alert">{errorMessage(error, t)}</div>}
      {!loading && !error && data && (
        <>
          <section className="ma-kpis" aria-live="polite">
            <div className="ma-kpi"><span className="ma-kpi-label">{t('ath.reportTotal')}</span><span className="ma-kpi-val">{data.totals.totalRecords}</span></div>
            <div className="ma-kpi"><span className="ma-kpi-label">{t('ath.attendanceRate')}</span><span className="ma-kpi-val">{rate(data.totals.percentage)}</span></div>
            <div className="ma-kpi"><span className="ma-kpi-label">{t('ath.reportAttended')}</span><span className="ma-kpi-val">{data.totals.attended}</span></div>
            <div className="ma-kpi"><span className="ma-kpi-label">{t('attendanceStatus.LATE')}</span><span className="ma-kpi-val">{data.totals.late}</span></div>
            <div className="ma-kpi"><span className="ma-kpi-label">{t('attendanceStatus.ABSENT')}</span><span className="ma-kpi-val">{data.totals.absent}</span></div>
            <div className="ma-kpi"><span className="ma-kpi-label">{t('ath.avgDuration')}</span><span className="ma-kpi-val">{mins(data.totals.avgDurationMinutes)}</span></div>
            <div className="ma-kpi"><span className="ma-kpi-label">{t('ath.qrRecords')}</span><span className="ma-kpi-val">{data.totals.qrMarked}</span></div>
            <div className="ma-kpi"><span className="ma-kpi-label">{t('ath.manualRecords')}</span><span className="ma-kpi-val">{data.totals.manualMarked}</span></div>
          </section>

          <section className="panel stack">
            <div className="ma-toolbar">
              <div className="ma-selector-tabs" role="tablist" aria-label={t('ath.reportsTitle')}>
                {tabs.map((x) => (
                  <button key={x.key} type="button" role="tab" aria-selected={tab === x.key}
                    className={`btn btn-sm ${tab === x.key ? 'btn-primary' : 'btn-ghost'}`}
                    onClick={() => setTab(x.key)}>{x.label}</button>
                ))}
              </div>
              <button type="button" className="btn btn-ghost btn-sm" disabled={!active.rows.length}
                onClick={() => downloadCsv(`attendance-${active.key}-${from}-${to}.csv`, active.cols, active.rows)}>
                <Download size={14} aria-hidden />{t('ath.exportCsv')}
              </button>
            </div>
            <ReportTable cols={active.cols} rows={active.rows} empty={t('ath.reportNoData')} />
          </section>

          {classDetail && (
            <section className="panel stack">
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                <h2 style={{ margin: 0, fontSize: '1.05rem' }}>{t('ath.reportClassDetail')} · {(filteredClasses.find((c) => c.id === classDetail) ? `${filteredClasses.find((c) => c.id === classDetail)!.code} · ${name(filteredClasses.find((c) => c.id === classDetail)!)}` : '')}</h2>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setClassDetail('')}>{t('dt.close')}</button>
              </div>
              {detail.loading && <p className="muted">{t('dt.loading')}</p>}
              {!!detail.error && <div className="alert alert-bad" role="alert">{errorMessage(detail.error, t)}</div>}
              {!detail.loading && !detail.error && detail.data && (
                <ReportTable cols={detailCols} rows={detail.data.students ?? []} empty={t('ath.reportNoData')} />
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}

export default function Page() {
  const t = useT();
  return (
    <PortalShell title={t('ath.reportsTitle')} subtitle={t('ath.reportsSubtitle')}>
      <AttendanceReports />
    </PortalShell>
  );
}
