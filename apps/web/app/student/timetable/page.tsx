'use client';
import { useT } from '@/lib/i18n';
import { PortalShell, useMe } from '@/components/Portal';
import { Timetable } from '@/components/Views';
function Body() { const me = useMe(); return me.studentId ? <Timetable studentId={me.studentId} /> : null; }
export default function Page() { const t = useT(); return <PortalShell title={t('nav.schedule')} roles={['STUDENT']}><Body /></PortalShell>; }
