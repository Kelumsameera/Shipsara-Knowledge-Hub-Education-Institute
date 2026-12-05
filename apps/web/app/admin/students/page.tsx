'use client';
import { useState } from 'react';
import { useLocale, useT } from '@/lib/i18n';
import { PortalShell } from '@/components/Portal';
import { useLoad, State } from '@/components/Views';

function Students() {
  const t = useT(); const l = useLocale(); const [q, setQ] = useState(''); const [query, setQuery] = useState(''); const [page, setPage] = useState(1);
  const { data, loading, error } = useLoad<any[]>(`/students?page=${page}&pageSize=25${query ? `&q=${encodeURIComponent(query)}` : ''}`, [page, query]);
  return (
    <div className="panel stack">
      <form role="search" className="row" onSubmit={(e) => { e.preventDefault(); setPage(1); setQuery(q); }}>
        <div style={{ flex: '1 1 260px' }}><label htmlFor="q" className="sr-only">{t('web.searchStudents')}</label><input id="q" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('web.searchStudents')} /></div>
        <button className="btn btn-primary">{t('actions.search')}</button>
      </form>
      <State loading={loading} error={error} empty={!data?.length} emptyText="—">
        <table className="cards"><thead><tr><th>{t('dashboard.studentId')}</th><th>{t('web.fullNameEn')}</th><th>{t('web.grade')}</th><th>Status</th></tr></thead>
          <tbody>{data?.map((s) => <tr key={s.id}><td data-label={t('dashboard.studentId')}>{s.studentNo ?? '—'}</td><td data-label={t('web.fullNameEn')}>{l === 'si' ? s.fullNameSi || s.fullNameEn : s.fullNameEn}</td><td data-label={t('web.grade')}>{s.grade ? (l === 'si' ? s.grade.nameSi : s.grade.nameEn) : '—'}</td><td data-label="Status"><span className="chip">{s.status}</span></td></tr>)}</tbody></table>
      </State>
      <div className="row"><button className="btn btn-ghost btn-sm" disabled={page === 1} onClick={() => setPage(page - 1)}>{t('actions.back')}</button><span>{page}</span><button className="btn btn-ghost btn-sm" disabled={(data?.length ?? 0) < 25} onClick={() => setPage(page + 1)}>{t('actions.next')}</button></div>
    </div>
  );
}
export default function Page() { const t = useT(); return <PortalShell title={t('web.studentsAdmin')}><Students /></PortalShell>; }
