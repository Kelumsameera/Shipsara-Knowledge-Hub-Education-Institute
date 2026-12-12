import Link from 'next/link';
import { t } from '@skh/i18n';
import type { Locale } from '@skh/i18n';
import { money, day, time12, modeKey } from '@/lib/format';

export interface PublicClass {
  id: string; code: string; nameEn: string; nameSi: string | null; mode: string; monthlyFee: number; seatsLeft: number;
  subject: { nameEn: string; nameSi: string }; grade: { id: string; nameEn: string; nameSi: string } | null; branch: { name: string; nameSi: string | null };
  schedules: { dayOfWeek: number; startTime: string; endTime: string }[]; teachers: { teacher: { id: string; fullName: string; fullNameSi: string | null } }[];
  descriptionEn: string | null; descriptionSi: string | null;
}

export function ClassList({ classes, locale }: { classes: PublicClass[]; locale: Locale }) {
  if (!classes.length) return <p className="muted">{t(locale, 'web.noClasses')}</p>;
  const si = locale === 'si';
  return (
    <ul className="list" aria-label={t(locale, 'web.classesTitle')}>
      {classes.map((c) => (
        <li key={c.id} className="class-item">
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <h3 style={{ margin: 0 }}>{si ? c.nameSi || c.nameEn : c.nameEn}</h3>
            <span className="fee">{c.monthlyFee > 0 ? <>{money(c.monthlyFee, locale)} <small className="muted" style={{ fontSize: '1rem', fontWeight: 500 }}>{t(locale, 'web.perMonth')}</small></> : <small className="muted" style={{ fontSize: '1rem', fontWeight: 500 }}>{t(locale, 'web.feeAsk')}</small>}</span>
          </div>
          <div className="row muted">
            <span className="chip">{t(locale, modeKey(c.mode))}</span>
            {c.grade && <span>{si ? c.grade.nameSi : c.grade.nameEn}</span>}
            <span>{si ? c.subject.nameSi : c.subject.nameEn}</span>
            <span>{si ? c.branch.nameSi || c.branch.name : c.branch.name}</span>
          </div>
          {c.schedules.length > 0 && <div>{c.schedules.map((s, i) => <span key={i} style={{ marginRight: '1rem' }}>{day(s.dayOfWeek, locale)} {time12(s.startTime, locale)}–{time12(s.endTime, locale)}</span>)}</div>}
          {c.teachers.length > 0 && <div className="muted">{t(locale, 'web.teacherBy')}: {c.teachers.map((x) => (si ? x.teacher.fullNameSi || x.teacher.fullName : x.teacher.fullName)).join(', ')}</div>}
          <div className="row" style={{ marginTop: '.4rem' }}>
            <span className={c.seatsLeft > 0 ? 'chip chip-ok' : 'chip chip-warn'}>{c.seatsLeft > 0 ? `✓ ${t(locale, 'web.seatsLeft', { n: c.seatsLeft })}` : `⏳ ${t(locale, 'web.full')}`}</span>
            <Link className="btn btn-primary btn-sm" href={`/register?class=${c.id}`}>{t(locale, 'nav.register')}</Link>
          </div>
        </li>
      ))}
    </ul>
  );
}
