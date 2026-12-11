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

const TYPES = ['QUIZ', 'TERM_TEST', 'MOCK', 'ONLINE', 'PHYSICAL', 'PRACTICAL', 'COURSE_ASSESSMENT'];
const ST = ['DRAFT', 'SCHEDULED', 'OPEN', 'CLOSED', 'MARKING', 'REVIEW', 'PUBLISHED'];
const EX_TONE: Record<string, string> = { PUBLISHED: 'chip-ok', DRAFT: '', REVIEW: 'chip-warn', MARKING: 'chip-warn', SCHEDULED: 'chip-ok' };
const local = (d: FormDataEntryValue | null) => d ? new Date(String(d)).toISOString() : null;

function NewExam({ onClose }: { onClose: () => void }) {
  const t = useT(); const l = useLocale(); const toast = useToast(); const router = useRouter();
  const { data: classes } = useLoad<any[]>('/classes?pageSize=100');
  const [online, setOnline] = useState(true); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr(null); const fd = new FormData(e.currentTarget); const s = (k: string) => String(fd.get(k) ?? '').trim() || null;
    const body = { titleEn: s('titleEn'), titleSi: s('titleSi'), type: s('type') ?? 'QUIZ', isOnline: online, classId: s('classId'), startsAt: local(fd.get('startsAt')), endsAt: local(fd.get('endsAt')),
      durationMin: fd.get('durationMin') ? Number(fd.get('durationMin')) : null, maxAttempts: Number(fd.get('maxAttempts') || 1), randomize: fd.get('randomize') === 'on',
      passMarks: fd.get('passMarks') ? Number(fd.get('passMarks')) : null, resultsAt: local(fd.get('resultsAt')), instructionsEn: s('instructionsEn'), instructionsSi: s('instructionsSi') };
    setBusy(true);
    try { const r = await api('/exams', { method: 'POST', body }); toast(true, t('dt.created')); router.push(`/admin/exams/${r.data.id}`); }
    catch (ex) { setErr(errorMessage(ex, t)); setBusy(false); }
  }
  return (
    <Dialog open onClose={onClose} title={t('ex.newExam')} wide footer={<><button type="button" className="btn btn-ghost" onClick={onClose}>{t('actions.cancel')}</button><button form="ex-f" className="btn btn-primary" disabled={busy}>{t('ex.createDraft')}</button></>}>
      <form id="ex-f" onSubmit={submit} noValidate>
        {err && <div className="alert alert-bad" role="alert">{err}</div>}
        <div className="form-grid">
          <Input name="titleEn" label={t('com.titleEn')} required /><Input name="titleSi" label={t('com.titleSi')} />
          <Select name="classId" label={t('nav.classes')} required options={[['', '—'], ...(classes ?? []).map((c) => [c.id, `${c.code} · ${l === 'si' ? c.nameSi || c.nameEn : c.nameEn}`] as [string, string])]} />
          <Select name="type" label={t('ex.examType')} options={TYPES.map((x) => [x, t(`ex.et.${x}`)])} />
        </div>
        <div className="seg" role="group" aria-label={t('ex.mode')} style={{ marginBottom: '1rem' }}>
          <button type="button" aria-pressed={online} onClick={() => setOnline(true)}>{t('ex.online')}</button><button type="button" aria-pressed={!online} onClick={() => setOnline(false)}>{t('ex.paper')}</button>
        </div>
        <div className="form-grid">
          <Input name="startsAt" type="datetime-local" label={t('ex.opens')} required={online} /><Input name="endsAt" type="datetime-local" label={t('ex.closes')} required={online} />
          {online && <><Input name="durationMin" type="number" min={1} max={600} label={t('ex.duration')} required /><Input name="maxAttempts" type="number" min={1} max={10} defaultValue={1} label={t('ex.attempts')} /></>}
          <Input name="passMarks" type="number" min={0} label={t('ex.passMarks')} /><Input name="resultsAt" type="datetime-local" label={t('ex.resultsAt')} hint={t('ex.resultsAtHint')} />
        </div>
        {online && <label className="opt-row" style={{ gap: '.5rem', justifyContent: 'flex-start' }}><input type="checkbox" name="randomize" style={{ width: 'auto', minHeight: 0 }} />{t('ex.randomize')}</label>}
        <Textarea name="instructionsEn" label={t('ex.instructionsEn')} /><Textarea name="instructionsSi" label={t('ex.instructionsSi')} />
      </form>
    </Dialog>
  );
}

function Exams() {
  const t = useT(); const l = useLocale(); const me = useMe(); const router = useRouter(); const [open, setOpen] = useState(false);
  const when = (d?: string) => d ? new Date(d).toLocaleString(l === 'si' ? 'si-LK' : 'en-LK', { timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short' }) : '—';
  return (<>
    <DataTable id="exams" title={t('nav.exams')} path="/exams" client onRow={(r) => router.push(`/admin/exams/${r.id}`)}
      filters={[{ key: 'status', label: t('dt.status'), options: ST.map((s) => [s, t(`ex.st.${s}`)]) }]}
      toolbar={can(me, 'exams.manage') && <button className="btn btn-primary btn-sm" onClick={() => setOpen(true)}><Plus size={15} aria-hidden />{t('ex.newExam')}</button>}
      columns={[
        { key: 'title', header: t('com.title'), cell: (r) => l === 'si' ? r.titleSi || r.titleEn : r.titleEn, csv: (r) => r.titleEn, sortable: true },
        { key: 'class', header: t('nav.classes'), cell: (r) => r.class ? (l === 'si' ? r.class.nameSi || r.class.nameEn : r.class.nameEn) : '—' },
        { key: 'mode', header: t('ex.mode'), cell: (r) => r.isOnline ? t('ex.online') : t('ex.paper') },
        { key: 'starts', header: t('ex.opens'), cell: (r) => when(r.startsAt), csv: (r) => r.startsAt, sortable: true },
        { key: 'q', header: t('ex.questions'), cell: (r) => r._count?.questions ?? 0, align: 'end' },
        { key: 'att', header: t('ex.submissions'), cell: (r) => r._count?.attempts ?? 0, align: 'end' },
        { key: 'status', header: t('dt.status'), cell: (r) => <span className={`chip ${EX_TONE[r.status] ?? ''}`}>{t(`ex.st.${r.status}`)}</span>, csv: (r) => r.status },
      ]} />
    {open && <NewExam onClose={() => setOpen(false)} />}
  </>);
}
export default function Page() { const t = useT(); return <PortalShell title={t('nav.exams')} help="exams.results"><Exams /></PortalShell>; }
