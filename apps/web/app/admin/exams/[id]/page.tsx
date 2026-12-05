'use client';
import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { Plus, Trash2 } from 'lucide-react';
import { useLocale, useT } from '@/lib/i18n';
import { api, errorMessage } from '@/lib/api';
import { PortalShell, useMe, can } from '@/components/Portal';
import { Dialog, useConfirm, useToast } from '@/components/Ui';
import { useLoad, State } from '@/components/Views';

const TONE: Record<string, string> = { PUBLISHED: 'chip-ok', REVIEW: 'chip-warn', MARKING: 'chip-warn', SCHEDULED: 'chip-ok' };
type Tab = 'questions' | 'marking' | 'marks' | 'results';

function BankPicker({ examId, have, onClose, onAdded }: { examId: string; have: string[]; onClose: () => void; onAdded: () => void }) {
  const t = useT(); const l = useLocale(); const toast = useToast();
  const [q, setQ] = useState(''); const [sel, setSel] = useState<Set<string>>(new Set()); const [busy, setBusy] = useState(false);
  const { data, loading, error } = useLoad<any[]>(`/question-bank?pageSize=100${q ? `&q=${encodeURIComponent(q)}` : ''}`, [q]);
  async function add() {
    setBusy(true);
    try { await api(`/exams/${examId}/questions`, { method: 'POST', body: { questionIds: [...sel] } }); toast(true, t('dt.saved')); onAdded(); }
    catch (e) { toast(false, errorMessage(e, t)); }
    setBusy(false);
  }
  return (
    <Dialog open onClose={onClose} title={t('ex.addFromBank')} wide footer={<><span className="muted grow">{t('dt.selected', { n: sel.size })}</span><button className="btn btn-ghost" onClick={onClose}>{t('actions.cancel')}</button><button className="btn btn-primary" disabled={!sel.size || busy} onClick={add}>{t('ex.addSelected')}</button></>}>
      <input type="search" placeholder={t('dt.search')} aria-label={t('dt.search')} onChange={(e) => setQ(e.target.value)} style={{ marginBottom: '.75rem' }} />
      <State loading={loading} error={error} empty={!data?.length} emptyText={t('ex.bankEmpty')}>
        <ul className="list">{data?.filter((x) => !have.includes(x.id)).map((x) => (
          <li key={x.id}><label className="row" style={{ gap: '.6rem', alignItems: 'flex-start', margin: 0, fontWeight: 400 }}>
            <input type="checkbox" style={{ width: 'auto', minHeight: 0, marginTop: 4 }} checked={sel.has(x.id)} onChange={() => { const n = new Set(sel); n.has(x.id) ? n.delete(x.id) : n.add(x.id); setSel(n); }} />
            <span><b>{l === 'si' ? x.promptSi || x.promptEn : x.promptEn}</b><br /><small className="muted">{t(`ex.qt.${x.type}`)} · {t('ex.marksN', { n: x.marks })} · {l === 'si' ? x.subject?.nameSi : x.subject?.nameEn}</small></span></label></li>))}</ul>
      </State>
    </Dialog>
  );
}

function Questions({ e, reload }: { e: any; reload: () => void }) {
  const t = useT(); const l = useLocale(); const toast = useToast(); const [pick, setPick] = useState(false);
  const draft = e.status === 'DRAFT';
  async function remove(eqId: string) { try { await api(`/exams/${e.id}/questions/${eqId}`, { method: 'DELETE' }); reload(); } catch (ex) { toast(false, errorMessage(ex, t)); } }
  return (
    <section className="card">
      <div className="card-h"><h2>{t('ex.questions')} · {t('ex.totalN', { n: e.totalMarks })}</h2>{draft && <button className="btn btn-primary btn-sm" onClick={() => setPick(true)}><Plus size={15} aria-hidden />{t('ex.addFromBank')}</button>}</div>
      {!e.questions.length ? <p className="muted">{e.isOnline ? t('ex.noQuestions') : t('ex.paperNoQuestions')}</p> : (
        <ol style={{ paddingInlineStart: '1.25rem', display: 'grid', gap: '.75rem' }}>{e.questions.map((eq: any) => (
          <li key={eq.id}><div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div><b>{l === 'si' ? eq.question.promptSi || eq.question.promptEn : eq.question.promptEn}</b>
              <div className="muted" style={{ fontSize: '.85rem' }}>{t(`ex.qt.${eq.question.type}`)} · {t('ex.marksN', { n: eq.marks })}</div>
              {eq.question.type === 'MCQ' && <ul style={{ margin: '.25rem 0 0', paddingInlineStart: '1rem', fontSize: '.9rem' }}>{eq.question.options?.map((o: any) => <li key={o.key} style={{ fontWeight: o.key === eq.question.correctKey ? 700 : 400 }}>{o.key}. {l === 'si' ? o.textSi || o.textEn : o.textEn}{o.key === eq.question.correctKey && ` ✓ ${t('ex.correct')}`}</li>)}</ul>}
            </div>
            {draft && <button className="icon-btn" aria-label={t('dt.delete')} onClick={() => remove(eq.id)}><Trash2 size={15} /></button>}
          </div></li>))}</ol>)}
      {pick && <BankPicker examId={e.id} have={e.questions.map((x: any) => x.questionId)} onClose={() => setPick(false)} onAdded={() => { setPick(false); reload(); }} />}
    </section>
  );
}

