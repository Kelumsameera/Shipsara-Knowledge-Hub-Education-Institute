'use client';
import { useState } from 'react';
import { Plus, Lock } from 'lucide-react';
import { useT } from '@/lib/i18n';
import { api, errorMessage } from '@/lib/api';
import { PortalShell, useMe, can } from '@/components/Portal';
import { Dialog, Input, useConfirm, useToast } from '@/components/Ui';
import { State } from '@/components/Views';
import { useEffect } from 'react';

function Roles() {
  const t = useT(); const me = useMe(); const toast = useToast(); const { ask, node } = useConfirm(); const manage = can(me, 'roles.manage');
  const [data, setData] = useState<{ roles: any[]; catalogue: string[] } | null>(null); const [error, setError] = useState<unknown>(null); const [k, setK] = useState(0);
  const [edit, setEdit] = useState<any>(null); const [perms, setPerms] = useState<Set<string>>(new Set()); const [err, setErr] = useState<string | null>(null);
  useEffect(() => { api<any[]>('/admin/roles').then((r) => setData({ roles: r.data, catalogue: r.meta.catalogue })).catch(setError); }, [k]);
  const groups = data ? Object.entries(data.catalogue.reduce<Record<string, string[]>>((g, p) => { const m = p.split('.')[0]; (g[m] ??= []).push(p); return g; }, {})) : [];
  function open(r: any) { setErr(null); setEdit(r); setPerms(new Set(r.permissions ?? [])); }
  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr(null); const fd = new FormData(e.currentTarget);
    const body = { name: String(fd.get('name') ?? '').trim(), description: String(fd.get('description') ?? '').trim() || undefined, permissions: [...perms] };
    try { await api(edit.id ? `/admin/roles/${edit.id}` : '/admin/roles', { method: edit.id ? 'PUT' : 'POST', body }); toast(true, t('dt.saved')); setEdit(null); setK(k + 1); }
    catch (ex) { setErr(errorMessage(ex, t)); }
  }
  async function del(r: any) {
    if (!(await ask(t('dt.confirmDelete')))) return;
    try { await api(`/admin/roles/${r.id}`, { method: 'DELETE' }); toast(true, t('dt.deleted')); setK(k + 1); } catch (ex) { toast(false, errorMessage(ex, t)); }
  }
  const locked = !!edit?.isSystem;
  return (<>
    {manage && <div className="row"><button className="btn btn-primary btn-sm" onClick={() => open({ permissions: [] })}><Plus size={15} aria-hidden />{t('adm.newRole')}</button></div>}
    <State loading={!data && !error} error={error}>
      <div className="dash">{data?.roles.map((r) => (
        <section key={r.id} className="card w4">
          <div className="card-h"><h2>{r.name}</h2>{r.isSystem && <span className="chip" title={t('adm.systemRole')}><Lock size={12} aria-hidden /> {t('adm.systemRole')}</span>}</div>
          <p className="muted" style={{ margin: '0 0 .5rem', fontSize: '.85rem' }}>{r.description ?? r.key}</p>
          <p style={{ margin: 0, fontSize: '.9rem' }}>{t('adm.permCount', { n: r.permissions.length })} · {t('adm.userCount', { n: r.users })}</p>
          <div className="row" style={{ marginTop: '.75rem' }}>
            <button className="btn btn-ghost btn-sm" onClick={() => open(r)}>{r.isSystem || !manage ? t('dt.view') : t('dt.edit')}</button>
            {manage && !r.isSystem && <button className="btn btn-ghost btn-sm" onClick={() => del(r)} disabled={r.users > 0}>{t('dt.delete')}</button>}
          </div>
        </section>))}</div>
    </State>
    <Dialog open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? edit.name : t('adm.newRole')} wide
      footer={<><button type="button" className="btn btn-ghost" onClick={() => setEdit(null)}>{t('dt.close')}</button>{manage && !locked && <button form="role-f" className="btn btn-primary">{t('actions.save')}</button>}</>}>
      {edit && <form id="role-f" onSubmit={save} noValidate>
        {err && <div className="alert alert-bad" role="alert">{err}</div>}
        {locked && <div className="alert">{t('adm.systemLocked')}</div>}
        <div className="form-grid"><Input name="name" label={t('dt.name')} required defaultValue={edit.name} disabled={locked} /><Input name="description" label={t('adm.description')} defaultValue={edit.description ?? ''} disabled={locked} /></div>
        <fieldset disabled={locked || !manage} style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="sr-only">{t('adm.permissions')}</legend>
          <div className="perm-grid">{groups.map(([g, list]) => (
            <div key={g} className="perm-g"><b>{g}</b>{list.map((p) => {
              const mine = me.permissions.includes(p);
              return <label key={p} title={mine ? undefined : t('adm.cannotGrant')} style={{ opacity: mine ? 1 : .5 }}>
                <input type="checkbox" checked={perms.has(p)} disabled={!mine} onChange={() => { const n = new Set(perms); n.has(p) ? n.delete(p) : n.add(p); setPerms(n); }} /> {p.split('.').slice(1).join('.')}</label>;
            })}</div>))}</div>
        </fieldset>
      </form>}
    </Dialog>
    {node}
  </>);
}
export default function Page() { const t = useT(); return <PortalShell title={t('ui.n.roles')} subtitle={t('adm.rolesHint')}><Roles /></PortalShell>; }
