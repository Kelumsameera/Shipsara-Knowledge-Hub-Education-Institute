import { t } from '@skh/i18n';
import { getLocale, publicFetch } from '@/lib/server';
import { SiteHeader, SiteFooter } from '@/components/SiteChrome';
import { PrintButton } from '@/components/PrintButton';

interface Cert { number: string; titleEn: string; titleSi: string | null; issuedAt: string; studentName: string; studentNameSi: string | null; valid: boolean; revokedAt: string | null }
export const metadata = { robots: { index: false } };

/** Public certificate check: shows only what is printed on the certificate. */
export default async function Verify({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params; const locale = await getLocale(); const si = locale === 'si';
  const { data: c, failed } = /^[A-Za-z0-9_-]{6,40}$/.test(code) ? await publicFetch<Cert>(`/certificates/${code}`, 0) : { data: null, failed: false };
  const date = (d: string) => new Intl.DateTimeFormat(si ? 'si-LK' : 'en-LK', { timeZone: 'Asia/Colombo', dateStyle: 'long' }).format(new Date(d));
  return (
    <>
      <SiteHeader locale={locale} />
      <main id="main" className="container certificate-verification" style={{ maxWidth: 980, padding: '3rem 1rem 5rem' }}>
        <h1>{t(locale, 'lms.verifyTitle')}</h1>
        {failed ? <div className="alert alert-warn" role="alert">{t(locale, 'web.verifyUnknown')} <a href="">{t(locale, 'actions.retry')}</a></div> : !c ? <div className="alert alert-bad" role="alert">{t(locale, 'lms.verifyNotFound')}</div> : (
          <div className="certificate-result">
            <div className={`certificate-status ${c.valid ? 'is-valid' : 'is-revoked'}`} role="status"><span>{c.valid ? '✓' : '!'}</span><div><strong>{c.valid ? t(locale, 'lms.verifyValid') : t(locale, 'lms.verifyRevoked')}</strong><small>{c.valid ? t(locale, 'web.verifyOkNote') : t(locale, 'web.verifyBadNote')}</small></div></div>
            <article className={`public-certificate certificate-print ${c.valid ? '' : 'is-revoked'}`} aria-label="Certificate details">
              <div className="public-certificate-inner">
                <div className="public-certificate-brand">SIPSARA <span>KNOWLEDGE HUB</span></div>
                <div className="public-certificate-eyebrow">CERTIFICATE OF ACHIEVEMENT</div>
                <p>This certificate is proudly presented to</p>
                <h2>{si ? c.studentNameSi || c.studentName : c.studentName}</h2>
                <h3>{si ? c.titleSi || c.titleEn : c.titleEn}</h3>
                <div className="public-certificate-meta"><span>{t(locale, 'lms.certificate')}<b>{c.number}</b></span><span>{t(locale, 'lms.issuedOn')}<b>{date(c.issuedAt)}</b></span></div>
                {!c.valid && <div className="certificate-watermark">REVOKED</div>}
              </div>
            </article>
            {c.valid ? <PrintButton label={t(locale, 'fin.print')} /> : <p className="certificate-no-print">{t(locale, 'web.verifyNoPrint')}</p>}
          </div>
        )}
      </main>
      <SiteFooter locale={locale} />
    </>
  );
}
