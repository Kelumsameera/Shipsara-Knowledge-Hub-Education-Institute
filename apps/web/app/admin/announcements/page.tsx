'use client';
import { useState } from 'react';
import { Megaphone, Trash2 } from 'lucide-react';
import { useLocale, useT } from '@/lib/i18n';
import { api, errorMessage } from '@/lib/api';
import { PortalShell, useMe, can } from '@/components/Portal';
import { DataTable } from '@/components/DataTable';
import { Dialog, Input, Select, Textarea, useConfirm, useToast, formData } from '@/components/Ui';
import { useLoad } from '@/components/Views';

const AUD = ['STUDENTS', 'PARENTS', 'TEACHERS', 'STAFF', 'CLASS', 'PUBLIC'];
function Announcements() {
  const t = useT(); const l = useLocale(); const me = useMe(); const toast = useToast(); const { ask, node } = useConfirm();
  const [open, setOpen] = useState(false); const [aud, setAud] = useState('STUDENTS'); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false); const [k, setK] = useState(0);
  const { data: classes } = useLoad<any[]>(open ? '/classes?pageSize=100' : null, [open]);
  const { data: branches } = useLoad<any[]>('/academics/branches');
  const when = (d: string) => new Date(d).toLocaleString(l === 'si' ? 'si-LK' : 'en-LK', { timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short' });
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr(null); const b = formData(e);
    const emergency = (e.currentTarget.elements.namedItem('isEmergency') as HTMLInputElement | null)?.checked ?? false;
    if (emergency && !(await ask(t('com.confirmEmergency'), false))) return;
    setBusy(true);
    try {
      await api('/announcements', { method: 'POST', body: { ...b, isEmergency: emergency, publishAt: b.publishAt ? new Date(b.publishAt).toISOString() : undefined } });
      toast(true, t('com.published')); setOpen(false); setK(k + 1);
    } catch (ex) { setErr(errorMessage(ex, t)); }
    setBusy(false);
  }
  async function del(r: any) { if (!(await ask(t('dt.confirmDelete')))) return; try { await api(`/announcements/${r.id}`, { method: 'DELETE' }); toast(true, t('dt.deleted')); setK(k + 1); } catch (ex) { toast(false, errorMessage(ex, t)); } }
  return (<>
    <DataTable id="announcements" title={t('ui.n.announcements')} path="/announcements/manage" reloadKey={k}
      toolbar={<button className="btn btn-primary btn-sm" onClick={() => { setErr(null); setOpen(true); }}><Megaphone size={15} aria-hidden />{t('com.new')}</button>}
      columns={[
        { key: 'when', header: t('com.publishAt'), cell: (r) => <>{when(r.publishAt)}{new Date(r.publishAt) > new Date() && <span className="chip chip-warn" style={{ marginInlineStart: 6 }}>{t('com.scheduled')}</span>}</>, csv: (r) => r.publishAt },
        { key: 'title', header: t('com.title'), cell: (r) => <>{r.isEmergency && <span className="chip chip-bad" style={{ marginInlineEnd: 6 }}>{t('com.emergency')}</span>}{l === 'si' ? r.titleSi || r.titleEn : r.titleEn}</>, csv: (r) => r.titleEn },
        { key: 'audience', header: t('com.audience'), cell: (r) => t(`com.aud.${r.audience}`), csv: (r) => r.audience },
        { key: '_a', header: t('dt.actions'), align: 'end', csv: () => '', cell: (r) => <button className="icon-btn" aria-label={t('dt.delete')} onClick={() => del(r)}><Trash2 size={15} /></button> },
      ]} />
    <Dialog open={open} onClose={() => setOpen(false)} title={t('com.new')} wide
      footer={<><button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>{t('actions.cancel')}</button><button form="ann-f" className="btn btn-primary" disabled={busy}>{t('com.publish')}</button></>}>
      <form id="ann-f" onSubmit={submit} noValidate>
        {err && <div className="alert alert-bad" role="alert">{err}</div>}
        <div className="form-grid">
          <Select name="audience" label={t('com.audience')} required value={aud} onChange={(e) => setAud(e.target.value)} options={AUD.map((a) => [a, t(`com.aud.${a}`)])} />
          {aud === 'CLASS' ? <Select name="classId" label={t('nav.classes')} required options={[['', '—'], ...(classes ?? []).map((c) => [c.id, `${c.code} · ${l === 'si' ? c.nameSi || c.nameEn : c.nameEn}`] as [string, string])]} />
            : <Select name="branchId" label={t('ref.branch')} options={[['', t('ui.d.allBranches')], ...(branches ?? []).map((b) => [b.id, b.name] as [string, string])]} />}
          <Input name="titleEn" label={t('com.titleEn')} required /><Input name="titleSi" label={t('com.titleSi')} />
        </div>
        <Textarea name="bodyEn" label={t('com.bodyEn')} required /><Textarea name="bodySi" label={t('com.bodySi')} />
        <div className="form-grid">
          <Input name="publishAt" type="datetime-local" label={t('com.publishAt')} hint={t('com.publishHint')} />
          {can(me, 'notifications.send') && <label className="opt-row" style={{ gap: '.5rem', justifyContent: 'flex-start', alignSelf: 'center' }}><input type="checkbox" name="isEmergency" style={{ width: 'auto', minHeight: 0 }} />{t('com.emergencyHint')}</label>}
        </div>
      </form>
    </Dialog>
    {node}
  </>);
}
export default function Page() { const t = useT(); return <PortalShell title={t('ui.n.announcements')}><Announcements /></PortalShell>; }
