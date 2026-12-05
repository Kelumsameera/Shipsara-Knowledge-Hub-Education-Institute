'use client';
import { useLocale, useT } from '@/lib/i18n';
import { PortalShell } from '@/components/Portal';
import { useLoad, State } from '@/components/Views';
import { fmtDate, fmtTime } from '@/lib/format';

const CHIP: Record<string, string> = { DELIVERED: 'chip-ok', SENT: 'chip-ok', FAILED: 'chip-bad', DEV_LOGGED: 'chip-warn', SKIPPED: '', QUEUED: '', PROCESSING: '' };
function Log() {
  const t = useT(); const l = useLocale();
  const { data, loading, error } = useLoad<any[]>('/notifications/deliveries?pageSize=100');
  return (
    <div className="panel"><State loading={loading} error={error} empty={!data?.length} emptyText="—">
      <table className="cards"><thead><tr><th>⏱</th><th>Event</th><th>Channel</th><th>To</th><th>Status</th></tr></thead>
        <tbody>{data?.map((d) => <tr key={d.id}>
          <td data-label="⏱">{fmtDate(d.createdAt, l)} {fmtTime(d.createdAt, l)}</td><td data-label="Event">{d.notification.event}</td><td data-label="Channel">{d.channel}</td>
          <td data-label="To">{d.channel === 'SMS' ? d.target.replace(/(\+94\d{2})\d{4}/, '$1****') : d.target}</td>
          <td data-label="Status"><span className={`chip ${CHIP[d.status] ?? ''}`}>{d.status === 'DEV_LOGGED' ? t('web.devLogged') : d.status}</span>{d.lastError && d.status !== 'DEV_LOGGED' && <div className="hint">{d.lastError}</div>}</td></tr>)}</tbody></table>
    </State></div>
  );
}
export default function Page() { const t = useT(); return <PortalShell title={t('web.deliveryLog')}><Log /></PortalShell>; }
