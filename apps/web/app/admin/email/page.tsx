'use client';
import { useT } from '@/lib/i18n';
import { PortalShell } from '@/components/Portal';
import { Deliveries } from '@/components/Deliveries';
export default function Page() { const t = useT(); return <PortalShell title={t('com.emailHistory')} subtitle={t('com.devNote')}><Deliveries channel="EMAIL" /></PortalShell>; }
