import Link from 'next/link';
import { CalendarDays, MapPin, UserRound } from 'lucide-react';
import { t } from '@skh/i18n';
import type { Locale } from '@skh/i18n';
import { money, day, time12, modeKey } from '@/lib/format';
import { ClassBanner } from '@/components/ClassBanner';

export interface PublicClass {
  id: string; code: string; nameEn: string; nameSi: string | null; mode: string; medium?: string | null; monthlyFee: number; seatsLeft: number;
  subject: { code?: string; nameEn: string; nameSi: string }; grade: { id: string; nameEn: string; nameSi: string } | null; branch: { name: string; nameSi: string | null };
  schedules: { dayOfWeek: number; startTime: string; endTime: string }[]; teachers: { teacher: { id: string; fullName: string; fullNameSi: string | null } }[];
  descriptionEn: string | null; descriptionSi: string | null; imageKey?: string | null;
}

/** A short selection that takes one class from each subject in turn, so the home page shows the whole range. */
export function pickVaried(classes: PublicClass[], n: number): PublicClass[] {
  const groups = new Map<string, PublicClass[]>();
  for (const c of classes) groups.set(c.subject.nameEn, [...(groups.get(c.subject.nameEn) ?? []), c]);
  const out: PublicClass[] = [];
  for (let i = 0; out.length < Math.min(n, classes.length); i++) for (const g of groups.values()) if (g[i] && out.length < n) out.push(g[i]!);
  return out;
}

export function ClassCard({ c, locale, heading: Heading = 'h2' }: { c: PublicClass; locale: Locale; heading?: 'h2' | 'h3' }) {
  const si = locale === 'si';
  return (
    <li className="panel class-card">
      <ClassBanner c={c} si={si} />
      <div className="class-card-chips">
        <span className="chip">{si ? c.subject.nameSi : c.subject.nameEn}</span>
        <span className="chip">{t(locale, modeKey(c.mode))}</span>
      </div>
      <Heading className="class-card-title"><Link href={`/classes/${c.id}`}>{si ? c.nameSi || c.nameEn : c.nameEn}</Link></Heading>
      <ul className="class-card-facts">
        <li><MapPin size={16} aria-hidden /><span>{si ? c.branch.nameSi || c.branch.name : c.branch.name}</span></li>
        {c.schedules.length > 0 && <li><CalendarDays size={16} aria-hidden /><span>{c.schedules.map((s, i) => <span key={i} className="class-card-time">{day(s.dayOfWeek, locale)} {time12(s.startTime, locale)}–{time12(s.endTime, locale)}</span>)}</span></li>}
        {c.teachers.length > 0 && <li><UserRound size={16} aria-hidden /><span><span className="sr-only">{t(locale, 'web.teacherBy')}: </span>{c.teachers.map((x) => (si ? x.teacher.fullNameSi || x.teacher.fullName : x.teacher.fullName)).join(', ')}</span></li>}
      </ul>
      {(c.descriptionEn || c.descriptionSi) && <p className="muted class-card-note">{si ? c.descriptionSi || c.descriptionEn : c.descriptionEn || c.descriptionSi}</p>}
      <div className="class-card-foot">
        <div className="class-card-fee">{c.monthlyFee > 0 ? <><b>{money(c.monthlyFee, locale)}</b> <small className="muted">{t(locale, 'web.perMonth')}</small></> : <span className="muted">{t(locale, 'web.feeAsk')}</span>}</div>
        <div className="row">
          <Link className="btn btn-primary btn-sm" href={`/register?class=${c.id}`} aria-label={`${t(locale, 'nav.register')}: ${si ? c.nameSi || c.nameEn : c.nameEn}`}>{t(locale, 'nav.register')}</Link>
          <span className={c.seatsLeft > 0 ? 'chip chip-ok' : 'chip chip-warn'}>{c.seatsLeft > 0 ? t(locale, 'web.seatsLeft', { n: c.seatsLeft }) : t(locale, 'web.full')}</span>
        </div>
      </div>
    </li>
  );
}

export function ClassList({ classes, locale, heading }: { classes: PublicClass[]; locale: Locale; heading?: 'h2' | 'h3' }) {
  if (!classes.length) return <p className="muted">{t(locale, 'web.noClasses')}</p>;
  return (
    <ul className="class-cards" aria-label={t(locale, 'web.classesTitle')}>
      {classes.map((c) => <ClassCard key={c.id} c={c} locale={locale} heading={heading} />)}
    </ul>
  );
}
