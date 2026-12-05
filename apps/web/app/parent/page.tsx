'use client';
import { AnnouncementFeed } from '@/components/Views';
import { useT } from '@/lib/i18n';
import { PortalShell } from '@/components/Portal';
import { StudentHome } from '@/components/Views';
import { WithChild } from '@/components/ChildPicker';
export default function Page() { const t = useT(); return <PortalShell title={t('nav.myChildren')} roles={['PARENT']}><AnnouncementFeed /><WithChild>{(id) => <StudentHome key={id} studentId={id} />}</WithChild></PortalShell>; }
