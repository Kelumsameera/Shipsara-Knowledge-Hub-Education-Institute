import Link from 'next/link';
import { t } from '@skh/i18n';
import { getLocale, publicGet } from '@/lib/server';
import { SiteHeader, SiteFooter } from '@/components/SiteChrome';
import { ClassList, PublicClass } from '@/components/ClassList';

interface Teacher { id: string; fullName: string; fullNameSi: string | null; bio: string | null; bioSi: string | null; qualifications: string | null; classTeachers: { class: { nameEn: string; nameSi: string | null } }[] }
interface Catalog { branches: { id: string; name: string; nameSi: string | null; address: string | null; phone: string | null; email: string | null }[] }
interface Announcement { id: string; titleEn: string; titleSi: string | null; bodyEn: string; bodySi: string | null; isEmergency: boolean }

export default async function Home() {
  const locale = await getLocale();
  const si = locale === 'si';
  const [classes, teachers, catalog, news] = await Promise.all([
    publicGet<PublicClass[]>('/classes'), publicGet<Teacher[]>('/teachers'), publicGet<Catalog>('/catalog'), publicGet<Announcement[]>('/announcements'),
  ]);
  const jsonLd = { '@context': 'https://schema.org', '@type': 'EducationalOrganization', name: 'Sipsara Knowledge Hub', alternateName: 'සිප්සර', slogan: 'හීන විතරක් අරන් එන්න', logo: '/brand/logo.png' };
  return (
    <>
      <SiteHeader locale={locale} />
      <main id="main">
        <section className="hero" aria-labelledby="hero-title">
          <div className="sun" aria-hidden="true" />
          <div className="wrap">
            <h1 id="hero-title" lang="si">හීන විතරක් අරන් එන්න</h1>
            {!si && <p style={{ fontStyle: 'italic', marginBottom: '.5rem' }}>“{t('en', 'web.heroTitle')}”</p>}
            <p>{t(locale, 'web.heroText')}</p>
            <div className="row">
              <Link href="/classes" className="btn btn-gold">{t(locale, 'web.findClass')}</Link>
              <Link href="/register" className="btn btn-ghost">{t(locale, 'web.registerNow')}</Link>
            </div>
          </div>
        </section>

        {news && news.length > 0 && (
          <section className="wrap" aria-label={t(locale, 'nav.announcements')} style={{ marginTop: '1.5rem' }}>
            {news.slice(0, 3).map((n) => (
              <div key={n.id} className={n.isEmergency ? 'alert alert-bad' : 'alert alert-warn'}>
                <strong>{si ? n.titleSi || n.titleEn : n.titleEn}</strong> — {si ? n.bodySi || n.bodyEn : n.bodyEn}
              </div>
            ))}
          </section>
        )}

        <section className="section" aria-labelledby="classes-title">
          <div className="wrap">
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <h2 id="classes-title">{t(locale, 'web.classesTitle')}</h2>
              <Link href="/classes">{t(locale, 'web.viewAll')}</Link>
            </div>
            {classes ? <ClassList classes={classes.slice(0, 6)} locale={locale} /> : <p className="alert alert-warn">{t(locale, 'errors.generic')}</p>}
          </div>
        </section>

        <section className="section section-lav" id="parents" aria-labelledby="parents-title">
          <div className="wrap">
            <h2 id="parents-title">{t(locale, 'web.parentsTitle')}</h2>
            <p style={{ fontSize: 'var(--fs-4)' }}>{t(locale, 'web.parentsText')}</p>
            <h3 style={{ marginTop: '2rem' }}>{t(locale, 'web.howTitle')}</h3>
            <ol className="steps">
              <li>{t(locale, 'web.step1')}</li><li>{t(locale, 'web.step2')}</li><li>{t(locale, 'web.step3')}</li>
            </ol>
            <Link href="/register" className="btn btn-primary" style={{ marginTop: '1rem' }}>{t(locale, 'web.registerNow')}</Link>
          </div>
        </section>

        <section className="section" id="teachers" aria-labelledby="teachers-title">
          <div className="wrap">
            <h2 id="teachers-title">{t(locale, 'web.teachersTitle')}</h2>
            {teachers && teachers.length ? (
              <div className="grid">
                {teachers.map((tr) => (
                  <article key={tr.id} className="panel">
                    <h3>{si ? tr.fullNameSi || tr.fullName : tr.fullName}</h3>
                    {(si ? tr.bioSi || tr.bio : tr.bio) && <p>{si ? tr.bioSi || tr.bio : tr.bio}</p>}
                    {tr.qualifications && <p className="muted">{tr.qualifications}</p>}
                    {tr.classTeachers.length > 0 && <p className="muted">{tr.classTeachers.map((c) => (si ? c.class.nameSi || c.class.nameEn : c.class.nameEn)).join(', ')}</p>}
                  </article>
                ))}
              </div>
            ) : <p className="muted">{t(locale, 'web.noTeachers')}</p>}
          </div>
        </section>

        <section className="section section-lav" id="contact" aria-labelledby="contact-title">
          <div className="wrap">
            <h2 id="contact-title">{t(locale, 'web.branchesTitle')}</h2>
            <div className="grid">
              {(catalog?.branches ?? []).map((b) => (
                <address key={b.id} className="panel" style={{ fontStyle: 'normal' }}>
                  <h3>{si ? b.nameSi || b.name : b.name}</h3>
                  {b.address && <p>{b.address}</p>}
                  {b.phone && <p><a href={`tel:${b.phone}`}>{b.phone}</a> · <a href={`https://wa.me/${b.phone.replace(/\D/g, '')}`}>WhatsApp</a></p>}
                  {b.email && <p><a href={`mailto:${b.email}`}>{b.email}</a></p>}
                </address>
              ))}
            </div>
          </div>
        </section>
      </main>
      <SiteFooter locale={locale} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
    </>
  );
}
