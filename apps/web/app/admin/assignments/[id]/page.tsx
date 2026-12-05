'use client';
import { use, useState } from 'react';
import Link from 'next/link';
import { useLocale, useT } from '@/lib/i18n';
import { api, errorMessage } from '@/lib/api';
import { PortalShell } from '@/components/Portal';
import { useConfirm, useToast } from '@/components/Ui';
import { useLoad, State } from '@/components/Views';

const TONE: Record<string, string> = { SUBMITTED: 'chip-warn', MARKED: 'chip-ok', RETURNED: '' };
function Submissions({ id }: { id: string }) {
  const t = useT(); const l = useLocale(); const toast = useToast(); const { ask, node } = useConfirm();
  const list = useLoad<any[]>(`/assignments`); const a = list.data?.find((x) => x.id === id);
  const { data, loading, error, reload } = useLoad<any[]>(`/assignments/${id}/submissions`);
  const [v, setV] = useState<Record<string, { m: string; f: string }>>({});
  const when = (d?: string) => d ? new Date(d).toLocaleString(l === 'si' ? 'si-LK' : 'en-LK', { timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short' }) : '—';
  async function mark(s: any, ret: boolean) {
    const x = v[s.id] ?? { m: String(s.marks ?? ''), f: s.feedback ?? '' };
    if (!ret && x.m === '') { toast(false, t('as.enterMarks')); return; }
    try { await api(`/submissions/${s.id}/mark`, { method: 'PUT', body: { marks: Number(x.m || 0), feedback: x.f || null, returnForRevision: ret } }); toast(true, t('dt.saved')); reload(); }
    catch (e) { toast(false, errorMessage(e, t)); }
  }
  async function publish() {
    if (!(await ask(t('as.confirmPublish'), false))) return;
    try { const r = await api(`/assignments/${id}/publish`, { method: 'POST' }); toast(true, t('as.published', { n: r.data.published })); list.reload(); } catch (e) { toast(false, errorMessage(e, t)); }
  }
  return (<>
    {a && <section className="card">
      <div className="card-h"><h2>{l === 'si' ? a.titleSi || a.titleEn : a.titleEn}</h2>{a.resultsPublished ? <span className="chip chip-ok">{t('ex.st.PUBLISHED')}</span> : <button className="btn btn-primary btn-sm" onClick={publish}>{t('as.publish')}</button>}</div>
      <dl className="kv"><dt>{t('nav.classes')}</dt><dd>{a.class?.nameEn}</dd><dt>{t('as.due')}</dt><dd>{when(a.dueAt)}</dd><dt>{t('as.maxMarks')}</dt><dd>{a.maxMarks}</dd></dl>
      {a.instructions && <p style={{ whiteSpace: 'pre-wrap' }}>{a.instructions}</p>}
      {a.attachmentName && <a className="btn btn-ghost btn-sm" href={`/api/v1/assignments/${id}/attachment`}>{t('as.download')} {a.attachmentName}</a>}
    </section>}
    <State loading={loading} error={error} empty={!data?.length} emptyText={t('as.noSubs')}>
      {data?.map((s) => { const x = v[s.id] ?? { m: String(s.marks ?? ''), f: s.feedback ?? '' }; return (
        <section key={s.id} className="card">
          <div className="card-h"><h2>{l === 'si' ? s.student.fullNameSi || s.student.fullNameEn : s.student.fullNameEn} <small className="muted">{s.student.studentNo}</small></h2><span className={`chip ${TONE[s.status] ?? ''}`}>{t(`as.ss.${s.status}`)}</span></div>
          <p className="muted" style={{ margin: 0, fontSize: '.85rem' }}>{t('as.submittedAt', { when: when(s.submittedAt) })} · v{s.version}{a && s.submittedAt && new Date(s.submittedAt) > new Date(a.dueAt) && <span className="chip chip-warn" style={{ marginInlineStart: 6 }}>{t('as.late')}</span>}</p>
          {s.text && <p style={{ whiteSpace: 'pre-wrap', background: 'var(--secondary)', padding: '.6rem', borderRadius: 6 }}>{s.text}</p>}
          {s.fileName && <a className="btn btn-ghost btn-sm" href={`/api/v1/submissions/${s.id}/file`}>{t('as.download')} {s.fileName}</a>}
          <div className="row" style={{ gap: '.5rem', alignItems: 'flex-end', marginTop: '.6rem' }}>
            <div className="field" style={{ margin: 0, width: 110 }}><label htmlFor={`m-${s.id}`}>{t('ex.marks')}</label><input id={`m-${s.id}`} type="number" min={0} max={a?.maxMarks} value={x.m} onChange={(e) => setV({ ...v, [s.id]: { ...x, m: e.target.value } })} /></div>
            <div className="field grow" style={{ margin: 0 }}><label htmlFor={`f-${s.id}`}>{t('ex.feedback')}</label><input id={`f-${s.id}`} value={x.f} onChange={(e) => setV({ ...v, [s.id]: { ...x, f: e.target.value } })} /></div>
            <button className="btn btn-primary btn-sm" onClick={() => mark(s, false)}>{t('as.saveMark')}</button>
            <button className="btn btn-ghost btn-sm" onClick={() => mark(s, true)}>{t('as.return')}</button>
          </div>
        </section>); })}
    </State>
    {node}
  </>);
}
export default function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params); const t = useT();
  return <PortalShell title={t('nav.assignments')} actions={<Link className="btn btn-ghost btn-sm" href="/admin/assignments">{t('actions.back')}</Link>}><Submissions id={id} /></PortalShell>;
}
