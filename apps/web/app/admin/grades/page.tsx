'use client';
import { useT } from '@/lib/i18n';
import { PortalShell } from '@/components/Portal';
import { Crud } from '@/components/Crud';

const LEVELS = ['PRIMARY', 'JUNIOR', 'OL', 'AL', 'LANGUAGE', 'ICT', 'STEM', 'PROFESSIONAL', 'CERTIFICATE', 'WORKSHOP'];
export default function Page() {
  const t = useT(); const lv: [string, string][] = LEVELS.map((l) => [l, t(`ref.levels.${l}`)]);
  return <PortalShell title={t('ui.n.grades')}><Crud id="grades" title={t('ui.n.grades')} path="/academics/grades" managePerm="academics.manage"
    filters={[]}
    columns={[{ key: 'sortOrder', header: '#', cell: (r) => r.sortOrder, sortable: true, width: 60 }, { key: 'code', header: t('dt.code'), cell: (r) => r.code, sortable: true },
      { key: 'nameEn', header: t('ref.nameEn'), cell: (r) => r.nameEn }, { key: 'nameSi', header: t('ref.nameSi'), cell: (r) => r.nameSi }, { key: 'level', header: t('ref.level'), cell: (r) => t(`ref.levels.${r.level}`), csv: (r) => r.level }]}
    fields={[{ name: 'code', label: t('dt.code'), required: true, hint: t('ref.codeHint') }, { name: 'nameEn', label: t('ref.nameEn'), required: true }, { name: 'nameSi', label: t('ref.nameSi'), required: true },
      { name: 'level', label: t('ref.level'), type: 'select', options: lv, required: true }, { name: 'sortOrder', label: t('ref.sortOrder'), type: 'number' }]} /></PortalShell>;
}
