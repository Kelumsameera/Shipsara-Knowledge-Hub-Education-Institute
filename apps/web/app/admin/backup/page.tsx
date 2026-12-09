'use client';
import { useEffect, useState } from 'react';
import { DatabaseBackup, Download, Trash2, ShieldCheck, AlertTriangle } from 'lucide-react';
import { useLocale, useT } from '@/lib/i18n';
import { api, ApiError, errorMessage } from '@/lib/api';
import { PortalShell } from '@/components/Portal';
import { useConfirm, useToast } from '@/components/Ui';
import { useLoad, State } from '@/components/Views';

const TONE: Record<string, string> = { DONE: 'chip-ok', RUNNING: 'chip-warn', FAILED: 'chip-bad' };
const size = (n?: number) => n == null ? '—' : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`;

function Backups() {
  const t = useT(); const l = useLocale(); const toast = useToast(); const { ask, node } = useConfirm();
  const [k, setK] = useState(0); const [busy, setBusy] = useState(false);
  const { data, loading, error } = useLoad<any>(`/admin/backups?k=${k}`, [k]);
  const running = data?.items?.some((x: any) => x.status === 'RUNNING');
  useEffect(() => { if (!running) return; const id = setTimeout(() => setK((x) => x + 1), 4000); return () => clearTimeout(id); }, [running, data]);
  const when = (d?: string) => d ? new Date(d).toLocaleString(l === 'si' ? 'si-LK' : 'en-LK', { timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short' }) : '—';
  async function create() {
    setBusy(true);
    try { await api('/admin/backups', { method: 'POST' }); toast(true, t('bk.created')); setK(k + 1); }
    catch (e) { toast(false, e instanceof ApiError && e.code === 'BACKUP_RUNNING' ? t('bk.running') : e instanceof ApiError && e.code === 'BACKUP_TOOL_MISSING' ? t('bk.toolMissing') : errorMessage(e, t)); }
    setBusy(false);
  }
  async function verify(id: string) {
    try { const r = await api<{ ok: boolean; error: string | null }>(`/admin/backups/${id}/verify`, { method: 'POST' }); toast(r.data.ok, r.data.ok ? t('bk.verifyOk') : t('bk.verifyBad', { e: r.data.error ?? '' })); setK(k + 1); }
    catch (e) { toast(false, errorMessage(e, t)); }
  }
  async function remove(id: string) {
    if (!(await ask(t('bk.confirmDelete')))) return;
    try { await api(`/admin/backups/${id}`, { method: 'DELETE' }); toast(true, t('dt.deleted')); setK(k + 1); } catch (e) { toast(false, errorMessage(e, t)); }
  }
  return (
    <State loading={loading && !data} error={error}>
      {data && (<>
        <section className="card">
          {data.tool.available
            ? <p className="alert alert-ok" style={{ display: 'flex', gap: '.5rem', alignItems: 'center' }}><ShieldCheck size={16} aria-hidden />{t('bk.toolOk', { v: data.tool.version })}</p>
            : <p className="alert alert-warn" role="status" style={{ display: 'flex', gap: '.5rem', alignItems: 'flex-start' }}><AlertTriangle size={16} aria-hidden style={{ flex: 'none', marginTop: 3 }} />{t('bk.toolMissing')}</p>}
          <p className="muted" style={{ fontSize: '.9rem' }}>{t('bk.encrypted')}</p>
          {data.storage?.configured
            ? <p className="alert alert-ok" style={{ fontSize: '.9rem' }}>{t('bk.remoteOn', { n: data.retention })}</p>
            : <p className="alert alert-warn" role="status" style={{ fontSize: '.9rem' }}>{t('bk.remoteOff')}</p>}
          {data.storageError && <p className="alert alert-bad" role="alert">{t('bk.remoteErr')}</p>}
          <button type="button" className="btn btn-primary" onClick={create} disabled={busy || running || !data.tool.available}><DatabaseBackup size={16} aria-hidden />{t('bk.create')}</button>
        </section>
        <section className="card">
          {data.items.length === 0 ? <p className="muted" style={{ margin: 0 }}>{t('dt.empty')}</p> : (
            <div className="dt-wrap"><table className="dt-table">
              <thead><tr><th>{t('ath.when')}</th><th>{t('dt.status')}</th><th>{t('bk.size')}</th><th>{t('bk.by')}</th><th style={{ textAlign: 'end' }}>{t('dt.actions')}</th></tr></thead>
              <tbody>{data.items.map((b: any) => (
                <tr key={b.id}>
                  <td>{when(b.createdAt)}</td>
                  <td><span className={`chip ${TONE[b.status] ?? ''}`}>{t(`bk.st.${b.status}`)}</span>{b.error && <small className="muted" style={{ display: 'block' }}>{b.error}</small>}
                    {b.status === 'DONE' && <small className="muted" style={{ display: 'block' }}>{b.remote ? t('bk.storedRemote') : b.remoteError ? t('bk.remoteFailed') : t('bk.serverOnly')}{b.verify && ` · ${b.verify.ok ? t('bk.verified') : t('bk.verifyFailed')}`}</small>}</td>
                  <td>{size(b.size)}</td><td>{b.by}</td>
                  <td style={{ textAlign: 'end', whiteSpace: 'nowrap' }}>
                    {b.status === 'DONE' && <a className="icon-btn" href={`/api/v1/admin/backups/${b.id}/download`} aria-label={`${t('bk.download')} ${when(b.createdAt)}`}><Download size={15} /></a>}
                    {b.status === 'DONE' && <button type="button" className="icon-btn" onClick={() => verify(b.id)} aria-label={`${t('bk.verify')} ${when(b.createdAt)}`}><ShieldCheck size={15} /></button>}
                    {b.status !== 'RUNNING' && <button type="button" className="icon-btn" onClick={() => remove(b.id)} aria-label={`${t('dt.delete')} ${when(b.createdAt)}`}><Trash2 size={15} /></button>}
                  </td>
                </tr>))}</tbody>
            </table></div>)}
        </section>
        <section className="card"><h2 style={{ fontSize: '1.05rem', marginTop: 0 }}>{t('bk.restoreTitle')}</h2><p className="muted" style={{ margin: 0 }}>{t('bk.restore')}</p></section>
        {node}
      </>)}
    </State>
  );
}
export default function Page() { const t = useT(); return <PortalShell title={t('ui.n.backup')} subtitle={t('bk.hint')}><Backups /></PortalShell>; }
