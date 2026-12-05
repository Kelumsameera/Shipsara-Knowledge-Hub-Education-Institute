'use client';
import { useEffect, useState } from 'react';
import { useLocale, useT } from '@/lib/i18n';
import { useLoad, State } from './Views';

/** Parent child selector; the choice is remembered on this device. */
export function WithChild({ children }: { children: (studentId: string) => React.ReactNode }) {
  const t = useT(); const l = useLocale();
  const { data, loading, error } = useLoad<any[]>('/me/children');
  const [sel, setSel] = useState<string | null>(null);
  useEffect(() => {
    if (!data?.length) return;
    const saved = localStorage.getItem('skh_child');
    setSel(data.some((c) => c.id === saved) ? saved : data[0].id);
  }, [data]);
  return (
    <State loading={loading} error={error} empty={!data?.length} emptyText={t('web.noChildren')}>
      {data && data.length > 1 && (
        <div role="radiogroup" aria-label={t('dashboard.selectChild')} className="row" style={{ marginBottom: '1rem' }}>
          {data.map((c) => (
            <button key={c.id} role="radio" aria-checked={sel === c.id} className={`btn ${sel === c.id ? 'btn-primary' : 'btn-ghost'}`} onClick={() => { setSel(c.id); localStorage.setItem('skh_child', c.id); }}>
              {c.preferredName ?? (l === 'si' ? c.fullNameSi || c.fullNameEn : c.fullNameEn)}
            </button>
          ))}
        </div>
      )}
      {data?.length === 1 && <p className="muted">{l === 'si' ? data[0].fullNameSi || data[0].fullNameEn : data[0].fullNameEn} · {data[0].studentNo}</p>}
      {sel && children(sel)}
    </State>
  );
}
