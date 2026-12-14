'use client';
import { useEffect, useRef, useState } from 'react';
import { useLocale, useT, pick } from '@/lib/i18n';
import { api, errorMessage } from '@/lib/api';
import { uploadLessonVideo } from '@/lib/videoUpload';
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
  const t = useT(); const [state, setState] = useState<string | null>(null); const [pct, setPct] = useState<number | null>(null);
  const ctl = useRef<AbortController | null>(null);
  useEffect(() => () => ctl.current?.abort(), []);
  const upload = async (f: File | undefined) => {
    if (!f) return;
    if (!['video/mp4', 'video/webm', 'video/quicktime'].includes(f.type)) { setState(t('lms.videoType')); return; }
    ctl.current = new AbortController(); setState(t('lms.uploading')); setPct(0);
    try { await uploadLessonVideo(lessonId, f, (x) => setPct(Math.round(x * 100)), ctl.current.signal); setState(t('lms.uploaded')); onDone(); }
    catch (e) { setState((e as Error).name === 'AbortError' ? t('lms.uploadPaused') : errorMessage(e, t)); }
    finally { ctl.current = null; setPct(null); }
  };
  return (
    <span className="row" style={{ flexWrap: 'wrap', gap: '.5rem' }}>
      <label className="btn btn-ghost btn-sm" style={{ cursor: 'pointer' }}>{t('lms.uploadVideo')}<input type="file" accept="video/mp4,video/webm,video/quicktime" className="sr-only" disabled={pct !== null} onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ''; }} /></label>
      {pct !== null && <><progress max={100} value={pct} aria-label={t('lms.uploading')} style={{ width: 140 }} /><span className="muted">{pct}%</span><button type="button" className="btn btn-ghost btn-sm" onClick={() => ctl.current?.abort()}>{t('lms.pauseUpload')}</button></>}
      {state && <span role="status" className="muted">{state}</span>}
    </span>
  );
}