function Marking({ e, reload }: { e: any; reload: () => void }) {
  const t = useT(); const toast = useToast();
  const { data, loading, error, reload: r2 } = useLoad<any[]>(`/exams/${e.id}/marking`);
  const [vals, setVals] = useState<Record<string, { m: string; f: string }>>({});
  async function save(ans: any) {
    const v = vals[ans.id]; if (!v || v.m === '') return;
    try { await api(`/answers/${ans.id}/mark`, { method: 'PUT', body: { awardedMarks: Number(v.m), feedback: v.f || null } }); toast(true, t('dt.saved')); r2(); }
    catch (ex) { toast(false, errorMessage(ex, t)); }
  }
  return (
    <State loading={loading} error={error} empty={!data?.length} emptyText={t('ex.noSubmissions')}>
      {data?.map((at) => (
        <section key={at.id} className="card">
          <div className="card-h"><h2>{at.student.fullNameEn} <small className="muted">{at.student.studentNo}</small></h2><span className={`chip ${at.pending ? 'chip-warn' : 'chip-ok'}`}>{at.pending ? t('ex.pendingN', { n: at.pending }) : t('ex.marked')}</span></div>
          {at.answers.filter((x: any) => x.type !== 'MCQ').map((x: any) => (
            <div key={x.id} style={{ borderTop: '1px solid var(--border)', padding: '.75rem 0' }}>
              <p style={{ margin: 0 }}><b>{x.prompt}</b> <small className="muted">/ {x.max}</small></p>
              <p style={{ whiteSpace: 'pre-wrap', margin: '.4rem 0', background: 'var(--secondary)', padding: '.5rem', borderRadius: 6 }}>{x.answer || <i className="muted">{t('ex.noAnswer')}</i>}</p>
              {x.modelAnswer && <details><summary className="muted">{t('ex.modelAnswer')}</summary><p style={{ whiteSpace: 'pre-wrap' }}>{x.modelAnswer}</p></details>}
              <div className="row" style={{ gap: '.5rem', alignItems: 'flex-end' }}>
                <div className="field" style={{ margin: 0, width: 110 }}><label htmlFor={`m-${x.id}`}>{t('ex.marks')}</label><input id={`m-${x.id}`} type="number" min={0} max={x.max} defaultValue={x.awardedMarks ?? ''} onChange={(ev) => setVals({ ...vals, [x.id]: { m: ev.target.value, f: vals[x.id]?.f ?? x.feedback ?? '' } })} /></div>
                <div className="field grow" style={{ margin: 0 }}><label htmlFor={`f-${x.id}`}>{t('ex.feedback')}</label><input id={`f-${x.id}`} defaultValue={x.feedback ?? ''} onChange={(ev) => setVals({ ...vals, [x.id]: { m: vals[x.id]?.m ?? String(x.awardedMarks ?? ''), f: ev.target.value } })} /></div>
                <button className="btn btn-primary btn-sm" onClick={() => save(x)}>{t('actions.save')}</button>
              </div>
            </div>))}
          {!at.answers.some((x: any) => x.type !== 'MCQ') && <p className="muted" style={{ margin: 0 }}>{t('ex.autoMarked', { n: at.autoScore ?? 0 })}</p>}
        </section>))}
    </State>
  );
}

