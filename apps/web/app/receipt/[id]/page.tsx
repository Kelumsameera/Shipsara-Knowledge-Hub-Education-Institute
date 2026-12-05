'use client';
import { use } from 'react';
import Image from 'next/image';
import { useLocale, useT } from '@/lib/i18n';
import { money } from '@/lib/format';
import { useLoad, State } from '@/components/Views';

/** Printable receipt. Data comes from the API, which checks the viewer may see this student's fees. */
export default function Receipt({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params); const t = useT(); const l = useLocale();
  const { data: r, loading, error } = useLoad<any>(`/finance/payments/${id}/receipt`);
  const when = (d: string) => new Intl.DateTimeFormat(l === 'si' ? 'si-LK' : 'en-LK', { timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(d));
  return (
    <main className="container" style={{ maxWidth: 640, padding: '2rem 1rem' }}>
      <State loading={loading} error={error}>
        {r && (
          <article className="panel stack receipt">
            <header className="row" style={{ justifyContent: 'space-between' }}>
              <div className="row"><Image src="/brand/logo.png" alt="" width={56} height={56} /><div><strong>Sipsara Knowledge Hub</strong><div className="muted">{r.student.branch.name}</div>{r.student.branch.address && <div className="muted">{r.student.branch.address}</div>}</div></div>
              <div style={{ textAlign: 'right' }}><div className="muted">{t('fin.receiptNo')}</div><strong>{r.receiptNo}</strong><div className="muted">{when(r.date)}</div></div>
            </header>
            <dl className="kv">
              <dt>{t('fin.student')}</dt><dd>{l === 'si' ? r.student.fullNameSi || r.student.fullNameEn : r.student.fullNameEn} ({r.student.studentNo})</dd>
              <dt>{t('fin.method')}</dt><dd>{t(`fin.methods.${r.method}`)}{r.providerRef ? ` · ${r.providerRef}` : ''}</dd>
              {r.receivedBy && <><dt>{t('fin.receivedBy')}</dt><dd>{r.receivedBy}</dd></>}
            </dl>
            <table><thead><tr><th>{t('fin.allocatedTo')}</th><th style={{ textAlign: 'right' }}>{t('fin.amount')}</th></tr></thead>
              <tbody>{r.allocations.map((a: any) => <tr key={a.invoice}><td>{a.invoice}</td><td style={{ textAlign: 'right' }}>{money(a.amount, l)}</td></tr>)}
                {r.unallocated > 0 && <tr><td>{t('fin.credit')}</td><td style={{ textAlign: 'right' }}>{money(r.unallocated, l)}</td></tr>}</tbody>
              <tfoot><tr><th>{t('fin.total')}</th><th style={{ textAlign: 'right' }}>{money(r.amount, l)}</th></tr></tfoot></table>
            <button className="btn btn-ghost no-print" onClick={() => window.print()}>{t('fin.print')}</button>
          </article>
        )}
      </State>
    </main>
  );
}
