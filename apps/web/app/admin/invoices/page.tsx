'use client';
import { useLocale, useT } from '@/lib/i18n';
import { PortalShell } from '@/components/Portal';
import { DataTable } from '@/components/DataTable';
import { money, fmtDate } from '@/lib/format';

const ST = ['ISSUED', 'PARTIALLY_PAID', 'PAID', 'VOID', 'REFUNDED'];
const TONE: Record<string, string> = { PAID: 'chip-ok', ISSUED: 'chip-warn', PARTIALLY_PAID: 'chip-warn', VOID: 'chip-bad' };
function Invoices() {
  const t = useT(); const l = useLocale();
  return <DataTable id="invoices" title={t('fin.invoices')} path="/finance/invoices" filters={[{ key: 'status', label: t('fin.status'), options: ST.map((s) => [s, t(`fin.statuses.${s}`)]) }]}
    columns={[
      { key: 'number', header: t('fin.invoiceNo'), cell: (r) => r.number },
      { key: 'student', header: t('fin.student'), cell: (r) => `${r.student?.fullNameEn ?? ''} (${r.student?.studentNo ?? '—'})` },
      { key: 'issued', header: t('fin.date'), cell: (r) => fmtDate(r.issuedAt, l), csv: (r) => r.issuedAt?.slice(0, 10) },
      { key: 'due', header: t('fin.dueDate'), cell: (r) => r.dueDate ? fmtDate(r.dueDate, l) : '—', csv: (r) => r.dueDate?.slice(0, 10) },
      { key: 'total', header: t('fin.total'), cell: (r) => money(r.total, l), csv: (r) => (r.total / 100).toFixed(2), align: 'end' },
      { key: 'balance', header: t('fin.balance'), cell: (r) => money(r.total - r.paidAmount, l), csv: (r) => ((r.total - r.paidAmount) / 100).toFixed(2), align: 'end' },
      { key: 'status', header: t('fin.status'), cell: (r) => <span className={`chip ${TONE[r.status] ?? ''}`}>{t(`fin.statuses.${r.status}`)}</span>, csv: (r) => r.status },
    ]} />;
}
export default function Page() { const t = useT(); return <PortalShell title={t('fin.invoices')} help="finance.invoices"><Invoices /></PortalShell>; }
