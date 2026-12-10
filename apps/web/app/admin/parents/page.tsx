'use client';
import { useState } from 'react';
import { Pencil } from 'lucide-react';
import { useLocale, useT } from '@/lib/i18n';
import { PortalShell, can, useMe } from '@/components/Portal';
import { DataTable } from '@/components/DataTable';
import { GuardianEditDialog } from '@/components/GuardianEdit';

function Parents() {
  const t = useT(); const l = useLocale(); const me = useMe();
  const [editing, setEditing] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const cols: any[] = [
    { key: 'name', header: t('dt.name'), cell: (r: any) => r.fullName, sortable: true },
    { key: 'phone', header: t('ui.p.phone'), cell: (r: any) => <a href={`tel:${r.phone}`}>{r.phone}</a>, csv: (r: any) => r.phone },
    { key: 'email', header: t('ui.p.email'), cell: (r: any) => r.email ?? '—', hidden: true },
    { key: 'children', header: t('adm.children'), cell: (r: any) => r.students.map((s: any) => `${l === 'si' ? s.student.fullNameSi || s.student.fullNameEn : s.student.fullNameEn}${s.student.studentNo ? ` (${s.student.studentNo})` : ''}`).join(', ') || '—' },
    { key: 'verified', header: t('adm.verified'), cell: (r: any) => r.students.some((s: any) => s.verifiedAt) ? <span className="chip chip-ok">{t('adm.verified')}</span> : <span className="chip chip-warn">{t('adm.unverified')}</span>, csv: (r: any) => r.students.some((s: any) => s.verifiedAt) ? 'yes' : 'no' },
    { key: 'account', header: t('adm.account'), cell: (r: any) => r.user ? t(`adm.us.${r.user.status}`) : t('adm.noAccount'), csv: (r: any) => r.user?.status ?? 'none' },
  ];
  if (can(me, 'guardians.manage')) cols.push({ key: '_a', header: t('dt.actions'), align: 'end', cell: (r: any) => (
    <button type="button" className="icon-btn" title={t('ge.edit')} aria-label={`${t('ge.edit')} ${r.fullName}`} onClick={() => setEditing(r.id)}><Pencil size={15} /></button>) });
  return <>
    <DataTable id="parents" title={t('ui.n.parents')} path="/admin/guardians" reloadKey={reload} columns={cols} />
    {editing && <GuardianEditDialog id={editing} onClose={() => setEditing(null)} onDone={() => { setEditing(null); setReload((x) => x + 1); }} />}
  </>;
}
export default function Page() { const t = useT(); return <PortalShell title={t('ui.n.parents')}><Parents /></PortalShell>; }
