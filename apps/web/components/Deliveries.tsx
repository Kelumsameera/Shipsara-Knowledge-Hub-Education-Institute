'use client';
import { useLocale, useT } from '@/lib/i18n';
import { api, errorMessage } from '@/lib/api';
import { useToast } from './Ui';
import { DataTable } from './DataTable';

const ST = ['QUEUED', 'SENT', 'DELIVERED', 'DEV_LOGGED', 'FAILED', 'SKIPPED'];
const TONE: Record<string, string> = { DELIVERED: 'chip-ok', SENT: 'chip-ok', FAILED: 'chip-bad', QUEUED: 'chip-warn', DEV_LOGGED: 'chip-warn' };
/** Delivery log for one channel. DEV_LOGGED means a development adapter printed it; nothing was sent. */
export function Deliveries({ channel, retry, reloadKey, onRetried }: { channel: 'SMS' | 'EMAIL'; retry?: boolean; reloadKey?: unknown; onRetried?: () => void }) {
  const t = useT(); const l = useLocale(); const toast = useToast();
  const again = async (id: string) => { try { await api(`/notifications/deliveries/${id}/retry`, { method: 'POST' }); toast(true, t('com.emRetried')); onRetried?.(); } catch (ex) { toast(false, errorMessage(ex, t)); } };
  const when = (d?: string) => d ? new Date(d).toLocaleString(l === 'si' ? 'si-LK' : 'en-LK', { timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short' }) : '—';
  return <DataTable id={`deliv-${channel}`} title={channel} path={`/notifications/deliveries?channel=${channel}`} pageSize={50} searchable={false} reloadKey={reloadKey}
    filters={[{ key: 'status', label: t('dt.status'), options: ST.map((s) => [s, t(`com.ds.${s}`)]) }]}
    columns={[
      { key: 'created', header: t('adm.when'), cell: (r) => when(r.createdAt), csv: (r) => r.createdAt },
      { key: 'event', header: t('com.event'), cell: (r) => t(`notificationTitles.${r.notification?.event}`), csv: (r) => r.notification?.event },
      { key: 'category', header: t('com.emCategory'), cell: (r) => r.notification?.category ?? '—', csv: (r) => r.notification?.category },
      { key: 'target', header: t('com.to'), cell: (r) => r.target },
      { key: 'status', header: t('dt.status'), cell: (r) => <span className={`chip ${TONE[r.status] ?? ''}`} title={r.lastError ?? undefined}>{t(`com.ds.${r.status}`)}</span>, csv: (r) => r.status },
      { key: 'provider', header: t('com.provider'), cell: (r) => r.provider ?? '—' },
      { key: 'attempts', header: t('com.attempts'), cell: (r) => r.attempts ?? 0, hidden: true },
      ...(channel === 'SMS' ? [{ key: 'segments', header: t('com.segments'), cell: (r: any) => r.segments ?? '—', hidden: true }] : []),
      { key: 'error', header: t('com.error'), cell: (r) => r.lastError ?? '—' },
      ...(retry ? [{ key: 'retry', header: '', cell: (r: any) => ['FAILED', 'DEV_LOGGED'].includes(r.status) ? <button type="button" className="btn btn-sm" onClick={() => again(r.id)}>{t('com.emRetry')}</button> : null }] : []),
    ]} />;
}
