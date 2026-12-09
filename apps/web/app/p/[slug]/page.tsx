import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronDown, Mail, Phone } from 'lucide-react';
import { t } from '@skh/i18n';
import { getLocale, publicGet } from '@/lib/server';
import { SiteHeader, SiteFooter } from '@/components/SiteChrome';
import { contactFrom } from '@/lib/contact';

/** Pages the footer/navigation links to. A missing one shows a "being prepared" note instead of a 404. */
const KNOWN = ['about', 'faq', 'privacy', 'terms', 'refunds', 'safety', 'online-classes', 'recorded-courses', 'packages'];
interface Page {
  titleEn: string; titleSi: string | null; bodyEn: string; bodySi: string | null;
  seoTitleEn?: string | null; seoTitleSi?: string | null; seoDescEn?: string | null; seoDescSi?: string | null; heroImage?: string | null;
}

const plain = (s: string) => s.replace(/[#*_`>-]+/g, ' ').replace(/\s+/g, ' ').trim();

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const locale = await getLocale();
  const p = /^[a-z0-9-]{2,60}$/.test(slug) ? await publicGet<Page>(`/pages/${slug}`, 60) : null;
  if (!p) return KNOWN.includes(slug) ? { title: t(locale, `web.page.${slug}`), robots: { index: false } } : { title: 'Sipsara Knowledge Hub' };
  const si = locale === 'si';
  const title = (si ? p.seoTitleSi || p.seoTitleEn : p.seoTitleEn) || (si ? p.titleSi || p.titleEn : p.titleEn);
  const description = (si ? p.seoDescSi || p.seoDescEn : p.seoDescEn) || plain(si ? p.bodySi || p.bodyEn : p.bodyEn).slice(0, 160);
  return {
    title: `${title}`, description,
    alternates: { canonical: `/p/${slug}` },
    openGraph: { title, description, ...(p.heroImage ? { images: [p.heroImage] } : {}) },
  };
}

/** Inline **bold** and [text](https://… or /path) links; everything else is plain text (no HTML from the CMS). */
function Inline({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\((?:https?:\/\/|\/)[^)\s]*\))/g);
  return <>{parts.map((part, i) => {
    const b = /^\*\*(.+)\*\*$/.exec(part); if (b) return <strong key={i}>{b[1]}</strong>;
    const a = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
    if (a) return a[2].startsWith('/') ? <Link key={i} href={a[2]}>{a[1]}</Link> : <a key={i} href={a[2]} target="_blank" rel="noopener noreferrer">{a[1]}</a>;
    return part;
  })}</>;
}

