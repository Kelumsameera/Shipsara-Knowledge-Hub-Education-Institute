'use client';
import { useT } from '@/lib/i18n';
import { PortalShell } from '@/components/Portal';
import { ExamList } from '@/components/Exams';
export default function Page() { const t = useT(); return <PortalShell title={t('nav.exams')} roles={['STUDENT']}><ExamList canTake /></PortalShell>; }
