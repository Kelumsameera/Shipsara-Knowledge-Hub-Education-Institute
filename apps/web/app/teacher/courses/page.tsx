'use client';
import { useState } from 'react';
import { useLocale, useT, pick } from '@/lib/i18n';
import { api, errorMessage } from '@/lib/api';
import { PortalShell } from '@/components/Portal';
import { useLoad, State } from '@/components/Views';

function LessonForm({ sectionId, onAdded }: { sectionId: string; onAdded: () => void }) {
  const t = useT(); const [titleEn, setTitle] = useState(''); const [bodyEn, setEn] = useState(''); const [bodySi, setSi] = useState(''); const [isPreview, setPreview] = useState(false); const [err, setErr] = useState<string | null>(null);
  const add = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(null);
    try { await api('/lessons', { method: 'POST', body: { sectionId, titleEn, bodyEn: bodyEn || null, bodySi: bodySi || null, isPreview, sortOrder: Date.now() % 1_000_000 } }); setTitle(''); setEn(''); setSi(''); onAdded(); }
    catch (e2) { setErr(errorMessage(e2, t)); }
  };
  return (
    <form className="stack" onSubmit={add} style={{ borderTop: '1px dashed #d9cff0', paddingTop: '.75rem' }}>
      <div><label htmlFor={`lt-${sectionId}`}>{t('lms.title')}</label><input id={`lt-${sectionId}`} required value={titleEn} onChange={(e) => setTitle(e.target.value)} /></div>
      <div><label htmlFor={`le-${sectionId}`}>{t('lms.notesEn')}</label><textarea id={`le-${sectionId}`} rows={3} value={bodyEn} onChange={(e) => setEn(e.target.value)} /></div>
      <div><label htmlFor={`ls-${sectionId}`}>{t('lms.notesSi')}</label><textarea id={`ls-${sectionId}`} rows={3} value={bodySi} onChange={(e) => setSi(e.target.value)} /></div>
      <label className="row"><input type="checkbox" checked={isPreview} onChange={(e) => setPreview(e.target.checked)} /> {t('lms.preview')}</label>
      {err && <div className="alert alert-bad" role="alert">{err}</div>}
      <button className="btn btn-ghost btn-sm">{t('lms.addLesson')}</button>
    </form>
  );
}

function VideoUpload({ lessonId, onDone }: { lessonId: string; onDone: () => void }) {
  const t = useT(); const [state, setState] = useState<string | null>(null);
  const upload = async (f: File | undefined) => {
    if (!f) return; setState(t('lms.uploading'));
    const fd = new FormData(); fd.append('file', f);
    try { await api(`/lessons/${lessonId}/video`, { method: 'POST', body: fd }); setState(t('lms.uploaded')); onDone(); }
    catch (e) { setState(errorMessage(e, t)); }
  };
  return <label className="btn btn-ghost btn-sm" style={{ cursor: 'pointer' }}>{t('lms.uploadVideo')}<input type="file" accept="video/mp4,video/webm,video/quicktime" className="sr-only" onChange={(e) => upload(e.target.files?.[0])} />{state && <span role="status" className="muted"> · {state}</span>}</label>;
}

