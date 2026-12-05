'use client';
import { useState } from 'react';
import { UserPlus } from 'lucide-react';
import { useLocale, useT } from '@/lib/i18n';
import { api, errorMessage } from '@/lib/api';
import { PortalShell, useMe, can } from '@/components/Portal';
import { DataTable } from '@/components/DataTable';
import { Dialog, Input, Select, useConfirm, useToast, formData } from '@/components/Ui';
import { useLoad } from '@/components/Views';

function Users() {
  const t = useT(); const l = useLocale(); const me = useMe(); const toast = useToast(); const { ask, node } = useConfirm();
  const manage = can(me, 'users.manage');
  const { data: roles } = useLoad<any[]>('/admin/roles'); const { data: branches } = useLoad<any[]>('/academics/branches');
  const [k, setK] = useState(0); const [inv, setInv] = useState(false); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const [roleEdit, setRoleEdit] = useState<any>(null);
  const roleOpts: [string, string][] = (roles ?? []).filter((r) => r.assignable && (r.key !== 'SUPER_ADMIN' || me.activeRole === 'SUPER_ADMIN') && r.permissions.every((p: string) => me.permissions.includes(p))).map((r) => [r.key, r.name]);
  const brOpts: [string, string][] = (branches ?? []).map((b) => [b.id, b.name]);
  const when = (d?: string) => d ? new Date(d).toLocaleString(l === 'si' ? 'si-LK' : 'en-LK', { timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short' }) : '—';

  async function invite(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr(null); setBusy(true); const b = formData(e);
    try { await api('/admin/users', { method: 'POST', body: { ...b, branchId: b.branchId ?? null } }); toast(true, t('adm.invited')); setInv(false); setK(k + 1); }
    catch (ex) { setErr(errorMessage(ex, t)); }
    setBusy(false);
  }
  async function status(u: any, s: 'ACTIVE' | 'SUSPENDED') {
    if (!(await ask(s === 'SUSPENDED' ? t('adm.confirmSuspend', { name: u.displayName }) : t('adm.confirmActivate', { name: u.displayName }), s === 'SUSPENDED'))) return;
    try { await api(`/admin/users/${u.id}/status`, { method: 'POST', body: { status: s } }); toast(true, t('dt.saved')); setK(k + 1); } catch (ex) { toast(false, errorMessage(ex, t)); }
  }
  async function saveRoles(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); const b = formData(e); const role = roles?.find((r) => r.key === b.roleKey);
    if (!role) return;
    try { await api(`/admin/users/${roleEdit.id}/roles`, { method: 'PUT', body: { roles: [{ roleId: role.id, branchId: b.branchId ?? null }] } }); toast(true, t('dt.saved')); setRoleEdit(null); setK(k + 1); }
    catch (ex) { setErr(errorMessage(ex, t)); }
  }
  return (<>
    <DataTable id="users" title={t('ui.n.users')} path="/admin/users" reloadKey={k}
      filters={[{ key: 'status', label: t('dt.status'), options: ['ACTIVE', 'INVITED', 'SUSPENDED'].map((s) => [s, t(`adm.us.${s}`)]) },
        { key: 'role', label: t('adm.role'), options: (roles ?? []).filter((r) => r.assignable).map((r) => [r.key, r.name]) }]}
      toolbar={manage && <button type="button" className="btn btn-primary btn-sm" onClick={() => { setErr(null); setInv(true); }}><UserPlus size={15} aria-hidden />{t('adm.invite')}</button>}
      columns={[
        { key: 'name', header: t('dt.name'), cell: (u) => u.displayName, sortable: true },
        { key: 'contact', header: t('adm.contact'), cell: (u) => u.email ?? u.phone ?? '—' },
        { key: 'roles', header: t('adm.role'), cell: (u) => u.roles.map((r: any) => `${r.role.name}${r.branch ? ` · ${r.branch.name}` : ''}`).join(', ') },
        { key: 'status', header: t('dt.status'), cell: (u) => <span className={`chip ${u.status === 'ACTIVE' ? 'chip-ok' : u.status === 'SUSPENDED' ? 'chip-bad' : 'chip-warn'}`}>{t(`adm.us.${u.status}`)}</span>, csv: (u) => u.status, sortable: true },
        { key: 'lastLogin', header: t('adm.lastLogin'), cell: (u) => when(u.lastLoginAt), csv: (u) => u.lastLoginAt, sortable: true },
        { key: 'mfa', header: 'MFA', cell: (u) => u.mfaEnabled ? '✓' : '—', hidden: true },
        ...(manage ? [{ key: '_a', header: t('dt.actions'), align: 'end' as const, csv: () => '', cell: (u: any) => u.id === me.id ? <span className="muted">{t('adm.you')}</span> : <span className="row" style={{ justifyContent: 'flex-end', gap: '.25rem' }}>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setErr(null); setRoleEdit(u); }}>{t('adm.changeRole')}</button>
          {u.status === 'ACTIVE' && <button type="button" className="btn btn-ghost btn-sm" onClick={() => status(u, 'SUSPENDED')}>{t('adm.suspend')}</button>}
          {u.status === 'SUSPENDED' && <button type="button" className="btn btn-ghost btn-sm" onClick={() => status(u, 'ACTIVE')}>{t('adm.activate')}</button>}</span> }] : []),
      ]} />
    <Dialog open={inv} onClose={() => setInv(false)} title={t('adm.invite')}
      footer={<><button type="button" className="btn btn-ghost" onClick={() => setInv(false)}>{t('actions.cancel')}</button><button form="inv-form" className="btn btn-primary" disabled={busy}>{t('adm.sendInvite')}</button></>}>
      <form id="inv-form" onSubmit={invite} noValidate>
        {err && <div className="alert alert-bad" role="alert">{err}</div>}
        <p className="muted" style={{ marginTop: 0 }}>{t('adm.inviteHint')}</p>
        <div className="form-grid">
          <Input name="displayName" label={t('dt.name')} required /><Input name="position" label={t('adm.position')} />
          <Input name="email" type="email" label={t('ui.p.email')} /><Input name="phone" type="tel" label={t('ui.p.phone')} hint="+947XXXXXXXX" />
          <Select name="roleKey" label={t('adm.role')} required options={roleOpts} /><Select name="branchId" label={t('ref.branch')} options={[['', t('ui.d.allBranches')], ...brOpts]} hint={t('adm.branchHint')} />
        </div>
      </form>
    </Dialog>
    <Dialog open={!!roleEdit} onClose={() => setRoleEdit(null)} title={`${t('adm.changeRole')} — ${roleEdit?.displayName ?? ''}`}
      footer={<><button type="button" className="btn btn-ghost" onClick={() => setRoleEdit(null)}>{t('actions.cancel')}</button><button form="role-form" className="btn btn-primary">{t('actions.save')}</button></>}>
      {roleEdit && <form id="role-form" onSubmit={saveRoles} noValidate>
        {err && <div className="alert alert-bad" role="alert">{err}</div>}
        <p className="muted" style={{ marginTop: 0 }}>{t('adm.roleHint')}</p>
        <Select name="roleKey" label={t('adm.role')} required options={roleOpts} defaultValue={roleEdit.roles[0]?.role.key} />
        <Select name="branchId" label={t('ref.branch')} options={[['', t('ui.d.allBranches')], ...brOpts]} defaultValue={roleEdit.roles[0]?.branchId ?? ''} />
      </form>}
    </Dialog>
    {node}
  </>);
}
export default function Page() { const t = useT(); return <PortalShell title={t('ui.n.users')}><Users /></PortalShell>; }
