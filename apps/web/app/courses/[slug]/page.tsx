import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { t } from '@skh/i18n';
import { getLocale, publicFetch } from '@/lib/server';
import { openGraph } from '@/lib/og';
import { SITE_URL } from '@/lib/siteUrl';
import { modeKey, money } from '@/lib/format';
import { CourseImage, courseImageSrc } from '@/components/CourseImage';
import { JsonLd, PROVIDER, breadcrumbs } from '@/components/JsonLd';
import { LoadProblem } from '@/components/LoadProblem';
import { SiteHeader, SiteFooter } from '@/components/SiteChrome';

interface CourseDetail {
  id: string;
  slug: string;
  titleEn: string;
  titleSi: string | null;
  category: string | null;
  shortDescriptionEn: string | null;
  shortDescriptionSi: string | null;
  fullDescriptionEn: string | null;
  fullDescriptionSi: string | null;
  coverKey: string | null;
  thumbnailKey: string | null;
  courseFee: number | null;
  registrationFee: number | null;
  durationTextEn: string | null;
  durationTextSi: string | null;
  ageRange: string | null;
  targetAudienceEn: string | null;
  targetAudienceSi: string | null;
  entryRequirementsEn: string | null;
  entryRequirementsSi: string | null;
  objectivesEn: string[] | null;
  objectivesSi: string[] | null;
  syllabusEn: string[] | null;
  syllabusSi: string[] | null;
  deliveryModes: string[] | null;
  association: string | null;
  enrollmentOpen: boolean;
  seoTitleEn: string | null;
  seoTitleSi: string | null;
  seoDescriptionEn: string | null;
  seoDescriptionSi: string | null;
  courseGrades: { grade: { code: string; nameEn: string; nameSi: string } }[];
  courseTeachers: { teacher: { id: string; fullName: string; fullNameSi: string | null } }[];
  sections: { id: string; titleEn: string; titleSi: string | null; lessons: { id: string; titleEn: string; titleSi: string | null }[] }[];
}
type Props = { params: Promise<{ slug: string }> };
async function find(slug: string) {
  if (!/^[a-z0-9-]{3,80}$/.test(slug)) return { data: null, failed: false };
  return publicFetch<CourseDetail>(`/courses/${slug}`, 60);
}
const mode = (m: string) => (/RECORD/i.test(m) ? 'web.cRecorded' : modeKey(m.toUpperCase()));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const si = (await getLocale()) === 'si';
  const { data: c } = await find(slug);
  if (!c) return {};
  const title = (si ? c.seoTitleSi || c.titleSi || c.titleEn : c.seoTitleEn || c.titleEn) ?? c.titleEn;
  const description = (si ? c.seoDescriptionSi || c.shortDescriptionSi || c.fullDescriptionSi : c.seoDescriptionEn || c.shortDescriptionEn || c.fullDescriptionEn)?.slice(0, 170);
  return { title, description, alternates: { canonical: `/courses/${slug}` }, openGraph: openGraph({ title, description, image: courseImageSrc(c, 'cover') }) };
}

export default async function CourseDetailPage({ params }: Props) {
  const { slug } = await params;
  const locale = await getLocale();
  const si = locale === 'si';
  const { data: course, failed } = await find(slug);
  if (!course && !failed) notFound();
  const w = (k: string) => t(locale, `web.${k}`);
  if (!course) return (
    <>
      <SiteHeader locale={locale} />
      <main id="main" className="section"><div className="wrap"><h1>{w('courses')}</h1><LoadProblem locale={locale} /></div></main>
      <SiteFooter locale={locale} />
    </>
  );
  const pick = <T,>(en: T | null, sinhala: T | null) => (si ? sinhala || en : en || sinhala);
  const title = pick(course.titleEn, course.titleSi)!;
  const description = si ? course.fullDescriptionSi || course.shortDescriptionSi || course.fullDescriptionEn || course.shortDescriptionEn : course.fullDescriptionEn || course.shortDescriptionEn || course.fullDescriptionSi;
  const objectives = pick(course.objectivesEn, course.objectivesSi); const syllabus = pick(course.syllabusEn, course.syllabusSi);
  const audience = pick(course.targetAudienceEn, course.targetAudienceSi); const requirements = pick(course.entryRequirementsEn, course.entryRequirementsSi);
  const duration = pick(course.durationTextEn, course.durationTextSi);
  const facts: [string, React.ReactNode][] = [
    ['cGrades', course.courseGrades.map((x) => (si ? x.grade.nameSi : x.grade.nameEn)).join(', ')],
    ['cTeachers', course.courseTeachers.length > 0 && course.courseTeachers.map(({ teacher: x }, i) => <span key={x.id}>{i > 0 && ', '}<Link href={`/teachers/${x.id}`}>{si ? x.fullNameSi || x.fullName : x.fullName}</Link></span>)],
    ['cAge', course.ageRange], ['cDuration', duration],
    ['cDelivery', (course.deliveryModes ?? []).map((m) => t(locale, mode(m))).join(', ')],
    ['feeLabel', course.courseFee ? money(course.courseFee, locale) : null], ['cRegistrationFee', course.registrationFee ? money(course.registrationFee, locale) : null],
    ['cAssociation', course.association],
  ];
  return (
    <>
      <SiteHeader locale={locale} />
      <main id="main" className="section">
        <div className="wrap">
          <Link href="/courses" className="muted">← {w('allCourses')}</Link>
          <article className="stack" style={{ marginTop: '1rem' }}>
            <div className="detail-grid">
              <CourseImage course={course} kind="cover" sizes="(max-width: 760px) 100vw, 570px" priority />
              <div>
                {course.category && <span className="chip">{course.category}</span>}
                <h1>{title}</h1>
                {description && <p style={{ whiteSpace: 'pre-line' }}>{description}</p>}
                {course.enrollmentOpen && <Link className="btn btn-primary" href={`/register?course=${course.slug}`}>{w('courseRegister')}</Link>}
              </div>
            </div>
            {facts.some(([, v]) => v) && <dl className="facts">{facts.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{w(k)}</dt><dd>{v}</dd></div>)}</dl>}
            {audience && <section><h2>{w('cAudience')}</h2><p>{audience}</p></section>}
            {requirements && <section><h2>{w('cRequirements')}</h2><p>{requirements}</p></section>}
            {objectives && objectives.length > 0 && <section><h2>{w('cObjectives')}</h2><ul>{objectives.map((item) => <li key={item}>{item}</li>)}</ul></section>}
            {syllabus && syllabus.length > 0 && <section><h2>{w('cSyllabus')}</h2><ul>{syllabus.map((item) => <li key={item}>{item}</li>)}</ul></section>}
            {course.sections.length > 0 && <section><h2>{w('cModules')}</h2>{course.sections.map((section) => <div className="panel" key={section.id}><h3>{pick(section.titleEn, section.titleSi)}</h3><ul>{section.lessons.map((lesson) => <li key={lesson.id}>{pick(lesson.titleEn, lesson.titleSi)}</li>)}</ul></div>)}</section>}
          </article>
        </div>
      </main>
      <SiteFooter locale={locale} />
      <JsonLd data={breadcrumbs([[t(locale, 'nav.home'), '/'], [w('courses'), '/courses'], [title, `/courses/${course.slug}`]])} />
      <JsonLd data={{ '@context': 'https://schema.org', '@type': 'Course', name: title, description: description || title, url: `${SITE_URL}/courses/${course.slug}`, image: `${SITE_URL}${courseImageSrc(course, 'cover')}`, provider: PROVIDER }} />
    </>
  );
}
