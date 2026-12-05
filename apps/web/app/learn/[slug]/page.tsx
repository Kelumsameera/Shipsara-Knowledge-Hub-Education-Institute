'use client';
import { use, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useLocale, useT, pick } from '@/lib/i18n';
import { api, errorMessage } from '@/lib/api';
import { PortalShell } from '@/components/Portal';
import { useLoad, State } from '@/components/Views';

function Lesson({ id, onDone }: { id: string; onDone: (cert: any) => void }) {
  const t = useT(); const l = useLocale();
  const { data, loading, error } = useLoad<any>(`/lessons/${id}`, [id]);
  const last = useRef(0); const [done, setDone] = useState(false); const [err, setErr] = useState<string | null>(null);
  useEffect(() => { setDone(!!data?.completed); }, [data]);
  const save = async (pos: number, completed = false) => {
    try { const r = await api<any>(`/lessons/${id}/progress`, { method: 'PUT', body: { positionSec: Math.floor(pos), completed } }); if (completed) { setDone(true); onDone(r.data.certificate); } }
    catch (e) { setErr(errorMessage(e, t)); }
  };
  return (
    <State loading={loading} error={error}>
      {data && (
        <article className="panel stack">
          <h2 style={{ margin: 0 }}>{pick(data, 'title', l)}</h2>
          {data.videoUrl && (
            // The URL is signed for this viewer and expires; downloads are discouraged but cannot be fully prevented.
            <video key={data.videoUrl} src={data.videoUrl} controls controlsList="nodownload" playsInline preload="metadata" style={{ width: '100%', borderRadius: 12, background: '#000' }}
              onLoadedMetadata={(e) => { if (data.positionSec) e.currentTarget.currentTime = data.positionSec; }}
              onTimeUpdate={(e) => { const p = e.currentTarget.currentTime; if (Math.abs(p - last.current) >= 15) { last.current = p; save(p); } }}
              onEnded={(e) => save(e.currentTarget.currentTime, true)} />
          )}
          {pick(data, 'body', l) && <div style={{ whiteSpace: 'pre-wrap' }}>{pick(data, 'body', l)}</div>}
          {err && <div className="alert alert-bad" role="alert">{err}</div>}
          <button className={`btn ${done ? 'btn-ghost' : 'btn-primary'}`} disabled={done} onClick={() => save(last.current, true)}>{done ? `✓ ${t('lms.done')}` : t('lms.markDone')}</button>
        </article>
      )}
    </State>
  );
}

function Course({ slug }: { slug: string }) {
  const t = useT(); const l = useLocale();
  const { data, loading, error, reload } = useLoad<any>(`/courses/${slug}/learn`, [slug]);
  const [sel, setSel] = useState<string | null>(null);
  const lessons = data?.sections.flatMap((s: any) => s.lessons) ?? [];
  useEffect(() => { if (data && !sel) setSel((lessons.find((x: any) => !x.lock && !x.completed) ?? lessons.find((x: any) => !x.lock))?.id ?? null); }, [data]); // eslint-disable-line react-hooks/exhaustive-deps
  const origin = typeof window !== 'undefined' ? location.origin : '';
  return (
    <State loading={loading} error={error}>
      {data && (
        <div className="stack">
          <h2 style={{ margin: 0 }}>{pick(data, 'title', l)}</h2>
          {data.certificate && <div className="alert alert-ok" role="status">{t('lms.certEarned', { number: data.certificate.number })} <Link href={`/verify/${data.certificate.verifyCode}`}>{t('lms.verifyLink')}</Link></div>}
          <div className="learn-grid">
            <nav aria-label={t('lms.back')} className="panel">
              {data.sections.map((s: any) => (
                <div key={s.id}><h3 style={{ fontSize: '1rem' }}>{pick(s, 'title', l)}</h3>
                  <ol style={{ paddingLeft: '1.2rem' }}>{s.lessons.map((x: any) => (
                    <li key={x.id} style={{ margin: '.4rem 0' }}>
                      {x.lock ? <span className="muted">🔒 {pick(x, 'title', l)} <small>({t(`lms.locked.${x.lock}`)})</small></span>
                        : <button className="linklike" aria-current={sel === x.id} onClick={() => setSel(x.id)} style={{ fontWeight: sel === x.id ? 700 : 400 }}>{x.completed ? '✓ ' : ''}{pick(x, 'title', l)}{x.isPreview && !data.entitled ? ` · ${t('lms.preview')}` : ''}</button>}
                    </li>))}</ol></div>))}
            </nav>
            <div>{sel && <Lesson id={sel} onDone={() => reload()} />}</div>
          </div>
          <p className="muted" style={{ fontSize: '.8rem' }}>{origin && data.certificate ? `${origin}/verify/${data.certificate.verifyCode}` : ''}</p>
        </div>
      )}
    </State>
  );
}
export default function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params); const t = useT();
  return <PortalShell title={t('nav.recordedCourses')} roles={['STUDENT']}><Course slug={slug} /></PortalShell>;
}
