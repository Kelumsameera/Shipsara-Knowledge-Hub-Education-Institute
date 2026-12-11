'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plus } from 'lucide-react';
import { useLocale, useT } from '@/lib/i18n';
import { api, errorMessage } from '@/lib/api';
import { PortalShell, useMe, can } from '@/components/Portal';
import { DataTable } from '@/components/DataTable';
import { Dialog, Input, Select, Textarea, useToast } from '@/components/Ui';
import { useLoad } from '@/components/Views';

function NewAssignment({ onClose }: { onClose: () => void }) {
  const t = useT(); const l = useLocale(); const toast = useToast(); const router = useRouter();
  const { data: classes } = useLoad<any[]>('/classes?pageSize=100'); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr(null); const fd = new FormData(e.currentTarget); const s = (k: string) => String(fd.get(k) ?? '').trim() || null;
    const file = fd.get('file') as File | null;
    setBusy(true);
    try {
      const r = await api('/assignments', { method: 'POST', body: { classId: s('classId'), titleEn: s('titleEn'), titleSi: s('titleSi'), instructions: s('instructions'), dueAt: fd.get('dueAt') ? new Date(String(fd.get('dueAt'))).toISOString() : null, maxMarks: Number(fd.get('maxMarks') || 100), allowResubmit: fd.get('allowResubmit') === 'on' } });
      if (file && file.size) { const f = new FormData(); f.append('file', file); await api(`/assignments/${r.data.id}/attachment`, { method: 'POST', body: f }); }
      toast(true, t('dt.created')); router.push(`/admin/assignments/${r.data.id}`);
    } catch (ex) { setErr(errorMessage(ex, t)); setBusy(false); }
  }
  return (
    <Dialog open onClose={onClose} title={t('as.new')} wide footer={<><button type="button" className="btn btn-ghost" onClick={onClose}>{t('actions.cancel')}</button><button form="as-f" className="btn btn-primary" disabled={busy}>{t('as.create')}</button></>}>
      <form id="as-f" onSubmit={submit} noValidate>
        {err && <div className="alert alert-bad" role="alert">{err}</div>}
        <div className="form-grid">
          <Select name="classId" label={t('nav.classes')} required options={[['', '—'], ...(classes ?? []).map((c) => [c.id, `${c.code} · ${l === 'si' ? c.nameSi || c.nameEn : c.nameEn}`] as [string, string])]} />
          <Input name="dueAt" type="datetime-local" label={t('as.due')} required />
          <Input name="titleEn" label={t('com.titleEn')} required /><Input name="titleSi" label={t('com.titleSi')} />
          <Input name="maxMarks" type="number" min={1} max={1000} defaultValue={100} label={t('as.maxMarks')} />
          <Input name="file" type="file" label={t('as.attachment')} hint={t('as.fileHint')} accept=".pdf,.doc,.docx,.jpg,.jpeg,.png" />
        </div>
        <Textarea name="instructions" label={t('as.instructions')} />
        <label className="opt-row" style={{ gap: '.5rem', justifyContent: 'flex-start' }}><input type="checkbox" name="allowResubmit" style={{ width: 'auto', minHeight: 0 }} />{t('as.allowResubmit')}</label>
      </form>
    </Dialog>
  );
}

function Assignments() {
  const t = useT(); const l = useLocale(); const me = useMe(); const router = useRouter(); const [open, setOpen] = useState(false);
  const when = (d: string) => new Date(d).toLocaleString(l === 'si' ? 'si-LK' : 'en-LK', { timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short' });
  return (<>
    <DataTable id="assignments" title={t('nav.assignments')} path="/assignments" client onRow={(r) => router.push(`/admin/assignments/${r.id}`)}
      toolbar={can(me, 'assignments.manage') && <button className="btn btn-primary btn-sm" onClick={() => setOpen(true)}><Plus size={15} aria-hidden />{t('as.new')}</button>}
      columns={[
        { key: 'title', header: t('com.title'), cell: (r) => l === 'si' ? r.titleSi || r.titleEn : r.titleEn, csv: (r) => r.titleEn, sortable: true },
        { key: 'class', header: t('nav.classes'), cell: (r) => l === 'si' ? r.class?.nameSi || r.class?.nameEn : r.class?.nameEn },
        { key: 'due', header: t('as.due'), cell: (r) => <>{when(r.dueAt)}{new Date(r.dueAt) < new Date() && <span className="chip" style={{ marginInlineStart: 6 }}>{t('as.closed')}</span>}</>, csv: (r) => r.dueAt, sortable: true },
        { key: 'subs', header: t('as.submissions'), cell: (r) => r._count?.submissions ?? 0, align: 'end' },
        { key: 'pub', header: t('as.results'), cell: (r) => r.resultsPublished ? <span className="chip chip-ok">{t('ex.st.PUBLISHED')}</span> : '—', csv: (r) => r.resultsPublished ? 'published' : '' },
      ]} />
    {open && <NewAssignment onClose={() => setOpen(false)} />}
  </>);
}
export default function Page() { const t = useT(); return <PortalShell title={t('nav.assignments')} help="assignments.manage"><Assignments /></PortalShell>; }
