'use client';
// Help Center UI. The API decides what each reader may see (drafts and restricted articles are filtered on the
// server); article HTML comes only from the server's sanitising Markdown renderer.
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { BookOpen, Download, FileText, HelpCircle, LifeBuoy, Lock, Megaphone, MessageCircleQuestion, Search, X } from 'lucide-react';
import { messages } from '@skh/i18n';
import { api, ApiError, errorMessage, fetchPrivateBlob } from '@/lib/api';
import { useLocale, useT, pick } from '@/lib/i18n';
import { useToast } from '@/components/Ui';

export interface HelpListItem {
  id: string; slug: string; kind: 'ARTICLE' | 'FAQ' | 'RELEASE_NOTE'; titleEn: string; titleSi: string;
  summaryEn: string | null; summarySi: string | null; tags: string[]; updatedAt: string; publishedAt: string | null;
  category: { slug: string; titleEn: string; titleSi: string } | null;
}
interface Category { slug: string; titleEn: string; titleSi: string; descEn: string | null; descSi: string | null; icon: string | null; count: number }
interface Rendered { html: string; headings: { level: number; id: string; text: string }[] }
interface Article extends Omit<HelpListItem, 'id'> { htmlEn: Rendered; htmlSi: Rendered; related: HelpListItem[]; version: number }
interface Manual { key: string; titleEn: string; titleSi: string; restricted: boolean; files: { name: string; bytes: number }[] }

const fmtDate = (s: string, l: string) => new Date(s).toLocaleDateString(l === 'si' ? 'si-LK' : 'en-LK', { timeZone: 'Asia/Colombo', dateStyle: 'medium' });

/** Signed-in state is only a UI hint here; the API enforces visibility on its own. */
function useSignedIn() {
  const [s, setS] = useState(false);
  useEffect(() => { try { setS(localStorage.getItem('skh_signed_in') === '1'); } catch { /* private mode */ } }, []);
  return s;
}

/** Small (?) button next to a page title. Resolves the screen's article through the API so visibility is respected. */
export function HelpButton({ ctx }: { ctx: string }) {
  const t = useT();
  return <Link href={`/help/context/${ctx}`} className="icon-btn help-btn" aria-label={t('hc.openHelp')} title={t('hc.openHelp')} data-help-context={ctx}>
    <HelpCircle size={18} aria-hidden />
  </Link>;
}

export function ArticleCard({ a }: { a: HelpListItem }) {
  const l = useLocale();
  const Icon = a.kind === 'FAQ' ? MessageCircleQuestion : a.kind === 'RELEASE_NOTE' ? Megaphone : FileText;
  return <Link href={`/help/${a.slug}`} className="help-card">
    <Icon size={18} aria-hidden className="help-card-icon" />
    <span><b>{pick(a, 'title', l)}</b>{pick(a, 'summary', l) && <small>{pick(a, 'summary', l)}</small>}</span>
  </Link>;
}

function SearchBox({ initial = '' }: { initial?: string }) {
  const t = useT(); const router = useRouter(); const [q, setQ] = useState(initial);
  return <form role="search" className="help-search" onSubmit={(e) => { e.preventDefault(); router.push(q.trim() ? `/help?q=${encodeURIComponent(q.trim())}` : '/help'); }}>
    <Search size={18} aria-hidden />
    <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('hc.searchPlaceholder')} aria-label={t('hc.search')} maxLength={80} />
    {q && <button type="button" className="icon-btn" aria-label={t('dt.clear')} onClick={() => { setQ(''); router.push('/help'); }}><X size={16} aria-hidden /></button>}
    <button type="submit" className="btn btn-primary btn-sm">{t('hc.search')}</button>
  </form>;
}

