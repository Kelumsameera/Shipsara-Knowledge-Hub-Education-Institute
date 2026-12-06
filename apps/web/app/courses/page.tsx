import type { Metadata } from 'next';
import Link from 'next/link';
import { t } from '@skh/i18n';
import { getLocale, publicGet } from '@/lib/server';
import { SiteHeader, SiteFooter } from '@/components/SiteChrome';

export const metadata: Metadata = {
  title: 'Courses · Sipsara Knowledge Hub',
  description: 'Explore Sipsara Knowledge Hub education programmes in English and Sinhala.',
};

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
  isFeatured: boolean;
  enrollmentOpen: boolean;
  association: string | null;
}

export default async function CoursesPage() {
  const locale = await getLocale();
  const si = locale === 'si';
  const courses = await publicGet<Course[]>('/courses', 30) ?? [];
  return (
    <>
      <SiteHeader locale={locale} />
      <main id="main" className="section">
        <div className="wrap">
          <h1>{si ? 'පළපුරුදු පාඨමාලා සහ පාසල් වැඩසටහන්' : 'Official Course Catalogue'}</h1>
          <p className="muted">{si ? 'Sipsara Knowledge Hub විසින් පවත්වන අධ්‍යාපන වැඩසටහන්.' : 'Explore the educational programmes offered by Sipsara Knowledge Hub.'}</p>
          <div className="grid" style={{ marginTop: '1.5rem' }}>
            {courses.map((course) => {
              const title = si ? course.titleSi || course.titleEn : course.titleEn;
              const description = si
                ? course.shortDescriptionSi || course.descriptionSi || course.shortDescriptionEn || course.descriptionEn
                : course.shortDescriptionEn || course.descriptionEn || course.shortDescriptionSi || course.descriptionSi;
              const image = `/course-banners/${course.slug}.png`;
              return (
                <article key={course.id} className="panel stack">
                  <img src={image} alt={title} style={{ width: '100%', aspectRatio: '16 / 9', objectFit: 'cover', borderRadius: 10 }} />
                  {course.category && <span className="chip">{course.category}</span>}
                  <h2 style={{ margin: 0, fontSize: '1.2rem' }}>{title}</h2>
                  {description && <p className="muted">{description}</p>}
                  {(course.durationTextEn || course.durationTextSi || course.ageRange || course.targetAudienceEn || course.targetAudienceSi) && (
                    <div className="course-card-meta">
                      {(course.durationTextEn || course.durationTextSi) && <span>{si ? course.durationTextSi || course.durationTextEn : course.durationTextEn || course.durationTextSi}</span>}
                      {course.ageRange && <span>{course.ageRange}</span>}
                      {(course.targetAudienceEn || course.targetAudienceSi) && <span>{si ? course.targetAudienceSi || course.targetAudienceEn : course.targetAudienceEn || course.targetAudienceSi}</span>}
                    </div>
                  )}
                  {(course.certificatesApplicable || course.assignmentsAvailable || course.examinationsAvailable || course.recordedLessonsAvailable) && (
                    <div className="course-card-features" aria-label={si ? 'à¶´à·„à·ƒà·”à¶šà¶¸à·Š' : 'Course features'}>
                      {course.certificatesApplicable && <span>{si ? 'Certificate' : 'Certificate'}</span>}
                      {course.assignmentsAvailable && <span>{si ? 'Assignments' : 'Assignments'}</span>}
                      {course.examinationsAvailable && <span>{si ? 'Exams' : 'Exams'}</span>}
                      {course.recordedLessonsAvailable && <span>{si ? 'Recorded' : 'Recorded'}</span>}
                    </div>
                  )}
                  {course.association && <p className="muted" style={{ fontSize: '.85rem' }}>{si ? 'ක්‍රමලේඛ සම්බන්ධතාව:' : 'Program association:'} {course.association}</p>}
                  <div className="row" style={{ marginTop: 'auto' }}>
                    <Link className="btn btn-primary" href={`/courses/${course.slug}`}>{si ? 'වැඩිදුර බලන්න' : 'View course'}</Link>
                    {course.enrollmentOpen && <Link className="btn btn-ghost" href={`/register?course=${course.slug}`}>{si ? 'ලියාපදිංචි වන්න' : 'Register'}</Link>}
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