type Block = { kind: 'h2' | 'h3' | 'p' | 'ul' | 'ol' | 'note'; text: string; items?: string[] };
function parse(body: string): Block[] {
  // A heading line always starts its own block, even without a blank line around it.
  const text = body.replace(/\r\n/g, '\n').replace(/^(#{2,3} .+)$/gm, '\n$1\n');
  return text.trim().split(/\r?\n(?:[ \t]*\r?\n)+/).map((block): Block => {
    const h = /^(#{2,3}) (.+)$/.exec(block.trim());
    if (h) return { kind: h[1] === '##' ? 'h2' : 'h3', text: h[2] };
    const lines = block.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.every((l) => l.startsWith('- '))) return { kind: 'ul', text: '', items: lines.map((l) => l.slice(2)) };
    if (lines.every((l) => /^\d+\. /.test(l))) return { kind: 'ol', text: '', items: lines.map((l) => l.replace(/^\d+\. /, '')) };
    if (lines.every((l) => l.startsWith('> '))) return { kind: 'note', text: lines.map((l) => l.slice(2)).join('\n') };
    return { kind: 'p', text: block.trim() };
  });
}

function Blocks({ blocks }: { blocks: Block[] }) {
  return <>{blocks.map((b, i) => {
    if (b.kind === 'h2') return <h2 key={i}>{b.text}</h2>;
    if (b.kind === 'h3') return <h3 key={i}>{b.text}</h3>;
    if (b.kind === 'ul') return <ul key={i} className="cms-list">{b.items!.map((x, j) => <li key={j}><Inline text={x} /></li>)}</ul>;
    if (b.kind === 'ol') return <ol key={i} className="cms-steps">{b.items!.map((x, j) => <li key={j}><Inline text={x} /></li>)}</ol>;
    if (b.kind === 'note') return <aside key={i} className="cms-note"><Inline text={b.text} /></aside>;
    return <p key={i} style={{ whiteSpace: 'pre-line' }}><Inline text={b.text} /></p>;
  })}</>;
}

/** FAQ: "## Topic" groups, "### Question" followed by answer blocks → accessible <details> accordions. */
function Faq({ blocks }: { blocks: Block[] }) {
  const out: React.ReactNode[] = []; let i = 0;
  while (i < blocks.length) {
    const b = blocks[i];
    if (b.kind === 'h3') {
      const answer: Block[] = []; i++;
      while (i < blocks.length && blocks[i].kind !== 'h3' && blocks[i].kind !== 'h2') answer.push(blocks[i++]);
      out.push(<details key={`q${i}`} className="cms-faq"><summary>{b.text}<ChevronDown size={18} aria-hidden /></summary><div><Blocks blocks={answer} /></div></details>);
    } else { out.push(<Blocks key={`b${i}`} blocks={[b]} />); i++; }
  }
  return <>{out}</>;
}

/** CMS-managed pages. Content comes only from Admin → Pages — nothing is invented here. */
export default async function CmsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!/^[a-z0-9-]{2,60}$/.test(slug)) notFound();
  const locale = await getLocale();
  const [page, settings] = await Promise.all([publicGet<Page>(`/pages/${slug}`, 60), publicGet<Record<string, any>>('/settings')]);
  if (!page && !KNOWN.includes(slug)) notFound();
  const si = locale === 'si';
  const body = page ? (si ? page.bodySi || page.bodyEn : page.bodyEn) : '';
  const blocks = parse(body);
  const lead = blocks[0]?.kind === 'p' ? blocks.shift()! : null;
  const c = contactFrom(settings);
  return (
    <>
      <SiteHeader locale={locale} />
      <main id="main">
        <section className="cms-hero">
          <div className="wrap cms-hero-inner">
            <div className="cms-hero-text">
              <p className="cms-kicker">Sipsara Knowledge Hub · සිප්සර</p>
              <h1>{page ? (si ? page.titleSi || page.titleEn : page.titleEn) : t(locale, `web.page.${slug}`)}</h1>
              {lead && <p className="cms-lead"><Inline text={lead.text} /></p>}
            </div>
            {page?.heroImage && (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="cms-hero-img" src={page.heroImage} alt="" loading="eager" />
            )}
          </div>
        </section>
        <section className="section">
          <div className="wrap cms-body">
            {page ? (slug === 'faq' ? <Faq blocks={blocks} /> : <Blocks blocks={blocks} />) : (
              <div className="cms-pending panel">
                <p>{t(locale, 'web.pagePending')}</p>
                <div className="row" style={{ gap: '.5rem', flexWrap: 'wrap' }}>
                  {c.phone && <a className="btn btn-ghost" href={`tel:${c.phone}`}><Phone size={16} aria-hidden />{c.phone}</a>}
                  {c.email && <a className="btn btn-ghost" href={`mailto:${c.email}`}><Mail size={16} aria-hidden />{c.email}</a>}
                  <Link className="btn btn-primary" href="/contact">{t(locale, 'nav.contact')}</Link>
                </div>
              </div>
            )}
            {page && <div className="cms-cta panel">
              <p style={{ margin: 0 }}>{t(locale, 'web.pageCta')}</p>
              <div className="row" style={{ gap: '.5rem', flexWrap: 'wrap' }}>
                <Link className="btn btn-primary" href="/register">{t(locale, 'nav.register')}</Link>
                <Link className="btn btn-ghost" href="/contact">{t(locale, 'nav.contact')}</Link>
              </div>
            </div>}
          </div>
        </section>
      </main>
      <SiteFooter locale={locale} />
    </>
  );
}
