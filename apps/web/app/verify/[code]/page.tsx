import { t } from '@skh/i18n';
import { getLocale, publicGet } from '@/lib/server';
import { SiteHeader, SiteFooter } from '@/components/SiteChrome';

interface Cert { number: string; titleEn: string; titleSi: string | null; issuedAt: string; studentName: string; studentNameSi: string | null; valid: boolean; revokedAt: string | null }
export const metadata = { robots: { index: false } };

/** Public certificate check: shows only what is printed on the certificate. */
export default async function Verify({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params; const locale = await getLocale(); const si = locale === 'si';
  const c = /^[A-Za-z0-9_-]{6,40}$/.test(code) ? await publicGet<Cert>(`/certificates/${code}`, 0) : null;
  const date = (d: string) => new Intl.DateTimeFormat(si ? 'si-LK' : 'en-LK', { timeZone: 'Asia/Colombo', dateStyle: 'long' }).format(new Date(d));
  return (
    <>
      <SiteHeader locale={locale} />
      <main id="main" className="container" style={{ maxWidth: 640, padding: '3rem 1rem' }}>
        <h1>{t(locale, 'lms.verifyTitle')}</h1>
        {!c ? <div className="alert alert-bad" role="alert">{t(locale, 'lms.verifyNotFound')}</div> : (
          <div className="panel stack">
            <div className={`alert ${c.valid ? 'alert-ok' : 'alert-bad'}`} role="status">{c.valid ? `✓ ${t(locale, 'lms.verifyValid')}` : t(locale, 'lms.verifyRevoked')}</div>
            <dl className="kv">
              <dt>{t(locale, 'lms.certificate')}</dt><dd>{c.number}</dd>
              <dt>{t(locale, 'lms.issuedTo')}</dt><dd>{si ? c.studentNameSi || c.studentName : c.studentName}</dd>
              <dt>{t(locale, 'lms.course')}</dt><dd>{si ? c.titleSi || c.titleEn : c.titleEn}</dd>
              <dt>{t(locale, 'lms.issuedOn')}</dt><dd>{date(c.issuedAt)}</dd>
            </dl>
          </div>
        )}
      </main>
      <SiteFooter locale={locale} />
    </>
  );
}
