'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLocale, useT } from '@/lib/i18n';
import { api, errorMessage, ApiError } from '@/lib/api';
import { useLoad, State } from './Views';
import { useConfirm, useToast } from './Ui';

const when = (d: string | null | undefined, l: string) => d ? new Date(d).toLocaleString(l === 'si' ? 'si-LK' : 'en-LK', { timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short' }) : '—';

/** Student (or parent, read-only) exam list. Scores appear only after the institute publishes results. */
export function ExamList({ studentId, canTake }: { studentId?: string; canTake: boolean }) {
  const t = useT(); const l = useLocale(); const router = useRouter(); const toast = useToast();
  const { data, loading, error } = useLoad<any[]>(`/me/exams${studentId ? `?studentId=${studentId}` : ''}`, [studentId]);
  async function start(id: string) {
    try { const r = await api(`/exams/${id}/attempts`, { method: 'POST' }); router.push(`/student/exams/${r.data.attemptId}`); }
    catch (e) { toast(false, errorMessage(e, t)); }
  }
  return (
    <State loading={loading} error={error} empty={!data?.length} emptyText={t('ex.noneForYou')}>
      <div className="dash">{data?.map((e) => (
        <section key={e.id} className="card w6">
          <div className="card-h"><h2>{l === 'si' ? e.titleSi || e.titleEn : e.titleEn}</h2><span className={`chip ${e.state === 'OPEN' ? 'chip-ok' : e.state === 'RESULTS' ? 'chip-ok' : ''}`}>{t(`ex.ss.${e.state}`)}</span></div>
          <p className="muted" style={{ margin: 0, fontSize: '.9rem' }}>{e.class ? (l === 'si' ? e.class.nameSi || e.class.nameEn : e.class.nameEn) : ''}{e.isOnline ? ` · ${e.durationMin} min` : ` · ${t('ex.paper')}`}</p>
          {e.isOnline && <p style={{ margin: '.25rem 0', fontSize: '.9rem' }}>{when(e.startsAt, l)} → {when(e.endsAt, l)}</p>}
          {e.result && <p style={{ margin: '.5rem 0 0', fontSize: '1.05rem' }}><b>{e.result.marks} / {e.result.totalMarks}</b>{e.result.grade && ` · ${e.result.grade}`}{e.result.teacherComment && <><br /><small className="muted">{e.result.teacherComment}</small></>}</p>}
          {canTake && e.state === 'OPEN' && (e.openAttemptId
            ? <Link className="btn btn-primary btn-sm" style={{ marginTop: '.75rem' }} href={`/student/exams/${e.openAttemptId}`}>{t('ex.resume')}</Link>
            : e.attemptsUsed < e.maxAttempts ? <button className="btn btn-primary btn-sm" style={{ marginTop: '.75rem' }} onClick={() => start(e.id)}>{t('ex.start')}</button>
            : <p className="muted" style={{ marginTop: '.5rem' }}>{t('ex.submittedWait')}</p>)}
          {e.state === 'CLOSED' && !e.result && e.attemptsUsed > 0 && <p className="muted" style={{ marginTop: '.5rem' }}>{t('ex.submittedWait')}</p>}
        </section>))}</div>
    </State>
  );
}

type Saved = 'ok' | 'closed' | 'failed';

/** Online exam with server-timed deadline, autosave every change (debounced) and local backup for network drops. */
export function TakeExam({ attemptId }: { attemptId: string }) {
  const t = useT(); const l = useLocale(); const router = useRouter(); const { ask, node } = useConfirm();
  const [a, setA] = useState<any>(null); const [err, setErr] = useState<unknown>(null);
  const [ans, setAns] = useState<Record<string, string>>({}); const [left, setLeft] = useState<number | null>(null);
  const [status, setStatus] = useState<'saved' | 'saving' | 'offline' | 'idle'>('idle');
  // Saving and submitting read the answers from here: the timer keeps an old render, so state would be out of date.
  const ansRef = useRef<Record<string, string>>({}); const saving = useRef<Promise<Saved> | null>(null); const submitting = useRef(false); const lastFail = useRef(0);
  const [late, setLate] = useState(false);
  const dirty = useRef<Set<string>>(new Set()); const skew = useRef(0); const key = `skh_exam_${attemptId}`;

  useEffect(() => {
    api<any>(`/attempts/${attemptId}`).then((r) => {
      const d = r.data; setA(d); skew.current = new Date(d.serverNow).getTime() - Date.now();
      const server = Object.fromEntries(d.answers.map((x: any) => [x.examQuestionId, x.answer ?? '']));
      let local: Record<string, string> = {}; try { local = JSON.parse(localStorage.getItem(key) ?? '{}'); } catch {}
      // Unsent local answers (network drop) win over the server copy.
      for (const k of Object.keys(local)) if (local[k] !== server[k]) dirty.current.add(k);
      ansRef.current = { ...server, ...local }; setAns(ansRef.current);
    }).catch(setErr);
  }, [attemptId, key]);

  async function save(): Promise<Saved> {
    if (!dirty.current.size) return 'ok';
    const sent = [...dirty.current].map((id) => ({ examQuestionId: id, answer: ansRef.current[id] ?? null })); setStatus('saving');
    try {
      await api(`/attempts/${attemptId}/answers`, { method: 'PUT', body: { answers: sent } });
      // An answer changed while this save was on its way is still unsaved.
      for (const s of sent) if ((ansRef.current[s.examQuestionId] ?? null) === s.answer) dirty.current.delete(s.examQuestionId);
      lastFail.current = 0; setStatus('saved'); backup(); return 'ok';
    } catch (e) {
      const closed = e instanceof ApiError && ['TIME_UP', 'ALREADY_SUBMITTED'].includes(e.code);
      lastFail.current = Date.now(); setStatus(closed ? 'idle' : 'offline'); return closed ? 'closed' : 'failed';
    }
  }
  /** One save at a time, so an older answer can never arrive after a newer one. */
  async function flush(): Promise<Saved> {
    if (a?.submittedAt) return 'closed';
    while (saving.current) await saving.current;
    const run = save(); saving.current = run;
    try { return await run; } finally { saving.current = null; }
  }
  function backup() {
    try {
      if (!dirty.current.size) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify(Object.fromEntries([...dirty.current].map((k) => [k, ansRef.current[k] ?? '']))));
    } catch { /* storage blocked or full: the answers are still in memory and are sent as usual */ }
  }
  // Automatic saves and submits wait 5 seconds after a failure.
  const resting = () => Date.now() - lastFail.current < 5000;
  useEffect(() => { const h = setTimeout(() => { if (!submitting.current && !resting()) void flush(); }, 800); return () => clearTimeout(h); });
  useEffect(() => {
    if (!a || a.submittedAt) return;
    const tick = () => { const ms = new Date(a.deadlineAt).getTime() - (Date.now() + skew.current); setLeft(Math.max(0, Math.floor(ms / 1000))); if (ms <= 0 && !resting()) void submit(true); };
    tick(); const h = setInterval(tick, 1000); return () => clearInterval(h);
  }, [a]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const on = () => { lastFail.current = 0; void flush(); }; window.addEventListener('online', on); return () => window.removeEventListener('online', on); });

  function set(id: string, v: string) { dirty.current.add(id); ansRef.current = { ...ansRef.current, [id]: v }; setAns(ansRef.current); backup(); }
  /** Leaves the page only when the server has the exam. Otherwise the answers stay here and it is tried again. */
  async function submit(auto = false) {
    if (submitting.current) return;
    if (!auto && !(await ask(t('ex.confirmSubmit', { n: a.questions.filter((q: any) => !ansRef.current[q.examQuestionId]).length }), false))) return;
    if (submitting.current) return;
    submitting.current = true;
    try {
      const saved = await flush();
      if (saved === 'failed') return;
      // After the deadline the last answers are refused, but the exam itself can still be handed in.
      const lost = saved === 'closed' && dirty.current.size > 0;
      await api(`/attempts/${attemptId}/submit`, { method: 'POST' });
      if (lost) { setLate(true); try { localStorage.removeItem(key); } catch {} setA({ ...a, submittedAt: new Date().toISOString() }); return; }
      dirty.current.clear(); backup(); router.replace('/student/exams?submitted=1');
    } catch { lastFail.current = Date.now(); setStatus('offline'); }
    finally { submitting.current = false; }
  }
  if (err) return <div className="alert alert-bad" role="alert">{errorMessage(err, t)}</div>;
  if (!a) return <p className="muted" aria-busy="true">{t('web.loading')}</p>;
  if (a.submittedAt) return <div className="card">{late && <p className="alert alert-warn" role="alert">{t('ex.lateAnswers')}</p>}<p>{t('ex.submittedWait')}</p><Link className="btn btn-primary btn-sm" href="/student/exams">{t('actions.back')}</Link></div>;
  const mm = left == null ? '--' : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  const answered = a.questions.filter((q: any) => ans[q.examQuestionId]).length;
  return (<>
    <div className="exam-bar" role="status" aria-live="polite">
      <b className={left != null && left < 300 ? 'exam-low' : undefined} aria-label={t('ex.timeLeft')}>⏱ {mm}</b>
      <span>{t('ex.answeredN', { n: answered, total: a.questions.length })}</span>
      <span className="muted">{status === 'saving' ? t('ui.a.saving') : status === 'saved' ? t('ui.a.saved') : status === 'offline' ? t('ex.offlineSaved') : ''}</span>
      <span className="grow" /><button className="btn btn-primary btn-sm" onClick={() => submit(false)}>{t('ex.submit')}</button>
    </div>
    {(l === 'si' ? a.instructionsSi || a.instructionsEn : a.instructionsEn) && <div className="alert">{l === 'si' ? a.instructionsSi || a.instructionsEn : a.instructionsEn}</div>}
    <ol className="exam-qs">{a.questions.map((q: any, i: number) => (
      <li key={q.examQuestionId} className="card">
        <p style={{ marginTop: 0 }}><b>{i + 1}. {l === 'si' ? q.promptSi || q.promptEn : q.promptEn}</b> <small className="muted">({t('ex.marksN', { n: q.marks })})</small></p>
        {q.type === 'MCQ' ? (
          <fieldset style={{ border: 0, padding: 0, margin: 0, display: 'grid', gap: '.4rem' }}><legend className="sr-only">{t('ex.question')} {i + 1}</legend>
            {q.options.map((o: any) => <label key={o.key} className="exam-opt"><input type="radio" name={q.examQuestionId} checked={ans[q.examQuestionId] === o.key} onChange={() => set(q.examQuestionId, o.key)} /> <span><b>{o.key}.</b> {l === 'si' ? o.textSi || o.textEn : o.textEn}</span></label>)}
          </fieldset>
        ) : <textarea aria-label={`${t('ex.answer')} ${i + 1}`} rows={q.type === 'ESSAY' ? 10 : 4} value={ans[q.examQuestionId] ?? ''} onChange={(e) => set(q.examQuestionId, e.target.value)} />}
      </li>))}</ol>
    {node}
  </>);
}