function MarksEntry({ e, reload }: { e: any; reload: () => void }) {
  const t = useT(); const toast = useToast();
  const roster = useLoad<any[]>(e.classId ? `/classes/${e.classId}/roster` : null);
  const existing = useLoad<any[]>(`/exams/${e.id}/results`);
  const [total, setTotal] = useState<number>(e.totalMarks || 100); const [rows, setRows] = useState<Record<string, { marks: string; c: string }>>({});
  useEffect(() => { if (existing.data) setRows(Object.fromEntries(existing.data.map((r) => [r.studentId, { marks: String(r.marks), c: r.teacherComment ?? '' }]))); }, [existing.data]);
  const locked = ['REVIEW', 'PUBLISHED'].includes(e.status);
  async function save() {
    const list = Object.entries(rows).filter(([, v]) => v.marks !== '').map(([studentId, v]) => ({ studentId, marks: Number(v.marks), teacherComment: v.c || null }));
    if (list.some((r) => r.marks > total || r.marks < 0)) { toast(false, t('ex.marksRange', { n: total })); return; }
    try { await api(`/exams/${e.id}/results`, { method: 'PUT', body: { totalMarks: total, rows: list } }); toast(true, t('dt.saved')); existing.reload(); reload(); }
    catch (ex) { toast(false, errorMessage(ex, t)); }
  }
  return (
    <section className="card">
      <div className="card-h"><h2>{t('ex.enterMarks')}</h2>
        <div className="field" style={{ margin: 0, width: 140 }}><label htmlFor="tot">{t('ex.outOf')}</label><input id="tot" type="number" min={1} max={1000} value={total} disabled={locked} onChange={(ev) => setTotal(Number(ev.target.value))} /></div></div>
      <State loading={roster.loading || existing.loading} error={roster.error || existing.error} empty={!roster.data?.length} emptyText={t('ex.noStudents')}>
        <table className="cards dt-table"><thead><tr><th>{t('fin.studentNo')}</th><th>{t('dt.name')}</th><th>{t('ex.marks')}</th><th>{t('ex.comment')}</th></tr></thead>
          <tbody>{roster.data?.filter((r) => r.status === 'ACTIVE').map((r) => { const s = r.student; const v = rows[s.id] ?? { marks: '', c: '' }; return (
            <tr key={s.id}><td data-label={t('fin.studentNo')}>{s.studentNo}</td><td data-label={t('dt.name')}>{s.fullNameEn}</td>
              <td data-label={t('ex.marks')}><input type="number" min={0} max={total} aria-label={`${t('ex.marks')} ${s.fullNameEn}`} value={v.marks} disabled={locked} onChange={(ev) => setRows({ ...rows, [s.id]: { ...v, marks: ev.target.value } })} style={{ width: 90 }} /></td>
              <td data-label={t('ex.comment')}><input aria-label={`${t('ex.comment')} ${s.fullNameEn}`} value={v.c} disabled={locked} onChange={(ev) => setRows({ ...rows, [s.id]: { ...v, c: ev.target.value } })} /></td></tr>); })}</tbody></table>
        {!locked && <button className="btn btn-primary" style={{ marginTop: '.75rem' }} onClick={save}>{t('ex.saveMarks')}</button>}
      </State>
    </section>
  );
}

function Results({ e, reload }: { e: any; reload: () => void }) {
  const t = useT(); const l = useLocale(); const me = useMe(); const toast = useToast(); const { ask, node } = useConfirm();
  const { data, loading, error, reload: r2 } = useLoad<any[]>(`/exams/${e.id}/results`);
  async function act(path: string, confirmText?: string) {
    if (confirmText && !(await ask(confirmText, false))) return;
    try { await api(`/exams/${e.id}/${path}`, { method: 'POST' }); toast(true, t('dt.saved')); reload(); r2(); } catch (ex) { toast(false, errorMessage(ex, t)); }
  }
  const pass = e.passMarks; const n = data?.length ?? 0;
  const avg = n ? Math.round((data!.reduce((s, r) => s + r.marks, 0) / n) * 10) / 10 : null;
  return (<>
    <section className="card">
      <div className="card-h"><h2>{t('ex.results')}</h2>
        <div className="row" style={{ gap: '.5rem' }}>
          {can(me, 'exams.mark') && !['REVIEW', 'PUBLISHED'].includes(e.status) && <button className="btn btn-ghost btn-sm" onClick={() => act('compute')}>{e.isOnline ? t('ex.compute') : t('ex.sendReview')}</button>}
          {can(me, 'results.publish') && e.status === 'REVIEW' && !e.approvedAt && <button className="btn btn-ghost btn-sm" onClick={() => act('approve')}>{t('ex.approve')}</button>}
          {can(me, 'results.publish') && e.status === 'REVIEW' && e.approvedAt && <button className="btn btn-primary btn-sm" onClick={() => act('publish', t('ex.confirmPublish', { n }))}>{t('ex.publish')}</button>}
        </div></div>
      <p className="muted" style={{ marginTop: 0, fontSize: '.85rem' }}>{t('ex.workflow')}</p>
      {e.approvedAt && e.status !== 'PUBLISHED' && <div className="alert alert-ok">{t('ex.approvedNote')}</div>}
      <State loading={loading} error={error} empty={!n} emptyText={t('ex.noResults')}>
        <p style={{ margin: '0 0 .5rem' }}>{t('ex.summary', { n, avg: avg ?? '—', total: data?.[0]?.totalMarks ?? e.totalMarks })}{pass != null && ` · ${t('ex.passedN', { n: data!.filter((r) => r.marks >= pass).length })}`}</p>
        <table className="cards dt-table"><thead><tr><th>#</th><th>{t('fin.studentNo')}</th><th>{t('dt.name')}</th><th>{t('ex.marks')}</th><th>{t('ex.grade')}</th><th>{t('dt.status')}</th></tr></thead>
          <tbody>{data?.map((r, i) => (<tr key={r.id}><td data-label="#">{i + 1}</td><td data-label={t('fin.studentNo')}>{r.student.studentNo}</td><td data-label={t('dt.name')}>{l === 'si' ? r.student.fullNameSi || r.student.fullNameEn : r.student.fullNameEn}</td>
            <td data-label={t('ex.marks')}>{r.marks} / {r.totalMarks}</td><td data-label={t('ex.grade')}>{r.grade ?? '—'}</td><td data-label={t('dt.status')}>{r.isPublished ? <span className="chip chip-ok">{t('ex.st.PUBLISHED')}</span> : <span className="chip">{t('ex.hidden')}</span>}</td></tr>))}</tbody></table>
      </State>
    </section>
    {node}
  </>);
}

