'use client';
import { useT } from '@/lib/i18n';
import { PortalShell, useMe } from '@/components/Portal';
import { StudentHome } from '@/components/Views';
function Body() { const me = useMe(); return me.studentId ? <StudentHome studentId={me.studentId} showQr /> : null; }
export default function Page() { const t = useT(); return <PortalShell title={t('nav.home')} roles={['STUDENT']}><Body /></PortalShell>; }
