'use client';
import { useLocale, useT } from '@/lib/i18n';
import { PortalShell } from '@/components/Portal';
import { Crud } from '@/components/Crud';
import { money } from '@/lib/format';

const TYPES = ['FREE', 'SINGLE_COURSE', 'MONTHLY', 'TERM', 'ANNUAL', 'PHYSICAL_CLASS', 'ONLINE_CLASS', 'HYBRID_CLASS', 'SUBJECT_BUNDLE', 'GRADE_BUNDLE', 'TRIAL', 'LIFETIME'];
export default function Page() {
  const t = useT(); const l = useLocale();
  return <PortalShell title={t('ui.n.packages')} subtitle={t('fin.pkgHint')}><Crud id="packages" title={t('ui.n.packages')} path="/packages" writePath="/finance/packages" managePerm="packages.manage" canDelete={false}
    columns={[{ key: 'code', header: t('dt.code'), cell: (r) => r.code, sortable: true }, { key: 'nameEn', header: t('dt.name'), cell: (r) => l === 'si' ? r.nameSi || r.nameEn : r.nameEn, sortable: true },
      { key: 'type', header: t('fin.pkgType'), cell: (r) => t(`fin.pkgTypes.${r.type}`), csv: (r) => r.type }, { key: 'price', header: t('fin.price'), cell: (r) => money(r.price, l), csv: (r) => (r.price / 100).toFixed(2), align: 'end' },
      { key: 'duration', header: t('fin.duration'), cell: (r) => r.durationDays ? t('fin.days', { n: r.durationDays }) : '—' }, { key: 'courses', header: t('fin.courses'), cell: (r) => r.items?.length ?? 0 }]}
    fields={[{ name: 'code', label: t('dt.code'), required: true, editable: false }, { name: 'nameEn', label: t('ref.nameEn'), required: true }, { name: 'nameSi', label: t('ref.nameSi') },
      { name: 'type', label: t('fin.pkgType'), type: 'select', options: TYPES.map((x) => [x, t(`fin.pkgTypes.${x}`)]), required: true },
      { name: 'price', label: t('fin.priceCents'), type: 'number', required: true, hint: t('fin.amountHint') }, { name: 'durationDays', label: t('fin.durationDays'), type: 'number' },
      { name: 'graceDays', label: t('fin.graceDays'), type: 'number' }, { name: 'isActive', label: t('dt.active'), type: 'checkbox' }]} /></PortalShell>;
}
