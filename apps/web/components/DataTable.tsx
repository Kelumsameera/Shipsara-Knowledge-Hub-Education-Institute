'use client';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Columns3, Download, Printer, RefreshCw, Search, X } from 'lucide-react';
import { useT } from '@/lib/i18n';
import { api, errorMessage } from '@/lib/api';

export type Column<R> = {
  key: string; header: string;
  cell: (r: R) => React.ReactNode;
  /** Plain value for CSV export; defaults to the rendered cell when it is a string/number. */
  csv?: (r: R) => string | number | null | undefined;
  sortable?: boolean; hidden?: boolean; width?: number | string; align?: 'end';
};
export type Filter = { key: string; label: string; options: [string, string][] };

type Props<R> = {
  /** API path without query string. The table appends page, pageSize, q, sort and filter params. */
  path: string; columns: Column<R>[]; rowKey?: (r: R) => string;
  id: string; filters?: Filter[]; searchable?: boolean; pageSize?: number;
  selectable?: boolean; bulkActions?: (rows: R[], clear: () => void) => React.ReactNode;
  onSelectionChange?: (rows: R[]) => void;
  toolbar?: React.ReactNode; onRow?: (r: R) => void; emptyText?: string; title?: string;
  /** Client-side mode: API returns the whole list (no meta). Search/sort/paging happen in the browser. */
  client?: boolean; reloadKey?: unknown;
};

function cellText(v: unknown) { return v == null ? '' : typeof v === 'string' || typeof v === 'number' ? String(v) : ''; }
function toCsv<R>(cols: Column<R>[], rows: R[]) {
  const esc = (s: string) => /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  // Prefix formula-like cells so spreadsheets do not execute them (CSV injection).
  const safe = (s: string) => /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  const lines = [cols.map((c) => esc(c.header)).join(',')];
  for (const r of rows) lines.push(cols.map((c) => esc(safe(cellText(c.csv ? c.csv(r) : c.cell(r))))).join(','));
  return '﻿' + lines.join('\r\n');
}

