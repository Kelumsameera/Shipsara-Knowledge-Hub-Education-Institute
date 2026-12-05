'use client';
import { useT } from '@/lib/i18n';
import { PortalShell } from '@/components/Portal';
import { OnlineClasses } from '@/components/Online';
export default function Page() { const t = useT(); return <PortalShell title={t('online.title')} roles={['STUDENT']}><OnlineClasses canJoin /></PortalShell>; }