export function HelpCenter({ q = '', category }: { q?: string; category?: string }) {
  const t = useT(); const l = useLocale(); const signedIn = useSignedIn();
  const [cats, setCats] = useState<Category[] | null>(null);
  const [items, setItems] = useState<HelpListItem[] | null>(null);
  useEffect(() => {
    const qs = new URLSearchParams(); if (q) qs.set('q', q); if (category) qs.set('category', category);
    api<HelpListItem[]>(`/help/articles?${qs}`).then((r) => setItems(r.data)).catch(() => setItems([]));
    api<Category[]>('/help/categories').then((r) => setCats(r.data)).catch(() => setCats([]));
  }, [q, category]);
  const cat = cats?.find((c) => c.slug === category);
  const articles = (items ?? []).filter((a) => a.kind === 'ARTICLE');
  const faqs = (items ?? []).filter((a) => a.kind === 'FAQ');
  const notes = (items ?? []).filter((a) => a.kind === 'RELEASE_NOTE');
  return <div className="help">
    <div className="help-hero">
      <p className="cms-kicker"><LifeBuoy size={16} aria-hidden /> {t('hc.title')}</p>
      <h1>{cat ? pick(cat, 'title', l) : t('hc.title')}</h1>
      <p>{cat ? pick(cat, 'desc', l) : t('hc.lead')}</p>
      <SearchBox initial={q} />
      <nav className="help-links" aria-label={t('hc.title')}>
        {(q || category) && <Link href="/help">← {t('hc.back')}</Link>}
        <Link href="/help/downloads"><Download size={15} aria-hidden />{t('hc.downloads')}</Link>
        {signedIn && <Link href="/help/tour"><BookOpen size={15} aria-hidden />{t('hc.tour.menu')}</Link>}
      </nav>
      {!signedIn && <p className="help-note"><Lock size={14} aria-hidden /> {t('hc.signInForMore')} <Link href="/login?next=/help">{t('nav.login')}</Link></p>}
    </div>
    {items === null ? <p className="muted">{t('hc.loading')}</p> : q ? (
      <section aria-live="polite"><h2 className="help-h2">{t('hc.results', { n: items.length })}</h2>
        {items.length ? <div className="help-grid">{items.map((a) => <ArticleCard key={a.id} a={a} />)}</div> : <p className="muted">{t('hc.noResults')}</p>}
      </section>
    ) : <>
      {!category && cats && cats.length > 0 && <section><h2 className="help-h2">{t('hc.categories')}</h2>
        <div className="help-grid">{cats.map((c) => <Link key={c.slug} href={`/help/category/${c.slug}`} className="help-card help-cat">
          <BookOpen size={18} aria-hidden className="help-card-icon" /><span><b>{pick(c, 'title', l)}</b><small>{pick(c, 'desc', l)}</small><small className="help-count">{t('hc.articles', { n: c.count })}</small></span>
        </Link>)}</div></section>}
      {category && <section><div className="help-grid">{articles.map((a) => <ArticleCard key={a.id} a={a} />)}</div></section>}
      {!category && faqs.length > 0 && <section><h2 className="help-h2">{t('hc.faq')}</h2><div className="help-grid">{faqs.map((a) => <ArticleCard key={a.id} a={a} />)}</div></section>}
      {!category && notes.length > 0 && <section><h2 className="help-h2">{t('hc.releaseNotes')}</h2><div className="help-grid">{notes.map((a) => <ArticleCard key={a.id} a={a} />)}</div></section>}
    </>}
  </div>;
}

export function HelpArticleView({ slug }: { slug: string }) {
  const t = useT(); const l = useLocale();
  const [a, setA] = useState<Article | null | undefined>(undefined);
  useEffect(() => { api<Article>(`/help/articles/${encodeURIComponent(slug)}`).then((r) => setA(r.data)).catch(() => setA(null)); }, [slug]);
  if (a === undefined) return <div className="help"><p className="muted">{t('hc.loading')}</p></div>;
  if (a === null) return <div className="help"><div className="help-hero"><h1>{t('hc.notFound')}</h1><p>{t('hc.notFoundText')}</p><SearchBox /><p><Link href="/help">← {t('hc.back')}</Link></p></div></div>;
  const r = l === 'si' ? a.htmlSi : a.htmlEn;
  const toc = r.headings.filter((h) => h.level === 2);
  return <div className="help help-article-wrap">
    <nav className="crumbs-help" aria-label="breadcrumb"><Link href="/help">{t('hc.title')}</Link>{a.category && <> / <Link href={`/help/category/${a.category.slug}`}>{pick(a.category, 'title', l)}</Link></>}</nav>
    <div className="help-article-grid">
      <article className="help-article" lang={l}>
        <p className="chip">{t(`hc.kinds.${a.kind}`)}</p>
        {/* HTML produced by @skh/config renderMarkdown on the server: input fully escaped, only whitelisted tags emitted. */}
        <div className="help-body" dangerouslySetInnerHTML={{ __html: r.html }} />
        <p className="muted help-updated">{t('hc.updated', { date: fmtDate(a.updatedAt, l) })}</p>
      </article>
      <aside className="help-aside">
        {toc.length > 1 && <nav className="card"><h2 className="help-h3">{t('hc.onThisPage')}</h2><ul>{toc.map((h) => <li key={h.id}><a href={`#${h.id}`}>{h.text}</a></li>)}</ul></nav>}
        {a.related.length > 0 && <nav className="card"><h2 className="help-h3">{t('hc.related')}</h2><ul>{a.related.map((x) => <li key={x.slug}><Link href={`/help/${x.slug}`}>{pick(x, 'title', l)}</Link></li>)}</ul></nav>}
      </aside>
    </div>
  </div>;
}

