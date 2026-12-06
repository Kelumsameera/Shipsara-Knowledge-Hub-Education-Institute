import { notFound } from 'next/navigation';
import { t } from '@skh/i18n';
import { getLocale, publicGet } from '@/lib/server';
import { SiteHeader, SiteFooter } from '@/components/SiteChrome';

const KNOWN = ['about', 'faq', 'privacy', 'terms', 'refunds', 'safety', 'online-classes', 'recorded-courses', 'packages'];
interface Page { titleEn: string; titleSi: string | null; bodyEn: string; bodySi: string | null }

function AboutBody({ body }: { body: string }) {
  return body.trim().split(/\r?\n(?:[ \t]*\r?\n)+/).map((block, index) => {
    const heading = /^(#{2,3}) (.+)$/.exec(block);
    if (heading) {
      const Heading = heading[1] === '##' || index === 0 ? 'h2' : 'h3';
      return <Heading key={index}>{heading[2]}</Heading>;
    }
    const lines = block.split(/\r?\n/);
    if (lines.every((line) => line.startsWith('- '))) {
      return <ul key={index}>{lines.map((line, item) => <li key={item}>{line.slice(2)}</li>)}</ul>;
    }
    const emphasis = /^\*\*(.+)\*\*$/.exec(block);
    return <p key={index} style={{ whiteSpace: 'pre-line' }}>{emphasis ? <strong>{emphasis[1]}</strong> : block}</p>;
  });
}

/** CMS-managed pages. Content comes only from the admin CMS — nothing is invented here. */
export default async function CmsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!/^[a-z0-9-]{2,60}$/.test(slug)) notFound();
  const locale = await getLocale();
  const page = await publicGet<Page>(`/pages/${slug}`, slug === 'about' ? 0 : 60);
  if (!page && !KNOWN.includes(slug)) notFound();
  const si = locale === 'si';
  const body = page ? (si ? page.bodySi || page.bodyEn : page.bodyEn) : '';
  return (
    <>
      <SiteHeader locale={locale} />
      <main id="main" className="section"><div className="wrap" style={{ maxWidth: 760 }}>
        {page ? (<>
          <h1>{si ? page.titleSi || page.titleEn : page.titleEn}</h1>
          {slug === 'about' ? <AboutBody body={body} /> : body.split(/\n{2,}/).map((para, i) => <p key={i} style={{ whiteSpace: 'pre-line' }}>{para}</p>)}
        </>) : <p className="alert alert-warn">{t(locale, 'web.pageMissing')}</p>}
      </div></main>
      <SiteFooter locale={locale} />
    </>
  );
}
