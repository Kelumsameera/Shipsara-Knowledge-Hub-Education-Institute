'use client';
import { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useT } from '@/lib/i18n';
import { api, errorMessage } from '@/lib/api';
import { DataTable, type Column, type Filter } from './DataTable';
import { Dialog, Input, Select, useConfirm, useToast } from './Ui';
import { useMe, can } from './Portal';

export type Field = {
  name: string; label: string; type?: 'text' | 'number' | 'date' | 'select' | 'checkbox' | 'email' | 'tel' | 'list' | 'textarea';
  options?: [string, string][]; required?: boolean; hint?: string; editable?: boolean;
};

/** Generic list + create/edit dialog + delete for simple records. The API validates and authorises. */
export function Crud({ id, path, columns, fields, managePerm, filters, title, toRow, client = true, canDelete = true, canEdit = true, writePath, extra }: {
  id: string; path: string; columns: Column<any>[]; fields: Field[]; managePerm: string; filters?: Filter[]; title: string;
  toRow?: (r: any) => Record<string, any>; client?: boolean; canDelete?: boolean; canEdit?: boolean; writePath?: string;
  /** Extra editor content for an existing row (e.g. a photo uploader); onChange reloads the list. */
  extra?: (row: any, onChange: () => void) => React.ReactNode;
}) {
  const t = useT(); const me = useMe(); const toast = useToast(); const { ask, node } = useConfirm();
  const [edit, setEdit] = useState<any | null>(null); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false); const [k, setK] = useState(0);
  const manage = can(me, managePerm);
  const base = writePath ?? path.split('?')[0];

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr(null); setBusy(true);
    const fd = new FormData(e.currentTarget); const body: Record<string, any> = {};
    for (const f of fields) {
      if (edit?.id && f.editable === false) continue;
      const v = fd.get(f.name);
      if (f.type === 'checkbox') body[f.name] = v === 'on';
      else if (f.type === 'number') { if (v !== '' && v != null) body[f.name] = Number(v); else if (edit?.id) body[f.name] = null; }
      else if (f.type === 'list') body[f.name] = String(v ?? '').split(',').map((x) => x.trim()).filter(Boolean);
      else if (v !== '' && v != null) body[f.name] = String(v).trim();
      else if (edit?.id && f.type !== 'select') body[f.name] = null;
    }
    try {
      await api(edit?.id ? `${base}/${edit.id}` : base, { method: edit?.id ? 'PATCH' : 'POST', body });
      toast(true, edit?.id ? t('dt.saved') : t('dt.created')); setEdit(null); setK(k + 1);
    } catch (ex) { setErr(errorMessage(ex, t)); }
    setBusy(false);
  }
  async function remove(r: any) {
    if (!(await ask(t('dt.confirmDelete')))) return;
    try { await api(`${base}/${r.id}`, { method: 'DELETE' }); toast(true, t('dt.deleted')); setK(k + 1); }
    catch (ex) { toast(false, errorMessage(ex, t)); }
  }
  const cols: Column<any>[] = manage && (canEdit || canDelete) ? [...columns, {
    key: '_a', header: t('dt.actions'), align: 'end', csv: () => '',
    cell: (r) => <span className="row" style={{ justifyContent: 'flex-end', gap: '.25rem' }}>
      {canEdit && <button type="button" className="icon-btn" aria-label={`${t('dt.edit')} ${r.name ?? r.nameEn ?? r.code ?? ''}`} onClick={() => setEdit(toRow ? toRow(r) : r)}><Pencil size={15} /></button>}
      {canDelete && <button type="button" className="icon-btn" aria-label={`${t('dt.delete')} ${r.name ?? r.nameEn ?? r.code ?? ''}`} onClick={() => remove(r)}><Trash2 size={15} /></button>}
    </span>,
  }] : columns;
  const v = (f: Field) => { const x = edit?.[f.name]; return x == null ? '' : f.type === 'date' ? String(x).slice(0, 10) : Array.isArray(x) ? x.join(', ') : String(x); };

  return (<>
    <DataTable id={id} title={title} path={path} columns={cols} client={client} filters={filters} reloadKey={k}
      toolbar={manage && <button type="button" className="btn btn-primary btn-sm" onClick={() => { setErr(null); setEdit({}); }}><Plus size={15} aria-hidden />{t('dt.add')}</button>} />
    <Dialog open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? t('dt.edit') : t('dt.add')}
      footer={<><button type="button" className="btn btn-ghost" onClick={() => setEdit(null)}>{t('actions.cancel')}</button><button form={`${id}-form`} className="btn btn-primary" disabled={busy}>{busy ? t('web.loading') : t('actions.save')}</button></>}>
      {edit && <form id={`${id}-form`} onSubmit={save} noValidate key={edit.id ?? 'new'}>
        {err && <div className="alert alert-bad" role="alert">{err}</div>}
        <div className="form-grid">{fields.map((f) => {
          const disabled = !!edit.id && f.editable === false;
          if (f.type === 'select') return <Select key={f.name} name={f.name} label={f.label} required={f.required} disabled={disabled} defaultValue={v(f)} options={[['', '—'], ...(f.options ?? [])]} hint={f.hint} />;
          if (f.type === 'checkbox') return <label key={f.name} className="opt-row" style={{ gap: '.5rem', justifyContent: 'flex-start' }}><input type="checkbox" name={f.name} defaultChecked={!!edit[f.name]} disabled={disabled} style={{ width: 'auto', minHeight: 0 }} />{f.label}</label>;
          if (f.type === 'textarea') return <div key={f.name} className="field" style={{ gridColumn: '1 / -1' }}><label htmlFor={`${id}-${f.name}`}>{f.label}</label><textarea id={`${id}-${f.name}`} name={f.name} rows={4} defaultValue={v(f)} disabled={disabled} />{f.hint && <small className="muted">{f.hint}</small>}</div>;
          return <Input key={f.name} name={f.name} label={f.label} required={f.required} disabled={disabled} hint={f.hint} defaultValue={v(f)}
            type={f.type === 'list' ? 'text' : f.type ?? 'text'} />;
        })}</div>
        {edit.id && extra?.(edit, () => setK((x) => x + 1))}
      </form>}
    </Dialog>
    {node}
  </>);
}
