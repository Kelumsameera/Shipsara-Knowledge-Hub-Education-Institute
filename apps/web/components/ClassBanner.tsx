import Image from 'next/image';
import { BookOpenText, FlaskConical, GraduationCap, Languages, Monitor, Shapes, type LucideIcon } from 'lucide-react';

interface BannerClass { id: string; imageKey?: string | null; code: string; schedules: { dayOfWeek: number; startTime: string; endTime: string }[]; nameEn: string; nameSi: string | null; subject: { code?: string; nameEn: string; nameSi: string }; grade: { nameEn: string; nameSi: string } | null }

/**
 * Finished artwork for one class. The day and time are part of the picture, so it is used only while the
 * timetable still says the same; after a change the drawn banner below takes over.
 */
const BY_CODE: Record<string, { file: string; times: string; ratio?: string }> = {
  'KDL-ENG-1-2': { file: 'english-grade-1-2', times: '2 14:30-16:30' },
  'KDL-ENG-3-4': { file: 'english-grade-3-4', times: '3 14:30-16:30' },
  'KDL-ENG-5': { file: 'english-grade-5', times: '0 12:00-14:00' },
  'KDL-ENG-6-8': { file: 'english-grade-6-8', times: '5 14:30-16:30' },
  'KDL-ENG-9': { file: 'english-grade-9', times: '4 14:30-16:30', ratio: '16 / 9' },
  'KDL-ENG-10-11': { file: 'english-grade-10-11', times: '3 17:00-20:00,6 17:00-20:00' },
};
const timesOf = (c: BannerClass) => c.schedules.map((s) => `${s.dayOfWeek} ${s.startTime}-${s.endTime}`).sort().join(',');

/** Finished artwork that already carries its own title. */
const READY: { match: RegExp; src: string }[] = [
  { match: /ms office/i, src: '/course-banners/ms-office-multimedia.webp' },
  { match: /little coder/i, src: '/course-banners/little-coder.webp' },
];
/** Photo and icon per subject. `photo` is the CSS class that frames the picture; `logo` adds the logo where the photo has none. */
const STYLE: Record<string, { icon: LucideIcon; src: string; photo: string; logo: boolean }> = {
  ENG: { icon: Languages, src: '/course-banners/basic-spoken-english.webp', photo: 'is-top', logo: false },
  SCI: { icon: FlaskConical, src: '/brand/classroom-learning.webp', photo: 'is-left', logo: true },
  SIN: { icon: BookOpenText, src: '/brand/login-hero.webp', photo: 'is-hero', logo: true },
  PRIMARY: { icon: Shapes, src: '/brand/login-hero.webp', photo: 'is-hero', logo: true },
  ICT: { icon: Monitor, src: '/course-banners/school-ict-classroom.webp', photo: 'is-right', logo: true },
};
const OTHER = { icon: GraduationCap, src: '/brand/login-hero.webp', photo: 'is-hero', logo: true };
const SIZES = '(max-width: 640px) 100vw, 380px';

/** Decorative picture for a class card. The same words follow as real text in the card, so it is hidden from screen readers. */
export function ClassBanner({ c, si, staff }: { c: BannerClass; si: boolean; staff?: boolean }) {
  // A picture uploaded in the admin area always wins. `staff` previews classes the website does not show.
  if (c.imageKey) return <div className="class-banner" style={{ aspectRatio: '3 / 2' }} aria-hidden><img src={`/api/v1/${staff ? '' : 'public/'}classes/${c.id}/picture?k=${encodeURIComponent(c.imageKey)}`} alt="" loading="lazy" /></div>;
  const own = BY_CODE[c.code];
  if (own && own.times === timesOf(c)) return <div className="class-banner" style={{ aspectRatio: own.ratio ?? '3 / 2' }} aria-hidden><Image src={`/class-banners/${own.file}.webp`} alt="" fill sizes={SIZES} /></div>;
  const ready = READY.find((r) => r.match.test(c.nameEn));
  if (ready) return <div className="class-banner" aria-hidden><Image src={ready.src} alt="" fill sizes={SIZES} /></div>;
  const s = STYLE[c.subject.code ?? ''] ?? OTHER; const Icon = s.icon;
  // Names read "Subject – Grade"; show the two parts on separate lines.
  const name = si ? c.nameSi || c.nameEn : c.nameEn; const cut = name.indexOf(' – ');
  const title = cut > 0 ? name.slice(0, cut) : name;
  const detail = cut > 0 ? name.slice(cut + 3) : c.grade ? (si ? c.grade.nameSi : c.grade.nameEn) : '';
  return (
    <div className="class-banner" aria-hidden>
      <div className={`class-banner-photo ${s.photo}`}><Image src={s.src} alt="" fill sizes="(max-width: 640px) 170vw, 640px" /></div>
      {s.logo && <span className="class-banner-logo"><Image src="/brand/logo.png" alt="" width={84} height={84} /></span>}
      <svg className="class-banner-wave" viewBox="0 0 400 100" preserveAspectRatio="none"><path d="M0 14C110-10 250 46 400 12V100H0Z" fill="#FFC107" /><path d="M0 24C110 0 250 56 400 22V100H0Z" fill="#3B0A80" /></svg>
      <div className="class-banner-text"><Icon size={30} strokeWidth={1.8} /><span><b>{title}</b>{detail && <small>{detail}</small>}</span></div>
    </div>
  );
}
