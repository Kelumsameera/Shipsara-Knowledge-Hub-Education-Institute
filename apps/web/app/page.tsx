import Link from 'next/link';
import Image from 'next/image';
import type { Metadata } from 'next';
import { ArrowRight, BellRing, BookOpen, ChartNoAxesCombined, Code2, GraduationCap, Languages, MonitorPlay, Navigation, UserPlus, UsersRound } from 'lucide-react';
import { TeacherAvatar } from '@/components/TeacherAvatar';
import { t } from '@skh/i18n';
import { getLocale, publicGet } from '@/lib/server';
import { SiteHeader, SiteFooter, ContactList, SocialLinks } from '@/components/SiteChrome';
import { CourseImage } from '@/components/CourseImage';
import { ContactForm } from '@/components/ContactForm';
import { WhatsappIcon } from '@/components/SocialIcons';
import { SITE_URL } from '@/lib/siteUrl';
import { JsonLd } from '@/components/JsonLd';
import { Blocks, faqItems, parse } from '@/components/CmsText';
import { EventCard, GalleryGrid, splitEvents, type GalleryItem, type SiteEvent } from '@/components/SiteContent';
import { contactFrom, directionsLink, socials, waLink } from '@/lib/contact';
import { ClassList, pickVaried, PublicClass } from '@/components/ClassList';

interface Teacher { id: string; fullName: string; fullNameSi: string | null; bio: string | null; bioSi: string | null; qualifications: string | null; photoKey?: string | null; classTeachers: { class: { nameEn: string; nameSi: string | null } }[] }
interface Catalog { branches: { id: string; name: string; nameSi: string | null; address: string | null; phone: string | null; email: string | null }[] }
interface PublicSettings { 'institute.contact'?: { phone?: string; whatsapp?: string; address?: string; facebook?: string; instagram?: string; youtube?: string; tiktok?: string; email?: string } }
interface Announcement { id: string; titleEn: string; titleSi: string | null; bodyEn: string; bodySi: string | null; isEmergency: boolean }
interface HomePage { titleEn: string; titleSi: string | null; bodyEn: string; bodySi: string | null }
interface PublicCourse { id: string; slug: string; titleEn: string; titleSi: string | null; category: string | null; shortDescriptionEn: string | null; shortDescriptionSi: string | null; descriptionEn: string | null; descriptionSi: string | null; thumbnailKey: string | null; coverKey: string | null; isFeatured: boolean; enrollmentOpen: boolean }

const features = [
  { icon: MonitorPlay, label: 'nav.onlineClasses', detail: 'web.featureLive', href: '/classes?mode=ONLINE' },
  { icon: BookOpen, label: 'web.featureLearning', detail: 'web.featureMaterials', href: '/login?next=/student/courses' },
  { icon: GraduationCap, label: 'web.featureLibrary', detail: 'nav.recordedCourses', href: '/courses' },
  { icon: ChartNoAxesCombined, label: 'web.featureProgress', detail: 'web.featureResults', href: '/#parents' },
  { icon: UsersRound, label: 'web.featureFamilies', detail: 'web.featureSupport', href: '/portal' },
] as const;

const why = [
  { icon: BellRing, title: 'web.whyAlertsT', text: 'web.whyAlerts' },
  { icon: MonitorPlay, title: 'web.whyWaysT', text: 'web.whyWays' },
  { icon: Code2, title: 'web.whyTechT', text: 'web.whyTech' },
  { icon: ChartNoAxesCombined, title: 'web.whyResultsT', text: 'web.whyResults' },
  { icon: Languages, title: 'web.whyLangT', text: 'web.whyLang' },
] as const;
/** Text pages that also get a short part on the home page once the institute publishes them. Nothing is shown before that. */
const EXTRA = ['facilities', 'achievements', 'testimonials'] as const;

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  // The administrator's own title and description (Settings) come from the layout and win over these.
  const seo = (await publicGet<Record<string, { titleEn?: string; descriptionEn?: string }>>('/settings'))?.['institute.seo'];
  return { alternates: { canonical: '/' }, ...(seo?.titleEn ? {} : { title: { absolute: t(locale, 'web.homeMetaTitle') } }), ...(seo?.descriptionEn ? {} : { description: t(locale, 'web.homeMetaDesc') }) };
}

