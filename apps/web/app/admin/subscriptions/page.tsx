'use client';
import { useRouter } from 'next/navigation';
import { useLocale, useT } from '@/lib/i18n';
import { money } from '@/lib/format';
import { PortalShell } from '@/components/Portal';
import { DataTable } from '@/components/DataTable';

const ST = ['PENDING', 'ACTIVE', 'GRACE_PERIOD', 'EXPIRED', 'CANCELLED', 'SUSPENDED', 'REFUNDED'];
const TONE: Record<string, string> = { ACTIVE: 'chip-ok', GRACE_PERIOD: 'chip-warn', PENDING: 'chip-warn', EXPIRED: '', CANCELLED: 'chip-bad', SUSPENDED: 'chip-bad', REFUNDED: '' };

function Subscriptions() {
  const t = useT(); const l = useLocale(); const router = useRouter();
  const d = (x?: string | null) => x ? new Date(x).toLocaleDateString(l === 'si' ? 'si-LK' : 'en-LK', { timeZone: 'Asia/Colombo', dateStyle: 'medium' }) : '—';
  return (
    <DataTable id="subs" title={t('ui.n.subscriptions')} path="/admin/subscriptions" searchable onRow={(r) => router.push(`/admin/students?q=${encodeURIComponent(r.student.studentNo ?? r.student.fullNameEn)}`)}
      filters={[{ key: 'status', label: t('dt.status'), options: ST.map((s) => [s, t(`ce.sst.${s}`)]) }]}
      columns={[
        { key: 'student', header: t('fin.student'), cell: (r) => <span>{l === 'si' ? r.student.fullNameSi || r.student.fullNameEn : r.student.fullNameEn} <span className="muted">{r.student.studentNo}</span></span>, csv: (r) => `${r.student.fullNameEn} (${r.student.studentNo})` },
        { key: 'package', header: t('ce.package'), cell: (r) => l === 'si' ? r.package.nameSi || r.package.nameEn : r.package.nameEn, csv: (r) => r.package.nameEn },
        { key: 'price', header: t('fin.amount'), cell: (r) => money(r.package.price, l), csv: (r) => (r.package.price / 100).toFixed(2), align: 'end' },
        { key: 'period', header: t('ce.period'), cell: (r) => `${d(r.startsAt)} – ${d(r.endsAt)}`, csv: (r) => `${r.startsAt ?? ''} - ${r.endsAt ?? ''}` },
        { key: 'invoice', header: t('ce.invoice'), cell: (r) => r.invoice?.number ?? '—', hidden: true },
        { key: 'status', header: t('dt.status'), cell: (r) => <span className={`chip ${TONE[r.status] ?? ''}`}>{t(`ce.sst.${r.status}`)}</span>, csv: (r) => r.status },
      ]} />
  );
}
export default function Page() { const t = useT(); return <PortalShell title={t('ui.n.subscriptions')} subtitle={t('ce.subHint')}><Subscriptions /></PortalShell>; }
