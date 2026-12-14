import type { Metadata } from 'next';
import Link from 'next/link';
import { t } from '@skh/i18n';
import { getLocale } from '@/lib/server';
import { SiteHeader, SiteFooter } from '@/components/SiteChrome';

export const metadata: Metadata = { title: '404', robots: { index: false } };
export default async function NotFound() {
  const locale = await getLocale();
  return (
    <>
      <SiteHeader locale={locale} />
      <main id="main" className="section"><div className="wrap page-message">
        <p className="page-message-code" aria-hidden>404</p>
        <h1>{t(locale, 'web.missingTitle')}</h1>
        <p>{t(locale, 'web.missingText')}</p>
        <div className="row"><Link className="btn btn-primary" href="/">{t(locale, 'nav.home')}</Link><Link className="btn btn-ghost" href="/classes">{t(locale, 'web.findClass')}</Link><Link className="btn btn-ghost" href="/contact">{t(locale, 'nav.contact')}</Link></div>
      </div></main>
      <SiteFooter locale={locale} />
    </>
  );
}
