'use client';
import { useLocale, useT } from '@/lib/i18n';
import { api } from '@/lib/api';
import { PortalShell } from '@/components/Portal';
import { useLoad, State } from '@/components/Views';
import { fmtDate, fmtTime } from '@/lib/format';

function Inbox() {
  const t = useT(); const l = useLocale();
  const { data, loading, error, reload } = useLoad<any[]>('/notifications?pageSize=50');
  return (
    <div className="panel">
      <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn btn-ghost btn-sm" onClick={async () => { await api('/notifications/read-all', { method: 'POST' }); reload(); }}>{t('web.markAllRead')}</button></div>
      <State loading={loading} error={error} empty={!data?.length} emptyText={t('web.noNotifications')}>
        <ul className="list">{data?.map((n) => (
          <li key={n.id} style={{ fontWeight: n.readAt ? 400 : 600 }}>
            <div className="row" style={{ justifyContent: 'space-between' }}><strong>{!n.readAt && <span className="chip" style={{ marginRight: '.5rem' }}>●</span>}{n.title}</strong><span className="muted">{fmtDate(n.createdAt, l)} {fmtTime(n.createdAt, l)}</span></div>
            <p style={{ margin: '.25rem 0 0' }}>{n.body}</p>
          </li>))}</ul>
      </State>
    </div>
  );
}
export default function Page() { const t = useT(); return <PortalShell title={t('nav.notifications')}><Inbox /></PortalShell>; }
