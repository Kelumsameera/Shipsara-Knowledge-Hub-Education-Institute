'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useLocale, useT } from '@/lib/i18n';
import { api, errorMessage } from '@/lib/api';
import { PortalShell, useMe, can } from '@/components/Portal';
import { DataTable } from '@/components/DataTable';
import { useConfirm, useToast } from '@/components/Ui';
import { money } from '@/lib/format';

const ST = ['COMPLETED', 'PENDING_VERIFICATION', 'PENDING', 'FAILED', 'REVERSED'];
const TONE: Record<string, string> = { COMPLETED: 'chip-ok', PENDING_VERIFICATION: 'chip-warn', PENDING: 'chip-warn', FAILED: 'chip-bad' };
function Payments() {
  const t = useT(); const l = useLocale(); const me = useMe(); const toast = useToast(); const { ask, node } = useConfirm(); const [k, setK] = useState(0);
  const verify = async (p: any, approve: boolean) => {
    if (!(await ask(approve ? t('fin.approve') + '?' : t('fin.reject') + '?', !approve))) return;
    try { await api(`/finance/payments/${p.id}/verify`, { method: 'POST', body: { approve } }); toast(true, t('dt.saved')); setK(k + 1); } catch (e) { toast(false, errorMessage(e, t)); }
  };
  const when = (d: string) => new Date(d).toLocaleString(l === 'si' ? 'si-LK' : 'en-LK', { timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short' });
  return (<>
    <DataTable id="payments" title={t('fin.payments')} path="/finance/payments" reloadKey={k} filters={[{ key: 'status', label: t('fin.status'), options: ST.map((s) => [s, t(`fin.statuses.${s}`)]) }]}
      columns={[
        { key: 'receipt', header: t('fin.receiptNo'), cell: (r) => r.receiptNo ? <Link href={`/receipt/${r.id}`}>{r.receiptNo}</Link> : '—', csv: (r) => r.receiptNo },
        { key: 'student', header: t('fin.student'), cell: (r) => r.student ? `${r.student.fullNameEn} (${r.student.studentNo ?? '—'})` : '—' },
        { key: 'date', header: t('fin.date'), cell: (r) => when(r.createdAt), csv: (r) => r.createdAt },
        { key: 'method', header: t('fin.method'), cell: (r) => t(`fin.methods.${r.method}`), csv: (r) => r.method },
        { key: 'ref', header: t('fin.reference'), cell: (r) => r.providerRef ?? r.reference ?? '—', hidden: true },
        { key: 'amount', header: t('fin.amount'), cell: (r) => money(r.amount, l), csv: (r) => (r.amount / 100).toFixed(2), align: 'end' },
        { key: 'status', header: t('fin.status'), cell: (r) => <span className={`chip ${TONE[r.status] ?? ''}`}>{t(`fin.statuses.${r.status}`)}</span>, csv: (r) => r.status },
        ...(can(me, 'finance.verify') ? [{ key: '_a', header: t('dt.actions'), align: 'end' as const, csv: () => '', cell: (r: any) => r.status === 'PENDING_VERIFICATION' ? <span className="row" style={{ gap: '.25rem', justifyContent: 'flex-end' }}>
          <button className="btn btn-primary btn-sm" onClick={() => verify(r, true)}>{t('fin.approve')}</button><button className="btn btn-ghost btn-sm" onClick={() => verify(r, false)}>{t('fin.reject')}</button></span> : null }] : []),
      ]} />
    {node}
  </>);
}
export default function Page() { const t = useT(); return <PortalShell title={t('fin.payments')} help="finance.payments" actions={<Link className="btn btn-primary btn-sm" href="/admin/finance">{t('fin.recordPayment')}</Link>}><Payments /></PortalShell>; }
