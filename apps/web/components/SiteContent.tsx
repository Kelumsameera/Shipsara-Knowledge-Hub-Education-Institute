import { CalendarDays, MapPin } from 'lucide-react';
import { t, type Locale } from '@skh/i18n';
import { calDay, colomboYmd, time12 } from '@/lib/format';

export interface GalleryItem { id: string; kind: 'PHOTO' | 'VIDEO'; imageKey: string | null; youtubeId: string | null; captionEn: string | null; captionSi: string | null }
export interface SiteEvent {
  id: string; titleEn: string; titleSi: string | null; textEn: string | null; textSi: string | null; placeEn: string | null; placeSi: string | null;
  startsOn: string; endsOn: string | null; startTime: string | null; imageKey: string | null;
}
export const siteImage = (x: { id: string; imageKey: string | null }) => `/api/v1/public/site-image/${x.id}?k=${encodeURIComponent(x.imageKey ?? '')}`;

/** Coming events first (nearest on top), then past ones (latest on top). An event counts as coming until its last day ends. */
export function splitEvents(events: SiteEvent[], now = new Date()) {
  const today = colomboYmd(now); const last = (e: SiteEvent) => e.endsOn ?? e.startsOn;
  return { coming: events.filter((e) => last(e) >= today), past: events.filter((e) => last(e) < today).reverse() };
}

export function EventCard({ e, locale, heading: Heading = 'h2' }: { e: SiteEvent; locale: Locale; heading?: 'h2' | 'h3' }) {
  const si = locale === 'si'; const text = si ? e.textSi || e.textEn : e.textEn || e.textSi; const place = si ? e.placeSi || e.placeEn : e.placeEn || e.placeSi;
  return (
    <article className="panel event-card">
      {e.imageKey && <div className="course-image"><img src={siteImage(e)} alt="" loading="lazy" /></div>}
      <Heading>{si ? e.titleSi || e.titleEn : e.titleEn}</Heading>
      <p className="event-fact"><CalendarDays size={17} aria-hidden /><span><time dateTime={e.startsOn}>{calDay(e.startsOn, locale, 'full')}</time>{e.endsOn && e.endsOn !== e.startsOn && <> – <time dateTime={e.endsOn}>{calDay(e.endsOn, locale, 'full')}</time></>}{e.startTime && ` · ${time12(e.startTime, locale)}`}</span></p>
      {place && <p className="event-fact"><MapPin size={17} aria-hidden /><span>{place}</span></p>}
      {text && <p style={{ whiteSpace: 'pre-line' }}>{text}</p>}
    </article>
  );
}

export function GalleryGrid({ items, locale }: { items: GalleryItem[]; locale: Locale }) {
  const si = locale === 'si';
  return (
    <ul className="gallery-grid">
      {items.map((g) => {
        const caption = (si ? g.captionSi || g.captionEn : g.captionEn || g.captionSi) ?? '';
        return (
          <li key={g.id}><figure>
            {g.kind === 'VIDEO'
              ? <iframe src={`https://www.youtube-nocookie.com/embed/${g.youtubeId}`} title={caption || t(locale, 'web.galleryVideo')} loading="lazy" allow="encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
              : <a href={siteImage(g)} target="_blank" rel="noopener"><img src={siteImage(g)} alt={caption || t(locale, 'web.galleryPhoto')} loading="lazy" /></a>}
            {caption && <figcaption>{caption}</figcaption>}
          </figure></li>
        );
      })}
    </ul>
  );
}
