'use client';
import { use } from 'react';
import { useT } from '@/lib/i18n';
import { PortalShell } from '@/components/Portal';
import { TakeExam } from '@/components/Exams';
export default function Page({ params }: { params: Promise<{ attempt: string }> }) { const { attempt } = use(params); const t = useT(); return <PortalShell title={t('nav.exams')} roles={['STUDENT']}><TakeExam attemptId={attempt} /></PortalShell>; }