/** useSearchParams needs a Suspense boundary for static rendering. */
export function DataTable<R extends Record<string, any>>(p: Props<R>) {
  return <Suspense fallback={<section className="dt card"><div className="dt-skel">{Array.from({ length: 6 }, (_, i) => <div key={i} className="skel" />)}</div></section>}><Table {...p} /></Suspense>;
}
function Table<R extends Record<string, any>>(p: Props<R>) {
  const t = useT(); const sp = useSearchParams(); const router = useRouter(); const pathname = usePathname();
  const size = p.pageSize ?? 25;
  const page = Math.max(1, Number(sp.get('page') ?? 1) || 1);
  const q = sp.get('q') ?? ''; const sort = sp.get('sort') ?? '';
  const fvals = Object.fromEntries((p.filters ?? []).map((f) => [f.key, sp.get(f.key) ?? '']));
  const [draft, setDraft] = useState(q);
  const [rows, setRows] = useState<R[] | null>(null); const [total, setTotal] = useState<number | null>(null);
  const [err, setErr] = useState<unknown>(null); const [loading, setLoading] = useState(true); const [tick, setTick] = useState(0);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [hidden, setHidden] = useState<Set<string>>(() => new Set(p.columns.filter((c) => c.hidden).map((c) => c.key)));
  const [colMenu, setColMenu] = useState(false);
  const key = useCallback(p.rowKey ?? ((r: R) => String(r.id)), [p.rowKey]);

  useEffect(() => { try { const v = localStorage.getItem(`skh_cols_${p.id}`); if (v) setHidden(new Set(JSON.parse(v))); } catch {} }, [p.id]);
  useEffect(() => setDraft(q), [q]);

  function setParams(next: Record<string, string | null>) {
    const u = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(next)) v ? u.set(k, v) : u.delete(k);
    if (!('page' in next)) u.delete('page');
    router.replace(`${pathname}${u.size ? `?${u}` : ''}`, { scroll: false });
  }

  const qs = useMemo(() => {
    const u = new URLSearchParams();
    if (!p.client) { u.set('page', String(page)); u.set('pageSize', String(size)); if (q) u.set('q', q); if (sort) u.set('sort', sort); }
    for (const [k, v] of Object.entries(fvals)) if (v) u.set(k, v);
    return u.toString();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, size, q, sort, JSON.stringify(fvals), p.client]);

  useEffect(() => {
    let live = true; setLoading(true);
    api<R[]>(`${p.path}${p.path.includes('?') ? '&' : '?'}${qs}`).then((r) => {
      if (!live) return; setRows(r.data ?? []); setTotal(r.meta?.total ?? null); setErr(null); setSel(new Set());
    }).catch((e) => live && setErr(e)).finally(() => live && setLoading(false));
    return () => { live = false; };
  }, [p.path, qs, tick, p.reloadKey]);

  // Client mode: filter, sort and page locally.
  const view = useMemo(() => {
    if (!rows || !p.client) return rows ?? [];
    let v = rows;
    if (q) { const n = q.toLowerCase(); v = v.filter((r) => p.columns.some((c) => cellText(c.csv ? c.csv(r) : c.cell(r)).toLowerCase().includes(n))); }
    if (sort) {
      const desc = sort.startsWith('-'); const c = p.columns.find((x) => x.key === sort.replace(/^-/, ''));
      if (c) v = [...v].sort((a, b) => { const x = cellText(c.csv ? c.csv(a) : c.cell(a)), y = cellText(c.csv ? c.csv(b) : c.cell(b)); return (desc ? -1 : 1) * x.localeCompare(y, undefined, { numeric: true }); });
    }
    return v;
  }, [rows, p.client, q, sort, p.columns]);
  const count = p.client ? view.length : total ?? (rows?.length ?? 0);
  const shown = p.client ? view.slice((page - 1) * size, page * size) : view;
  const pages = Math.max(1, Math.ceil(count / size));
  const cols = p.columns.filter((c) => !hidden.has(c.key));

  function toggleCol(k: string) { const n = new Set(hidden); n.has(k) ? n.delete(k) : n.add(k); setHidden(n); localStorage.setItem(`skh_cols_${p.id}`, JSON.stringify([...n])); }
  function exportCsv() {
    const blob = new Blob([toCsv(cols, shown)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${p.id}-${new Date().toISOString().slice(0, 10)}.csv`; a.click(); URL.revokeObjectURL(a.href);
  }
  const selected = useMemo(() => shown.filter((r) => sel.has(key(r))), [shown, sel, key]);
  const selectionCallback = useRef(p.onSelectionChange);
  selectionCallback.current = p.onSelectionChange;
  useEffect(() => { selectionCallback.current?.(selected); }, [selected]);
  const allSel = shown.length > 0 && selected.length === shown.length;

  return (
    <section className="dt card" aria-busy={loading}>
      <div className="dt-bar no-print">
        {(p.searchable ?? true) && (
          <form role="search" className="dt-search" onSubmit={(e) => { e.preventDefault(); setParams({ q: draft.trim() || null }); }}>
            <Search size={16} aria-hidden />
            <label className="sr-only" htmlFor={`${p.id}-q`}>{t('dt.search')}</label>
            <input id={`${p.id}-q`} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={t('dt.search')} />
            {q && <button type="button" className="icon-btn" aria-label={t('dt.clear')} onClick={() => setParams({ q: null })}><X size={14} /></button>}
          </form>)}
        {p.filters?.map((f) => (
          <select key={f.key} aria-label={f.label} value={fvals[f.key]} onChange={(e) => setParams({ [f.key]: e.target.value || null })} className="dt-filter">
            <option value="">{f.label}: {t('dt.all')}</option>
            {f.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>))}
        <span className="grow" />
        {p.toolbar}
        <button type="button" className="icon-btn" onClick={() => setTick(tick + 1)} aria-label={t('dt.refresh')} title={t('dt.refresh')}><RefreshCw size={16} /></button>
        <div className="dt-cols">
          <button type="button" className="icon-btn" aria-expanded={colMenu} onClick={() => setColMenu(!colMenu)} aria-label={t('dt.columns')} title={t('dt.columns')}><Columns3 size={16} /></button>
          {colMenu && <div className="pop dt-colmenu" role="group" aria-label={t('dt.columns')}>
            {p.columns.map((c) => <label key={c.key}><input type="checkbox" checked={!hidden.has(c.key)} onChange={() => toggleCol(c.key)} /> {c.header}</label>)}
          </div>}
        </div>
        <button type="button" className="icon-btn" onClick={exportCsv} disabled={!shown.length} aria-label={t('dt.export')} title={t('dt.export')}><Download size={16} /></button>
        <button type="button" className="icon-btn" onClick={() => window.print()} aria-label={t('dt.print')} title={t('dt.print')}><Printer size={16} /></button>
      </div>

      {p.selectable && selected.length > 0 && p.bulkActions && (
        <div className="dt-bulk no-print" role="region" aria-label={t('dt.bulk')}>
          <b>{t('dt.selected', { n: selected.length })}</b>{p.bulkActions(selected, () => setSel(new Set()))}
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSel(new Set())}>{t('dt.clear')}</button>
        </div>)}

      {err ? <div className="alert alert-bad" role="alert">{errorMessage(err, t)} <button className="btn btn-ghost btn-sm" onClick={() => setTick(tick + 1)}>{t('dt.retry')}</button></div>
        : loading && !rows ? <div className="dt-skel" aria-hidden>{Array.from({ length: 6 }, (_, i) => <div key={i} className="skel" />)}</div>
        : !shown.length ? <div className="empty"><p>{q || Object.values(fvals).some(Boolean) ? t('dt.noMatch') : p.emptyText ?? t('dt.empty')}</p></div>
        : (
          <div className="dt-wrap">
            <table className="cards dt-table">
              {p.title && <caption className="sr-only">{p.title}</caption>}
              <thead><tr>
                {p.selectable && <th className="dt-chk"><input type="checkbox" aria-label={t('dt.selectAll')} checked={allSel} onChange={() => setSel(allSel ? new Set() : new Set(shown.map(key)))} /></th>}
                {cols.map((c) => {
                  const dir = sort === c.key ? 'ascending' : sort === `-${c.key}` ? 'descending' : undefined;
                  return <th key={c.key} style={{ width: c.width, textAlign: c.align === 'end' ? 'end' : undefined }} aria-sort={dir ?? (c.sortable ? 'none' : undefined)}>
                    {c.sortable ? <button type="button" className="dt-sort" onClick={() => setParams({ sort: sort === c.key ? `-${c.key}` : sort === `-${c.key}` ? null : c.key })}>
                      {c.header}{dir === 'ascending' ? <ArrowUp size={13} aria-hidden /> : dir === 'descending' ? <ArrowDown size={13} aria-hidden /> : null}</button> : c.header}
                  </th>;
                })}
              </tr></thead>
              <tbody>{shown.map((r) => (
                <tr key={key(r)} className={p.onRow ? 'dt-click' : undefined} onClick={p.onRow ? (e) => { if (!(e.target as HTMLElement).closest('button,a,input,select,label')) p.onRow!(r); } : undefined}>
                  {p.selectable && <td className="dt-chk"><input type="checkbox" aria-label={t('dt.selectRow')} checked={sel.has(key(r))} onChange={() => { const n = new Set(sel); n.has(key(r)) ? n.delete(key(r)) : n.add(key(r)); setSel(n); }} /></td>}
                  {cols.map((c) => <td key={c.key} data-label={c.header} style={{ textAlign: c.align === 'end' ? 'end' : undefined }}>{c.cell(r)}</td>)}
                </tr>))}</tbody>
            </table>
          </div>)}

      {count > 0 && (
        <nav className="dt-pager no-print" aria-label={t('dt.pages')}>
          <span className="muted">{t('dt.range', { from: (page - 1) * size + 1, to: Math.min(page * size, (page - 1) * size + shown.length), total: count })}</span>
          <span className="grow" />
          <button type="button" className="icon-btn" disabled={page <= 1} onClick={() => setParams({ page: String(page - 1) })} aria-label={t('dt.prev')}><ChevronLeft size={16} /></button>
          <span aria-current="page">{page} / {pages}</span>
          <button type="button" className="icon-btn" disabled={page >= pages} onClick={() => setParams({ page: String(page + 1) })} aria-label={t('dt.next')}><ChevronRight size={16} /></button>
        </nav>)}
    </section>
  );
}
