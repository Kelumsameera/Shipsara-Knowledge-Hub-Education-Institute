import { notFound } from 'next/navigation';
import { t } from '@skh/i18n';
import { getLocale, publicGet } from '@/lib/server';
import { SiteHeader, SiteFooter } from '@/components/SiteChrome';

const KNOWN = ['about', 'faq', 'privacy', 'terms', 'refunds', 'safety', 'online-classes', 'recorded-courses', 'packages'];
interface Page { titleEn: string; titleSi: string | null; bodyEn: string; bodySi: string | null }

/** CMS-managed pages. Content comes only from the admin CMS — nothing is invented here. */
export default async function CmsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!/^[a-z0-9-]{2,60}$/.test(slug)) notFound();
  const locale = await getLocale();
  const page = await publicGet<Page>(`/pages/${slug}`);
  if (!page && !KNOWN.includes(slug)) notFound();
  const si = locale === 'si';
  const body = page ? (si ? page.bodySi || page.bodyEn : page.bodyEn) : '';
  return (
    <>
      <SiteHeader locale={locale} />
      <main id="main" className="section"><div className="wrap" style={{ maxWidth: 760 }}>
        {page ? (<>
          <h1>{si ? page.titleSi || page.titleEn : page.titleEn}</h1>
          {body.split(/\n{2,}/).map((para, i) => <p key={i} style={{ whiteSpace: 'pre-line' }}>{para}</p>)}
        </>) : <p className="alert alert-warn">{t(locale, 'web.pageMissing')}</p>}
      </div></main>
      <SiteFooter locale={locale} />
    </>
  );
}