export default async function Home() {
  const locale = await getLocale();
  const si = locale === 'si';
  const [classes, teachers, catalog, news, homePage, settings, courses, faq, events, gallery, pageList] = await Promise.all([
    publicGet<PublicClass[]>('/classes'), publicGet<Teacher[]>('/teachers'), publicGet<Catalog>('/catalog'), publicGet<Announcement[]>('/announcements'), publicGet<HomePage>('/pages/home'), publicGet<PublicSettings>('/settings'), publicGet<PublicCourse[]>('/courses', 30),
    publicGet<HomePage>('/pages/faq'), publicGet<SiteEvent[]>('/events'), publicGet<GalleryItem[]>('/gallery'), publicGet<{ slug: string }[]>('/pages'),
  ]);
  const extra = (await Promise.all(EXTRA.filter((s) => pageList?.some((p) => p.slug === s)).map(async (slug) => ({ slug, page: await publicGet<HomePage>(`/pages/${slug}`) })))).filter((x) => x.page);
  const questions = faq ? faqItems(si ? faq.bodySi || faq.bodyEn : faq.bodyEn).slice(0, 5) : [];
  const coming = splitEvents(events ?? []).coming.slice(0, 3);
  const contact = contactFrom(settings); const dir = directionsLink(contact);
  const jsonLd = { '@context': 'https://schema.org', '@type': 'EducationalOrganization', name: 'Sipsara Knowledge Hub', alternateName: 'සිප්සාරා', slogan: 'හීන විතරක් අරන් එන්න', url: SITE_URL, logo: `${SITE_URL}/brand/logo.png`, image: `${SITE_URL}/brand/share.jpg`, telephone: contact.phone, email: contact.email || undefined,
    address: contact.address ? { '@type': 'PostalAddress', streetAddress: contact.address, addressLocality: 'Mahiyanganaya', addressCountry: 'LK' } : undefined, sameAs: socials(contact).map((x) => x.href) };
  return (
    <>
      <SiteHeader locale={locale} home />
      <main id="main">
        <section className="sipsara-hero" aria-labelledby="hero-title">
          <div className="sipsara-hero-stage">
            <div className="sipsara-hero-copy">
              <p className="sipsara-hero-kicker">SIPSARA KNOWLEDGE HUB</p>
              <h1 id="hero-title" lang="si">{t('si', 'web.heroTitle')}</h1>
              <p className="sipsara-hero-translation">{t('en', 'web.heroTitle')}</p>
              <p className="sipsara-hero-description">{t(locale, 'web.heroText')}</p>
              <div className="row sipsara-hero-actions">
                <Link href="/classes" className="btn btn-gold">{t(locale, 'web.findClass')}<ArrowRight size={20} aria-hidden /></Link>
                <Link href="/register" className="btn btn-ghost"><UserPlus size={20} aria-hidden />{t(locale, 'web.registerNow')}</Link>
              </div>
            </div>
            <div className="sipsara-hero-photo" aria-hidden="true">
              <div className="sipsara-hero-photo-crop">
                <Image src="/brand/classroom-learning.webp" alt="" fill priority sizes="(max-width: 900px) 100vw, 58vw" />
              </div>
            </div>
          </div>
          <ul className="sipsara-features">
            {features.map(({ icon: Icon, href, label, detail }) => (
              <li key={label}>
                <Link href={href}>
                  <Icon size={30} strokeWidth={1.6} aria-hidden />
                  <span><strong>{t(locale, label)}</strong><small>{t(locale, detail)}</small></span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        {homePage && (
          <section className="wrap sipsara-home-note" aria-labelledby="home-note-title">
            <h2 id="home-note-title">{si ? homePage.titleSi || homePage.titleEn : homePage.titleEn}</h2>
            <p>{si ? homePage.bodySi || homePage.bodyEn : homePage.bodyEn}</p>
          </section>
        )}

        {news && news.length > 0 && (
          <section className="wrap" aria-label={t(locale, 'nav.announcements')} style={{ marginTop: '1.5rem' }}>
            {news.slice(0, 3).map((n) => (
              <div key={n.id} className={n.isEmergency ? 'alert alert-bad' : 'alert alert-warn'}>
                <strong>{si ? n.titleSi || n.titleEn : n.titleEn}</strong> — {si ? n.bodySi || n.bodyEn : n.bodyEn}
              </div>
            ))}
          </section>
        )}

        {courses && courses.length > 0 && (
          <section className="section" aria-labelledby="courses-title">
            <div className="wrap">
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <h2 id="courses-title">{t(locale, 'web.coursesTitle')}</h2>
                <Link href="/courses">{t(locale, 'web.viewAll')}</Link>
              </div>
              <div className="grid" style={{ marginTop: '1.2rem' }}>
                {courses.slice(0, 5).map((course) => {
                  const title = si ? course.titleSi || course.titleEn : course.titleEn;
                  const description = si
                    ? course.shortDescriptionSi || course.descriptionSi || course.shortDescriptionEn || course.descriptionEn
                    : course.shortDescriptionEn || course.descriptionEn || course.shortDescriptionSi || course.descriptionSi;
                  return (
                    <article key={course.id} className="panel stack">
                      <CourseImage course={course} sizes="(max-width: 640px) 100vw, 380px" />
                      {course.category && <span className="chip">{course.category}</span>}
                      <h3 style={{ margin: 0 }}>{title}</h3>
                      {description && <p className="muted">{description}</p>}
                      <div className="row" style={{ marginTop: 'auto' }}>
                        <Link className="btn btn-primary btn-sm" href={`/courses/${course.slug}`}>{t(locale, 'web.viewCourse')}</Link>
                        {course.enrollmentOpen && <Link className="btn btn-ghost btn-sm" href={`/register?course=${course.slug}`}>{t(locale, 'nav.register')}</Link>}
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        <section className="section" aria-labelledby="classes-title">
          <div className="wrap">
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <h2 id="classes-title">{t(locale, 'web.classesTitle')}</h2>
              <Link href="/classes">{t(locale, 'web.viewAll')}{classes && classes.length > 9 ? ` (${classes.length})` : ''}</Link>
            </div>
            {classes ? <ClassList classes={pickVaried(classes, 9)} locale={locale} heading="h3" /> : <p className="alert alert-warn">{t(locale, 'errors.generic')}</p>}
          </div>
        </section>

        {coming.length > 0 && (
          <section className="section" aria-labelledby="events-title">
            <div className="wrap">
              <div className="row" style={{ justifyContent: 'space-between' }}><h2 id="events-title">{t(locale, 'web.eventsTitle')}</h2><Link href="/events">{t(locale, 'web.viewAll')}</Link></div>
              <div className="grid">{coming.map((e) => <EventCard key={e.id} e={e} locale={locale} heading="h3" />)}</div>
            </div>
          </section>
        )}

        <section className="section" aria-labelledby="why-title">
          <div className="wrap">
            <h2 id="why-title">{t(locale, 'web.whyTitle')}</h2>
            <ul className="why-list">
              {why.map(({ icon: Icon, title, text }) => <li key={title}><Icon size={26} strokeWidth={1.7} aria-hidden /><div><h3>{t(locale, title)}</h3><p>{t(locale, text)}</p></div></li>)}
            </ul>
          </div>
        </section>

        {extra.map(({ slug, page }) => {
          const first = parse(si ? page!.bodySi || page!.bodyEn : page!.bodyEn).slice(0, 2);
          return (
            <section key={slug} className="section" aria-labelledby={`${slug}-title`}>
              <div className="wrap"><h2 id={`${slug}-title`}>{si ? page!.titleSi || page!.titleEn : page!.titleEn}</h2><Blocks blocks={first} /><Link href={`/p/${slug}`}>{t(locale, 'web.readMore')}</Link></div>
            </section>
          );
        })}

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
              <div className="grid home-teachers">
                {teachers.map((tr) => (
                  <article key={tr.id} className="panel">
                    <div className="home-teacher-head">
                      <TeacherAvatar teacher={tr} name={si ? tr.fullNameSi || tr.fullName : tr.fullName} />
                      <h3><Link href={`/teachers/${tr.id}`}>{si ? tr.fullNameSi || tr.fullName : tr.fullName}</Link></h3>
                    </div>
                    {(si ? tr.bioSi || tr.bio : tr.bio) && <p>{si ? tr.bioSi || tr.bio : tr.bio}</p>}
                    {tr.qualifications && <p className="muted">{tr.qualifications}</p>}
                    {tr.classTeachers.length > 0 && <p className="muted">{tr.classTeachers.slice(0, 4).map((c) => (si ? c.class.nameSi || c.class.nameEn : c.class.nameEn)).join(', ')}{tr.classTeachers.length > 4 ? ' …' : ''}</p>}
                  </article>
                ))}
              </div>
            ) : <p className="muted">{t(locale, 'web.noTeachers')}</p>}
          </div>
        </section>

        {gallery && gallery.length > 0 && (
          <section className="section" aria-labelledby="gallery-title">
            <div className="wrap">
              <div className="row" style={{ justifyContent: 'space-between' }}><h2 id="gallery-title">{t(locale, 'web.galleryTitle')}</h2><Link href="/gallery">{t(locale, 'web.viewAll')}</Link></div>
              <GalleryGrid items={gallery.slice(0, 6)} locale={locale} />
            </div>
          </section>
        )}

        {questions.length > 0 && (
          <section className="section" aria-labelledby="faq-title">
            <div className="wrap">
              <div className="row" style={{ justifyContent: 'space-between' }}><h2 id="faq-title">{si ? faq!.titleSi || faq!.titleEn : faq!.titleEn}</h2><Link href="/p/faq">{t(locale, 'web.faqAll')}</Link></div>
              <div className="cms-body home-faq">{questions.map((q) => <details key={q.question} className="cms-faq"><summary>{q.question}</summary><div><Blocks blocks={q.blocks} /></div></details>)}</div>
            </div>
          </section>
        )}

        <section className="section section-lav" id="contact" aria-labelledby="contact-title">
          <div className="wrap">
            <h2 id="contact-title">{t(locale, 'web.contactTitle')}</h2>
            <p className="muted" style={{ marginTop: 0 }}>{t(locale, 'web.contactLead')}</p>
            <div className="contact-grid">
              <div className="panel contact-card">
                <ContactList c={contact} locale={locale} />
                {(catalog?.branches ?? []).length > 1 && <div className="contact-branches">
                  {(catalog?.branches ?? []).map((b) => <p key={b.id}><b>{si ? b.nameSi || b.name : b.name}</b>{b.address ? ` · ${b.address}` : ''}{b.phone ? <> · <a href={`tel:${b.phone}`}>{b.phone}</a></> : null}</p>)}
                </div>}
                <div className="row contact-actions">
                  {dir && <a className="btn btn-primary" href={dir} target="_blank" rel="noopener noreferrer"><Navigation size={17} aria-hidden />{t(locale, 'web.getDirections')}</a>}
                  {waLink(contact) && <a className="btn btn-wa" href={waLink(contact)!} target="_blank" rel="noopener noreferrer"><WhatsappIcon size={18} />{t(locale, 'web.chatWhatsapp')}</a>}
                </div>
                <SocialLinks c={contact} className="site-social site-social-light" />
              </div>
              <ContactForm locale={locale} />
            </div>
          </div>
        </section>
      </main>
      <SiteFooter locale={locale} />
      <JsonLd data={jsonLd} />
    </>
  );
}
