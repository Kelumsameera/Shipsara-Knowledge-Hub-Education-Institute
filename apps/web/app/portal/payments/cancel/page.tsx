'use client';
import Link from 'next/link';
import { useT } from '@/lib/i18n';
import { PortalShell, useMe } from '@/components/Portal';
function Body() {
  const t = useT(); const me = useMe();
  return <div className="panel stack"><p role="status">{t('fin.cancelled')}</p><Link className="btn btn-primary" href={me.activeRole === 'PARENT' ? '/parent/payments' : '/student/payments'}>{t('fin.backToFees')}</Link></div>;
}
export default function Page() { const t = useT(); return <PortalShell title={t('nav.payments')}><Body /></PortalShell>; }
