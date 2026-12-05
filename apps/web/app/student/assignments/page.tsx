'use client';
import { useState } from 'react';
import { useLocale, useT } from '@/lib/i18n';
import { api, errorMessage } from '@/lib/api';
import { PortalShell } from '@/components/Portal';
import { useConfirm, useToast } from '@/components/Ui';
import { useLoad, State } from '@/components/Views';

function Item({ a, reload }: { a: any; reload: () => void }) {
  const t = useT(); const l = useLocale(); const toast = useToast(); const { ask, node } = useConfirm();
  const s = a.submission; const [text, setText] = useState<string>(s?.text ?? ''); const [busy, setBusy] = useState(false);
  const past = new Date(a.dueAt) < new Date();
  const editable = !s || s.status === 'DRAFT' || s.status === 'RETURNED' || (s.status === 'SUBMITTED' && a.allowResubmit);
  const canEdit = editable && (!past || s?.status === 'RETURNED');
  const when = (d: string) => new Date(d).toLocaleString(l === 'si' ? 'si-LK' : 'en-LK', { timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short' });
  async function run(fn: () => Promise<unknown>, ok: string) { setBusy(true); try { await fn(); toast(true, ok); reload(); } catch (e) { toast(false, errorMessage(e, t)); } setBusy(false); }
  const saveDraft = () => run(() => api(`/assignments/${a.id}/submission`, { method: 'PUT', body: { text: text || null } }), t('as.draftSaved'));
  async function upload(f: File) { const fd = new FormData(); fd.append('file', f); await run(() => api(`/assignments/${a.id}/submission/file`, { method: 'POST', body: fd }), t('as.uploaded')); }
  async function submit() {
    if (!(await ask(t('as.confirmSubmit'), false))) return;
    await run(async () => { await api(`/assignments/${a.id}/submission`, { method: 'PUT', body: { text: text || null } }); await api(`/assignments/${a.id}/submit`, { method: 'POST' }); }, t('as.submitted'));
  }
  return (
    <section className="card">
      <div className="card-h"><h2>{l === 'si' ? a.titleSi || a.titleEn : a.titleEn}</h2><span className={`chip ${s?.status === 'MARKED' ? 'chip-ok' : s?.status === 'SUBMITTED' ? 'chip-ok' : past ? 'chip-bad' : 'chip-warn'}`}>{s ? t(`as.ss.${s.status}`) : past ? t('as.missed') : t('as.todo')}</span></div>
      <p className="muted" style={{ margin: 0 }}>{l === 'si' ? a.class?.nameSi || a.class?.nameEn : a.class?.nameEn} · {t('as.dueOn', { when: when(a.dueAt) })} · {t('as.outOf', { n: a.maxMarks })}</p>
      {a.instructions && <p style={{ whiteSpace: 'pre-wrap' }}>{a.instructions}</p>}
      {a.hasAttachment && <a className="btn btn-ghost btn-sm" href={`/api/v1/assignments/${a.id}/attachment`}>{t('as.download')}</a>}
      {s?.marks != null && <p style={{ fontSize: '1.05rem' }}><b>{s.marks} / {a.maxMarks}</b></p>}
      {s?.feedback && <div className="alert">{s.feedback}</div>}
      {canEdit && <>
        <div className="field"><label htmlFor={`t-${a.id}`}>{t('as.yourAnswer')}</label><textarea id={`t-${a.id}`} rows={5} value={text} onChange={(e) => setText(e.target.value)} /></div>
        <div className="field"><label htmlFor={`u-${a.id}`}>{t('as.uploadFile')}</label><input id={`u-${a.id}`} type="file" accept=".pdf,.doc,.docx,.jpg,.jpeg,.png" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />{s?.fileName && <small className="muted">{t('as.current', { name: s.fileName })}</small>}</div>
        <div className="row"><button className="btn btn-ghost btn-sm" disabled={busy} onClick={saveDraft}>{t('as.saveDraft')}</button><button className="btn btn-primary btn-sm" disabled={busy || (!text.trim() && !s?.fileName)} onClick={submit}>{t('as.submit')}</button></div>
      </>}
      {node}
    </section>
  );
}
function List() {
  const t = useT(); const { data, loading, error, reload } = useLoad<any[]>('/me/assignments');
  return <State loading={loading} error={error} empty={!data?.length} emptyText={t('as.none')}><div style={{ display: 'grid', gap: '1rem' }}>{data?.map((a) => <Item key={a.id} a={a} reload={reload} />)}</div></State>;
}
export default function Page() { const t = useT(); return <PortalShell title={t('nav.assignments')} roles={['STUDENT']}><List /></PortalShell>; }
