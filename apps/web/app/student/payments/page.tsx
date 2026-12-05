'use client';
import { useT } from '@/lib/i18n';
import { PortalShell, useMe } from '@/components/Portal';
import { FeeStatement } from '@/components/Fees';
function Body() { const me = useMe(); return me.studentId ? <FeeStatement studentId={me.studentId} canPay /> : null; }
export default function Page() { const t = useT(); return <PortalShell title={t('nav.payments')} roles={['STUDENT']}><Body /></PortalShell>; }
