'use client';
import { useT } from '@/lib/i18n';
import { PortalShell } from '@/components/Portal';
import { Crud } from '@/components/Crud';
import { useLoad } from '@/components/Views';

const ST = ['AVAILABLE', 'MAINTENANCE', 'UNAVAILABLE'];
export default function Page() {
  const t = useT(); const { data: br } = useLoad<any[]>('/academics/branches');
  const bOpts: [string, string][] = (br ?? []).map((b) => [b.id, b.name]); const bName = (id: string) => br?.find((b) => b.id === id)?.name ?? '—';
  return <PortalShell title={t('ui.n.classrooms')}>{br && <Crud id="classrooms" title={t('ui.n.classrooms')} path="/academics/classrooms" managePerm="branches.manage"
    filters={bOpts.length > 1 ? [{ key: 'branchId', label: t('ref.branch'), options: bOpts }] : undefined}
    columns={[{ key: 'name', header: t('dt.name'), cell: (r) => r.name, sortable: true }, { key: 'branch', header: t('ref.branch'), cell: (r) => bName(r.branchId) }, { key: 'capacity', header: t('ref.capacity'), cell: (r) => r.capacity, sortable: true, align: 'end' },
      { key: 'facilities', header: t('ref.facilities'), cell: (r) => (r.facilities ?? []).join(', ') || '—' }, { key: 'status', header: t('dt.status'), cell: (r) => <span className={`chip ${r.status === 'AVAILABLE' ? 'chip-ok' : 'chip-warn'}`}>{t(`ref.room.${r.status}`)}</span>, csv: (r) => r.status }]}
    fields={[{ name: 'branchId', label: t('ref.branch'), type: 'select', options: bOpts, required: true, editable: false }, { name: 'name', label: t('dt.name'), required: true }, { name: 'capacity', label: t('ref.capacity'), type: 'number', required: true },
      { name: 'facilities', label: t('ref.facilities'), type: 'list', hint: t('ref.facilitiesHint') }, { name: 'status', label: t('dt.status'), type: 'select', options: ST.map((s) => [s, t(`ref.room.${s}`)]) }]} />}</PortalShell>;
}
