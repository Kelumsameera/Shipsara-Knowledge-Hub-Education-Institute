'use client';
import { useT } from '@/lib/i18n';
import { PortalShell } from '@/components/Portal';
import { Crud } from '@/components/Crud';

export default function Page() {
  const t = useT();
  return <PortalShell title={t('ui.n.branches')}><Crud id="branches" title={t('ui.n.branches')} path="/academics/branches" managePerm="branches.manage" canDelete={false}
    columns={[{ key: 'code', header: t('dt.code'), cell: (r) => r.code, sortable: true }, { key: 'name', header: t('dt.name'), cell: (r) => r.name, sortable: true }, { key: 'phone', header: t('ui.p.phone'), cell: (r) => r.phone ?? '—' },
      { key: 'address', header: t('ref.address'), cell: (r) => r.address ?? '—', hidden: true }, { key: 'isActive', header: t('dt.status'), cell: (r) => <span className={`chip ${r.isActive ? 'chip-ok' : ''}`}>{r.isActive ? t('dt.active') : t('dt.inactive')}</span>, csv: (r) => r.isActive ? 'active' : 'inactive' }]}
    fields={[{ name: 'code', label: t('dt.code'), required: true, editable: false }, { name: 'name', label: t('dt.name'), required: true }, { name: 'nameSi', label: t('ref.nameSi') },
      { name: 'phone', label: t('ui.p.phone'), type: 'tel' }, { name: 'email', label: t('ui.p.email'), type: 'email' }, { name: 'address', label: t('ref.address') }, { name: 'isActive', label: t('dt.active'), type: 'checkbox' }]} /></PortalShell>;
}
