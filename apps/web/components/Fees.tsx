'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useLocale, useT, pick } from '@/lib/i18n';
import { api, errorMessage } from '@/lib/api';
import { money, fmtDate } from '@/lib/format';
import { useLoad, State } from './Views';

const TONE: Record<string, string> = { PAID: 'chip-ok', COMPLETED: 'chip-ok', ACTIVE: 'chip-ok', PROCESSED: 'chip-ok', PARTIALLY_PAID: 'chip-warn', PENDING_VERIFICATION: 'chip-warn', GRACE_PERIOD: 'chip-warn', REQUESTED: 'chip-warn', ISSUED: 'chip-bad', FAILED: 'chip-bad', EXPIRED: 'chip-bad', REJECTED: 'chip-bad' };
export function FinChip({ status }: { status: string }) { const t = useT(); return <span className={`chip ${TONE[status] ?? ''}`}>{t(`fin.statuses.${status}`)}</span>; }

/** Hands the browser to PayHere with the server-signed form; the amount and hash come only from the API. */
async function startPayHere(invoiceId: string) {
  const { data } = await api<{ action: string; fields: Record<string, string> }>('/payments/payhere/checkout', { method: 'POST', body: { invoiceId } });
  const f = document.createElement('form');
  f.method = 'POST'; f.action = data.action;
  for (const [k, v] of Object.entries(data.fields)) { const i = document.createElement('input'); i.type = 'hidden'; i.name = k; i.value = v; f.appendChild(i); }
  document.body.appendChild(f); f.submit();
}

export function FeeStatement({ studentId, canPay }: { studentId: string; canPay: boolean }) {
  const t = useT(); const l = useLocale();
  const { data, loading, error } = useLoad<any>(`/students/${studentId}/finance`, [studentId]);
  const cfg = useLoad<any>('/payments/config');
  const [busy, setBusy] = useState<string | null>(null); const [err, setErr] = useState<string | null>(null);
  const open = data?.invoices.filter((i: any) => i.status === 'ISSUED' || i.status === 'PARTIALLY_PAID') ?? [];
  const online = cfg.data?.payhere?.configured;
  const pay = async (id: string) => { setBusy(id); setErr(null); try { await startPayHere(id); } catch (e) { setErr(errorMessage(e, t)); setBusy(null); } };
  return (
    <State loading={loading} error={error}>
      {data && (
        <div className="stack">
          <section className="panel" aria-labelledby="due-h">
            <h2 id="due-h" className="muted" style={{ fontSize: '1rem', margin: 0 }}>{t('fin.outstanding')}</h2>
            <p style={{ fontSize: '2rem', fontWeight: 700, margin: '.25rem 0' }}>{money(data.outstanding, l)}</p>
            {data.overdue > 0 && <p className="chip chip-bad">{t('fin.overdue')}: {data.overdue}</p>}
            {canPay && open.length > 0 && !online && <p className="muted">{t('fin.onlineUnavailable')}</p>}
            {canPay && online && cfg.data.payhere.sandbox && <p className="muted" style={{ fontSize: '.85rem' }}>{t('fin.sandboxNote')}</p>}
            {err && <div className="alert alert-bad" role="alert">{err}</div>}
          </section>
          <section className="panel" aria-labelledby="inv-h">
            <h2 id="inv-h">{t('fin.invoices')}</h2>
            {data.invoices.length === 0 ? <p className="muted">{t('fin.nothingDue')}</p> : (
              <table className="cards"><thead><tr><th>{t('fin.invoiceNo')}</th><th>{t('fin.dueDate')}</th><th>{t('fin.total')}</th><th>{t('fin.balance')}</th><th>{t('fin.status')}</th><th><span className="sr-only">{t('fin.payOnline')}</span></th></tr></thead>
                <tbody>{data.invoices.map((i: any) => (
                  <tr key={i.id}>
                    <td data-label={t('fin.invoiceNo')}><strong>{i.number}</strong><div className="muted" style={{ fontSize: '.85rem' }}>{i.items.map((x: any) => x.description).join(', ')}</div></td>
                    <td data-label={t('fin.dueDate')}>{i.dueDate ? fmtDate(i.dueDate, l) : '—'}</td>
                    <td data-label={t('fin.total')}>{money(i.total, l)}</td>
                    <td data-label={t('fin.balance')}>{money(i.total - i.paidAmount, l)}</td>
                    <td data-label={t('fin.status')}><FinChip status={i.status} /></td>
                    <td>{canPay && online && (i.status === 'ISSUED' || i.status === 'PARTIALLY_PAID') && <button className="btn btn-primary btn-sm" disabled={!!busy} onClick={() => pay(i.id)}>{busy === i.id ? t('fin.paying') : t('fin.payOnline')}</button>}</td>
                  </tr>))}</tbody></table>)}
          </section>
          <section className="panel" aria-labelledby="pay-h">
            <h2 id="pay-h">{t('fin.payments')}</h2>
            {data.payments.length === 0 ? <p className="muted">{t('fin.noPayments')}</p> : (
              <table className="cards"><thead><tr><th>{t('fin.date')}</th><th>{t('fin.method')}</th><th>{t('fin.amount')}</th><th>{t('fin.status')}</th><th>{t('fin.receiptNo')}</th></tr></thead>
                <tbody>{data.payments.map((p: any) => (
                  <tr key={p.id}><td data-label={t('fin.date')}>{fmtDate(p.createdAt, l)}</td><td data-label={t('fin.method')}>{t(`fin.methods.${p.method}`)}</td><td data-label={t('fin.amount')}>{money(p.amount, l)}</td><td data-label={t('fin.status')}><FinChip status={p.status} /></td>
                    <td data-label={t('fin.receiptNo')}>{p.receiptNo ? <Link href={`/receipt/${p.id}`}>{p.receiptNo}</Link> : '—'}</td></tr>))}</tbody></table>)}
          </section>
          {data.subscriptions.length > 0 && (
            <section className="panel" aria-labelledby="sub-h">
              <h2 id="sub-h">{t('fin.subscriptions')}</h2>
              <ul className="stack" style={{ listStyle: 'none', padding: 0 }}>{data.subscriptions.map((s: any) => (
                <li key={s.id} className="row" style={{ justifyContent: 'space-between' }}><span>{pick(s.package, 'name', l)}</span><span>{s.endsAt && <span className="muted">{t('fin.validUntil')} {fmtDate(s.endsAt, l)} </span>}<FinChip status={s.status} /></span></li>))}</ul>
            </section>)}
        </div>
      )}
    </State>
  );
}
