'use client';
import { Component, createContext, useCallback, useContext, useEffect, useRef, useState, useId } from 'react';
import { X } from 'lucide-react';
import { useT } from '@/lib/i18n';
import { api, errorMessage } from '@/lib/api';

/* ---------- Dialog / Drawer (native <dialog>: focus trap, Esc, inert background) ---------- */
export function Dialog({ open, onClose, title, children, footer, drawer, wide }: {
  open: boolean; onClose: () => void; title: string; children: React.ReactNode; footer?: React.ReactNode; drawer?: boolean; wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null); const pressed = useRef(false); const titleId = useId(); const t = useT();
  useEffect(() => { const d = ref.current; if (!d) return; if (open && !d.open) d.showModal(); if (!open && d.open) d.close(); }, [open]);
  return (
    <dialog ref={ref} className={`dlg${drawer ? ' dlg-drawer' : ''}${wide ? ' dlg-wide' : ''}`} onClose={onClose} onCancel={(e) => { if (e.target !== ref.current) return; e.preventDefault(); onClose(); }} // a file picker inside also sends "cancel"
      onMouseDown={(e) => { pressed.current = e.target === ref.current; }} // selecting text that ends outside is not a click outside
      onClick={(e) => { if (e.target === ref.current && pressed.current) onClose(); }} aria-labelledby={titleId}>
      {open && <div className="dlg-in">
        <header className="dlg-h"><h2 id={titleId}>{title}</h2><button type="button" className="icon-btn" onClick={onClose} aria-label={t('dt.close')}><X size={18} /></button></header>
        <div className="dlg-b">{children}</div>
        {footer && <footer className="dlg-f">{footer}</footer>}
      </div>}
    </dialog>
  );
}

/* ---------- Toasts ---------- */
type Toast = { id: number; ok: boolean; text: string };
const ToastCtx = createContext<(ok: boolean, text: string) => void>(() => {});
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [list, setList] = useState<Toast[]>([]);
  const push = useCallback((ok: boolean, text: string) => {
    const id = Date.now() + Math.random(); setList((l) => [...l, { id, ok, text }]);
    setTimeout(() => setList((l) => l.filter((x) => x.id !== id)), ok ? 4000 : 7000);
  }, []);
  return <ToastCtx.Provider value={push}>{children}
    <div className="toasts" role="status" aria-live="polite">{list.map((x) => <div key={x.id} className={`toast ${x.ok ? 'toast-ok' : 'toast-bad'}`}>{x.text}</div>)}</div>
  </ToastCtx.Provider>;
}
export const useToast = () => useContext(ToastCtx);

/* ---------- Confirm dialog for destructive actions ---------- */
export function useConfirm() {
  const t = useT();
  const [st, setSt] = useState<{ text: string; danger?: boolean; resolve: (v: boolean) => void } | null>(null);
  const ask = (text: string, danger = true) => new Promise<boolean>((resolve) => setSt({ text, danger, resolve }));
  const close = (v: boolean) => { st?.resolve(v); setSt(null); };
  const node = <Dialog open={!!st} onClose={() => close(false)} title={t('dt.confirm')}
    footer={<><button type="button" className="btn btn-ghost" onClick={() => close(false)}>{t('actions.cancel')}</button>
      <button type="button" className={`btn ${st?.danger ? 'btn-danger' : 'btn-primary'}`} onClick={() => close(true)} autoFocus>{t('dt.confirmYes')}</button></>}>
    <p style={{ margin: 0 }}>{st?.text}</p></Dialog>;
  return { ask, node };
}

/* ---------- Form helpers ---------- */
/** Submit a form to the API with busy state, field errors and a toast; returns true on success. */
export function useSubmit() {
  const t = useT(); const toast = useToast(); const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  async function run(path: string, method: string, body: unknown, okText?: string) {
    setBusy(true); setError(null);
    try { const r = await api(path, { method, body }); if (okText) toast(true, okText); return r; }
    catch (e) { const m = errorMessage(e, t); setError(m); return null; }
    finally { setBusy(false); }
  }
  return { run, busy, error, setError };
}
export function Input({ label, hint, error, ...rest }: React.InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string; error?: string }) {
  const id = rest.id ?? `f-${rest.name ?? label.replace(/\W+/g, '-')}`;
  return <div className="field"><label htmlFor={id}>{label}{rest.required && <span aria-hidden className="req"> *</span>}</label>
    <input id={id} aria-invalid={!!error || undefined} aria-describedby={hint || error ? `${id}-d` : undefined} {...rest} />
    {(hint || error) && <small id={`${id}-d`} className={error ? 'err' : 'muted'}>{error ?? hint}</small>}</div>;
}
export function Select({ label, options, hint, ...rest }: React.SelectHTMLAttributes<HTMLSelectElement> & { label: string; options: [string, string][]; hint?: string }) {
  const id = rest.id ?? `f-${rest.name ?? label.replace(/\W+/g, '-')}`;
  return <div className="field"><label htmlFor={id}>{label}{rest.required && <span aria-hidden className="req"> *</span>}</label>
    <select id={id} {...rest}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>{hint && <small className="muted">{hint}</small>}</div>;
}
export function Textarea({ label, ...rest }: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string }) {
  const id = rest.id ?? `f-${rest.name ?? label.replace(/\W+/g, '-')}`;
  return <div className="field"><label htmlFor={id}>{label}</label><textarea id={id} rows={4} {...rest} /></div>;
}
/** Reads a <form> into a plain object; empty strings become undefined. */
export function formData(e: React.FormEvent<HTMLFormElement>) {
  const o: Record<string, any> = {};
  new FormData(e.currentTarget).forEach((v, k) => { if (typeof v === 'string') o[k] = v.trim() === '' ? undefined : v.trim(); });
  return o;
}

/* ---------- Error boundary ---------- */
export class ErrorBoundary extends Component<{ children: React.ReactNode; fallback: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e: unknown) { console.error(e); }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}