/** Resolves a (?) context key to the article this user may read, then replaces the URL. */
export function HelpContextRedirect({ ctx }: { ctx: string }) {
  const t = useT(); const router = useRouter(); const [missing, setMissing] = useState(false);
  useEffect(() => { api<{ slug: string }>(`/help/context/${encodeURIComponent(ctx)}`).then((r) => router.replace(`/help/${r.data.slug}`)).catch(() => setMissing(true)); }, [ctx, router]);
  return <div className="help"><div className="help-hero"><h1>{t('hc.title')}</h1><p>{missing ? t('hc.contextMissing') : t('hc.loading')}</p>{missing && <SearchBox />}</div></div>;
}

const kb = (n: number) => n > 1_048_576 ? `${(n / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
export function HelpDownloads() {
  const t = useT(); const l = useLocale(); const toast = useToast(); const signedIn = useSignedIn();
  const [list, setList] = useState<Manual[] | null>(null);
  useEffect(() => { api<Manual[]>('/help/downloads').then((r) => setList(r.data)).catch(() => setList([])); }, []);
  async function get(m: Manual, name: string) {
    try {
      // Restricted manuals go through the authenticated fetch so the session cookie (and refresh) is used.
      const blob = m.restricted ? await fetchPrivateBlob(`/help/downloads/${name}`) : await fetch(`/api/v1/help/downloads/${name}`).then((r) => { if (!r.ok) throw new ApiError(r.status, `HTTP_${r.status}`); return r.blob(); });
      const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = `sipsara-${name}`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (ex) { toast(false, errorMessage(ex, t)); }
  }
  return <div className="help">
    <div className="help-hero"><p className="cms-kicker"><Download size={16} aria-hidden /> {t('hc.title')}</p><h1>{t('hc.downloads')}</h1><p>{t('hc.downloadsLead')}</p>
      <nav className="help-links"><Link href="/help">← {t('hc.back')}</Link></nav>
      {!signedIn && <p className="help-note"><Lock size={14} aria-hidden /> {t('hc.signInForMore')} <Link href="/login?next=/help/downloads">{t('nav.login')}</Link></p>}
    </div>
    {list === null ? <p className="muted">{t('hc.loading')}</p> : list.length === 0 ? <p className="muted">{t('hc.noDownloads')}</p> :
      <div className="help-grid">{list.map((m) => <div key={m.key} className="card help-manual">
        <h2 className="help-h3">{pick(m, 'title', l)} {m.restricted && <span className="chip"><Lock size={12} aria-hidden />{t('hc.restricted')}</span>}</h2>
        {m.files.length === 0 ? <p className="muted">{t('hc.notBuilt')}</p> : <ul className="help-files">{m.files.map((f) => {
          const [, lang, ext] = f.name.split('.');
          return <li key={f.name}><button type="button" className="btn btn-ghost btn-sm" onClick={() => get(m, f.name)}><Download size={14} aria-hidden />{ext.toUpperCase()} · {lang === 'si' ? t('hc.langSi') : t('hc.langEn')} <small>({kb(f.bytes)})</small></button></li>;
        })}</ul>}
      </div>)}</div>}
  </div>;
}

// ── Onboarding ─────────────────────────────────────────────────────────────
type Step = { t: string; b: string; href: string };
const FINANCE_ROLES = ['ACCOUNTANT', 'RECEPTIONIST'];
export function tourFor(role: string, locale: 'si' | 'en'): Step[] {
  const o = messages[locale].onb as unknown as Record<string, Step[]>;
  if (role === 'STUDENT') return o.student;
  if (role === 'PARENT') return o.parent;
  if (role === 'TEACHER' || role === 'ASSISTANT_TEACHER') return o.teacher;
  if (FINANCE_ROLES.includes(role)) return o.finance;
  return o.staff;
}
type OnbState = { role: string; status: 'NEW' | 'ACTIVE' | 'COMPLETED' | 'SKIPPED' | 'DISMISSED'; step: number };

/** Optional tour card on the portal home page. It only ever writes the user's own OnboardingState. */
export function OnboardingCard({ role }: { role: string }) {
  const t = useT(); const l = useLocale();
  const [s, setS] = useState<OnbState | null>(null);
  useEffect(() => { api<OnbState>('/me/onboarding').then((r) => setS(r.data)).catch(() => setS(null)); }, []);
  const steps = useMemo(() => tourFor(role, l), [role, l]);
  const save = useCallback(async (status: OnbState['status'], step: number) => {
    setS((x) => (x ? { ...x, status, step } : x));
    try { await api('/me/onboarding', { method: 'PUT', body: { status, step } }); } catch { /* UI state only */ }
  }, []);
  if (!s || (s.status !== 'NEW' && s.status !== 'ACTIVE')) return null;
  const i = Math.min(s.step, steps.length - 1); const st = steps[i]!;
  return <section className="card onb" aria-labelledby="onb-h" data-testid="onboarding">
    <div className="onb-head"><h2 id="onb-h"><BookOpen size={18} aria-hidden /> {t('hc.tour.title')}</h2><span className="muted">{t('hc.tour.stepOf', { n: i + 1, total: steps.length })}</span>
      <button type="button" className="icon-btn" aria-label={t('hc.tour.dismiss')} title={t('hc.tour.dismiss')} onClick={() => save('DISMISSED', i)}><X size={16} aria-hidden /></button></div>
    <h3>{st.t}</h3><p>{st.b}</p>
    <div className="row onb-actions">
      <Link className="btn btn-ghost btn-sm" href={st.href} onClick={() => save('ACTIVE', i)}>{t('hc.tour.open')}</Link>
      <span className="spacer" />
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => save('SKIPPED', i)}>{t('hc.tour.skip')}</button>
      {i > 0 && <button type="button" className="btn btn-ghost btn-sm" onClick={() => save('ACTIVE', i - 1)}>{t('hc.tour.back')}</button>}
      {i < steps.length - 1 ? <button type="button" className="btn btn-primary btn-sm" onClick={() => save('ACTIVE', i + 1)}>{t('hc.tour.next')}</button>
        : <button type="button" className="btn btn-primary btn-sm" onClick={() => save('COMPLETED', i)}>{t('hc.tour.finish')}</button>}
    </div>
  </section>;
}

export function TourSettings() {
  const t = useT(); const toast = useToast(); const router = useRouter();
  const [s, setS] = useState<OnbState | null | undefined>(undefined);
  useEffect(() => { api<OnbState>('/me/onboarding').then((r) => setS(r.data)).catch(() => setS(null)); }, []);
  async function restart() {
    try { const r = await api<OnbState>('/me/onboarding', { method: 'PUT', body: { status: 'ACTIVE', step: 0 } }); setS(r.data); toast(true, t('hc.tour.restarted')); }
    catch (ex) { toast(false, errorMessage(ex, t)); }
  }
  return <div className="help"><div className="help-hero"><p className="cms-kicker"><BookOpen size={16} aria-hidden /> {t('hc.title')}</p><h1>{t('hc.tour.menu')}</h1><p>{t('hc.tour.lead')}</p>
    {s === null ? <p className="help-note"><Lock size={14} aria-hidden /> {t('hc.signInForMore')} <Link href="/login?next=/help/tour">{t('nav.login')}</Link></p>
      : s && <><p><span className="chip">{t(`hc.tour.status.${s.status}`)}</span></p>
        <div className="row" style={{ gap: '.5rem', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-primary" onClick={restart} data-testid="tour-restart">{t('hc.tour.restart')}</button>
          <button type="button" className="btn btn-ghost" onClick={() => router.push('/help')}>← {t('hc.back')}</button>
        </div></>}
  </div></div>;
}
