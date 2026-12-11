'use client';
import { useT } from '@/lib/i18n';
import { PortalShell } from '@/components/Portal';
import { OnlineClasses } from '@/components/Online';
import { WithChild } from '@/components/ChildPicker';
export default function Page() { const t = useT(); return <PortalShell title={t('online.title')} help="online.classes" roles={['PARENT']}><WithChild>{(id) => <OnlineClasses key={id} studentId={id} canJoin={false} />}</WithChild></PortalShell>; }
