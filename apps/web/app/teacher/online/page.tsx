'use client';
import { useT } from '@/lib/i18n';
import { PortalShell } from '@/components/Portal';
import { MeetingsBoard } from '@/components/Online';
export default function Page() { const t = useT(); return <PortalShell title={t('online.meetings')} help="online.classes"><MeetingsBoard canSync={false} /></PortalShell>; }
