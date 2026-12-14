import type { Metadata } from 'next';
import { t } from '@skh/i18n';
import { getLocale, publicFetch } from '@/lib/server';
import { SiteHeader, SiteFooter } from '@/components/SiteChrome';
import { PageHero } from '@/components/PageHero';
import { LoadProblem } from '@/components/LoadProblem';
import { GalleryGrid, type GalleryItem } from '@/components/SiteContent';

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  const { data } = await publicFetch<GalleryItem[]>('/gallery');
  return { title: t(locale, 'web.galleryTitle'), description: t(locale, 'web.galleryLead'), alternates: { canonical: '/gallery' }, ...(data && !data.length ? { robots: { index: false } } : {}) };
}

/** Photos and videos the institute published. Staff confirm permission for every photo before it is saved. */
export default async function GalleryPage() {
  const locale = await getLocale();
  const { data, failed } = await publicFetch<GalleryItem[]>('/gallery');
  return (
    <>
      <SiteHeader locale={locale} />
      <main id="main">
        <PageHero title={t(locale, 'web.galleryTitle')} lead={t(locale, 'web.galleryLead')} />
        <section className="section"><div className="wrap">
          {failed ? <LoadProblem locale={locale} /> : data?.length ? <GalleryGrid items={data} locale={locale} /> : <p className="panel cms-pending">{t(locale, 'web.galleryNone')}</p>}
        </div></section>
      </main>
      <SiteFooter locale={locale} />
    </>
  );
}