/** Published results for one student (student or parent with results permission). */
export function ResultsList({ studentId }: { studentId: string }) {
  const t = useT(); const l = useLocale();
  const { data, loading, error } = useLoad<any[]>(`/students/${studentId}/results`, [studentId]);
  return (
    <State loading={loading} error={error} empty={!data?.length} emptyText={t('ex.noPublished')}>
      <table className="cards dt-table"><thead><tr><th>{t('com.title')}</th><th>{t('ex.subject')}</th><th>{t('ex.marks')}</th><th>{t('ex.grade')}</th><th>{t('ex.comment')}</th></tr></thead>
        <tbody>{data?.map((r) => (<tr key={r.id}>
          <td data-label={t('com.title')}>{l === 'si' ? r.examination.titleSi || r.examination.titleEn : r.examination.titleEn}<br /><small className="muted">{when(r.examination.publishedAt, l)}</small></td>
          <td data-label={t('ex.subject')}>{r.examination.class?.subject ? (l === 'si' ? r.examination.class.subject.nameSi : r.examination.class.subject.nameEn) : '—'}</td>
          <td data-label={t('ex.marks')}><b>{r.marks}</b> / {r.totalMarks}{r.passed != null && <span className={`chip ${r.passed ? 'chip-ok' : 'chip-warn'}`} style={{ marginInlineStart: 6 }}>{r.passed ? t('ex.pass') : t('ex.notYet')}</span>}</td>
          <td data-label={t('ex.grade')}>{r.grade ?? '—'}</td><td data-label={t('ex.comment')}>{r.teacherComment ?? '—'}</td></tr>))}</tbody></table>
    </State>
  );
}
