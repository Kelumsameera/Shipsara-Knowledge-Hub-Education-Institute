import type { Metadata } from 'next';
import Link from 'next/link';
import { t } from '@skh/i18n';
import { getLocale, publicFetch } from '@/lib/server';
import { CourseImage } from '@/components/CourseImage';
import { LoadProblem } from '@/components/LoadProblem';
import { SiteHeader, SiteFooter } from '@/components/SiteChrome';

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  return { title: t(locale, 'web.courses'), description: t(locale, 'web.coursesLead'), alternates: { canonical: '/courses' } };
}

interface Course {
  id: string;
  slug: string;
  titleEn: string;
  titleSi: string | null;
  category: string | null;
  shortDescriptionEn: string | null;
  shortDescriptionSi: string | null;
  descriptionEn: string | null;
  descriptionSi: string | null;
  thumbnailKey: string | null;
  coverKey: string | null;
  durationTextEn: string | null;
  durationTextSi: string | null;
  ageRange: string | null;
  targetAudienceEn: string | null;
  targetAudienceSi: string | null;
  certificatesApplicable: boolean;
  assignmentsAvailable: boolean;
  examinationsAvailable: boolean;
  recordedLessonsAvailable: boolean;
  enrollmentOpen: boolean;
  association: string | null;
}

export default async function CoursesPage() {
  const locale = await getLocale();
  const pick = (en: string | null, si: string | null) => (locale === 'si' ? si || en : en || si);
  const { data, failed } = await publicFetch<Course[]>('/courses', 30);
  const courses = data ?? [];
  return (
    <>
      <SiteHeader locale={locale} />
      <main id="main" className="section">
        <div className="wrap">
          <h1>{t(locale, 'web.coursesTitle')}</h1>
          <p className="muted">{t(locale, 'web.coursesLead')}</p>
          {failed && <LoadProblem locale={locale} />}
          {!failed && !courses.length && <p className="panel">{t(locale, 'web.coursesNone')}</p>}
          <div className="grid" style={{ marginTop: '1.5rem' }}>
            {courses.map((course, i) => {
              const description = pick(course.shortDescriptionEn || course.descriptionEn, course.shortDescriptionSi || course.descriptionSi);
              const meta = [pick(course.durationTextEn, course.durationTextSi), course.ageRange, pick(course.targetAudienceEn, course.targetAudienceSi)].filter(Boolean);
              const features = [
                course.certificatesApplicable && 'web.cCertificate', course.assignmentsAvailable && 'web.cAssignments',
                course.examinationsAvailable && 'web.cExams', course.recordedLessonsAvailable && 'web.cRecorded',
              ].filter((x): x is string => !!x);
              return (
                <article key={course.id} className="panel stack">
                  <CourseImage course={course} sizes="(max-width: 640px) 100vw, 380px" priority={i === 0} />
                  {course.category && <span className="chip">{course.category}</span>}
                  <h2 style={{ margin: 0, fontSize: '1.2rem' }}>{pick(course.titleEn, course.titleSi)}</h2>
                  {description && <p className="muted">{description}</p>}
                  {meta.length > 0 && <div className="course-card-meta">{meta.map((x) => <span key={x}>{x}</span>)}</div>}
                  {features.length > 0 && <div className="course-card-features" role="group" aria-label={t(locale, 'web.courseFeatures')}>{features.map((x) => <span key={x}>{t(locale, x)}</span>)}</div>}
                  {course.association && <p className="muted" style={{ fontSize: '.85rem' }}>{t(locale, 'web.cAssociation')}: {course.association}</p>}
                  <div className="row" style={{ marginTop: 'auto' }}>
                    <Link className="btn btn-primary" href={`/courses/${course.slug}`} aria-label={`${t(locale, 'web.viewCourse')}: ${pick(course.titleEn, course.titleSi)}`}>{t(locale, 'web.viewCourse')}</Link>
                    {course.enrollmentOpen && <Link className="btn btn-ghost" href={`/register?course=${course.slug}`} aria-label={`${t(locale, 'nav.register')}: ${pick(course.titleEn, course.titleSi)}`}>{t(locale, 'nav.register')}</Link>}
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </main>
      <SiteFooter locale={locale} />
    </>
  );
}
