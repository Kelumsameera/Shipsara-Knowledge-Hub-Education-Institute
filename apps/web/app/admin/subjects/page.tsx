'use client';
import { useT } from '@/lib/i18n';
import { PortalShell } from '@/components/Portal';
import { Crud } from '@/components/Crud';

export default function Page() {
  const t = useT();
  return <PortalShell title={t('ui.n.subjects')}><Crud id="subjects" title={t('ui.n.subjects')} path="/academics/subjects" managePerm="academics.manage"
    columns={[{ key: 'code', header: t('dt.code'), cell: (r) => r.code, sortable: true }, { key: 'nameEn', header: t('ref.nameEn'), cell: (r) => r.nameEn, sortable: true }, { key: 'nameSi', header: t('ref.nameSi'), cell: (r) => r.nameSi }]}
    fields={[{ name: 'code', label: t('dt.code'), required: true, hint: t('ref.codeHint') }, { name: 'nameEn', label: t('ref.nameEn'), required: true }, { name: 'nameSi', label: t('ref.nameSi'), required: true }]} /></PortalShell>;
}
