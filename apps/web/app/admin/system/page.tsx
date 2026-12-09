'use client';
import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { useLocale, useT } from '@/lib/i18n';
import { PortalShell } from '@/components/Portal';
import { useLoad, State } from '@/components/Views';

const GOOD = new Set(['OK', 'UP', 'RUNNING']);
const BAD = new Set(['DOWN', 'FAILING', 'STALE', 'NEVER_STARTED', 'BEHIND']);
const tone = (s: string) => (GOOD.has(s) ? 'chip-ok' : BAD.has(s) ? 'chip-bad' : 'chip-warn');

function Health() {
  const t = useT(); const l = useLocale();
  const [k, setK] = useState(0);
  const { data: d, loading, error } = useLoad<any>(`/health/system?k=${k}`, [k]);
  const when = (v?: string | null) => (v ? new Date(v).toLocaleString(l === 'si' ? 'si-LK' : 'en-LK', { timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short' }) : t('sh.never'));
  const chip = (s: string) => <span className={`chip ${tone(s)}`}>{t(`sh.st.${s}`)}</span>;
  const yes = (b: boolean) => (b ? t('sh.yes') : t('sh.no'));
  const Card = ({ title, status, rows, note }: { title: string; status: string; rows: [string, React.ReactNode][]; note?: string }) => (
    <section className="card stack" style={{ gap: '.5rem', minWidth: 0 }}>
      <div className="row" style={{ justifyContent: 'space-between', gap: '.5rem', flexWrap: 'wrap' }}><h2 style={{ fontSize: '1.05rem', margin: 0 }}>{title}</h2>{chip(status)}</div>
      <dl className="health-dl">{rows.map(([k2, v]) => <div key={k2}><dt>{k2}</dt><dd>{v}</dd></div>)}</dl>
      {note && <p className="muted" style={{ margin: 0, fontSize: '.9rem' }}>{note}</p>}
    </section>
  );
  const counts = (c: Record<string, number>) => Object.keys(c ?? {}).length ? Object.entries(c).map(([s, n]) => `${s} ${n}`).join(' · ') : '0';
  const webVersion = (process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA ?? '').slice(0, 7) || 'dev';
  return (
    <State loading={loading} error={error}>
      {d && (<>
        <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: '.5rem' }}>
          <span className="muted">{t('sh.checked')}: {when(d.checkedAt)}</span>
          <button type="button" className="btn btn-sm" onClick={() => setK((x) => x + 1)}><RefreshCw size={15} aria-hidden />{t('sh.refresh')}</button>
        </div>
        <div className="health-grid">
          <Card title={t('sh.api')} status={d.api.status} rows={[[t('sh.version'), `API ${d.api.version} · Web ${webVersion}`], [t('sh.uptime'), `${Math.floor(d.api.uptimeSec / 3600)}h ${Math.floor((d.api.uptimeSec % 3600) / 60)}m`], ['Node', d.api.node]]} />
          <Card title={t('sh.database')} status={d.database.status} rows={d.database.status === 'UP' ? [[t('sh.latency'), `${d.database.latencyMs} ms`], [t('sh.migration'), d.database.latestMigration ?? '—'], [t('sh.migratedAt'), when(d.database.migratedAt)]] : []} />
          {d.worker && <Card title={t('sh.worker')} status={d.worker.status} note={d.worker.status === 'RUNNING' ? undefined : t('sh.workerNote')} rows={[[t('sh.version'), d.worker.version ?? '—'], [t('sh.heartbeat'), when(d.worker.heartbeatAt)], [t('sh.lastJob'), when(d.worker.lastJobAt)], [t('sh.lastScheduler'), when(d.worker.lastSchedulerAt)], [t('sh.processedFailed'), `${d.worker.processed} / ${d.worker.failed}`]]} />}
          {d.email && <Card title={t('sh.email')} status={d.email.status} note={d.email.status === 'NOT_LIVE' ? t('sh.emailNote') : undefined} rows={[[t('sh.provider'), d.email.provider ?? '—'], [t('sh.enabled'), `${yes(d.email.enabled)} · ${t('sh.configured')}: ${yes(d.email.configured || d.email.envConfigured)}`], [t('sh.last24h'), counts(d.email.last24h)], [t('sh.lastSuccess'), when(d.email.lastSuccessAt)], [t('sh.lastFailure'), when(d.email.lastFailureAt)]]} />}
          {d.sms && <Card title={t('sh.sms')} status={d.sms.status} note={d.sms.status === 'NOT_LIVE' ? t('sh.smsNote') : undefined} rows={[[t('sh.provider'), d.sms.provider ?? '—'], [t('sh.enabled'), `${yes(d.sms.enabled)} · ${t('sh.sandbox')}: ${yes(d.sms.sandbox)}`], [t('sh.last24h'), counts(d.sms.last24h)], [t('sh.lastSuccess'), when(d.sms.lastSuccessAt)], [t('sh.lastFailure'), when(d.sms.lastFailureAt)]]} />}
          {d.zoom && <Card title="Zoom" status={d.zoom.status} rows={[[t('sh.enabled'), `${yes(d.zoom.enabled)} · ${t('sh.configured')}: ${yes(d.zoom.configured)}`], [t('sh.lastSync'), when(d.zoom.lastSyncAt)], [t('sh.devMeetings'), String(d.zoom.devMeetings)]]} />}
          {d.queue && <Card title={t('sh.queue')} status={d.queue.status} rows={[[t('sh.pending'), String(d.queue.pending)], [t('sh.retrying'), String(d.queue.retrying)], [t('sh.dead'), String(d.queue.deadLettered)], [t('sh.oldest'), when(d.queue.oldestPendingAt)]]} />}
          {d.jobs && <Card title={t('sh.sessionGen')} status={d.jobs.sessionGeneration.status} rows={[[t('sh.generatedUntil'), when(d.jobs.sessionGeneration.generatedUntil)], [t('sh.lastRun'), when(d.jobs.sessionGeneration.lastRunAt)]]} />}
          {d.jobs && <Card title={t('sh.subExpiry')} status={d.jobs.subscriptionExpiry.status} rows={[[t('sh.overdue'), String(d.jobs.subscriptionExpiry.overdueActive)], [t('sh.lastRun'), when(d.jobs.subscriptionExpiry.lastRunAt)]]} />}
        </div>
      </>)}
    </State>
  );
}
export default function Page() { const t = useT(); return <PortalShell title={t('sh.title')} subtitle={t('sh.hint')}><Health /></PortalShell>; }
