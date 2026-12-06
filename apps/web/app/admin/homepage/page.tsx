'use client';

import { useState } from 'react';
import { PortalShell } from '@/components/Portal';
import { State, useLoad } from '@/components/Views';
import { api, errorMessage } from '@/lib/api';
import { useT } from '@/lib/i18n';

const EMPTY = { titleEn: '', titleSi: '', bodyEn: '', bodySi: '', isPublished: false };

export default function Page() {
  const t = useT(); const { data, loading, error, reload } = useLoad<any[]>('/admin/cms/pages'); const [draft, setDraft] = useState<any | null>(null); const [message, setMessage] = useState('');
  const current = draft ?? { ...EMPTY, ...(data?.find((p) => p.slug === 'home') ?? {}) };
  const set = (key: string) => (e: any) => setDraft({ ...current, [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  async function save() {
    try { await api('/admin/cms/pages/home', { method: 'PUT', body: { titleEn: current.titleEn, titleSi: current.titleSi || null, bodyEn: current.bodyEn, bodySi: current.bodySi || null, isPublished: current.isPublished } }); setDraft(null); setMessage(t('web.saved')); reload(); }
    catch (e) { setMessage(errorMessage(e, t)); }
  }
  return <PortalShell title={t('ui.n.homepage')} subtitle={t('web.pagesAdmin')}><State loading={loading} error={error}><div className="card stack">
    {message && <div className="alert alert-ok" role="status">{message}</div>}
    <div className="field"><label htmlFor="home-title-en">{t('web.pageTitle')} (English)</label><input id="home-title-en" value={current.titleEn} onChange={set('titleEn')} /></div>
    <div className="field"><label htmlFor="home-title-si">{t('web.pageTitle')} (සිංහල)</label><input id="home-title-si" value={current.titleSi ?? ''} onChange={set('titleSi')} /></div>
    <div className="field"><label htmlFor="home-body-en">{t('web.pageBody')} (English)</label><textarea id="home-body-en" rows={5} value={current.bodyEn} onChange={set('bodyEn')} /></div>
    <div className="field"><label htmlFor="home-body-si">{t('web.pageBody')} (සිංහල)</label><textarea id="home-body-si" rows={5} value={current.bodySi ?? ''} onChange={set('bodySi')} /></div>
    <label className="check"><input type="checkbox" checked={!!current.isPublished} onChange={set('isPublished')} /> {t('web.publish')}</label>
    <button className="btn btn-primary" onClick={save} disabled={!current.titleEn}>{t('actions.save')}</button>
  </div></State></PortalShell>;
}
