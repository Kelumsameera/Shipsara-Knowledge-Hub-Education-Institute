'use client';
import { Fragment, useEffect, useState } from 'react';
import { useLocale, useT } from '@/lib/i18n';
import { useLoad, State } from './Views';

type Child = {
  id: string;
  studentNo: string;
  preferredName: string | null;
  fullNameSi: string | null;
  fullNameEn: string;
};

/** Parent child selector; the choice is remembered on this device. */
export function WithChild({ children }: { children: (studentId: string) => React.ReactNode }) {
  const t = useT(); const l = useLocale();
  const { data, loading, error } = useLoad<Child[]>('/me/children');
  const [sel, setSel] = useState<string | null>(null);
  useEffect(() => {
    if (!data?.length) return;
    let saved: string | null = null;
    try { saved = localStorage.getItem('skh_child'); } catch { /* Storage may be blocked. */ }
    setSel(data.some((c) => c.id === saved) ? saved : data[0].id);
  }, [data]);
  return (
    <State loading={loading} error={error} empty={!data?.length} emptyText={t('web.noChildren')}>
      {data && data.length > 1 && (
        <div role="group" aria-label={t('dashboard.selectChild')} className="row" style={{ marginBottom: '1rem' }}>
          {data.map((c) => (
            <button key={c.id} type="button" aria-pressed={sel === c.id} className={`btn ${sel === c.id ? 'btn-primary' : 'btn-ghost'}`} onClick={() => {
              setSel(c.id);
              try { localStorage.setItem('skh_child', c.id); } catch { /* Keep the in-memory selection. */ }
             }}>
              {c.preferredName ?? (l === 'si' ? c.fullNameSi || c.fullNameEn : c.fullNameEn)}
            </button>
          ))}
        </div>
      )}
      {data?.length === 1 && <p className="muted">{l === 'si' ? data[0].fullNameSi || data[0].fullNameEn : data[0].fullNameEn} · {data[0].studentNo}</p>}
      {sel && data?.some((child) => child.id === sel) && <Fragment key={sel}>{children(sel)}</Fragment>}
    </State>
  );
}
