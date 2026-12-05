'use client';
import { useState } from 'react';
import { useLocale, useT } from '@/lib/i18n';
import { PortalShell } from '@/components/Portal';
import { DataTable } from '@/components/DataTable';
import { Dialog } from '@/components/Ui';

function Audit() {
  const t = useT(); const l = useLocale(); const [open, setOpen] = useState<any>(null);
  const when = (d: string) => new Date(d).toLocaleString(l === 'si' ? 'si-LK' : 'en-LK', { timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'medium' });
  return (<>
    <DataTable id="audit" title={t('ui.n.audit')} path="/admin/audit" pageSize={50} onRow={setOpen}
      columns={[
        { key: 'created', header: t('adm.when'), cell: (r) => when(r.createdAt), csv: (r) => r.createdAt, sortable: true },
        { key: 'actor', header: t('adm.actor'), cell: (r) => r.actor?.displayName ?? t('adm.system') },
        { key: 'action', header: t('adm.action'), cell: (r) => <code>{r.action}</code>, csv: (r) => r.action },
        { key: 'resource', header: t('adm.resource'), cell: (r) => r.resource },
        { key: 'resourceId', header: 'ID', cell: (r) => r.resourceId ? <code title={r.resourceId}>{r.resourceId.slice(0, 8)}</code> : '—', csv: (r) => r.resourceId, hidden: true },
        { key: 'ip', header: 'IP', cell: (r) => r.ip ?? '—', hidden: true },
      ]} />
    <Dialog open={!!open} onClose={() => setOpen(null)} title={open?.action ?? ''} wide>
      {open && <><dl className="kv"><dt>{t('adm.when')}</dt><dd>{when(open.createdAt)}</dd><dt>{t('adm.actor')}</dt><dd>{open.actor?.displayName ?? t('adm.system')}</dd>
        <dt>{t('adm.resource')}</dt><dd>{open.resource} {open.resourceId}</dd><dt>IP</dt><dd>{open.ip ?? '—'}</dd><dt>Request</dt><dd>{open.requestId ?? '—'}</dd></dl>
        <h3 style={{ fontSize: '1rem' }}>{t('adm.changes')}</h3>
        <pre style={{ whiteSpace: 'pre-wrap', fontSize: '.8rem', background: 'var(--secondary)', padding: '.75rem', borderRadius: 8, maxHeight: 360, overflow: 'auto' }}>{JSON.stringify(open.changes, null, 2) ?? '—'}</pre></>}
    </Dialog>
  </>);
}
export default function Page() { const t = useT(); return <PortalShell title={t('ui.n.audit')} subtitle={t('adm.auditHint')}><Audit /></PortalShell>; }
