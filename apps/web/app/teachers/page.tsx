import type { Metadata } from 'next';
import Link from 'next/link';
import { GraduationCap } from 'lucide-react';
import { t } from '@skh/i18n';
import { getLocale, publicFetch } from '@/lib/server';
import { SiteHeader, SiteFooter } from '@/components/SiteChrome';
import { LoadProblem } from '@/components/LoadProblem';
import { TeacherAvatar } from '@/components/TeacherAvatar';

interface Teacher { id: string; fullName: string; fullNameSi: string | null; bio: string | null; bioSi: string | null; qualifications: string | null; subjects?: string | null; subjectsSi?: string | null; photoKey?: string | null; classTeachers: { class: { nameEn: string; nameSi: string | null } }[] }

export async function generateMetadata(): Promise<Metadata> {
  const si = (await getLocale()) === 'si';
  return { title: `${si ? 'අපගේ ගුරුවරු' : 'Our teachers'}`, description: si ? 'Sipsara Knowledge Hub ගුරු මණ්ඩලය.' : 'Meet the teachers of Sipsara Knowledge Hub.', alternates: { canonical: '/teachers' } };
}

/** Only teachers the institute marked public, with only the profile text the institute entered. */
export default async function TeachersPage() {
  const locale = await getLocale(); const si = locale === 'si';
  const { data, failed } = await publicFetch<Teacher[]>('/teachers'); const teachers = data ?? [];
  return (
    <>
      <SiteHeader locale={locale} />
      <main id="main">
        <section className="cms-hero"><div className="wrap cms-hero-inner"><div className="cms-hero-text">
          <p className="cms-kicker">Sipsara Knowledge Hub · සිප්සාරා</p>
          <h1>{t(locale, 'web.teachersTitle')}</h1>
          <p className="cms-lead">{t(locale, 'web.teachersLead')}</p>
        </div></div></section>
        <section className="section"><div className="wrap">
          {failed ? <LoadProblem locale={locale} /> : teachers.length ? <div className="teacher-grid home-teachers">
            {teachers.map((tr) => {
              const name = si ? tr.fullNameSi || tr.fullName : tr.fullName; const bio = si ? tr.bioSi || tr.bio : tr.bio;
              return (
                <article key={tr.id} className="panel teacher-card">
                  <div className="home-teacher-head">
                    <TeacherAvatar teacher={tr} name={name} />
                    <div>
                      <h2><Link href={`/teachers/${tr.id}`}>{name}</Link></h2>
                      {tr.qualifications && <p className="teacher-qual"><GraduationCap size={16} aria-hidden />{tr.qualifications}</p>}
                      {(si ? tr.subjectsSi || tr.subjects : tr.subjects) && <p className="teacher-subjects">{si ? tr.subjectsSi || tr.subjects : tr.subjects}</p>}
                    </div>
                  </div>
                  {bio && <p>{bio}</p>}
                  {tr.classTeachers.length > 0 && <ul className="teacher-classes">{tr.classTeachers.map((c, i) => <li key={i}>{si ? c.class.nameSi || c.class.nameEn : c.class.nameEn}</li>)}</ul>}
                </article>
              );
            })}
          </div> : <div className="panel cms-pending"><p>{t(locale, 'web.noTeachers')}</p><Link className="btn btn-primary" href="/contact">{t(locale, 'nav.contact')}</Link></div>}
        </div></section>
      </main>
      <SiteFooter locale={locale} />
    </>
  );
}
