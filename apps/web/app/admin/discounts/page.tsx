'use client';
import { useLocale, useT } from '@/lib/i18n';
import { PortalShell } from '@/components/Portal';
import { Crud } from '@/components/Crud';
import { money, fmtDate } from '@/lib/format';

export default function Page() {
  const t = useT(); const l = useLocale();
  return <PortalShell title={t('ui.n.discounts')} subtitle={t('fin.discountHint')}><Crud id="discounts" title={t('ui.n.discounts')} path="/finance/discounts" managePerm="packages.manage" canEdit={false} canDelete={false}
    columns={[{ key: 'code', header: t('dt.code'), cell: (r) => <code>{r.code}</code>, csv: (r) => r.code, sortable: true }, { key: 'description', header: t('adm.description'), cell: (r) => r.description ?? '—' },
      { key: 'value', header: t('fin.value'), cell: (r) => r.percentBp ? `${r.percentBp / 100}%` : money(r.amount, l), csv: (r) => r.percentBp ? `${r.percentBp / 100}%` : (r.amount / 100).toFixed(2) },
      { key: 'valid', header: t('fin.validUntil'), cell: (r) => r.validUntil ? fmtDate(r.validUntil, l) : '—', csv: (r) => r.validUntil?.slice(0, 10) },
      { key: 'uses', header: t('fin.uses'), cell: (r) => `${r.usedCount ?? 0}${r.maxUses ? ` / ${r.maxUses}` : ''}` }]}
    fields={[{ name: 'code', label: t('dt.code'), required: true, hint: t('ref.codeHint') }, { name: 'description', label: t('adm.description') },
      { name: 'percentBp', label: t('fin.percentBp'), type: 'number', hint: t('fin.percentHint') }, { name: 'amount', label: t('fin.amountCents'), type: 'number', hint: t('fin.amountHint') },
      { name: 'validFrom', label: t('ref.start'), type: 'date' }, { name: 'validUntil', label: t('fin.validUntil'), type: 'date' }, { name: 'maxUses', label: t('fin.maxUses'), type: 'number' }]} /></PortalShell>;
}
