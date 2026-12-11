'use client';
// Help Center administration. Every action is authorised and audited by the API (docs.manage);
// this page only hides controls the user cannot use.
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Eye, History, Pencil, Plus } from 'lucide-react';
import { HELP_CONTEXTS, PERMISSIONS, SYSTEM_ROLES } from '@skh/config';
import { useLocale, useT, pick } from '@/lib/i18n';
import { api, ApiError, errorMessage } from '@/lib/api';
import { PortalShell } from '@/components/Portal';
import { Dialog, Input, Select, Textarea, useConfirm, useToast } from '@/components/Ui';

type Status = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
interface Row { id: string; slug: string; kind: string; status: Status; visibility: string; roles: string[]; titleEn: string; titleSi: string; sortOrder: number; version: number; updatedAt: string; category: { slug: string; titleEn: string; titleSi: string } | null }
interface Cat { id: string; slug: string; titleEn: string; titleSi: string; descEn: string | null; descSi: string | null; icon: string | null; sortOrder: number; _count?: { articles: number } }
interface Full {
  id?: string; slug: string; categoryId: string | null; kind: string; visibility: string; roles: string[]; permissions: string[];
  titleEn: string; titleSi: string; summaryEn: string | null; summarySi: string | null; bodyEn: string; bodySi: string;
  tags: string[]; keywords: string[]; contextKeys: string[]; related: string[]; sortOrder: number; status?: Status; version?: number;
  revisions?: { id: string; version: number; note: string | null; createdAt: string }[];
}
const EMPTY: Full = { slug: '', categoryId: null, kind: 'ARTICLE', visibility: 'RESTRICTED', roles: [], permissions: [], titleEn: '', titleSi: '', summaryEn: '', summarySi: '', bodyEn: '', bodySi: '', tags: [], keywords: [], contextKeys: [], related: [], sortOrder: 100 };
const list = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);
const TONE: Record<Status, string> = { DRAFT: 'chip-warn', PUBLISHED: 'chip-ok', ARCHIVED: '' };

function useErr() {
  const t = useT();
  return useCallback((ex: unknown) => ex instanceof ApiError && ['SLUG_TAKEN', 'HELP_TRANSLATION_MISSING'].includes(ex.code) ? t(`hc.adm.err.${ex.code}`) : errorMessage(ex, t), [t]);
}

export default function Page() {
  const t = useT();
  return <PortalShell title={t('hc.adm.title')} subtitle={t('hc.adm.lead')}><Docs /></PortalShell>;
}

