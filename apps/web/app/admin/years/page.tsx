'use client';
import { useLocale, useT } from '@/lib/i18n';
import { PortalShell } from '@/components/Portal';
import { Crud } from '@/components/Crud';
import { fmtDate } from '@/lib/format';

export default function Page() {
  const t = useT(); const l = useLocale();
  return <PortalShell title={t('ui.n.years')}><Crud id="years" title={t('ui.n.years')} path="/academics/academic-years" managePerm="academics.manage"
    columns={[{ key: 'name', header: t('dt.name'), cell: (r) => r.name, sortable: true }, { key: 'startDate', header: t('ref.start'), cell: (r) => fmtDate(r.startDate, l), csv: (r) => r.startDate?.slice(0, 10) },
      { key: 'endDate', header: t('ref.end'), cell: (r) => fmtDate(r.endDate, l), csv: (r) => r.endDate?.slice(0, 10) }, { key: 'isCurrent', header: t('ref.current'), cell: (r) => r.isCurrent ? <span className="chip chip-ok">{t('ref.current')}</span> : '', csv: (r) => r.isCurrent ? 'yes' : '' }]}
    fields={[{ name: 'name', label: t('dt.name'), required: true, hint: '2027' }, { name: 'startDate', label: t('ref.start'), type: 'date', required: true }, { name: 'endDate', label: t('ref.end'), type: 'date', required: true }, { name: 'isCurrent', label: t('ref.current'), type: 'checkbox' }]} /></PortalShell>;
}
