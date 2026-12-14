import type { Metadata } from 'next';
import { t } from '@skh/i18n';
import { getLocale, publicGet } from '@/lib/server';
import { SiteHeader, SiteFooter } from '@/components/SiteChrome';
import { ClassCard, PublicClass } from '@/components/ClassList';
import { LoadProblem } from '@/components/LoadProblem';
import { ClassFinder } from '@/components/ClassFinder';

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  return { title: t(locale, 'web.classesTitle'), description: t(locale, 'web.classesMetaDesc'), alternates: { canonical: '/classes' } };
}
interface Catalog { grades: { id: string; nameEn: string; nameSi: string }[]; subjects: { id: string; code: string; nameEn: string; nameSi: string }[] }
interface Course { slug: string; titleEn: string; titleSi: string | null; category: string | null }

export default async function Classes({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const locale = await getLocale();
  const si = locale === 'si';
  const one = (k: string) => { const v = sp[k]; return ((Array.isArray(v) ? v[0] : v) ?? '').slice(0, 80); };
  // All classes are sent once; ClassFinder narrows them while the visitor types.
  const [catalog, classes, courses] = await Promise.all([publicGet<Catalog>('/catalog'), publicGet<PublicClass[]>('/classes', 30), publicGet<Course[]>('/courses', 60)]);
  const w = (k: string) => t(locale, `web.${k}`);
  return (
    <>
      <SiteHeader locale={locale} />
      <main id="main" className="section">
        <div className="wrap">
          <h1>{t(locale, 'web.classesTitle')}</h1>
          {classes ? <ClassFinder
            classes={classes} cards={classes.map((c) => <ClassCard key={c.id} c={c} locale={locale} />)} si={si}
            grades={catalog?.grades ?? []} subjects={catalog?.subjects ?? []} courses={(courses ?? []).map(({ slug, titleEn, titleSi, category }) => ({ slug, titleEn, titleSi, category }))}
            initial={{ q: one('q'), gradeId: one('gradeId'), subjectId: one('subjectId'), mode: one('mode') }}
            labels={{
              search: w('findClass'), placeholder: w('cfPlaceholder'), grade: w('grade'), allGrades: w('allGrades'), subject: w('cfSubject'), allSubjects: w('allSubjects'), mode: w('cfMode'), allModes: w('allModes'),
              physical: w('physical'), online: w('online'), hybrid: w('hybrid'), submit: t(locale, 'actions.search'), clear: w('cfClear'), suggestions: w('cfSuggestions'), class: w('cfClass'), course: w('cfCourse'),
              count: t(locale, 'web.cfCount', { n: '#' }), similar: w('cfSimilar'), none: w('cfNone'), noGrade: w('cfNoGrade'), title: w('classesTitle'),
            }} /> : <LoadProblem locale={locale} />}
        </div>
      </main>
      <SiteFooter locale={locale} />
    </>
  );
}
