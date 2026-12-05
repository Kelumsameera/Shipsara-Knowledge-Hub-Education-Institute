'use client';
import { useState } from 'react';
import { useT } from '@/lib/i18n';
import { api, errorMessage } from '@/lib/api';
import { PortalShell } from '@/components/Portal';
import { useLoad, State } from '@/components/Views';

const SLUGS = ['about', 'faq', 'privacy', 'terms', 'refunds', 'safety', 'online-classes', 'recorded-courses', 'packages'];
const EMPTY = { titleEn: '', titleSi: '', bodyEn: '', bodySi: '', isPublished: false };

function Pages() {
  const t = useT();
  const { data, loading, error, reload } = useLoad<any[]>('/admin/cms/pages');
  const [slug, setSlug] = useState('about'); const [f, setF] = useState<any>(null); const [msg, setMsg] = useState('');
  const current = f ?? { ...EMPTY, ...(data?.find((p) => p.slug === slug) ?? {}) };
  const set = (k: string) => (e: any) => setF({ ...current, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  async function save() {
    try { await api(`/admin/cms/pages/${slug}`, { method: 'PUT', body: { titleEn: current.titleEn, titleSi: current.titleSi || null, bodyEn: current.bodyEn, bodySi: current.bodySi || null, isPublished: current.isPublished } }); setMsg(t('web.saved')); setF(null); reload(); }
    catch (e) { setMsg(errorMessage(e, t)); }
  }
  return (
    <State loading={loading} error={error}>
      <div className="panel stack">
        <div className="row">{SLUGS.map((s) => <button key={s} className={`btn btn-sm ${s === slug ? 'btn-primary' : 'btn-ghost'}`} onClick={() => { setSlug(s); setF(null); setMsg(''); }}>{s}{data?.find((p) => p.slug === s)?.isPublished ? ' ✓' : ''}</button>)}</div>
        {msg && <div className="alert alert-ok" role="status">{msg}</div>}
        <div className="field"><label htmlFor="te">{t('web.pageTitle')} (English)</label><input id="te" value={current.titleEn} onChange={set('titleEn')} /></div>
        <div className="field"><label htmlFor="ts">{t('web.pageTitle')} (සිංහල)</label><input id="ts" lang="si" value={current.titleSi ?? ''} onChange={set('titleSi')} /></div>
        <div className="field"><label htmlFor="be">{t('web.pageBody')} (English)</label><textarea id="be" rows={10} value={current.bodyEn} onChange={set('bodyEn')} /></div>
        <div className="field"><label htmlFor="bs">{t('web.pageBody')} (සිංහල)</label><textarea id="bs" lang="si" rows={10} value={current.bodySi ?? ''} onChange={set('bodySi')} /></div>
        <label className="check"><input type="checkbox" checked={!!current.isPublished} onChange={set('isPublished')} /> {t('web.publish')}</label>
        <div><button className="btn btn-primary" onClick={save} disabled={!current.titleEn}>{t('actions.save')}</button> <a className="btn btn-ghost" href={`/p/${slug}`} target="_blank" rel="noreferrer">/p/{slug}</a></div>
      </div>
    </State>
  );
}
export default function Page() { const t = useT(); return <PortalShell title={t('web.pagesAdmin')}><Pages /></PortalShell>; }
