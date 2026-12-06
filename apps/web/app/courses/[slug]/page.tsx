import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { getLocale, publicGet } from '@/lib/server';
import { SiteHeader, SiteFooter } from '@/components/SiteChrome';

const courseGallery: Record<string, string[]> = {
  'computer-basics': ['/course-banners/computer-basics.png', '/course-banners/computer-basics-banner.png'],
  'basic-spoken-english': ['/course-banners/basic-spoken-english.png'],
  'little-coder': ['/course-banners/little-coder.png'],
  'school-ict': ['/course-banners/school-ict.png', '/course-banners/school-ict-classroom.png', '/course-banners/school-ict-banner.png'],
  'ms-office-multimedia': ['/course-banners/ms-office-multimedia.png'],
};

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
  certificatesApplicable: boolean;
  assignmentsAvailable: boolean;
  examinationsAvailable: boolean;
  recordedLessonsAvailable: boolean;
  enrollmentOpen: boolean;
  seoTitleEn: string | null;
  seoTitleSi: string | null;
  seoDescriptionEn: string | null;
  seoDescriptionSi: string | null;
  courseGrades: { grade: { code: string; nameEn: string; nameSi: string } }[];
  courseTeachers: { teacher: { fullName: string; fullNameSi: string | null } }[];
  sections: { id: string; titleEn: string; titleSi: string | null; lessons: { id: string; titleEn: string; titleSi: string | null }[] }[];
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const locale = await getLocale();
  const si = locale === 'si';
  const course = await publicGet<CourseDetail>(`/courses/${slug}`, 60);
  if (!course) return {};
  return {
    title: si ? course.seoTitleSi || course.titleSi || course.titleEn : course.seoTitleEn || course.titleEn,
    description: si ? course.seoDescriptionSi || course.shortDescriptionSi || course.fullDescriptionSi || undefined : course.seoDescriptionEn || course.shortDescriptionEn || course.fullDescriptionEn || undefined,
  };
}

export default async function CourseDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const locale = await getLocale();
  const si = locale === 'si';
  const course = await publicGet<CourseDetail>(`/courses/${slug}`, 60);
  if (!course) notFound();
  const title = si ? course.titleSi || course.titleEn : course.titleEn;
  const description = si ? course.fullDescriptionSi || course.shortDescriptionSi || course.fullDescriptionEn : course.fullDescriptionEn || course.shortDescriptionEn || course.fullDescriptionSi;
  const objectives = si ? course.objectivesSi || course.objectivesEn : course.objectivesEn || course.objectivesSi;
  const syllabus = si ? course.syllabusSi || course.syllabusEn : course.syllabusEn || course.syllabusSi;
  const audience = si ? course.targetAudienceSi || course.targetAudienceEn : course.targetAudienceEn || course.targetAudienceSi;
  const requirements = si ? course.entryRequirementsSi || course.entryRequirementsEn : course.entryRequirementsEn || course.entryRequirementsSi;
  const duration = si ? course.durationTextSi || course.durationTextEn : course.durationTextEn || course.durationTextSi;
  const image = `/course-banners/${course.slug}.png`;
  const gallery = courseGallery[course.slug] ?? [image];
  return (
    <>
      <SiteHeader locale={locale} />
      <main id="main" className="section">
        <div className="wrap">
          <Link href="/courses" className="muted">← {si ? 'සියලු පාඨමාලා' : 'All courses'}</Link>
          <article className="stack" style={{ marginTop: '1rem' }}>
            <img src={image} alt={title} style={{ width: '100%', maxHeight: 420, objectFit: 'cover', borderRadius: 16 }} />
            {gallery.length > 1 && <div className="course-gallery" aria-label={si ? 'Course images' : 'Course images'}>
              {gallery.map((src) => <img key={src} src={src} alt="" loading="lazy" />)}
            </div>}
            {course.category && <span className="chip" style={{ alignSelf: 'flex-start' }}>{course.category}</span>}
            <h1 style={{ marginBottom: 0 }}>{title}</h1>
            {description && <p style={{ fontSize: 'var(--fs-3)' }}>{description}</p>}
            {course.association && <p className="muted"><strong>{si ? 'ක්‍රමලේඛ සම්බන්ධතාව:' : 'Program association:'}</strong> {course.association}</p>}
            {course.courseGrades.length > 0 && <p><strong>{si ? 'උදව් කරන ශ්‍රේණි:' : 'Grades:'}</strong> {course.courseGrades.map((x) => si ? x.grade.nameSi : x.grade.nameEn).join(', ')}</p>}
            {course.courseTeachers.length > 0 && <p><strong>{si ? 'ගුරුවරුන්:' : 'Teachers:'}</strong> {course.courseTeachers.map((x) => si ? x.teacher.fullNameSi || x.teacher.fullName : x.teacher.fullName).join(', ')}</p>}
            {audience && <section><h2>{si ? 'ඉලක්කගත පිරිස' : 'Target audience'}</h2><p>{audience}</p></section>}
            {course.ageRange && <p><strong>{si ? 'වයස් පරාසය:' : 'Age range:'}</strong> {course.ageRange}</p>}
            {duration && <p><strong>{si ? 'කාලසීමාව:' : 'Duration:'}</strong> {duration}</p>}
            {requirements && <section><h2>{si ? 'ඇතුළත් වීමේ අවශ්‍යතා' : 'Entry requirements'}</h2><p>{requirements}</p></section>}
            {objectives && objectives.length > 0 && <section><h2>{si ? 'ඉගෙනුම් අරමුණු' : 'Learning objectives'}</h2><ul>{objectives.map((item) => <li key={item}>{item}</li>)}</ul></section>}
            {syllabus && syllabus.length > 0 && <section><h2>{si ? 'විෂය නිර්දේශය' : 'Syllabus and curriculum'}</h2><ul>{syllabus.map((item) => <li key={item}>{item}</li>)}</ul></section>}
            {course.sections.length > 0 && <section><h2>{si ? 'මොඩියුල සහ පාඩම්' : 'Modules and lessons'}</h2>{course.sections.map((section) => <div className="panel" key={section.id}><h3>{si ? section.titleSi || section.titleEn : section.titleEn}</h3><ul>{section.lessons.map((lesson) => <li key={lesson.id}>{si ? lesson.titleSi || lesson.titleEn : lesson.titleEn}</li>)}</ul></div>)}</section>}
            {course.deliveryModes && course.deliveryModes.length > 0 && <p><strong>{si ? 'ඉගෙනුම් ක්‍රම:' : 'Delivery:'}</strong> {course.deliveryModes.join(', ')}</p>}
            {course.enrollmentOpen && <Link className="btn btn-primary" href={`/register?course=${course.slug}`}>{si ? 'ලියාපදිංචි වන්න' : 'Register for this course'}</Link>}
          </article>
        </div>
      </main>
      <SiteFooter locale={locale} />
    </>
  );
}
