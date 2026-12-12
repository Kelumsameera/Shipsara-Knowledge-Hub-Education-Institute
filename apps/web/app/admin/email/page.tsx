'use client';
import { useState } from 'react';
import { RefreshCw, Send } from 'lucide-react';
import { useLocale, useT } from '@/lib/i18n';
import { api, errorMessage } from '@/lib/api';
import { PortalShell, useMe, can } from '@/components/Portal';
import { Deliveries } from '@/components/Deliveries';
import { useLoad, State } from '@/components/Views';
import { useToast } from '@/components/Ui';

/** The signed-in user is only available inside PortalShell, so permission checks must live in a child component. */
function IfCan({ permission, children }: { permission: string; children: React.ReactNode }) {
  return can(useMe(), permission) ? <>{children}</> : null;
}

/** Email dashboard: service status, counts, test email, and the delivery log with retry. */
export default function Page() {
  const t = useT(); const l = useLocale(); const toast = useToast();
  const [k, setK] = useState(0);
  const { data: d, loading, error } = useLoad<any>(`/notifications/deliveries/summary?channel=EMAIL&k=${k}`, [k]);
  const [to, setTo] = useState('');
  const [busy, setBusy] = useState(false);
  const when = (v?: string | null) => (v ? new Date(v).toLocaleString(l === 'si' ? 'si-LK' : 'en-LK', { timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short' }) : t('com.emNever'));
  const c = d?.counts ?? {};
  const smtp = d?.smtp;
  const status = !smtp?.configured ? t('com.emSmtpOff') : smtp.sandbox ? t('com.emSandbox') : !smtp.relay ? t('com.emNoRelay') : t('com.emLive');
  async function sendTest(e: React.FormEvent) {
    e.preventDefault(); setBusy(true);
    try {
      const r = await api<any>('/admin/integrations/SMTP/test-email', { method: 'POST', body: { to: to || smtp?.from } });
      toast(r.data.ok, r.data.ok ? t('com.emTestOk') : `${t('com.emTestFail')}: ${r.data.code}`);
      setK((x) => x + 1);
    } catch (ex) { toast(false, errorMessage(ex, t)); } finally { setBusy(false); }
  }
  const Stat = ({ label, value }: { label: string; value: React.ReactNode }) => <div className="card stack" style={{ gap: '.25rem', minWidth: 0 }}><span className="muted" style={{ fontSize: '.85rem' }}>{label}</span><b style={{ fontSize: '1.35rem' }}>{value}</b></div>;
  return (
    <PortalShell title={t('com.emDashboard')} subtitle={t('com.emLead')}>
      <State loading={loading && !d} error={error}>
        {d && (<div className="stack" style={{ gap: '1rem' }}>
          <section className="card stack" style={{ gap: '.5rem' }}>
            <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: '.5rem' }}>
              <h2 style={{ margin: 0, fontSize: '1.05rem' }}>{t('com.emSmtp')}</h2>
              <button type="button" className="btn btn-sm" onClick={() => setK((x) => x + 1)}><RefreshCw size={15} aria-hidden />{t('dt.refresh')}</button>
            </div>
            <p style={{ margin: 0 }}><span className={`chip ${smtp?.configured && !smtp.sandbox && smtp.relay ? 'chip-ok' : 'chip-warn'}`}>{status}</span>{smtp?.host ? <span className="muted"> · {smtp.host} · {smtp.from}</span> : null}</p>
            {smtp?.lastTest && <p className="muted" style={{ margin: 0 }}>{t('com.emLastTest')}: {smtp.lastTest.ok ? '✓' : '✗'} {smtp.lastTest.code} · {when(smtp.lastTest.at)}</p>}
            {smtp?.configured && <IfCan permission="integrations.manage"><form className="row" onSubmit={sendTest} style={{ gap: '.5rem', flexWrap: 'wrap', alignItems: 'flex-end' }}>
              <div className="field" style={{ flex: '1 1 240px', margin: 0 }}><label htmlFor="em-to">{t('com.emTestTo')}</label><input id="em-to" type="email" placeholder={smtp.from ?? ''} value={to} onChange={(e) => setTo(e.target.value)} /></div>
              <button type="submit" className="btn btn-primary" disabled={busy}><Send size={15} aria-hidden />{t('com.emTestSend')}</button>
            </form></IfCan>}
          </section>
          <div className="health-grid">
            <Stat label={t('com.emTotal')} value={d.total} />
            <Stat label={t('com.emPending')} value={(c.QUEUED ?? 0) + (c.PROCESSING ?? 0)} />
            <Stat label={t('com.emSent')} value={(c.SENT ?? 0) + (c.DELIVERED ?? 0)} />
            <Stat label={t('com.emFailed')} value={c.FAILED ?? 0} />
            <Stat label={t('com.emRetrying')} value={d.retrying} />
            <Stat label={t('com.emLastOk')} value={<span style={{ fontSize: '1rem' }}>{when(d.lastSuccessAt)}</span>} />
          </div>
        </div>)}
      </State>
      <Deliveries channel="EMAIL" retry reloadKey={k} onRetried={() => setK((x) => x + 1)} />
    </PortalShell>
  );
}
