import type { Metadata } from 'next';
import { t } from '@skh/i18n';
import { getLocale, publicGet } from '@/lib/server';
import { SiteHeader, SiteFooter } from '@/components/SiteChrome';
import { ClassList, PublicClass } from '@/components/ClassList';

export const metadata: Metadata = { title: 'Classes · පන්ති', description: 'Find physical, online and hybrid classes by grade and subject.' };
interface Catalog { grades: { id: string; nameEn: string; nameSi: string }[]; subjects: { id: string; nameEn: string; nameSi: string }[] }

export default async function Classes({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const locale = await getLocale();
  const si = locale === 'si';
  const qs = new URLSearchParams(Object.entries(sp).filter(([k, v]) => v && ['gradeId', 'subjectId', 'mode'].includes(k)) as [string, string][]).toString();
  const [catalog, classes] = await Promise.all([publicGet<Catalog>('/catalog'), publicGet<PublicClass[]>(`/classes${qs ? `?${qs}` : ''}`, 30)]);
  return (
    <>
      <SiteHeader locale={locale} />
      <main id="main" className="section">
        <div className="wrap">
          <h1>{t(locale, 'web.classesTitle')}</h1>
          {/* Plain GET form: works without JavaScript and on slow phones. */}
          <form className="panel-soft row" method="get" style={{ marginBottom: '1.5rem', alignItems: 'flex-end' }}>
            <div style={{ flex: '1 1 180px' }}>
              <label htmlFor="g">{t(locale, 'web.grade')}</label>
              <select id="g" name="gradeId" defaultValue={sp.gradeId ?? ''}>
                <option value="">{t(locale, 'web.allGrades')}</option>
                {catalog?.grades.map((g) => <option key={g.id} value={g.id}>{si ? g.nameSi : g.nameEn}</option>)}
              </select>
            </div>
            <div style={{ flex: '1 1 180px' }}>
              <label htmlFor="s">{t(locale, 'nav.classes')}</label>
              <select id="s" name="subjectId" defaultValue={sp.subjectId ?? ''}>
                <option value="">{t(locale, 'web.allSubjects')}</option>
                {catalog?.subjects.map((s) => <option key={s.id} value={s.id}>{si ? s.nameSi : s.nameEn}</option>)}
              </select>
            </div>
            <div style={{ flex: '1 1 160px' }}>
              <label htmlFor="m">{t(locale, 'web.medium')}</label>
              <select id="m" name="mode" defaultValue={sp.mode ?? ''}>
                <option value="">{t(locale, 'web.allModes')}</option>
                <option value="PHYSICAL">{t(locale, 'web.physical')}</option><option value="ONLINE">{t(locale, 'web.online')}</option><option value="HYBRID">{t(locale, 'web.hybrid')}</option>
              </select>
            </div>
            <button className="btn btn-primary" type="submit">{t(locale, 'actions.search')}</button>
          </form>
          {classes ? <ClassList classes={classes} locale={locale} /> : <p className="alert alert-warn">{t(locale, 'errors.generic')}</p>}
        </div>
      </main>
      <SiteFooter locale={locale} />
    </>
  );
}
