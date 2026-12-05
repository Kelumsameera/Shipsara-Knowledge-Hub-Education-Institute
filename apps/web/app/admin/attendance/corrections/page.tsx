'use client';
import { useLocale, useT } from '@/lib/i18n';
import { PortalShell } from '@/components/Portal';
import { DataTable } from '@/components/DataTable';

function Corrections() {
  const t = useT(); const l = useLocale();
  const fmt = (d?: string | null) => d ? new Date(d).toLocaleString(l === 'si' ? 'si-LK' : 'en-LK', { timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short' }) : '—';
  const name = (o: any) => l === 'si' ? o.fullNameSi || o.nameSi || o.fullNameEn || o.nameEn : o.fullNameEn ?? o.nameEn;
  const st = (s?: string | null) => s ? t(`attendanceStatus.${s}`) : '—';
  return (
    <DataTable id="att-corr" title={t('ui.n.corrections')} path="/attendance/corrections" searchable
      emptyText={t('dt.empty')}
      columns={[
        { key: 'when', header: t('ath.when'), cell: (r) => fmt(r.serverReceivedAt), csv: (r) => r.serverReceivedAt },
        { key: 'student', header: t('fin.student'), cell: (r) => <span>{name(r.student)} <span className="muted">{r.student.studentNo}</span></span>, csv: (r) => `${r.student.fullNameEn} (${r.student.studentNo})` },
        { key: 'session', header: t('ath.session'), cell: (r) => `${r.session.class.code} · ${fmt(r.session.startsAt)}`, csv: (r) => `${r.session.class.code} ${r.session.startsAt}` },
        { key: 'change', header: t('ath.change'), cell: (r) => <span>{st(r.from)} → <b>{st(r.to)}</b></span>, csv: (r) => `${r.from ?? ''} -> ${r.to ?? ''}` },
        { key: 'reason', header: t('ath.reason'), cell: (r) => r.reason ?? '—' },
        { key: 'by', header: t('ath.by'), cell: (r) => r.recordedBy ?? '—' },
      ]} />
  );
}
export default function Page() { const t = useT(); return <PortalShell title={t('ui.n.corrections')} subtitle={t('ath.correctionsHint')}><Corrections /></PortalShell>; }
