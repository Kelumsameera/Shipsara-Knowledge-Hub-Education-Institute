'use client';
import { useLocale, useT } from '@/lib/i18n';
import { PortalShell } from '@/components/Portal';
import { DataTable } from '@/components/DataTable';

function Parents() {
  const t = useT(); const l = useLocale();
  return <DataTable id="parents" title={t('ui.n.parents')} path="/admin/guardians" columns={[
    { key: 'name', header: t('dt.name'), cell: (r) => r.fullName, sortable: true },
    { key: 'phone', header: t('ui.p.phone'), cell: (r) => <a href={`tel:${r.phone}`}>{r.phone}</a>, csv: (r) => r.phone },
    { key: 'email', header: t('ui.p.email'), cell: (r) => r.email ?? '—', hidden: true },
    { key: 'children', header: t('adm.children'), cell: (r) => r.students.map((s: any) => `${l === 'si' ? s.student.fullNameSi || s.student.fullNameEn : s.student.fullNameEn}${s.student.studentNo ? ` (${s.student.studentNo})` : ''}`).join(', ') || '—' },
    { key: 'verified', header: t('adm.verified'), cell: (r) => r.students.some((s: any) => s.verifiedAt) ? <span className="chip chip-ok">{t('adm.verified')}</span> : <span className="chip chip-warn">{t('adm.unverified')}</span>, csv: (r) => r.students.some((s: any) => s.verifiedAt) ? 'yes' : 'no' },
    { key: 'account', header: t('adm.account'), cell: (r) => r.user ? t(`adm.us.${r.user.status}`) : t('adm.noAccount'), csv: (r) => r.user?.status ?? 'none' },
  ]} />;
}
export default function Page() { const t = useT(); return <PortalShell title={t('ui.n.parents')}><Parents /></PortalShell>; }
