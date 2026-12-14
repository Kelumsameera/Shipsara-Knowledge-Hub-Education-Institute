import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Mail, Phone } from 'lucide-react';
import { t } from '@skh/i18n';
import { getLocale, publicFetch, publicGet } from '@/lib/server';
import { SiteHeader, SiteFooter } from '@/components/SiteChrome';
import { Blocks, Faq, Inline, faqItems, parse, plain } from '@/components/CmsText';
import { openGraph } from '@/lib/og';
import { JsonLd, breadcrumbs } from '@/components/JsonLd';
import { LoadProblem } from '@/components/LoadProblem';
import { contactFrom } from '@/lib/contact';

/** Pages the footer/navigation links to. A missing one shows a "being prepared" note instead of a 404. */
const KNOWN = ['about', 'faq', 'privacy', 'terms', 'refunds', 'safety', 'online-classes', 'recorded-courses', 'packages', 'facilities', 'achievements', 'testimonials'];
interface Page {
  titleEn: string; titleSi: string | null; bodyEn: string; bodySi: string | null;
  seoTitleEn?: string | null; seoTitleSi?: string | null; seoDescEn?: string | null; seoDescSi?: string | null; heroImage?: string | null;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const locale = await getLocale();
  const { data: p, failed } = /^[a-z0-9-]{2,60}$/.test(slug) ? await publicFetch<Page>(`/pages/${slug}`, 60) : { data: null, failed: false };
  // Only a page that really does not exist asks search engines to forget it; a short API outage must not.
  if (!p && failed) return { title: KNOWN.includes(slug) ? t(locale, `web.page.${slug}`) : undefined, alternates: { canonical: `/p/${slug}` } };
  if (!p) return KNOWN.includes(slug) ? { title: t(locale, `web.page.${slug}`), robots: { index: false } } : { title: 'Sipsara Knowledge Hub' };
  const si = locale === 'si';
  const title = (si ? p.seoTitleSi || p.seoTitleEn : p.seoTitleEn) || (si ? p.titleSi || p.titleEn : p.titleEn);
  const description = (si ? p.seoDescSi || p.seoDescEn : p.seoDescEn) || plain(si ? p.bodySi || p.bodyEn : p.bodyEn).slice(0, 160);
  return {
    title: `${title}`, description,
    alternates: { canonical: `/p/${slug}` },
    openGraph: openGraph({ title, description, image: p.heroImage }),
  };
}

/** CMS-managed pages. Content comes only from Admin → Pages — nothing is invented here. */
export default async function CmsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!/^[a-z0-9-]{2,60}$/.test(slug)) notFound();
  const locale = await getLocale();
  const [{ data: page, failed }, settings] = await Promise.all([publicFetch<Page>(`/pages/${slug}`, 60), publicGet<Record<string, any>>('/settings')]);
  if (!page && !failed && !KNOWN.includes(slug)) notFound();
  const si = locale === 'si';
  const body = page ? (si ? page.bodySi || page.bodyEn : page.bodyEn) : '';
  const title = page ? (si ? page.titleSi || page.titleEn : page.titleEn) : KNOWN.includes(slug) ? t(locale, `web.page.${slug}`) : 'Sipsara Knowledge Hub';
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
              <p className="cms-kicker">Sipsara Knowledge Hub · සිප්සාරා</p>
              <h1>{title}</h1>
              {lead && <p className="cms-lead"><Inline text={lead.text} /></p>}
            </div>
            {page?.heroImage && (
              <img className="cms-hero-img" src={page.heroImage} alt="" loading="eager" />
            )}
          </div>
        </section>
        <section className="section">
          <div className="wrap cms-body">
            {page ? (slug === 'faq' ? <Faq blocks={blocks} /> : <Blocks blocks={blocks} />) : failed ? <LoadProblem locale={locale} /> : (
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
      {page && <JsonLd data={breadcrumbs([[t(locale, 'nav.home'), '/'], [title, `/p/${slug}`]])} />}
      {page && slug === 'faq' && <JsonLd data={{ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faqItems(body).map((q) => ({ '@type': 'Question', name: q.question, acceptedAnswer: { '@type': 'Answer', text: q.answer } })) }} />}
    </>
  );
}
