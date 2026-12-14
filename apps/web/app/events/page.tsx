import type { Metadata } from 'next';
import Link from 'next/link';
import { t } from '@skh/i18n';
import { getLocale, publicFetch } from '@/lib/server';
import { SITE_URL } from '@/lib/siteUrl';
import { SiteHeader, SiteFooter } from '@/components/SiteChrome';
import { PageHero } from '@/components/PageHero';
import { LoadProblem } from '@/components/LoadProblem';
import { JsonLd, PROVIDER } from '@/components/JsonLd';
import { EventCard, siteImage, splitEvents, type SiteEvent } from '@/components/SiteContent';

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  const { data } = await publicFetch<SiteEvent[]>('/events');
  return { title: t(locale, 'web.eventsTitle'), description: t(locale, 'web.eventsLead'), alternates: { canonical: '/events' }, ...(data && !data.length ? { robots: { index: false } } : {}) };
}

const eventLd = (e: SiteEvent) => ({
  '@context': 'https://schema.org', '@type': 'EducationEvent', name: e.titleEn, organizer: PROVIDER,
  startDate: e.startTime ? `${e.startsOn}T${e.startTime}:00+05:30` : e.startsOn, ...(e.endsOn ? { endDate: e.endsOn } : {}),
  ...(e.placeEn ? { location: { '@type': 'Place', name: e.placeEn, address: e.placeEn } } : {}),
  ...(e.textEn ? { description: e.textEn } : {}), ...(e.imageKey ? { image: `${SITE_URL}${siteImage(e)}` } : {}),
});

/** Events the institute entered under Website → Gallery and events. */
export default async function EventsPage() {
  const locale = await getLocale();
  const { data, failed } = await publicFetch<SiteEvent[]>('/events');
  const { coming, past } = splitEvents(data ?? []);
  return (
    <>
      <SiteHeader locale={locale} />
      <main id="main">
        <PageHero title={t(locale, 'web.eventsTitle')} lead={t(locale, 'web.eventsLead')} />
        <section className="section"><div className="wrap">
          {failed ? <LoadProblem locale={locale} /> : <>
            {coming.length ? <div className="grid">{coming.map((e) => <EventCard key={e.id} e={e} locale={locale} />)}</div>
              : <div className="panel cms-pending"><p>{t(locale, 'web.eventsNone')}</p><Link className="btn btn-primary" href="/classes">{t(locale, 'web.findClass')}</Link></div>}
            {past.length > 0 && <><h2 style={{ marginTop: '2.5rem' }}>{t(locale, 'web.eventsPast')}</h2><div className="grid">{past.map((e) => <EventCard key={e.id} e={e} locale={locale} heading="h3" />)}</div></>}
          </>}
        </div></section>
      </main>
      <SiteFooter locale={locale} />
      {coming.map((e) => <JsonLd key={e.id} data={eventLd(e)} />)}
    </>
  );
}
