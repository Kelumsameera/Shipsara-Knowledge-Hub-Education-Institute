'use client';
import { useT } from '@/lib/i18n';
import { PortalShell } from '@/components/Portal';
import { FeeStatement } from '@/components/Fees';
import { WithChild } from '@/components/ChildPicker';
import { useLoad } from '@/components/Views';
function Body() {
  const kids = useLoad<any[]>('/me/children');
  return <WithChild>{(id) => <FeeStatement key={id} studentId={id} canPay={!!kids.data?.find((k) => k.id === id)?.permissions?.canPay} />}</WithChild>;
}
export default function Page() { const t = useT(); return <PortalShell title={t('nav.payments')} roles={['PARENT']}><Body /></PortalShell>; }
