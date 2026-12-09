'use client';
import { useState } from 'react';
import { Mail } from 'lucide-react';
import { useLocale, useT } from '@/lib/i18n';
import { api, errorMessage } from '@/lib/api';
import { PortalShell } from '@/components/Portal';
import { DataTable } from '@/components/DataTable';
import { useToast } from '@/components/Ui';

type Msg = { id: string; name: string; email: string; phone: string | null; message: string; createdAt: string; handledAt: string | null };

export default function Page() {
  const t = useT();
  return <PortalShell title={t('adm.msgs')}><Messages /></PortalShell>;
}

/** Website contact-form inbox. Replies go from the staff member's own mail client. */
function Messages() {
  const t = useT(); const l = useLocale(); const toast = useToast(); const [k, setK] = useState(0);
  const when = (s: string) => new Date(s).toLocaleString(l === 'si' ? 'si-LK' : 'en-LK', { timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short' });
  async function mark(m: Msg, handled: boolean) {
    try { await api(`/admin/contact-messages/${m.id}/handled`, { method: 'POST', body: { handled } }); setK((x) => x + 1); toast(true, t('dt.saved')); }
    catch (ex) { toast(false, errorMessage(ex, t)); }
  }
  return <DataTable<Msg> id="contact-messages" title={t('adm.msgs')} path="/admin/contact-messages" client reloadKey={k}
    columns={[
      { key: 'createdAt', header: t('dt.date'), cell: (r) => when(r.createdAt), sortable: true },
      { key: 'name', header: t('adm.msgFrom'), cell: (r) => <span><b>{r.name}</b><br /><a href={`mailto:${r.email}`}>{r.email}</a>{r.phone && <><br /><a href={`tel:${r.phone}`}>{r.phone}</a></>}</span>, csv: (r) => `${r.name} <${r.email}> ${r.phone ?? ''}` },
      { key: 'message', header: t('adm.msgBody'), cell: (r) => <span style={{ whiteSpace: 'pre-line', display: 'block', maxWidth: 520 }}>{r.message}</span> },
      { key: 'state', header: t('dt.status'), cell: (r) => r.handledAt ? <span className="chip chip-ok">{t('adm.msgHandled')}</span> : <span className="chip chip-warn">{t('adm.msgOpen')}</span>, csv: (r) => r.handledAt ? 'handled' : 'new' },
      { key: '_a', header: t('dt.actions'), align: 'end', csv: () => '', cell: (r) => <span className="row" style={{ gap: '.35rem', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
        <a className="btn btn-ghost btn-sm" href={`mailto:${r.email}?subject=${encodeURIComponent('Sipsara Knowledge Hub')}`}><Mail size={14} aria-hidden />{t('adm.reply')}</a>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => mark(r, !r.handledAt)}>{r.handledAt ? t('adm.markOpen') : t('adm.markHandled')}</button>
      </span> },
    ]} />;
}