function CourseDetails({ id, data, onSaved }: { id: string; data: any; onSaved: () => void }) {
  const t = useT();
  const [form, setForm] = useState<any>({});
  const [teachers, setTeachers] = useState<any[]>([]);
  const [grades, setGrades] = useState<any[]>([]);
  const [teacherIds, setTeacherIds] = useState<string[]>([]);
  const [gradeIds, setGradeIds] = useState<string[]>([]);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    setForm({
      titleEn: data.titleEn ?? '', titleSi: data.titleSi ?? '', slug: data.slug ?? '',
      category: data.category ?? '', shortDescriptionEn: data.shortDescriptionEn ?? '', shortDescriptionSi: data.shortDescriptionSi ?? '',
      fullDescriptionEn: data.fullDescriptionEn ?? '', fullDescriptionSi: data.fullDescriptionSi ?? '',
      durationTextEn: data.durationTextEn ?? '', durationTextSi: data.durationTextSi ?? '',
      ageRange: data.ageRange ?? '', targetAudienceEn: data.targetAudienceEn ?? '', targetAudienceSi: data.targetAudienceSi ?? '',
      entryRequirementsEn: data.entryRequirementsEn ?? '', entryRequirementsSi: data.entryRequirementsSi ?? '',
      objectivesEn: Array.isArray(data.objectivesEn) ? data.objectivesEn.join('\n') : '',
      objectivesSi: Array.isArray(data.objectivesSi) ? data.objectivesSi.join('\n') : '',
      syllabusEn: Array.isArray(data.syllabusEn) ? data.syllabusEn.join('\n') : '',
      syllabusSi: Array.isArray(data.syllabusSi) ? data.syllabusSi.join('\n') : '',
      courseFee: data.courseFee ?? '', registrationFee: data.registrationFee ?? '',
      status: data.status ?? (data.isPublished ? 'PUBLISHED' : 'DRAFT'), isFeatured: !!data.isFeatured,
      enrollmentOpen: !!data.enrollmentOpen, certificatesApplicable: !!data.certificatesApplicable,
      assignmentsAvailable: !!data.assignmentsAvailable, examinationsAvailable: !!data.examinationsAvailable,
      recordedLessonsAvailable: !!data.recordedLessonsAvailable,
      seoTitleEn: data.seoTitleEn ?? '', seoTitleSi: data.seoTitleSi ?? '',
      seoDescriptionEn: data.seoDescriptionEn ?? '', seoDescriptionSi: data.seoDescriptionSi ?? '',
    });
    setTeacherIds((data.courseTeachers ?? []).map((x: any) => x.teacher.id));
    setGradeIds((data.courseGrades ?? []).map((x: any) => x.grade.id));
    // Only when another course is opened: a reload after adding a lesson must not throw away what is being typed.
  }, [data.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    api<any>('/teachers').then((r) => setTeachers(r.data ?? [])).catch(() => setTeachers([]));
    api<any>('/public/catalog').then((r) => setGrades(r.data?.grades ?? [])).catch(() => setGrades([]));
  }, []);
  const set = (key: string, value: unknown) => setForm((old: any) => ({ ...old, [key]: value }));
  const save = async (event: React.FormEvent) => {
    event.preventDefault(); setErr(null);
    try {
      await api(`/courses/${id}`, {
        method: 'PATCH',
        body: {
          ...form,
          courseFee: form.courseFee === '' ? null : Number(form.courseFee),
          registrationFee: form.registrationFee === '' ? null : Number(form.registrationFee),
          objectivesEn: form.objectivesEn ? form.objectivesEn.split('\n').map((x: string) => x.trim()).filter(Boolean) : null,
          objectivesSi: form.objectivesSi ? form.objectivesSi.split('\n').map((x: string) => x.trim()).filter(Boolean) : null,
          syllabusEn: form.syllabusEn ? form.syllabusEn.split('\n').map((x: string) => x.trim()).filter(Boolean) : null,
          syllabusSi: form.syllabusSi ? form.syllabusSi.split('\n').map((x: string) => x.trim()).filter(Boolean) : null,
          isPublished: form.status === 'PUBLISHED',
        },
      });
      const changed = (now: string[], rows: any[]) => [...now].sort().join() !== rows.map((r) => r.id).sort().join();
      if (changed(teacherIds, (data.courseTeachers ?? []).map((r: any) => r.teacher))) await api(`/courses/${id}/teachers`, { method: 'PUT', body: { teacherIds } });
      if (changed(gradeIds, (data.courseGrades ?? []).map((r: any) => r.grade))) await api(`/courses/${id}/grades`, { method: 'PUT', body: { gradeIds } });
      onSaved();
    } catch (e) { setErr(errorMessage(e, t)); }
  };
  const uploadImage = async (kind: 'thumbnail' | 'cover', file?: File) => {
    if (!file) return;
    const fd = new FormData(); fd.append('file', file);
    try { await api(`/courses/${id}/images/${kind}`, { method: 'POST', body: fd }); onSaved(); }
    catch (e) { setErr(errorMessage(e, t)); }
  };
  const toggle = (ids: string[], id: string) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
  return (
    <form className="panel stack" onSubmit={save}>
      <h3 style={{ margin: 0 }}>Course details</h3>
      <div className="row">
        <div style={{ flex: '1 1 220px' }}><label>Title (English)</label><input required value={form.titleEn ?? ''} onChange={(e) => set('titleEn', e.target.value)} /></div>
        <div style={{ flex: '1 1 220px' }}><label>මාතෘකාව (සිංහල)</label><input value={form.titleSi ?? ''} onChange={(e) => set('titleSi', e.target.value)} /></div>
        <div style={{ flex: '1 1 180px' }}><label>Slug</label><input required pattern="[a-z0-9-]{3,80}" value={form.slug ?? ''} onChange={(e) => set('slug', e.target.value.toLowerCase())} /></div>
        <div style={{ flex: '1 1 180px' }}><label>Category</label><input value={form.category ?? ''} onChange={(e) => set('category', e.target.value)} /></div>
      </div>
      <div className="row">
        <div style={{ flex: '1 1 280px' }}><label>Short description (English)</label><textarea rows={3} value={form.shortDescriptionEn ?? ''} onChange={(e) => set('shortDescriptionEn', e.target.value)} /></div>
        <div style={{ flex: '1 1 280px' }}><label>කෙටි විස්තරය (සිංහල)</label><textarea rows={3} value={form.shortDescriptionSi ?? ''} onChange={(e) => set('shortDescriptionSi', e.target.value)} /></div>
      </div>
      <div className="row">
        <div style={{ flex: '1 1 280px' }}><label>Full description (English)</label><textarea rows={5} value={form.fullDescriptionEn ?? ''} onChange={(e) => set('fullDescriptionEn', e.target.value)} /></div>
        <div style={{ flex: '1 1 280px' }}><label>සම්පූර්ණ විස්තරය (සිංහල)</label><textarea rows={5} value={form.fullDescriptionSi ?? ''} onChange={(e) => set('fullDescriptionSi', e.target.value)} /></div>
      </div>
      <div className="row">
        <div style={{ flex: '1 1 220px' }}><label>Duration (English)</label><input value={form.durationTextEn ?? ''} onChange={(e) => set('durationTextEn', e.target.value)} /></div>
        <div style={{ flex: '1 1 220px' }}><label>කාලසීමාව (සිංහල)</label><input value={form.durationTextSi ?? ''} onChange={(e) => set('durationTextSi', e.target.value)} /></div>
        <div style={{ flex: '1 1 160px' }}><label>Age range</label><input value={form.ageRange ?? ''} onChange={(e) => set('ageRange', e.target.value)} /></div>
        <div style={{ flex: '1 1 160px' }}><label>Course fee (minor units)</label><input type="number" min="0" value={form.courseFee ?? ''} onChange={(e) => set('courseFee', e.target.value)} /></div>
        <div style={{ flex: '1 1 160px' }}><label>Registration fee (minor units)</label><input type="number" min="0" value={form.registrationFee ?? ''} onChange={(e) => set('registrationFee', e.target.value)} /></div>
      </div>
      <div className="row">
        <div style={{ flex: '1 1 280px' }}><label>Learning objectives (English, one per line)</label><textarea rows={5} value={form.objectivesEn ?? ''} onChange={(e) => set('objectivesEn', e.target.value)} /></div>
        <div style={{ flex: '1 1 280px' }}><label>ඉගෙනුම් අරමුණු (සිංහල, පේළියකට එකක්)</label><textarea rows={5} value={form.objectivesSi ?? ''} onChange={(e) => set('objectivesSi', e.target.value)} /></div>
      </div>
      <div className="row">
        <div style={{ flex: '1 1 280px' }}><label>Syllabus (English, one item per line)</label><textarea rows={6} value={form.syllabusEn ?? ''} onChange={(e) => set('syllabusEn', e.target.value)} /></div>
        <div style={{ flex: '1 1 280px' }}><label>විෂය නිර්දේශය (සිංහල, අයිතම එකකට පේළියක්)</label><textarea rows={6} value={form.syllabusSi ?? ''} onChange={(e) => set('syllabusSi', e.target.value)} /></div>
      </div>
      <div className="row">
        <label className="row"><input type="checkbox" checked={form.isFeatured} onChange={(e) => set('isFeatured', e.target.checked)} /> Featured</label>
        <label className="row"><input type="checkbox" checked={form.enrollmentOpen} onChange={(e) => set('enrollmentOpen', e.target.checked)} /> Enrollment open</label>
        <label className="row"><input type="checkbox" checked={form.certificatesApplicable} onChange={(e) => set('certificatesApplicable', e.target.checked)} /> Certificates applicable</label>
        <label className="row"><input type="checkbox" checked={form.assignmentsAvailable} onChange={(e) => set('assignmentsAvailable', e.target.checked)} /> Assignments</label>
        <label className="row"><input type="checkbox" checked={form.examinationsAvailable} onChange={(e) => set('examinationsAvailable', e.target.checked)} /> Examinations</label>
        <label className="row"><input type="checkbox" checked={form.recordedLessonsAvailable} onChange={(e) => set('recordedLessonsAvailable', e.target.checked)} /> Recorded lessons</label>
      </div>
      <div className="row">
        <div><label>Status</label><select value={form.status ?? 'DRAFT'} onChange={(e) => set('status', e.target.value)}><option value="DRAFT">Draft</option><option value="PUBLISHED">Published</option><option value="ARCHIVED">Archived</option></select></div>
        <div style={{ flex: '1 1 240px' }}><label>Thumbnail</label><input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => uploadImage('thumbnail', e.target.files?.[0])} /></div>
        <div style={{ flex: '1 1 240px' }}><label>Cover image</label><input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => uploadImage('cover', e.target.files?.[0])} /></div>
      </div>
      <div className="row">
        <div style={{ flex: '1 1 280px' }}><label>SEO title (English)</label><input value={form.seoTitleEn ?? ''} onChange={(e) => set('seoTitleEn', e.target.value)} /></div>
        <div style={{ flex: '1 1 280px' }}><label>SEO title (සිංහල)</label><input value={form.seoTitleSi ?? ''} onChange={(e) => set('seoTitleSi', e.target.value)} /></div>
      </div>
      <div className="row">
        <div style={{ flex: '1 1 280px' }}><label>SEO description (English)</label><textarea rows={3} value={form.seoDescriptionEn ?? ''} onChange={(e) => set('seoDescriptionEn', e.target.value)} /></div>
        <div style={{ flex: '1 1 280px' }}><label>SEO විස්තරය (සිංහල)</label><textarea rows={3} value={form.seoDescriptionSi ?? ''} onChange={(e) => set('seoDescriptionSi', e.target.value)} /></div>
      </div>
      <div className="row">
        <fieldset style={{ flex: '1 1 280px' }}>
          <legend>Assigned teachers</legend>
          {teachers.map((x) => <label key={x.id} className="row"><input type="checkbox" checked={teacherIds.includes(x.id)} onChange={() => setTeacherIds(toggle(teacherIds, x.id))} /> {x.fullName}</label>)}
        </fieldset>
        <fieldset style={{ flex: '1 1 280px' }}>
          <legend>Supported grades</legend>
          {grades.map((x) => <label key={x.id} className="row"><input type="checkbox" checked={gradeIds.includes(x.id)} onChange={() => setGradeIds(toggle(gradeIds, x.id))} /> {x.nameEn}</label>)}
        </fieldset>
      </div>
      {err && <div className="alert alert-bad" role="alert">{err}</div>}
      <button className="btn btn-primary" type="submit">Save course details</button>
    </form>
  );
}