function Docs() {
  const t = useT(); const l = useLocale(); const toast = useToast(); const err = useErr();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [cats, setCats] = useState<Cat[]>([]);
  const [filter, setFilter] = useState<'' | Status>('');
  const [edit, setEdit] = useState<Full | null>(null);
  const [cat, setCat] = useState<Cat | null>(null);
  const load = useCallback(() => {
    api<Row[]>(`/admin/help/articles${filter ? `?status=${filter}` : ''}`).then((r) => setRows(r.data)).catch((ex) => { setRows([]); toast(false, err(ex)); });
    api<Cat[]>('/admin/help/categories').then((r) => setCats(r.data)).catch(() => setCats([]));
  }, [filter, toast, err]);
  useEffect(() => { load(); }, [load]);
  async function open(id: string) {
    try { setEdit((await api<Full>(`/admin/help/articles/${id}`)).data); } catch (ex) { toast(false, err(ex)); }
  }
  return <>
    <div className="row" style={{ marginBottom: '1rem' }}>
      <div className="seg" role="tablist">{(['', 'DRAFT', 'PUBLISHED', 'ARCHIVED'] as const).map((s) => <button key={s || 'all'} type="button" role="tab" aria-selected={filter === s} className={`btn btn-sm ${filter === s ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setFilter(s)}>{s ? t(`hc.adm.status.${s}`) : t('hc.adm.all')}</button>)}</div>
      <span style={{ flex: 1 }} />
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCat({ id: '', slug: '', titleEn: '', titleSi: '', descEn: '', descSi: '', icon: '', sortOrder: 100 })}><Plus size={15} aria-hidden />{t('hc.adm.newCategory')}</button>
      <button type="button" className="btn btn-primary btn-sm" onClick={() => setEdit({ ...EMPTY })} data-testid="doc-new"><Plus size={15} aria-hidden />{t('hc.adm.newArticle')}</button>
    </div>
    <div className="card" style={{ overflowX: 'auto' }}>
      {rows === null ? <p className="muted">{t('hc.loading')}</p> : <table className="doc-table">
        <thead><tr><th>{t('hc.adm.titleEn')}</th><th>{t('hc.adm.category')}</th><th>{t('hc.adm.kind')}</th><th>{t('hc.adm.visibility')}</th><th>{t('dt.status')}</th><th>{t('hc.adm.version')}</th><th aria-label={t('dt.actions')} /></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.id}>
          <td><b>{pick(r, 'title', l)}</b><br /><code className="muted">{r.slug}</code></td>
          <td>{r.category ? pick(r.category, 'title', l) : '—'}</td>
          <td>{t(`hc.kinds.${r.kind}`)}</td>
          <td>{t(`hc.adm.vis.${r.visibility}`)}{r.roles.length > 0 && <><br /><small className="muted">{r.roles.join(', ')}</small></>}</td>
          <td><span className={`chip ${TONE[r.status]}`}>{t(`hc.adm.status.${r.status}`)}</span></td>
          <td>{r.version}</td>
          <td className="row" style={{ gap: '.3rem', justifyContent: 'flex-end' }}>
            {r.status === 'PUBLISHED' && <Link className="icon-btn" href={`/help/${r.slug}`} aria-label={t('hc.adm.view')} title={t('hc.adm.view')}><Eye size={16} aria-hidden /></Link>}
            <button type="button" className="icon-btn" onClick={() => open(r.id)} aria-label={t('hc.adm.editArticle')} title={t('hc.adm.editArticle')}><Pencil size={16} aria-hidden /></button>
          </td>
        </tr>)}</tbody></table>}
    </div>
    <h2 className="help-h2" style={{ marginTop: '1.5rem' }}>{t('hc.adm.categories')}</h2>
    <div className="help-grid">{cats.map((c) => <button type="button" key={c.id} className="help-card" onClick={() => setCat(c)} style={{ textAlign: 'start' }}><span><b>{pick(c, 'title', l)}</b><small><code>{c.slug}</code> · {c._count?.articles ?? 0}</small></span></button>)}</div>
    {edit && <Editor initial={edit} cats={cats} onClose={() => setEdit(null)} onSaved={(f) => { setEdit(f); load(); }} />}
    {cat && <CategoryEditor initial={cat} onClose={() => setCat(null)} onSaved={() => { setCat(null); load(); }} />}
  </>;
}

function Editor({ initial, cats, onClose, onSaved }: { initial: Full; cats: Cat[]; onClose: () => void; onSaved: (f: Full) => void }) {
  const t = useT(); const toast = useToast(); const err = useErr(); const confirm = useConfirm();
  const [f, setF] = useState<Full>(initial);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ en: string; si: string } | null>(null);
  const set = <K extends keyof Full>(k: K, v: Full[K]) => setF((x) => ({ ...x, [k]: v }));
  const body = () => ({
    slug: f.slug.trim(), categoryId: f.categoryId || null, kind: f.kind, visibility: f.visibility,
    roles: f.visibility === 'RESTRICTED' ? f.roles : [], permissions: f.visibility === 'RESTRICTED' ? f.permissions : [],
    titleEn: f.titleEn, titleSi: f.titleSi, summaryEn: f.summaryEn || null, summarySi: f.summarySi || null, bodyEn: f.bodyEn, bodySi: f.bodySi,
    tags: f.tags, keywords: f.keywords.map((k) => k.toLowerCase()), contextKeys: f.contextKeys, related: f.related, sortOrder: Number(f.sortOrder) || 0,
    ...(note.trim() ? { note: note.trim() } : {}),
  });
  async function save(e?: React.FormEvent) {
    e?.preventDefault(); setBusy(true); setError(null);
    try {
      const r = await api<Full>(f.id ? `/admin/help/articles/${f.id}` : '/admin/help/articles', { method: f.id ? 'PUT' : 'POST', body: body() });
      const full = (await api<Full>(`/admin/help/articles/${r.data.id}`)).data;
      setNote(''); toast(true, t('hc.adm.saved')); onSaved(full); setF(full);
    } catch (ex) { setError(err(ex)); } finally { setBusy(false); }
  }
  async function status(s: Status) {
    if (!f.id) return;
    setBusy(true); setError(null);
    try { await api(`/admin/help/articles/${f.id}/status`, { method: 'POST', body: { status: s } }); const full = (await api<Full>(`/admin/help/articles/${f.id}`)).data; toast(true, t('hc.adm.statusSaved')); onSaved(full); setF(full); }
    catch (ex) { setError(err(ex)); } finally { setBusy(false); }
  }
  async function restore(id: string, v: number) {
    if (!f.id || !(await confirm.ask(t('hc.adm.confirmRestore', { v }), false))) return;
    try { await api(`/admin/help/articles/${f.id}/restore/${id}`, { method: 'POST' }); const full = (await api<Full>(`/admin/help/articles/${f.id}`)).data; toast(true, t('hc.adm.restored')); onSaved(full); setF(full); }
    catch (ex) { toast(false, err(ex)); }
  }
  async function showPreview() {
    if (preview) { setPreview(null); return; }
    try {
      const [en, si] = await Promise.all([f.bodyEn, f.bodySi].map((b) => api<{ html: string }>('/admin/help/preview', { method: 'POST', body: { body: b } })));
      setPreview({ en: en.data.html, si: si.data.html });
    } catch (ex) { toast(false, err(ex)); }
  }
  const toggle = (k: 'roles' | 'permissions' | 'contextKeys', v: string) => set(k, f[k].includes(v) ? f[k].filter((x) => x !== v) : [...f[k], v]);
  return <Dialog open onClose={onClose} wide drawer title={f.id ? `${t('hc.adm.editArticle')} · v${f.version}` : t('hc.adm.newArticle')}
    footer={<>
      {f.id && f.status !== 'PUBLISHED' && <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => status('PUBLISHED')} data-testid="doc-publish">{t('hc.adm.publish')}</button>}
      {f.id && f.status !== 'DRAFT' && <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => status('DRAFT')}>{t('hc.adm.toDraft')}</button>}
      {f.id && f.status !== 'ARCHIVED' && <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => status('ARCHIVED')}>{t('hc.adm.archive')}</button>}
      <button type="button" className="btn btn-ghost" onClick={showPreview}><Eye size={15} aria-hidden />{preview ? t('hc.adm.hidePreview') : t('hc.adm.preview')}</button>
      <button type="submit" form="doc-f" className="btn btn-primary" disabled={busy} data-testid="doc-save">{t('actions.save')}</button>
    </>}>
    {confirm.node}
    {f.status && <p><span className={`chip ${TONE[f.status]}`}>{t(`hc.adm.status.${f.status}`)}</span></p>}
    {error && <div className="alert alert-bad" role="alert">{error}</div>}
    <form id="doc-f" className="form-grid doc-editor" onSubmit={save}>
      <Input label={t('hc.adm.slug')} hint={t('hc.adm.slugHint')} value={f.slug} onChange={(e) => set('slug', e.target.value)} required pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={80} />
      <Select label={t('hc.adm.category')} value={f.categoryId ?? ''} onChange={(e) => set('categoryId', e.target.value || null)} options={[['', t('hc.adm.noCategory')], ...cats.map((c) => [c.id, `${c.titleEn} / ${c.titleSi}`] as [string, string])]} />
      <Select label={t('hc.adm.kind')} value={f.kind} onChange={(e) => set('kind', e.target.value)} options={(['ARTICLE', 'FAQ', 'RELEASE_NOTE'] as const).map((k) => [k, t(`hc.kinds.${k}`)])} />
      <Input label={t('hc.adm.order')} type="number" min={0} value={String(f.sortOrder)} onChange={(e) => set('sortOrder', Number(e.target.value))} />
      <Input label={t('hc.adm.titleEn')} value={f.titleEn} onChange={(e) => set('titleEn', e.target.value)} required maxLength={160} />
      <Input label={t('hc.adm.titleSi')} value={f.titleSi} onChange={(e) => set('titleSi', e.target.value)} required maxLength={160} lang="si" />
      <Input label={t('hc.adm.summaryEn')} value={f.summaryEn ?? ''} onChange={(e) => set('summaryEn', e.target.value)} maxLength={400} />
      <Input label={t('hc.adm.summarySi')} value={f.summarySi ?? ''} onChange={(e) => set('summarySi', e.target.value)} maxLength={400} lang="si" />
      <div className="span-2"><Textarea label={t('hc.adm.bodyEn')} value={f.bodyEn} onChange={(e) => set('bodyEn', e.target.value)} rows={14} /></div>
      <div className="span-2"><Textarea label={t('hc.adm.bodySi')} value={f.bodySi} onChange={(e) => set('bodySi', e.target.value)} rows={14} lang="si" /></div>
      {preview && <div className="span-2 doc-preview"><div className="help-body" dangerouslySetInnerHTML={{ __html: preview.en }} /><hr /><div className="help-body" lang="si" dangerouslySetInnerHTML={{ __html: preview.si }} /></div>}
      <Select label={t('hc.adm.visibility')} value={f.visibility} onChange={(e) => set('visibility', e.target.value)} options={(['PUBLIC', 'SIGNED_IN', 'RESTRICTED'] as const).map((v) => [v, t(`hc.adm.vis.${v}`)])} />
      <Input label={t('hc.adm.note')} value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />
      {f.visibility === 'RESTRICTED' && <>
        <fieldset className="span-2 sch-fieldset"><legend>{t('hc.adm.roles')}</legend><div className="row">{Object.keys(SYSTEM_ROLES).map((r) => <label key={r} className="check"><input type="checkbox" checked={f.roles.includes(r)} onChange={() => toggle('roles', r)} /> {r}</label>)}</div></fieldset>
        <fieldset className="span-2 sch-fieldset"><legend>{t('hc.adm.permissions')}</legend><div className="row">{PERMISSIONS.map((p) => <label key={p} className="check"><input type="checkbox" checked={f.permissions.includes(p)} onChange={() => toggle('permissions', p)} /> <code>{p}</code></label>)}</div></fieldset>
      </>}
      <fieldset className="span-2 sch-fieldset"><legend>{t('hc.adm.contexts')}</legend><div className="row">{Object.keys(HELP_CONTEXTS).map((k) => <label key={k} className="check"><input type="checkbox" checked={f.contextKeys.includes(k)} onChange={() => toggle('contextKeys', k)} /> <code>{k}</code></label>)}</div></fieldset>
      <Input label={t('hc.adm.tags')} hint={t('hc.adm.listHint')} value={f.tags.join(', ')} onChange={(e) => set('tags', list(e.target.value))} />
      <Input label={t('hc.adm.keywords')} hint={t('hc.adm.listHint')} value={f.keywords.join(', ')} onChange={(e) => set('keywords', list(e.target.value))} />
      <div className="span-2"><Input label={t('hc.adm.related')} hint={t('hc.adm.listHint')} value={f.related.join(', ')} onChange={(e) => set('related', list(e.target.value))} /></div>
    </form>
    {f.revisions && f.revisions.length > 0 && <section style={{ marginTop: '1rem' }}><h3 className="help-h3"><History size={16} aria-hidden />{t('hc.adm.revisions')}</h3>
      <ul className="doc-revs">{f.revisions.map((r) => <li key={r.id} className="row" style={{ gap: '.5rem' }}><b>v{r.version}</b><span className="muted">{new Date(r.createdAt).toLocaleString('en-LK', { timeZone: 'Asia/Colombo' })}</span>{r.note && <span>{r.note}</span>}
        {r.version !== f.version && <button type="button" className="btn btn-ghost btn-sm" onClick={() => restore(r.id, r.version)}>{t('hc.adm.restore')}</button>}</li>)}</ul></section>}
  </Dialog>;
}

function CategoryEditor({ initial, onClose, onSaved }: { initial: Cat; onClose: () => void; onSaved: () => void }) {
  const t = useT(); const err = useErr(); const toast = useToast();
  const [c, setC] = useState(initial); const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof Cat>(k: K, v: Cat[K]) => setC((x) => ({ ...x, [k]: v }));
  async function save(e: React.FormEvent) {
    e.preventDefault(); setError(null);
    const body = { slug: c.slug.trim(), titleEn: c.titleEn, titleSi: c.titleSi, descEn: c.descEn || null, descSi: c.descSi || null, icon: c.icon || null, sortOrder: Number(c.sortOrder) || 0 };
    try { await api(c.id ? `/admin/help/categories/${c.id}` : '/admin/help/categories', { method: c.id ? 'PUT' : 'POST', body }); toast(true, t('hc.adm.saved')); onSaved(); }
    catch (ex) { setError(err(ex)); }
  }
  return <Dialog open onClose={onClose} title={c.id ? t('hc.adm.editCategory') : t('hc.adm.newCategory')}
    footer={<><button type="button" className="btn btn-ghost" onClick={onClose}>{t('actions.cancel')}</button><button type="submit" form="cat-f" className="btn btn-primary">{t('actions.save')}</button></>}>
    {error && <div className="alert alert-bad" role="alert">{error}</div>}
    <form id="cat-f" className="form-grid" onSubmit={save}>
      <Input label={t('hc.adm.slug')} hint={t('hc.adm.slugHint')} value={c.slug} onChange={(e) => set('slug', e.target.value)} required pattern="[a-z0-9]+(-[a-z0-9]+)*" />
      <Input label={t('hc.adm.order')} type="number" min={0} value={String(c.sortOrder)} onChange={(e) => set('sortOrder', Number(e.target.value))} />
      <Input label={t('hc.adm.titleEn')} value={c.titleEn} onChange={(e) => set('titleEn', e.target.value)} required />
      <Input label={t('hc.adm.titleSi')} value={c.titleSi} onChange={(e) => set('titleSi', e.target.value)} required lang="si" />
      <Input label={t('hc.adm.descEn')} value={c.descEn ?? ''} onChange={(e) => set('descEn', e.target.value)} />
      <Input label={t('hc.adm.descSi')} value={c.descSi ?? ''} onChange={(e) => set('descSi', e.target.value)} lang="si" />
      <Input label={t('hc.adm.icon')} value={c.icon ?? ''} onChange={(e) => set('icon', e.target.value)} />
    </form>
  </Dialog>;
}
