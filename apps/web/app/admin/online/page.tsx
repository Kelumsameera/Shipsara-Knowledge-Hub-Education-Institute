'use client';
import { useT } from '@/lib/i18n';
import { PortalShell, useMe, can } from '@/components/Portal';
import { MeetingsBoard } from '@/components/Online';
function Body() { const me = useMe(); return <MeetingsBoard canSync={can(me, 'schedules.manage')} />; }
export default function Page() { const t = useT(); return <PortalShell title={t('online.meetings')} help="online.classes"><Body /></PortalShell>; }