function Editor({ id }: { id: string }) {
  const t = useT(); const l = useLocale();
  const { data, loading, error, reload } = useLoad<any>(`/courses/${id}/edit`, [id]);
  const [sec, setSec] = useState(''); const [err, setErr] = useState<string | null>(null);
  const patch = async (b: Record<string, unknown>) => { setErr(null); try { await api(`/courses/${id}`, { method: 'PATCH', body: b }); reload(); } catch (e) { setErr(errorMessage(e, t)); } };
  const addSection = async (e: React.FormEvent) => { e.preventDefault(); try { await api(`/courses/${id}/sections`, { method: 'POST', body: { titleEn: sec, sortOrder: (data?.sections.length ?? 0) + 1 } }); setSec(''); reload(); } catch (e2) { setErr(errorMessage(e2, t)); } };
  return (
    <State loading={loading} error={error}>
      {data && (
        <section className="panel stack" aria-label={data.titleEn}>
          <h2 style={{ margin: 0 }}>{pick(data, 'title', l)} <small className="muted">/{data.slug}</small></h2>
          <div className="row">
            <label className="row"><input type="checkbox" checked={data.isPublished} onChange={(e) => patch({ isPublished: e.target.checked })} /> {t('lms.published')}</label>
            <label className="row"><input type="checkbox" checked={data.sequential} onChange={(e) => patch({ sequential: e.target.checked })} /> {t('lms.sequential')}</label>
            <label className="row"><input type="checkbox" checked={data.isFree} onChange={(e) => patch({ isFree: e.target.checked })} /> {t('lms.free')}</label>
          </div>
          {err && <div className="alert alert-bad" role="alert">{err}</div>}
          {data.sections.map((s: any) => (
            <div key={s.id} className="panel stack" style={{ background: 'var(--lavender, #F5F0FF)' }}>
              <h3 style={{ margin: 0 }}>{pick(s, 'title', l)}</h3>
              <ol className="stack" style={{ paddingLeft: '1.2rem' }}>{s.lessons.map((x: any) => (
                <li key={x.id} className="row" style={{ justifyContent: 'space-between' }}>
                  <span>{pick(x, 'title', l)}{x.isPreview ? ` · ${t('lms.preview')}` : ''} <small className="muted">{x.videoAsset ? `🎬 ${(Number(x.videoAsset.sizeBytes) / 1048576).toFixed(1)} MB` : t('lms.noVideo')}</small></span>
                  <VideoUpload lessonId={x.id} onDone={reload} />
                </li>))}</ol>
              <LessonForm sectionId={s.id} onAdded={reload} />
            </div>
          ))}
          <form className="row" onSubmit={addSection}><div style={{ flex: '1 1 240px' }}><label htmlFor="sec">{t('lms.section')}</label><input id="sec" required value={sec} onChange={(e) => setSec(e.target.value)} /></div><button className="btn btn-primary" style={{ alignSelf: 'flex-end' }}>{t('lms.addSection')}</button></form>
        </section>
      )}
    </State>
  );
}

function Authoring() {
  const t = useT(); const l = useLocale();
  const { data, loading, error, reload } = useLoad<any[]>('/courses/manage');
  const [sel, setSel] = useState<string | null>(null);
  const [title, setTitle] = useState(''); const [titleSi, setTitleSi] = useState(''); const [slug, setSlug] = useState(''); const [err, setErr] = useState<string | null>(null);
  const create = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(null);
    try { const r = await api<any>('/courses', { method: 'POST', body: { titleEn: title, titleSi: titleSi || null, slug } }); setTitle(''); setTitleSi(''); setSlug(''); reload(); setSel(r.data.id); }
    catch (e2) { setErr(errorMessage(e2, t)); }
  };
  return (
    <div className="stack">
      <State loading={loading} error={error}>
        <div className="row">{data?.map((c) => <button key={c.id} className={`btn btn-sm ${sel === c.id ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setSel(c.id)}>{pick(c, 'title', l)}{c.isPublished ? '' : ' (draft)'}</button>)}</div>
      </State>
      {sel && <Editor id={sel} />}
      <form className="panel stack" onSubmit={create} aria-labelledby="nc-h">
        <h2 id="nc-h">{t('lms.newCourse')}</h2>
        <div className="row">
          <div style={{ flex: '1 1 220px' }}><label htmlFor="ct">{t('lms.title')} (English)</label><input id="ct" required value={title} onChange={(e) => { setTitle(e.target.value); if (!slug) setSlug(''); }} /></div>
          <div style={{ flex: '1 1 220px' }}><label htmlFor="cts">{t('lms.title')} (සිංහල)</label><input id="cts" value={titleSi} onChange={(e) => setTitleSi(e.target.value)} /></div>
          <div style={{ flex: '1 1 200px' }}><label htmlFor="cs">{t('lms.slug')}</label><input id="cs" required pattern="[a-z0-9-]{3,80}" value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase())} placeholder="grade-11-maths" /></div>
        </div>
        {err && <div className="alert alert-bad" role="alert">{err}</div>}
        <button className="btn btn-primary">{t('lms.newCourse')}</button>
      </form>
    </div>
  );
}
export default function Page() { const t = useT(); return <PortalShell title={t('lms.authoring')}><Authoring /></PortalShell>; }
