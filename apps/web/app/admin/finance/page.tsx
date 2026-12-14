'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useLocale, useT } from '@/lib/i18n';
import { api, errorMessage } from '@/lib/api';
import { money, fmtDate } from '@/lib/format';
import { PortalShell, useMe, can } from '@/components/Portal';
import { useLoad, State } from '@/components/Views';
import { FinChip } from '@/components/Fees';
import { useConfirm } from '@/components/Ui';

/** Rupees typed by staff → integer cents, rejecting anything that is not a plain amount. */
const toMinor = (s: string) => (/^\d{1,7}(\.\d{1,2})?$/.test(s.trim()) ? Math.round(Number(s.trim()) * 100) : null);

function Summary() {
  const t = useT(); const l = useLocale();
  const { data, loading, error } = useLoad<any>('/finance/summary');
  return (
    <State loading={loading} error={error}>
      {data && (
        <div className="grid">
          {[['fin.collectedToday', money(data.collectedToday, l)], ['fin.outstanding', money(data.outstanding, l)], ['fin.openInvoices', data.openInvoices], ['fin.pendingVerification', data.pendingVerification], ['fin.refundRequests', data.refundRequests]].map(([k, v]) => (
            <div key={k as string} className="panel"><div className="stat"><b>{v}</b><span>{t(k as string)}</span></div></div>
          ))}
        </div>
      )}
    </State>
  );
}

function RecordPayment({ onSaved }: { onSaved: () => void }) {
  const t = useT(); const l = useLocale();
  const [no, setNo] = useState(''); const [student, setStudent] = useState<any>(null);
  const [method, setMethod] = useState('CASH'); const [amount, setAmount] = useState(''); const [reference, setReference] = useState(''); const [note, setNote] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null); const [busy, setBusy] = useState(false);
  const [key, setKey] = useState(() => crypto.randomUUID());
  const find = async () => {
    setMsg(null); setStudent(null);
    try { const r = await api<any[]>(`/students?q=${encodeURIComponent(no.trim())}&pageSize=5`); const s = r.data.find((x) => x.studentNo === no.trim().toUpperCase()) ?? r.data[0]; if (s) setStudent(s); else setMsg({ ok: false, text: '—' }); }
    catch (e) { setMsg({ ok: false, text: errorMessage(e, t) }); }
  };
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); const minor = toMinor(amount);
    if (!student || !minor) { setMsg({ ok: false, text: t('validation.required') }); return; }
    setBusy(true); setMsg(null);
    try {
      const r = await api<any>('/finance/payments', { method: 'POST', body: { studentId: student.id, method, amount: minor, reference: reference || undefined, note: note || undefined, idempotencyKey: key } });
      setMsg({ ok: true, text: `${t('fin.saved')} · ${r.data.receiptNo ?? t('fin.statuses.PENDING_VERIFICATION')}` });
      setAmount(''); setReference(''); setNote(''); setKey(crypto.randomUUID()); onSaved();
    } catch (e2) { setMsg({ ok: false, text: errorMessage(e2, t) }); } finally { setBusy(false); }
  };
  return (
    <section className="panel stack" aria-labelledby="rec-h">
      <h2 id="rec-h">{t('fin.recordPayment')}</h2>
      <div className="row">
        <div style={{ flex: '1 1 220px' }}><label htmlFor="sno">{t('fin.studentNo')}</label><input id="sno" value={no} onChange={(e) => setNo(e.target.value)} placeholder="SKH-2026-000001" onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); find(); } }} /></div>
        <button type="button" className="btn btn-ghost" onClick={find} style={{ alignSelf: 'flex-end' }}>{t('fin.findStudent')}</button>
      </div>
      {student && (
        <form className="stack" onSubmit={save}>
          <p><strong>{l === 'si' ? student.fullNameSi || student.fullNameEn : student.fullNameEn}</strong> · {student.studentNo}</p>
          <div className="row">
            <div style={{ flex: '1 1 160px' }}><label htmlFor="m">{t('fin.method')}</label><select id="m" value={method} onChange={(e) => setMethod(e.target.value)}>{['CASH', 'BANK_TRANSFER', 'CARD', 'OTHER'].map((m) => <option key={m} value={m}>{t(`fin.methods.${m}`)}</option>)}</select></div>
            <div style={{ flex: '1 1 160px' }}><label htmlFor="amt">{t('fin.amount')} (Rs.)</label><input id="amt" inputMode="decimal" required value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="2500.00" /></div>
            {method === 'BANK_TRANSFER' && <div style={{ flex: '1 1 200px' }}><label htmlFor="ref">{t('fin.reference')}</label><input id="ref" required value={reference} onChange={(e) => setReference(e.target.value)} /></div>}
          </div>
          <div><label htmlFor="note">{t('fin.note')}</label><input id="note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} /></div>
          <button className="btn btn-primary" disabled={busy}>{t('fin.save')}</button>
        </form>
      )}
      {msg && <div className={`alert ${msg.ok ? 'alert-ok' : 'alert-bad'}`} role={msg.ok ? 'status' : 'alert'}>{msg.text}</div>}
    </section>
  );
}

