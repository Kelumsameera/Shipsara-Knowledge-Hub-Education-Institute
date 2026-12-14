'use client';
import { useT } from '@/lib/i18n';

/** Last resort for a page that crashed. Native navigation, because the failed page may have broken client navigation. */
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  const t = useT();
  return (
    <main id="main" className="section"><div className="wrap page-message" role="alert">
      <h1>{t('web.crashTitle')}</h1>
      <p>{t('web.crashText')}</p>
      <div className="row"><button type="button" className="btn btn-primary" onClick={reset}>{t('actions.retry')}</button><form action="/" method="get"><button className="btn btn-ghost" type="submit">{t('nav.home')}</button></form></div>
    </div></main>
  );
}
