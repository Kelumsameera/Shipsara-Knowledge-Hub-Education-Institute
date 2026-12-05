'use client';
import { useState } from 'react';
import { Plus, Pencil, Trash2 } from 'lucide-react';
import { useLocale, useT } from '@/lib/i18n';
import { api, errorMessage } from '@/lib/api';
import { PortalShell } from '@/components/Portal';
import { DataTable } from '@/components/DataTable';
import { Dialog, Input, Select, Textarea, useConfirm, useToast } from '@/components/Ui';
import { useLoad } from '@/components/Views';

const QTYPES = ['MCQ', 'SHORT_ANSWER', 'STRUCTURED', 'ESSAY', 'PRACTICAL'];
const KEYS = 'ABCDEFGH'.split('');

function QuestionEditor({ q, onClose, onSaved }: { q: any; onClose: () => void; onSaved: () => void }) {
  const t = useT(); const l = useLocale(); const toast = useToast();
  const { data: subjects } = useLoad<any[]>('/academics/subjects'); const { data: grades } = useLoad<any[]>('/academics/grades');
  const [type, setType] = useState(q.type ?? 'MCQ');
  const [opts, setOpts] = useState<{ key: string; textEn: string; textSi?: string }[]>(q.options ?? [{ key: 'A', textEn: '' }, { key: 'B', textEn: '' }, { key: 'C', textEn: '' }, { key: 'D', textEn: '' }]);
  const [correct, setCorrect] = useState<string>(q.correctKey ?? 'A'); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr(null); const fd = new FormData(e.currentTarget); const s = (k: string) => String(fd.get(k) ?? '').trim() || null;
    const body: any = { subjectId: s('subjectId'), gradeId: s('gradeId'), topic: s('topic'), difficulty: Number(fd.get('difficulty') || 2), type, promptEn: s('promptEn'), promptSi: s('promptSi'), marks: Number(fd.get('marks') || 1), modelAnswer: s('modelAnswer'), modelAnswerSi: s('modelAnswerSi') };
    if (type === 'MCQ') { body.options = opts.filter((o) => o.textEn.trim()).map((o) => ({ key: o.key, textEn: o.textEn.trim(), textSi: o.textSi?.trim() || null })); body.correctKey = correct; }
    else { body.options = null; body.correctKey = null; }
    setBusy(true);
    try { await api(q.id ? `/question-bank/${q.id}` : '/question-bank', { method: q.id ? 'PATCH' : 'POST', body }); toast(true, t('dt.saved')); onSaved(); }
    catch (ex) { setErr(errorMessage(ex, t)); }
    setBusy(false);
  }
  return (
    <Dialog open onClose={onClose} title={q.id ? t('ex.editQuestion') : t('ex.newQuestion')} wide
      footer={<><button type="button" className="btn btn-ghost" onClick={onClose}>{t('actions.cancel')}</button><button form="q-f" className="btn btn-primary" disabled={busy}>{t('actions.save')}</button></>}>
      <form id="q-f" onSubmit={save} noValidate>
        {err && <div className="alert alert-bad" role="alert">{err}</div>}
        <div className="form-grid">
          <Select name="subjectId" label={t('ex.subject')} required defaultValue={q.subjectId ?? ''} options={[['', '—'], ...(subjects ?? []).map((s) => [s.id, l === 'si' ? s.nameSi : s.nameEn] as [string, string])]} />
          <Select name="gradeId" label={t('web.grade')} defaultValue={q.gradeId ?? ''} options={[['', '—'], ...(grades ?? []).map((g) => [g.id, l === 'si' ? g.nameSi : g.nameEn] as [string, string])]} />
          <Select name="type" label={t('ex.qtype')} value={type} onChange={(e) => setType(e.target.value)} options={QTYPES.map((x) => [x, t(`ex.qt.${x}`)])} />
          <Input name="topic" label={t('ex.topic')} defaultValue={q.topic ?? ''} />
          <Select name="difficulty" label={t('ex.difficulty')} defaultValue={String(q.difficulty ?? 2)} options={[1, 2, 3, 4, 5].map((d) => [String(d), t(`ex.diff.${d}`)])} />
          <Input name="marks" type="number" min={1} max={100} label={t('ex.marks')} defaultValue={q.marks ?? 1} />
        </div>
        <Textarea name="promptEn" label={t('ex.promptEn')} required defaultValue={q.promptEn ?? ''} />
        <Textarea name="promptSi" label={t('ex.promptSi')} defaultValue={q.promptSi ?? ''} />
        {type === 'MCQ' ? (
          <fieldset className="field" style={{ border: 0, padding: 0 }}>
            <legend style={{ fontWeight: 600, marginBottom: '.4rem' }}>{t('ex.options')}</legend>
            {opts.map((o, i) => (
              <div key={o.key} className="row" style={{ gap: '.5rem', marginBottom: '.4rem', alignItems: 'center' }}>
                <label className="row" style={{ gap: '.25rem', margin: 0, fontWeight: 600 }}><input type="radio" name="correct" checked={correct === o.key} onChange={() => setCorrect(o.key)} style={{ width: 'auto', minHeight: 0 }} aria-label={t('ex.correctIs', { k: o.key })} />{o.key}</label>
                <input aria-label={`${o.key} (English)`} value={o.textEn} onChange={(e) => setOpts(opts.map((x, j) => j === i ? { ...x, textEn: e.target.value } : x))} placeholder="English" style={{ flex: 1 }} />
                <input aria-label={`${o.key} (සිංහල)`} value={o.textSi ?? ''} onChange={(e) => setOpts(opts.map((x, j) => j === i ? { ...x, textSi: e.target.value } : x))} placeholder="සිංහල" style={{ flex: 1 }} />
                {opts.length > 2 && <button type="button" className="icon-btn" aria-label={t('dt.delete')} onClick={() => setOpts(opts.filter((_, j) => j !== i).map((x, j) => ({ ...x, key: KEYS[j] })))}><Trash2 size={14} /></button>}
              </div>))}
            {opts.length < 8 && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpts([...opts, { key: KEYS[opts.length], textEn: '' }])}><Plus size={14} aria-hidden />{t('ex.addOption')}</button>}
            <small className="muted" style={{ display: 'block' }}>{t('ex.correctHint')}</small>
          </fieldset>
        ) : (<>
          <Textarea name="modelAnswer" label={t('ex.modelAnswer')} defaultValue={q.modelAnswer ?? ''} />
          <Textarea name="modelAnswerSi" label={t('ex.modelAnswerSi')} defaultValue={q.modelAnswerSi ?? ''} />
        </>)}
      </form>
    </Dialog>
  );
}

