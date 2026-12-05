'use client';
import { useT } from '@/lib/i18n';
import { PortalShell, useMe } from '@/components/Portal';
import { AttendanceHistory } from '@/components/Views';
function Body() { const me = useMe(); return me.studentId ? <AttendanceHistory studentId={me.studentId} /> : null; }
export default function Page() { const t = useT(); return <PortalShell title={t('nav.attendance')} roles={['STUDENT']}><Body /></PortalShell>; }
