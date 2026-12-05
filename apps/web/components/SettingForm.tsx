'use client';
import { useEffect, useState } from 'react';
import { useT } from '@/lib/i18n';
import { api, errorMessage, ApiError } from '@/lib/api';
import { useToast } from './Ui';

export type SField = { name: string; label: string; type?: 'text' | 'email' | 'tel' | 'number' | 'checkbox' | 'textarea' | 'select'; hint?: string; min?: number; max?: number; options?: [string, string][]; placeholder?: string };

/** Loads one institute setting section, validates on the server, audits, and shows field-level errors. */
export function SettingForm({ settingKey, title, desc, fields }: { settingKey: string; title: string; desc?: string; fields: SField[] }) {
  const t = useT(); const toast = useToast();
  const [v, setV] = useState<Record<string, any> | null>(null); const [err, setErr] = useState<string | null>(null); const [fieldErr, setFieldErr] = useState<Record<string, string>>({}); const [busy, setBusy] = useState(false);
  useEffect(() => { api<Record<string, any>>('/admin/settings').then((r) => setV(r.data[settingKey] ?? {})).catch((e) => setErr(errorMessage(e, t))); }, [settingKey]); // eslint-disable-line react-hooks/exhaustive-deps
  async function save(e: React.FormEvent) {
    e.preventDefault(); setErr(null); setFieldErr({}); setBusy(true);
    const body: Record<string, any> = {};
    for (const f of fields) { const x = v?.[f.name]; body[f.name] = f.type === 'number' || (f.type === 'select' && typeof x === 'number') ? Number(x) : f.type === 'checkbox' ? !!x : (x ?? ''); }
    try { await api(`/admin/settings/${settingKey}`, { method: 'PUT', body }); toast(true, t('dt.saved')); }
    catch (ex) {
      setErr(errorMessage(ex, t));
      const d = ex instanceof ApiError ? (ex.details as { path: string }[] | undefined) : undefined;
      if (Array.isArray(d)) setFieldErr(Object.fromEntries(d.map((x) => [x.path, t('st.invalid')])));
    }
    setBusy(false);
  }
  return (
    <section className="card" aria-labelledby={`h-${settingKey}`}>
      <div className="card-h"><h2 id={`h-${settingKey}`}>{title}</h2></div>
      {desc && <p className="muted" style={{ marginTop: 0, fontSize: '.9rem' }}>{desc}</p>}
      {err && <div className="alert alert-bad" role="alert">{err}</div>}
      {!v ? <p className="muted" aria-busy="true">{t('web.loading')}</p> : (
        <form onSubmit={save} noValidate style={{ maxWidth: 640 }}>
          <div className="form-grid">{fields.map((f) => {
            const id = `s-${f.name}`; const val = v[f.name];
            const set = (x: any) => setV({ ...v, [f.name]: x });
            const help = fieldErr[f.name] ?? f.hint;
            if (f.type === 'checkbox') return <label key={f.name} className="opt-row" style={{ gap: '.6rem', justifyContent: 'flex-start', gridColumn: '1 / -1' }}><input id={id} type="checkbox" checked={!!val} onChange={(e) => set(e.target.checked)} style={{ width: 'auto', minHeight: 0 }} /><span><b>{f.label}</b>{f.hint && <small className="muted" style={{ display: 'block' }}>{f.hint}</small>}</span></label>;
            return <div key={f.name} className="field" style={f.type === 'textarea' ? { gridColumn: '1 / -1' } : undefined}><label htmlFor={id}>{f.label}</label>
              {f.type === 'textarea' ? <textarea id={id} rows={3} value={val ?? ''} onChange={(e) => set(e.target.value)} />
                : f.type === 'select' ? <select id={id} value={String(val ?? '')} onChange={(e) => set(Number.isNaN(Number(e.target.value)) ? e.target.value : Number(e.target.value))}>{f.options!.map(([o, l]) => <option key={o} value={o}>{l}</option>)}</select>
                : <input id={id} type={f.type ?? 'text'} min={f.min} max={f.max} placeholder={f.placeholder} value={val ?? ''} aria-invalid={!!fieldErr[f.name] || undefined} onChange={(e) => set(f.type === 'number' ? e.target.value : e.target.value)} />}
              {help && <small className={fieldErr[f.name] ? 'err' : 'muted'}>{help}</small>}</div>;
          })}</div>
          <button className="btn btn-primary" disabled={busy}>{busy ? t('web.loading') : t('actions.save')}</button>
        </form>)}
    </section>
  );
}
