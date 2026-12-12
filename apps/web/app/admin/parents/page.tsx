'use client';
import { useState } from 'react';
import { Pencil, Trash2, UserPlus } from 'lucide-react';
import { useLocale, useT } from '@/lib/i18n';
import { PortalShell, can, useMe } from '@/components/Portal';
import { DataTable } from '@/components/DataTable';
import { GuardianEditDialog } from '@/components/GuardianEdit';
import { GuardianAddDialog } from '@/components/GuardianAdd';
import { useConfirm, useToast } from '@/components/Ui';
import { api, errorMessage } from '@/lib/api';

function Parents() {
  const t = useT(); const l = useLocale(); const me = useMe(); const toast = useToast(); const { ask, node } = useConfirm();
  const manage = can(me, 'guardians.manage'); const full = manage && can(me, 'guardians.verify');
  const [adding, setAdding] = useState(false); const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const childNames = (r: any) => r.students.map((s: any) => l === 'si' ? s.student.fullNameSi || s.student.fullNameEn : s.student.fullNameEn).join(', ');
  async function remove(r: any) {
    if (!(await ask(t('ge.confirmRemove', { name: r.fullName }) + (r.students.length ? ' ' + t('ge.removeChildren', { children: childNames(r) }) : ''), true))) return;
    setBusy(true);
    try { await api(`/admin/guardians/${r.id}`, { method: 'DELETE' }); toast(true, t('ge.removed')); setReload((x) => x + 1); } catch (e) { toast(false, errorMessage(e, t)); }
    setBusy(false);
  }
  const cols: any[] = [
    { key: 'name', header: t('dt.name'), cell: (r: any) => r.fullName, sortable: true },
    { key: 'phone', header: t('ui.p.phone'), cell: (r: any) => <a href={`tel:${r.phone}`}>{r.phone}</a>, csv: (r: any) => r.phone },
    { key: 'email', header: t('ui.p.email'), cell: (r: any) => r.email ?? '—', hidden: true },
    { key: 'children', header: t('adm.children'), cell: (r: any) => r.students.map((s: any) => `${l === 'si' ? s.student.fullNameSi || s.student.fullNameEn : s.student.fullNameEn}${s.student.studentNo ? ` (${s.student.studentNo})` : ''}`).join(', ') || '—' },
    { key: 'verified', header: t('adm.verified'), cell: (r: any) => r.students.some((s: any) => s.verifiedAt) ? <span className="chip chip-ok">{t('adm.verified')}</span> : <span className="chip chip-warn">{t('adm.unverified')}</span>, csv: (r: any) => r.students.some((s: any) => s.verifiedAt) ? 'yes' : 'no' },
    { key: 'account', header: t('adm.account'), cell: (r: any) => r.user ? t(`adm.us.${r.user.status}`) : t('adm.noAccount'), csv: (r: any) => r.user?.status ?? 'none' },
  ];
  if (manage) cols.push({ key: '_a', header: t('dt.actions'), align: 'end', csv: () => '', cell: (r: any) => (<span className="row" style={{ justifyContent: 'flex-end', gap: '.25rem' }}>
    <button type="button" className="btn btn-ghost btn-sm" aria-label={`${t('ge.edit')} ${r.fullName}`} onClick={() => setEditing(r.id)}><Pencil size={15} aria-hidden />{t('ge.editShort')}</button>
    {full && <button type="button" className="btn btn-ghost btn-sm" disabled={busy} aria-label={`${t('ge.remove')} ${r.fullName}`} onClick={() => void remove(r)}><Trash2 size={15} aria-hidden />{t('ge.remove')}</button>}</span>) });
  return <>
    <DataTable id="parents" title={t('ui.n.parents')} path="/admin/guardians" reloadKey={reload} columns={cols}
      toolbar={full && <button type="button" className="btn btn-primary btn-sm" onClick={() => setAdding(true)}><UserPlus size={15} aria-hidden />{t('ge.add')}</button>} />
    {adding && <GuardianAddDialog onClose={() => setAdding(false)} onDone={() => { setAdding(false); setReload((x) => x + 1); }} />}
    {node}
    {editing && <GuardianEditDialog id={editing} onClose={() => setEditing(null)} onDone={() => { setEditing(null); setReload((x) => x + 1); }} />}
  </>;
}
export default function Page() { const t = useT(); return <PortalShell title={t('ui.n.parents')}><Parents /></PortalShell>; }
