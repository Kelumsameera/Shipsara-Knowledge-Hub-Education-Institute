'use client';
import { useT } from '@/lib/i18n';
import { PortalShell } from '@/components/Portal';
import { AttendanceHistory } from '@/components/Views';
import { VisitHistory } from '@/components/VisitHistory';
import { WithChild } from '@/components/ChildPicker';
export default function Page() { const t = useT(); return <PortalShell title={t('nav.attendance')} roles={['PARENT']}><WithChild>{(id) => <><VisitHistory studentId={id} /><AttendanceHistory key={id} studentId={id} /></>}</WithChild></PortalShell>; }
