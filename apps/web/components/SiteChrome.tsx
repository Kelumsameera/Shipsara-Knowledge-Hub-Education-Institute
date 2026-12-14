import Link from 'next/link';
import Image from 'next/image';
import { Clock, Download, Mail, MapPin, Navigation, Phone, Search } from 'lucide-react';
import { FacebookIcon, InstagramIcon, TiktokIcon, WhatsappIcon, YoutubeIcon } from './SocialIcons';
import { contactFrom, directionsLink, mapEmbed, socials, waLink, type Contact } from '@/lib/contact';
import { t } from '@skh/i18n';
import type { Locale } from '@skh/i18n';
import { LangSwitch } from './LangSwitch';
import { SiteAccount } from './SiteAccount';
import { SiteNav } from './SiteNav';
import { SiteMotion } from './SiteMotion';
import { publicGet } from '@/lib/server';

const links = [
  { href: '/', label: 'nav.home', icon: 'home' },
  { href: '/courses', label: 'web.courses', icon: 'courses' },
  { href: '/classes', label: 'nav.classes', icon: 'classes' },
  { href: '/teachers', label: 'web.teachersTitle', icon: 'teachers' },
  { href: '/p/about', label: 'nav.about', icon: 'about' },
  { href: '/contact', label: 'nav.contact', icon: 'contact' },
] as const;

/** The golden wave of the class pictures: it hangs under the menu bar and rises above the footer. */
function GoldWave({ at }: { at: 'head' | 'foot' }) {
  const head = at === 'head';
  return (
    <svg className={`gold-wave gold-wave-${at}`} viewBox={head ? '0 0 1440 52' : '0 0 1440 100'} preserveAspectRatio="none" aria-hidden focusable="false">
      <defs><linearGradient id={`gold-wave-${at}`} x1="0" x2="1" y1="0" y2="0"><stop offset="0" stopColor="#F5A800" /><stop offset=".55" stopColor="#FFC107" /><stop offset="1" stopColor="#FFD54F" /></linearGradient></defs>
      {head ? <>
        <path fill={`url(#gold-wave-${at})`} d="M0 5H1440V46C1200 20 1000 26 760 38C520 50 240 50 0 24Z" />
        <path className="gold-wave-fill" d="M0 0H1440V14C1180 0 980 10 760 26C520 42 240 42 0 17Z" />
      </> : <>
        <path fill={`url(#gold-wave-${at})`} d="M0 54C160 26 360 32 600 62C860 94 1120 52 1440 8V95H0Z" />
        <path className="gold-wave-fill" d="M0 62C160 34 360 40 600 70C860 102 1120 84 1440 44V100H0Z" />
      </>}
    </svg>
  );
}

export function SiteHeader({ locale }: { locale: Locale; home?: boolean }) {
  return (
    <header className="site-head sipsara-site-head">
      <div className="site-head-accent" aria-hidden />
      <GoldWave at="head" />
      <SiteMotion />
      <div className="wrap sipsara-site-bar">
        <Link href="/" className="brand" aria-label={t(locale, 'app.name')}>
          <Image src="/brand/logo.png" alt="" width={102} height={68} priority />
          <span>{locale === 'si' ? t(locale, 'app.nameSi') : 'Sipsara'}<small>Knowledge Hub</small></span>
        </Link>
        <SiteNav links={links.map((l) => ({ ...l, label: t(locale, l.label) }))} menuLabel={t(locale, 'web.menu')} closeLabel={t(locale, 'web.closeMenu')}>
          <SiteAccount />
        </SiteNav>
        <div className="sipsara-site-actions">
          <LangSwitch className="btn btn-sm sipsara-lang" />
          <Link className="sipsara-site-search" href="/classes" aria-label={t(locale, 'web.findClass')} title={t(locale, 'web.findClass')}><Search size={21} aria-hidden /></Link>
          <SiteAccount />
        </div>
      </div>
    </header>
  );
}

const SOCIAL = { facebook: ['Facebook', FacebookIcon], instagram: ['Instagram', InstagramIcon], tiktok: ['TikTok', TiktokIcon], youtube: ['YouTube', YoutubeIcon] } as const;

