'use client';
import { useState } from 'react';
import { useLocale, useT } from '@/lib/i18n';
import { api, errorMessage } from '@/lib/api';
import { PortalShell, useMe, can } from '@/components/Portal';
import { DataTable } from '@/components/DataTable';
import { useConfirm, useToast } from '@/components/Ui';
import { money, fmtDate } from '@/lib/format';

function Refunds() {
  const t = useT(); const l = useLocale(); const me = useMe(); const toast = useToast(); const { ask, node } = useConfirm(); const [k, setK] = useState(0);
  const decide = async (r: any, d: 'approve' | 'reject') => {
    if (!(await ask(`${d === 'approve' ? t('fin.approve') : t('fin.reject')} — ${money(r.amount, l)}?`, d === 'reject'))) return;
    try { await api(`/finance/refunds/${r.id}/${d}`, { method: 'POST' }); toast(true, t('dt.saved')); setK(k + 1); } catch (e) { toast(false, errorMessage(e, t)); }
  };
  return (<>
    <DataTable id="refunds" title={t('ui.n.refunds')} path="/finance/refunds" client reloadKey={k}
      filters={[{ key: 'status', label: t('fin.status'), options: ['REQUESTED', 'APPROVED', 'REJECTED', 'PROCESSED'].map((s) => [s, t(`fin.statuses.${s}`)]) }]}
      columns={[
        { key: 'date', header: t('fin.date'), cell: (r) => fmtDate(r.createdAt, l), csv: (r) => r.createdAt?.slice(0, 10), sortable: true },
        { key: 'receipt', header: t('fin.receiptNo'), cell: (r) => r.payment?.receiptNo ?? '—' },
        { key: 'amount', header: t('fin.amount'), cell: (r) => money(r.amount, l), csv: (r) => (r.amount / 100).toFixed(2), align: 'end' },
        { key: 'reason', header: t('fin.reason'), cell: (r) => r.reason ?? '—' },
        { key: 'status', header: t('fin.status'), cell: (r) => <span className={`chip ${r.status === 'REQUESTED' ? 'chip-warn' : r.status === 'REJECTED' ? 'chip-bad' : 'chip-ok'}`}>{t(`fin.statuses.${r.status}`)}</span>, csv: (r) => r.status },
        ...(can(me, 'finance.refund.approve') ? [{ key: '_a', header: t('dt.actions'), align: 'end' as const, csv: () => '', cell: (r: any) => r.status === 'REQUESTED' ? <span className="row" style={{ gap: '.25rem', justifyContent: 'flex-end' }}>
          <button className="btn btn-primary btn-sm" onClick={() => decide(r, 'approve')}>{t('fin.approve')}</button><button className="btn btn-ghost btn-sm" onClick={() => decide(r, 'reject')}>{t('fin.reject')}</button></span> : null }] : []),
      ]} />
    {node}
  </>);
}
export default function Page() { const t = useT(); return <PortalShell title={t('ui.n.refunds')} help="finance.refunds" subtitle={t('fin.refundHint')}><Refunds /></PortalShell>; }
