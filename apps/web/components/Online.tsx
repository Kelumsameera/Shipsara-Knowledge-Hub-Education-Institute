'use client';
import { useState } from 'react';
import { useLocale, useT, pick } from '@/lib/i18n';
import { api, errorMessage } from '@/lib/api';
import { fmtDate, fmtTime } from '@/lib/format';
import { useLoad, State } from './Views';

function Row({ s, canJoin }: { s: any; canJoin: boolean }) {
  const t = useT(); const l = useLocale(); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  const join = async () => {
    setBusy(true); setErr(null);
    try {
      const r = await api<any>(`/sessions/${s.id}/join`);
      if (r.data.isDev) { setErr(t('online.devNotice')); return; } // never pretend a placeholder link is a real meeting
      window.open(r.data.joinUrl, '_blank', 'noopener');
    } catch (e) { setErr(errorMessage(e, t)); } finally { setBusy(false); }
  };
  const live = s.status === 'LIVE' || s.meetingStatus === 'LIVE';
  return (
    <li className="panel row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
      <div>
        <strong>{pick(s.class, 'name', l)}</strong> {live && <span className="chip chip-ok">● {t('online.live')}</span>}{s.status === 'CANCELLED' && <span className="chip chip-bad">{t('online.blocked.CANCELLED')}</span>}
        <div className="muted">{fmtDate(s.startsAt, l)} · {fmtTime(s.startsAt, l)}–{fmtTime(s.endsAt, l)}</div>
        <div className="muted" style={{ fontSize: '.9rem' }}>{s.subject && pick(s.subject, 'name', l)}{s.teacher && ` · ${l === 'si' ? s.teacher.fullNameSi || s.teacher.fullName : s.teacher.fullName}`}</div>
        {err && <div className="alert alert-bad" role="alert" style={{ marginTop: '.5rem' }}>{err}</div>}
      </div>
      {canJoin && (s.canJoin
        ? <button className="btn btn-primary" onClick={join} disabled={busy}>🎥 {busy ? t('online.joining') : t('online.join')}</button>
        : s.blockedReason && s.status !== 'CANCELLED' && <span className="muted" style={{ fontSize: '.9rem' }}>{t(`online.blocked.${s.blockedReason}`)}</span>)}
    </li>
  );
}

/** Student (can join) and parent (view only) list of online classes. */
export function OnlineClasses({ studentId, canJoin }: { studentId?: string; canJoin: boolean }) {
  const t = useT();
  const { data, loading, error } = useLoad<any>(`/me/online-classes${studentId ? `?studentId=${studentId}` : ''}`, [studentId]);
  const section = (key: string, rows: any[]) => (
    <section aria-labelledby={`oc-${key}`} className="stack">
      <h2 id={`oc-${key}`}>{t(`online.${key}`)}</h2>
      {rows.length === 0 ? <p className="muted">{t('online.none')}</p> : <ul className="stack" style={{ listStyle: 'none', padding: 0 }}>{rows.map((s) => <Row key={s.id} s={s} canJoin={canJoin && key !== 'missed'} />)}</ul>}
    </section>
  );
  return <State loading={loading} error={error}>{data && <div className="stack">{section('today', data.today)}{section('upcoming', data.upcoming)}{data.missed.length > 0 && section('missed', data.missed)}</div>}</State>;
}

/** Teacher/admin board: meetings for the next two weeks, host start, manual fallback link. */
export function MeetingsBoard({ canSync }: { canSync: boolean }) {
  const t = useT(); const l = useLocale();
  const { data, loading, error, reload } = useLoad<any[]>('/zoom/meetings');
  const health = useLoad<any>('/zoom/health');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const act = async (fn: () => Promise<string | void>) => { setMsg(null); try { const m = await fn(); if (m) setMsg({ ok: true, text: m }); reload(); } catch (e) { setMsg({ ok: false, text: errorMessage(e, t) }); } };
  const start = (id: string) => act(async () => { const r = await api<any>(`/sessions/${id}/host`); if (r.data.isDev) return t('online.devNotice'); window.open(r.data.startUrl, '_blank', 'noopener'); });
  const manual = (id: string) => { const u = prompt(t('online.manualPrompt')); if (u) act(async () => { await api(`/sessions/${id}/meeting`, { method: 'PUT', body: { joinUrl: u.trim() } }); }); };
  return (
    <div className="stack">
      <section className="panel stack" aria-labelledby="zh">
        <h2 id="zh" style={{ margin: 0 }}>{t('online.health')}</h2>
        <State loading={health.loading} error={health.error}>{health.data && <p className={`chip ${health.data.ok ? (health.data.mode === 'LIVE' ? 'chip-ok' : 'chip-warn') : 'chip-bad'}`}>{health.data.mode === 'LIVE' ? t('online.modeLive') : t('online.modeDev')}{health.data.message ? ` — ${health.data.message}` : ''}</p>}</State>
        {canSync && <button className="btn btn-ghost btn-sm" onClick={() => act(async () => { const r = await api<any>('/zoom/reconcile', { method: 'POST' }); return t('online.synced', r.data); })}>{t('online.syncNow')}</button>}
        {msg && <div className={`alert ${msg.ok ? 'alert-ok' : 'alert-bad'}`} role="status">{msg.text}</div>}
      </section>
      <State loading={loading} error={error} empty={!data?.length} emptyText={t('online.none')}>
        <table className="cards"><thead><tr><th>{t('fin.date')}</th><th>{t('online.title')}</th><th>{t('online.status')}</th><th>{t('online.participants')}</th><th><span className="sr-only">actions</span></th></tr></thead>
          <tbody>{data?.map((s) => (
            <tr key={s.id}>
              <td data-label={t('fin.date')}>{fmtDate(s.startsAt, l)} {fmtTime(s.startsAt, l)}</td>
              <td data-label={t('online.title')}>{pick(s.class, 'name', l)}</td>
              <td data-label={t('online.status')}>{s.status === 'CANCELLED' ? <span className="chip chip-bad">{t('online.blocked.CANCELLED')}</span> : s.zoomMeeting ? <span className="chip">{s.zoomMeeting.status}{s.zoomMeeting.isDev ? ' · DEV' : ''}{s.zoomMeeting.isManualLink ? ` · ${t('online.manual')}` : ''}</span> : <span className="muted">{t('online.noMeeting')}</span>}</td>
              <td data-label={t('online.participants')}>{s.zoomMeeting?._count.attendance ?? 0}</td>
              <td className="row">{s.zoomMeeting && s.status !== 'CANCELLED' && <button className="btn btn-primary btn-sm" onClick={() => start(s.id)}>{t('online.startClass')}</button>}{s.status !== 'CANCELLED' && <button className="btn btn-ghost btn-sm" onClick={() => manual(s.id)}>{t('online.manualLink')}</button>}</td>
            </tr>))}</tbody></table>
      </State>
    </div>
  );
}