export function SocialLinks({ c, className = 'site-social' }: { c: Contact; className?: string }) {
  const list = socials(c); const wa = waLink(c);
  if (!list.length && !wa) return null;
  return (
    <ul className={className} aria-label="Social media">
      {list.map(({ key, href }) => { const [label, Icon] = SOCIAL[key]; return (
        <li key={key}><a href={href} target="_blank" rel="noopener noreferrer" aria-label={label} title={label} className={`social-${key}`}><Icon size={19} /></a></li>
      ); })}
      {wa && <li><a href={wa} target="_blank" rel="noopener noreferrer" aria-label="WhatsApp" title="WhatsApp" className="social-whatsapp"><WhatsappIcon size={19} /></a></li>}
    </ul>
  );
}

/** Floating WhatsApp contact button for public pages. */
export function WhatsAppFab({ c, locale }: { c: Contact; locale: Locale }) {
  const wa = waLink(c); if (!wa) return null;
  return <a className="wa-fab" href={wa} target="_blank" rel="noopener noreferrer" aria-label={t(locale, 'web.chatWhatsapp')} title={t(locale, 'web.chatWhatsapp')}><WhatsappIcon size={28} /><span className="wa-fab-label">{t(locale, 'web.chatWhatsapp')}</span></a>;
}

/** Contact list with icons; only details that exist are shown. */
export function ContactList({ c, locale }: { c: Contact; locale: Locale }) {
  const si = locale === 'si';
  const address = si ? c.addressSi || c.address : c.address; const hours = si ? c.hoursSi || c.hours : c.hours; const wa = waLink(c);
  return (
    <ul className="contact-list">
      {address && <li><MapPin size={18} aria-hidden /><span><b>{t(locale, 'web.cAddress')}</b><span style={{ whiteSpace: 'pre-line' }}>{address}</span></span></li>}
      {c.phone && <li><Phone size={18} aria-hidden /><span><b>{t(locale, 'web.cPhone')}</b><a href={`tel:${c.phone}`}>{c.phone}</a></span></li>}
      {wa && <li><WhatsappIcon size={18} /><span><b>WhatsApp</b><a href={wa} target="_blank" rel="noopener noreferrer">{c.whatsapp}</a></span></li>}
      {c.email && <li><Mail size={18} aria-hidden /><span><b>{t(locale, 'web.cEmail')}</b><a href={`mailto:${c.email}`}>{c.email}</a></span></li>}
      {hours && <li><Clock size={18} aria-hidden /><span><b>{t(locale, 'web.cHours')}</b><span style={{ whiteSpace: 'pre-line' }}>{hours}</span></span></li>}
    </ul>
  );
}

