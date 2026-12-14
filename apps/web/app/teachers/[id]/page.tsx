import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { GraduationCap } from 'lucide-react';
import { t } from '@skh/i18n';
import { getLocale, publicFetch, publicGet } from '@/lib/server';
import { SiteHeader, SiteFooter } from '@/components/SiteChrome';
import { TeacherAvatar } from '@/components/TeacherAvatar';
import { ClassList, type PublicClass } from '@/components/ClassList';
import { JsonLd, breadcrumbs } from '@/components/JsonLd';
import { LoadProblem } from '@/components/LoadProblem';

interface Teacher { id: string; fullName: string; fullNameSi: string | null; bio: string | null; bioSi: string | null; qualifications: string | null; subjects?: string | null; subjectsSi?: string | null; photoKey?: string | null }
type Props = { params: Promise<{ id: string }> };
async function find(id: string) {
  const { data, failed } = await publicFetch<Teacher[]>('/teachers');
  return { teacher: data?.find((x) => x.id === id) ?? null, failed };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params; const locale = await getLocale(); const si = locale === 'si';
  const { teacher: x, failed } = await find(id);
  if (!x) return { title: t(locale, 'web.teachersTitle'), ...(failed ? {} : { robots: { index: false } }) };
  const about = (si ? x.bioSi || x.bio : x.bio) || (si ? x.subjectsSi || x.subjects : x.subjects) || t(locale, 'web.teachersLead');
  return { title: si ? x.fullNameSi || x.fullName : x.fullName, description: about.slice(0, 170), alternates: { canonical: `/teachers/${id}` } };
}

/** Only teachers the institute marked public, with only the text the institute entered. */
export default async function TeacherPage({ params }: Props) {
  const { id } = await params; const locale = await getLocale(); const si = locale === 'si';
  const [{ teacher: x, failed }, classes] = await Promise.all([find(id), publicGet<PublicClass[]>('/classes', 30)]);
  if (!x && !failed) notFound();
  const name = x ? (si ? x.fullNameSi || x.fullName : x.fullName) : t(locale, 'web.teachersTitle');
  const bio = x && (si ? x.bioSi || x.bio : x.bio); const subjects = x && (si ? x.subjectsSi || x.subjects : x.subjects);
  const own = (classes ?? []).filter((c) => c.teachers.some((y) => y.teacher.id === id));
  return (
    <>
      <SiteHeader locale={locale} />
      <main id="main" className="section"><div className="wrap">
        <Link href="/teachers" className="muted">← {t(locale, 'web.teachersTitle')}</Link>
        {!x ? <><h1>{name}</h1><LoadProblem locale={locale} /></> : <>
          <div className="panel teacher-profile">
            <TeacherAvatar teacher={x} name={name} />
            <div>
              <h1>{name}</h1>
              {subjects && <p className="teacher-subjects">{subjects}</p>}
              {x.qualifications && <p className="teacher-qual"><GraduationCap size={16} aria-hidden />{x.qualifications}</p>}
              {bio && <p style={{ whiteSpace: 'pre-line' }}>{bio}</p>}
            </div>
          </div>
          {own.length > 0 && <section style={{ marginTop: '2.5rem' }}><h2>{t(locale, 'web.teacherClasses')}</h2><ClassList classes={own} locale={locale} heading="h3" /></section>}
        </>}
      </div></main>
      <SiteFooter locale={locale} />
      {x && <JsonLd data={breadcrumbs([[t(locale, 'nav.home'), '/'], [t(locale, 'web.teachersTitle'), '/teachers'], [name, `/teachers/${x.id}`]])} />}
    </>
  );
}