function Payments({ status, title, verify, refund, version }: { status?: string; title: string; verify?: boolean; refund?: boolean; version: number }) {
  const t = useT(); const l = useLocale(); const { ask, node } = useConfirm(); const [err, setErr] = useState<string | null>(null);
  const { data, loading, error, reload } = useLoad<any[]>(`/finance/payments?pageSize=30${status ? `&status=${status}` : ''}`, [version]);
  const act = async (fn: () => Promise<unknown>) => { setErr(null); try { await fn(); reload(); } catch (e) { setErr(errorMessage(e, t)); } };
  const decide = async (p: any, approve: boolean) => {
    if (!(await ask(`${approve ? t('fin.approve') : t('fin.reject')} — ${money(p.amount, l)}?`, !approve))) return;
    await act(() => api(`/finance/payments/${p.id}/verify`, { method: 'POST', body: { approve } }));
  };
  const askRefund = (p: any) => {
    const amt = prompt(`${t('fin.amount')} (Rs.)`, (p.amount / 100).toFixed(2)); if (!amt) return; const minor = toMinor(amt);
    const reason = prompt(t('fin.reason')); if (!minor || !reason) return;
    act(() => api(`/finance/payments/${p.id}/refunds`, { method: 'POST', body: { amount: minor, reason } }));
  };
  return (
    <section className="panel stack" aria-label={title}>
      <h2>{title}</h2>
      {err && <div className="alert alert-bad" role="alert">{err}</div>}
      <State loading={loading} error={error} empty={!data?.length} emptyText={t('fin.noPayments')}>
        <table className="cards"><thead><tr><th>{t('fin.date')}</th><th>{t('fin.student')}</th><th>{t('fin.method')}</th><th>{t('fin.amount')}</th><th>{t('fin.status')}</th><th>{t('fin.receiptNo')}</th><th><span className="sr-only">actions</span></th></tr></thead>
          <tbody>{data?.map((p) => (
            <tr key={p.id}>
              <td data-label={t('fin.date')}>{fmtDate(p.createdAt, l)}</td><td data-label={t('fin.student')}>{p.student ? `${p.student.fullNameEn} (${p.student.studentNo})` : '—'}</td>
              <td data-label={t('fin.method')}>{t(`fin.methods.${p.method}`)}{p.providerRef ? <div className="muted" style={{ fontSize: '.8rem' }}>{p.providerRef}</div> : null}</td>
              <td data-label={t('fin.amount')}>{money(p.amount, l)}</td><td data-label={t('fin.status')}><FinChip status={p.status} /></td>
              <td data-label={t('fin.receiptNo')}>{p.receiptNo ? <Link href={`/receipt/${p.id}`}>{p.receiptNo}</Link> : '—'}</td>
              <td className="row">
                {verify && <><button className="btn btn-primary btn-sm" onClick={() => decide(p, true)}>{t('fin.approve')}</button>
                  <button className="btn btn-ghost btn-sm" onClick={() => decide(p, false)}>{t('fin.reject')}</button></>}
                {refund && p.status === 'COMPLETED' && <button className="btn btn-ghost btn-sm" onClick={() => askRefund(p)}>{t('fin.requestRefund')}</button>}
              </td>
            </tr>))}</tbody></table>
      </State>
      {node}
    </section>
  );
}