/** Contact details appear only when supplied by the institute or entered in Settings → General. Nothing is invented. */
export async function SiteFooter({ locale }: { locale: Locale }) {
  const [st, courses, events, gallery] = await Promise.all([publicGet<Record<string, any>>('/settings', 60), publicGet<Array<{slug:string;titleEn:string;titleSi:string|null}>>('/courses', 60), publicGet<unknown[]>('/events'), publicGet<unknown[]>('/gallery')]);
  const c = contactFrom(st); const b = st?.['institute.branding'] ?? {};
  const si = locale === 'si';
  const primaryPages: [string, string][] = [
    ['/', 'nav.home'],
    ['/courses', 'web.courses'],
    ['/classes', 'nav.classes'],
    ['/teachers', 'web.teachersTitle'],
    ...(events?.length ? [['/events', 'web.eventsTitle'] as [string, string]] : []),
    ...(gallery?.length ? [['/gallery', 'web.galleryTitle'] as [string, string]] : []),
    ['/p/about', 'nav.about'],
    ['/contact', 'nav.contact'],
    ['/register', 'nav.register'],
  ];
  const policyPages: [string, string][] = [
    ['/p/faq', 'nav.faq'],
    ['/p/privacy', 'web.fPrivacy'],
    ['/p/terms', 'web.fTerms'],
    ['/p/refunds', 'web.fRefunds'],
    ['/p/safety', 'web.fSafety'],
  ];
  const dir = directionsLink(c); const embed = mapEmbed(c); const wa = waLink(c);
  const address = si ? c.addressSi || c.address : c.address;
  return (
    <footer className="site-foot">
      <GoldWave at="foot" />
      {embed && <div className="wrap site-foot-visit">
        <div className="site-foot-visit-text">
          <span className="site-foot-eyebrow"><MapPin size={16} aria-hidden />{t(locale, 'web.fVisit')}</span>
          <h2>{t(locale, 'web.fVisitTitle')}</h2>
          {address && <p style={{ whiteSpace: 'pre-line' }}>{address}</p>}
          <div className="site-foot-visit-actions">
            {dir && <a className="btn site-foot-dir" href={dir} target="_blank" rel="noopener noreferrer"><Navigation size={16} aria-hidden />{t(locale, 'web.getDirections')}</a>}
            {wa && <a className="btn btn-wa" href={wa} target="_blank" rel="noopener noreferrer"><WhatsappIcon size={17} />{t(locale, 'web.chatWhatsapp')}</a>}
          </div>
        </div>
        <div className="site-foot-map"><iframe src={embed} title={t(locale, 'web.mapTitle')} loading="lazy" referrerPolicy="no-referrer-when-downgrade" allowFullScreen /></div>
      </div>}
      <div className="wrap site-foot-grid">
        <div className="site-foot-brand">
          <Link href="/" className="site-foot-logo"><Image src="/brand/logo.png" alt="Sipsara Knowledge Hub" width={72} height={48} /> <span>Sipsara<small>Knowledge Hub</small></span></Link>
          <p lang="si" className="site-foot-motto">හීන විතරක් අරන් එන්න</p>
          {(si ? b.taglineSi || b.tagline : b.tagline) && <p>{si ? b.taglineSi || b.tagline : b.tagline}</p>}
          <SocialLinks c={c} />
          <a className="btn btn-gold site-foot-app" href="/download/sipsara.apk" download><Download size={18} aria-hidden />{t(locale, 'web.downloadApp')}</a>
          <details className="site-foot-ios">
            <summary>{t(locale, 'web.iosInstallTitle')}</summary>
            <ol>
              <li>{t(locale, 'web.iosInstallStep1')}</li>
              <li>{t(locale, 'web.iosInstallStep2')}</li>
              <li>{t(locale, 'web.iosInstallStep3')}</li>
            </ol>
          </details>
        </div>
        <nav aria-label={t(locale, 'web.fQuick')} className="site-foot-nav">
          <h2>{t(locale, 'web.fQuick')}</h2>
          <div className="site-foot-links">
            {primaryPages.map(([href, key]) => <Link key={href} href={href}>{t(locale, key)}</Link>)}
          </div>
        </nav>
        {!!courses?.length && <nav aria-label={t(locale, 'web.courses')} className="site-foot-nav">
          <h2>{t(locale, 'web.courses')}</h2>
          <div className="site-foot-links">
            {courses.map((course) => <Link key={course.slug} href={`/courses/${course.slug}`}>{si ? course.titleSi || course.titleEn : course.titleEn}</Link>)}
          </div>
        </nav>}
        <div className="site-foot-nav">
          <h2>{t(locale, 'nav.contact')}</h2>
          <address><ContactList c={c} locale={locale} /></address>
        </div>
      </div>
      <div className="wrap site-foot-bottom">
        <span>© {new Date().getFullYear()} Sipsara Knowledge Hub</span>
        <nav aria-label={t(locale, 'web.fInfo')}>{policyPages.map(([href, key]) => <Link key={href} href={href}>{t(locale, key)}</Link>)}</nav>
      </div>
      <p className="wrap site-foot-credit">{t(locale, 'web.fDeveloped')} <strong>SmartInnovate</strong> · Kelum Sameera · <a href="tel:+94767785300">0767785300</a></p>
      <WhatsAppFab c={c} locale={locale} />
    </footer>
  );
}
