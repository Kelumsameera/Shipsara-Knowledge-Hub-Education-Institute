import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { t } from '@skh/i18n';
import { getLocale, publicFetch } from '@/lib/server';
import { SITE_URL } from '@/lib/siteUrl';
import { day, modeKey, money, time12 } from '@/lib/format';
import { SiteHeader, SiteFooter } from '@/components/SiteChrome';
import { ClassBanner } from '@/components/ClassBanner';
import { ClassList, type PublicClass } from '@/components/ClassList';
import { JsonLd, PROVIDER, breadcrumbs } from '@/components/JsonLd';
import { LoadProblem } from '@/components/LoadProblem';

type Props = { params: Promise<{ id: string }> };
async function find(id: string) {
  const { data, failed } = await publicFetch<PublicClass[]>('/classes', 30);
  return { all: data ?? [], c: data?.find((x) => x.id === id) ?? null, failed };
}
const times = (c: PublicClass, l: 'si' | 'en') => c.schedules.map((s) => `${day(s.dayOfWeek, l)} ${time12(s.startTime, l)} – ${time12(s.endTime, l)}`);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params; const locale = await getLocale(); const si = locale === 'si';
  const { c, failed } = await find(id);
  if (!c) return { title: t(locale, 'web.classesTitle'), ...(failed ? {} : { robots: { index: false } }) };
  const title = si ? c.nameSi || c.nameEn : c.nameEn;
  return { title, description: [title, t(locale, modeKey(c.mode)), si ? c.branch.nameSi || c.branch.name : c.branch.name, ...times(c, locale)].join(' · ').slice(0, 170), alternates: { canonical: `/classes/${id}` } };
}

export default async function ClassPage({ params }: Props) {
  const { id } = await params; const locale = await getLocale(); const si = locale === 'si';
  const { c, all, failed } = await find(id);
  if (!c && !failed) notFound();
  const title = c ? (si ? c.nameSi || c.nameEn : c.nameEn) : t(locale, 'web.classesTitle');
  const text = c && (si ? c.descriptionSi || c.descriptionEn : c.descriptionEn || c.descriptionSi);
  const similar = c ? all.filter((x) => x.id !== c.id && (x.subject.nameEn === c.subject.nameEn || (c.grade && x.grade?.id === c.grade.id))).slice(0, 3) : [];
  return (
    <>
      <SiteHeader locale={locale} />
      <main id="main" className="section"><div className="wrap">
        <Link href="/classes" className="muted">← {t(locale, 'web.allClasses')}</Link>
        {!c ? <><h1>{title}</h1><LoadProblem locale={locale} /></> : <>
          <div className="detail-grid">
            <div className="detail-picture"><ClassBanner c={c} si={si} /></div>
            <div>
              <div className="class-card-chips"><span className="chip">{si ? c.subject.nameSi : c.subject.nameEn}</span><span className="chip">{t(locale, modeKey(c.mode))}</span></div>
              <h1>{title}</h1>
              <dl className="facts">
                {c.grade && <div><dt>{t(locale, 'web.grade')}</dt><dd>{si ? c.grade.nameSi : c.grade.nameEn}</dd></div>}
                {c.schedules.length > 0 && <div><dt>{t(locale, 'web.whenLabel')}</dt><dd>{times(c, locale).map((x) => <span key={x} style={{ display: 'block' }}>{x}</span>)}</dd></div>}
                <div><dt>{t(locale, 'web.branch')}</dt><dd>{si ? c.branch.nameSi || c.branch.name : c.branch.name}</dd></div>
                {c.teachers.length > 0 && <div><dt>{t(locale, 'web.teacherBy')}</dt><dd>{c.teachers.map(({ teacher: x }, i) => <span key={x.id}>{i > 0 && ', '}<Link href={`/teachers/${x.id}`}>{si ? x.fullNameSi || x.fullName : x.fullName}</Link></span>)}</dd></div>}
                <div><dt>{t(locale, 'web.feeLabel')}</dt><dd>{c.monthlyFee > 0 ? `${money(c.monthlyFee, locale)} ${t(locale, 'web.perMonth')}` : t(locale, 'web.feeAsk')}</dd></div>
              </dl>
              <div className="row">
                <Link className="btn btn-primary" href={`/register?class=${c.id}`}>{t(locale, 'nav.register')}</Link>
                <span className={c.seatsLeft > 0 ? 'chip chip-ok' : 'chip chip-warn'}>{c.seatsLeft > 0 ? t(locale, 'web.seatsLeft', { n: c.seatsLeft }) : t(locale, 'web.full')}</span>
              </div>
              {text && <p style={{ marginTop: '1.25rem', whiteSpace: 'pre-line' }}>{text}</p>}
            </div>
          </div>
          {similar.length > 0 && <section style={{ marginTop: '3rem' }}><h2>{t(locale, 'web.similarClasses')}</h2><ClassList classes={similar} locale={locale} heading="h3" /></section>}
        </>}
      </div></main>
      <SiteFooter locale={locale} />
      {c && <JsonLd data={breadcrumbs([[t(locale, 'nav.home'), '/'], [t(locale, 'web.classesTitle'), '/classes'], [title, `/classes/${c.id}`]])} />}
      {c && <JsonLd data={{ '@context': 'https://schema.org', '@type': 'Course', name: c.nameEn, description: c.descriptionEn || c.nameEn, url: `${SITE_URL}/classes/${c.id}`, provider: PROVIDER }} />}
    </>
  );
}
