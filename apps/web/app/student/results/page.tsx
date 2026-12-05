'use client';
import { useT } from '@/lib/i18n';
import { PortalShell, useMe } from '@/components/Portal';
import { ResultsList } from '@/components/Exams';
function Body() { const me = useMe(); return me.studentId ? <ResultsList studentId={me.studentId} /> : null; }
export default function Page() { const t = useT(); return <PortalShell title={t('nav.results')} roles={['STUDENT']}><Body /></PortalShell>; }
