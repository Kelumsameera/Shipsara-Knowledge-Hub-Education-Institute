'use client';
import { useT } from '@/lib/i18n';
import { PortalShell } from '@/components/Portal';
import { Timetable } from '@/components/Views';
import { WithChild } from '@/components/ChildPicker';
export default function Page() { const t = useT(); return <PortalShell title={t('nav.schedule')} roles={['PARENT']}><WithChild>{(id) => <Timetable key={id} studentId={id} />}</WithChild></PortalShell>; }