function Editor({ id }: { id: string }) {
  const t = useT(); const l = useLocale();
  const { data, loading, error, reload } = useLoad<any>(`/courses/${id}/edit`, [id]);
  const [sec, setSec] = useState(''); const [err, setErr] = useState<string | null>(null);
  const patch = async (b: Record<string, unknown>) => { setErr(null); try { await api(`/courses/${id}`, { method: 'PATCH', body: b }); reload(); } catch (e) { setErr(errorMessage(e, t)); } };
  const addSection = async (e: React.FormEvent) => { e.preventDefault(); try { await api(`/courses/${id}/sections`, { method: 'POST', body: { titleEn: sec, sortOrder: (data?.sections.length ?? 0) + 1 } }); setSec(''); reload(); } catch (e2) { setErr(errorMessage(e2, t)); } };
  return (
    <State loading={loading && !data} error={error}>
      {data && (
        <section className="panel stack" aria-label={data.titleEn}>
          <h2 style={{ margin: 0 }}>{pick(data, 'title', l)} <small className="muted">/{data.slug}</small></h2>
          <div className="row">
            <label className="row"><input type="checkbox" checked={data.isPublished} onChange={(e) => patch({ isPublished: e.target.checked })} /> {t('lms.published')}</label>
            <label className="row"><input type="checkbox" checked={data.sequential} onChange={(e) => patch({ sequential: e.target.checked })} /> {t('lms.sequential')}</label>
            <label className="row"><input type="checkbox" checked={data.isFree} onChange={(e) => patch({ isFree: e.target.checked })} /> {t('lms.free')}</label>
          </div>
          {err && <div className="alert alert-bad" role="alert">{err}</div>}
          <CourseDetails id={id} data={data} onSaved={reload} />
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
