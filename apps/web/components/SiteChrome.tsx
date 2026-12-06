import Link from 'next/link';
import Image from 'next/image';
import { BookOpen, House, Info, Layers, LogIn, Phone, Search, UserPlus, UsersRound } from 'lucide-react';
import { t } from '@skh/i18n';
import type { Locale } from '@skh/i18n';
import { LangSwitch } from './LangSwitch';
import { publicGet } from '@/lib/server';

const suppliedContact = {
  address: '275, Kudalunuka, Yawela, Mahiyanganaya, Sri Lanka',
  phone: '+94775031015',
  whatsapp: '+94772895859',
};

const links = [
  { href: '/', label: 'nav.home', icon: House },
  { href: '/courses', label: 'web.courses', icon: BookOpen },
  { href: '/classes', label: 'nav.classes', icon: Layers },
  { href: '/#teachers', label: 'web.teachersTitle', icon: UsersRound },
  { href: '/p/about', label: 'nav.about', icon: Info },
  { href: '/#contact', label: 'nav.contact', icon: Phone },
] as const;

export function SiteHeader({ locale, home = false }: { locale: Locale; home?: boolean }) {
  return (
    <header className="site-head sipsara-site-head">
      <div className="wrap sipsara-site-bar">
        <Link href="/" className="brand" aria-label={t(locale, 'app.name')}>
          <Image src="/brand/logo.png" alt="" width={102} height={68} priority />
          <span>{locale === 'si' ? t(locale, 'app.nameSi') : 'Sipsara'}<small>Knowledge Hub</small></span>
        </Link>
        <nav className="sipsara-primary-nav" aria-label={t(locale, 'web.menu')}>
          {links.map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} aria-current={home && href === '/' ? 'page' : undefined}>
              <Icon size={19} aria-hidden />{t(locale, label)}
            </Link>
          ))}
        </nav>
        <div className="sipsara-site-actions">
          <LangSwitch className="btn btn-sm sipsara-lang" />
          <Link className="sipsara-site-search" href="/classes" aria-label={t(locale, 'web.findClass')} title={t(locale, 'web.findClass')}><Search size={21} aria-hidden /></Link>
          <Link className="btn btn-ghost btn-sm" href="/login"><LogIn size={17} aria-hidden />{t(locale, 'nav.login')}</Link>
          <Link className="btn btn-primary btn-sm" href="/register"><UserPlus size={17} aria-hidden />{t(locale, 'nav.register')}</Link>
        </div>
      </div>
    </header>
  );
}

/** Contact details appear only when an administrator has entered them in Settings → General. Nothing is invented. */
export async function SiteFooter({ locale }: { locale: Locale }) {
  const [st, courses] = await Promise.all([publicGet<Record<string, any>>('/settings', 60), publicGet<Array<{slug:string;titleEn:string;titleSi:string|null}>>('/courses', 60)]);
  const c = { ...suppliedContact, ...(st?.['institute.contact'] ?? {}) }; const b = st?.['institute.branding'] ?? {};
  const si = locale === 'si';
  const address = si ? c.addressSi || c.address : c.address; const hours = si ? c.hoursSi || c.hours : c.hours;
  const primaryPages: [string, string][] = [
    ['/courses', 'web.courses'],
    ['/classes', 'nav.classes'],
    ['/#teachers', 'web.teachersTitle'],
    ['/p/about', 'nav.about'],
    ['/#contact', 'nav.contact'],
  ];
  const policyPages: [string, string][] = [
    ['/p/faq', 'nav.faq'],
    ['/p/privacy', 'Privacy'],
    ['/p/terms', 'Terms'],
    ['/p/refunds', 'Refunds'],
    ['/p/safety', 'Student safety'],
  ];
  return (
    <footer className="site-foot">
      <div className="wrap site-foot-grid">
        <div className="site-foot-brand">
          <Link href="/" className="site-foot-logo"><Image src="/brand/logo.png" alt="Sipsara Knowledge Hub" width={72} height={48} /> <span>Sipsara<small>Knowledge Hub</small></span></Link>
          <strong style={{ color: '#FFC107' }}>Sipsara Knowledge Hub · සිප්සරා</strong>
          <p lang="si">හීන විතරක් අරන් එන්න</p>
          {(si ? b.taglineSi || b.tagline : b.tagline) && <p>{si ? b.taglineSi || b.tagline : b.tagline}</p>}
          {(c.phone || c.email || address || hours || c.whatsapp) && <address style={{ fontStyle: 'normal', display: 'grid', gap: '.2rem', marginTop: '.5rem' }}>
            {c.phone && <a href={`tel:${c.phone}`}>{c.phone}</a>}
            {c.whatsapp && <a href={`https://wa.me/${String(c.whatsapp).replace(/\D/g, '')}`} rel="noopener">WhatsApp {c.whatsapp}</a>}
            {c.email && <a href={`mailto:${c.email}`}>{c.email}</a>}
            {address && <span style={{ whiteSpace: 'pre-line' }}>{address}</span>}
            {hours && <span>{hours}</span>}
          </address>}
          {(c.facebook || c.instagram || c.youtube || c.tiktok) && <nav className="site-social-links" aria-label="Social media">
            {c.facebook && <a href={c.facebook} target="_blank" rel="noreferrer">Facebook</a>}
            {c.instagram && <a href={c.instagram} target="_blank" rel="noreferrer">Instagram</a>}
            {c.youtube && <a href={c.youtube} target="_blank" rel="noreferrer">YouTube</a>}
            {c.tiktok && <a href={c.tiktok} target="_blank" rel="noreferrer">TikTok</a>}
          </nav>}
        </div>
        <nav aria-label="Footer navigation" className="site-foot-nav">
          <h2>Explore</h2>
          <div className="site-foot-links">
            {primaryPages.map(([href, key]) => <Link key={href} href={href}>{t(locale, key)}</Link>)}
            {(courses ?? []).map((course) => (
              <Link key={course.slug} href={`/courses/${course.slug}`}>{si ? course.titleSi || course.titleEn : course.titleEn}</Link>
            ))}
          </div>
        </nav>
        <nav aria-label="Policies" className="site-foot-nav">
          <h2>Information</h2>
          <div className="site-foot-links">
            {policyPages.map(([href, key]) => <Link key={href} href={href}>{key.includes('.') ? t(locale, key) : key}</Link>)}
          </div>
        </nav>
      </div>
    </footer>
  );
}