function Exam({ id }: { id: string }) {
  const t = useT(); const l = useLocale(); const me = useMe(); const toast = useToast();
  const { data: e, loading, error, reload } = useLoad<any>(`/exams/${id}`);
  const [tab, setTab] = useState<Tab>('questions');
  const when = (d?: string) => d ? new Date(d).toLocaleString(l === 'si' ? 'si-LK' : 'en-LK', { timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short' }) : '—';
  async function schedule() { try { await api(`/exams/${id}/schedule`, { method: 'POST' }); toast(true, t('dt.saved')); reload(); } catch (ex) { toast(false, errorMessage(ex, t)); } }
  const tabs: [Tab, string][] = [['questions', t('ex.questions')], ...(e?.isOnline ? [['marking', t('ex.marking')]] as [Tab, string][] : [['marks', t('ex.enterMarks')]] as [Tab, string][]), ['results', t('ex.results')]];
  return (
    <State loading={loading} error={error}>
      {e && <>
        <section className="card">
          <div className="card-h"><h2>{l === 'si' ? e.titleSi || e.titleEn : e.titleEn}</h2><span className={`chip ${TONE[e.status] ?? ''}`}>{t(`ex.st.${e.status}`)}</span></div>
          <dl className="kv">
            <dt>{t('nav.classes')}</dt><dd>{e.class ? (l === 'si' ? e.class.nameSi || e.class.nameEn : e.class.nameEn) : '—'}</dd>
            <dt>{t('ex.mode')}</dt><dd>{e.isOnline ? t('ex.online') : t('ex.paper')} · {t(`ex.et.${e.type}`)}</dd>
            <dt>{t('ex.opens')}</dt><dd>{when(e.startsAt)} → {when(e.endsAt)}</dd>
            {e.isOnline && <><dt>{t('ex.duration')}</dt><dd>{e.durationMin} min · {t('ex.attemptsN', { n: e.maxAttempts })}</dd></>}
            <dt>{t('ex.passMarks')}</dt><dd>{e.passMarks ?? '—'}</dd><dt>{t('ex.resultsAt')}</dt><dd>{when(e.resultsAt)}</dd>
          </dl>
          {e.status === 'DRAFT' && can(me, 'exams.manage') && <div className="row" style={{ marginTop: '.75rem' }}><button className="btn btn-primary btn-sm" onClick={schedule}>{t('ex.schedule')}</button><span className="muted" style={{ fontSize: '.85rem' }}>{t('ex.scheduleHint')}</span></div>}
        </section>
        <div className="seg" role="tablist" aria-label={t('ex.sections')}>{tabs.map(([k, label]) => <button key={k} role="tab" aria-selected={tab === k} aria-pressed={tab === k} onClick={() => setTab(k)}>{label}</button>)}</div>
        {tab === 'questions' && <Questions e={e} reload={reload} />}
        {tab === 'marking' && <Marking e={e} reload={reload} />}
        {tab === 'marks' && <MarksEntry e={e} reload={reload} />}
        {tab === 'results' && <Results e={e} reload={reload} />}
      </>}
    </State>
  );
}
export default function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params); const t = useT();
  return <PortalShell title={t('nav.exams')} actions={<Link className="btn btn-ghost btn-sm" href="/admin/exams">{t('actions.back')}</Link>}><Exam id={id} /></PortalShell>;
}
