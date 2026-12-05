'use client';
import { useT } from '@/lib/i18n';
import { PortalShell } from '@/components/Portal';
import { AttendanceHistory } from '@/components/Views';
import { WithChild } from '@/components/ChildPicker';
export default function Page() { const t = useT(); return <PortalShell title={t('nav.attendance')} roles={['PARENT']}><WithChild>{(id) => <AttendanceHistory key={id} studentId={id} />}</WithChild></PortalShell>; }