function Bank() {
  const t = useT(); const l = useLocale(); const toast = useToast(); const { ask, node } = useConfirm();
  const [edit, setEdit] = useState<any>(null); const [k, setK] = useState(0);
  const { data: subjects } = useLoad<any[]>('/academics/subjects');
  async function del(q: any) { if (!(await ask(t('ex.confirmRetire')))) return; try { await api(`/question-bank/${q.id}`, { method: 'DELETE' }); toast(true, t('dt.deleted')); setK(k + 1); } catch (e) { toast(false, errorMessage(e, t)); } }
  return (<>
    <DataTable id="qbank" title={t('ui.n.questionBank')} path="/question-bank" reloadKey={k} onRow={setEdit}
      filters={[{ key: 'subjectId', label: t('ex.subject'), options: (subjects ?? []).map((s) => [s.id, l === 'si' ? s.nameSi : s.nameEn]) }, { key: 'type', label: t('ex.qtype'), options: QTYPES.map((x) => [x, t(`ex.qt.${x}`)]) }, { key: 'difficulty', label: t('ex.difficulty'), options: [1, 2, 3, 4, 5].map((d) => [String(d), t(`ex.diff.${d}`)]) }]}
      toolbar={<button className="btn btn-primary btn-sm" onClick={() => setEdit({})}><Plus size={15} aria-hidden />{t('ex.newQuestion')}</button>}
      columns={[
        { key: 'prompt', header: t('ex.question'), cell: (q) => <span style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', maxWidth: 520 }}>{l === 'si' ? q.promptSi || q.promptEn : q.promptEn}</span>, csv: (q) => q.promptEn },
        { key: 'subject', header: t('ex.subject'), cell: (q) => l === 'si' ? q.subject?.nameSi : q.subject?.nameEn },
        { key: 'type', header: t('ex.qtype'), cell: (q) => t(`ex.qt.${q.type}`), csv: (q) => q.type },
        { key: 'topic', header: t('ex.topic'), cell: (q) => q.topic ?? '—', hidden: true },
        { key: 'difficulty', header: t('ex.difficulty'), cell: (q) => t(`ex.diff.${q.difficulty}`), csv: (q) => q.difficulty },
        { key: 'marks', header: t('ex.marks'), cell: (q) => q.marks, align: 'end' },
        { key: '_a', header: t('dt.actions'), align: 'end', csv: () => '', cell: (q) => <span className="row" style={{ gap: '.25rem', justifyContent: 'flex-end' }}>
          <button className="icon-btn" aria-label={t('dt.edit')} onClick={() => setEdit(q)}><Pencil size={15} /></button><button className="icon-btn" aria-label={t('dt.delete')} onClick={() => del(q)}><Trash2 size={15} /></button></span> },
      ]} />
    {edit && <QuestionEditor q={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); setK(k + 1); }} />}
    {node}
  </>);
}
export default function Page() { const t = useT(); return <PortalShell title={t('ui.n.questionBank')} subtitle={t('ex.bankHint')}><Bank /></PortalShell>; }