function Refunds() {
  const t = useT(); const l = useLocale(); const { ask, node } = useConfirm(); const [err, setErr] = useState<string | null>(null);
  const { data, loading, error, reload } = useLoad<any[]>('/finance/refunds?status=REQUESTED');
  const decide = async (r: any, d: 'approve' | 'reject') => {
    if (!(await ask(`${d === 'approve' ? t('fin.approve') : t('fin.reject')} — ${money(r.amount, l)}?`, d === 'reject'))) return;
    setErr(null); try { await api(`/finance/refunds/${r.id}/${d}`, { method: 'POST' }); reload(); } catch (e) { setErr(errorMessage(e, t)); }
  };
  return (
    <section className="panel stack" aria-labelledby="rf-h">
      <h2 id="rf-h">{t('fin.refundRequests')}</h2>
      {err && <div className="alert alert-bad" role="alert">{err}</div>}
      <State loading={loading} error={error} empty={!data?.length} emptyText="—">
        <ul className="stack" style={{ listStyle: 'none', padding: 0 }}>{data?.map((r) => (
          <li key={r.id} className="row" style={{ justifyContent: 'space-between' }}>
            <span><strong>{money(r.amount, l)}</strong> · {r.payment.receiptNo} · {r.reason}</span>
            <span className="row"><button className="btn btn-primary btn-sm" onClick={() => decide(r, 'approve')}>{t('fin.approve')}</button><button className="btn btn-ghost btn-sm" onClick={() => decide(r, 'reject')}>{t('fin.reject')}</button></span>
          </li>))}</ul>
      </State>
      {node}
    </section>
  );
}

function Monthly() {
  const t = useT(); const now = new Date();
  const [month, setMonth] = useState(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null); const [busy, setBusy] = useState(false);
  const run = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setMsg(null);
    try { const r = await api<any>('/finance/invoices/generate-monthly', { method: 'POST', body: { month } }); setMsg({ ok: true, text: t('fin.generated', r.data) + (r.data.noFee ? ` ${t('fin.noFee', { n: r.data.noFee })}` : '') }); }
    catch (e2) { setMsg({ ok: false, text: errorMessage(e2, t) }); } finally { setBusy(false); }
  };
  return (
    <form className="panel stack" onSubmit={run} aria-labelledby="gm-h">
      <h2 id="gm-h">{t('fin.generateMonthly')}</h2>
      <div className="row"><div><label htmlFor="mon">{t('fin.month')}</label><input id="mon" type="month" value={month} onChange={(e) => setMonth(e.target.value)} required /></div>
        <button className="btn btn-primary" disabled={busy} style={{ alignSelf: 'flex-end' }}>{t('fin.generate')}</button></div>
      {msg && <div className={`alert ${msg.ok ? 'alert-ok' : 'alert-bad'}`} role="status">{msg.text}</div>}
    </form>
  );
}

function Finance() {
  const me = useMe(); const t = useT(); const [v, setV] = useState(0);
  return (
    <div className="stack">
      {can(me, 'finance.read') && <Summary key={v} />}
      {can(me, 'finance.collect') && <RecordPayment onSaved={() => setV(v + 1)} />}
      {can(me, 'finance.verify') && <Payments status="PENDING_VERIFICATION" title={t('fin.pendingVerification')} verify version={v} />}
      {can(me, 'finance.refund.approve') && <Refunds />}
      {can(me, 'finance.collect') && <Monthly />}
      {can(me, 'finance.read') && <Payments title={t('fin.payments')} refund={can(me, 'finance.refund.request')} version={v} />}
    </div>
  );
}
export default function Page() { const t = useT(); return <PortalShell title={t('nav.finance')} help="finance.payments"><Finance /></PortalShell>; }
