import Link from 'next/link';
import Image from 'next/image';
import { t } from '@skh/i18n';
import type { Locale } from '@skh/i18n';
import { LangSwitch } from './LangSwitch';

export function SiteHeader({ locale }: { locale: Locale }) {
  return (
    <header className="site-head">
      <div className="wrap">
        <Link href="/" className="brand" aria-label="Sipsara Knowledge Hub — home">
          <Image src="/brand/logo.png" alt="" width={56} height={37} priority />
          <span>සිප්සර<small>Knowledge Hub</small></span>
        </Link>
        <nav className="site-nav" aria-label={t(locale, 'web.menu')}>
          <Link className="link" href="/classes">{t(locale, 'web.classesTitle')}</Link>
          <Link className="link" href="/#teachers">{t(locale, 'nav.teachers')}</Link>
          <Link className="link" href="/#parents">{t(locale, 'web.parentsTitle')}</Link>
          <Link className="link" href="/#contact">{t(locale, 'nav.contact')}</Link>
          <LangSwitch />
          <Link className="btn btn-primary btn-sm" href="/login">{t(locale, 'nav.login')}</Link>
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter({ locale }: { locale: Locale }) {
  const pages: [string, string][] = [['about', 'nav.about'], ['faq', 'nav.faq'], ['privacy', 'Privacy'], ['terms', 'Terms'], ['refunds', 'Refunds'], ['safety', 'Student safety']];
  return (
    <footer className="site-foot">
      <div className="wrap row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <strong style={{ color: '#FFC107' }}>Sipsara Knowledge Hub · සිප්සර</strong>
          <p lang="si">හීන විතරක් අරන් එන්න</p>
        </div>
        <nav aria-label="Policies" className="row">
          {pages.map(([slug, key]) => <Link key={slug} href={`/p/${slug}`}>{key.includes('.') ? t(locale, key) : key}</Link>)}
        </nav>
      </div>
    </footer>
  );
}
