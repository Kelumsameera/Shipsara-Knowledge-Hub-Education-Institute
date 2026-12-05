'use client';
import { useT } from '@/lib/i18n';
import { PortalShell } from '@/components/Portal';
import { WithChild } from '@/components/ChildPicker';
import { ExamList, ResultsList } from '@/components/Exams';
export default function Page() {
  const t = useT();
  return <PortalShell title={t('nav.results')} roles={['PARENT']}><WithChild>{(id) => <div key={id} style={{ display: 'grid', gap: '1rem' }}><ResultsList studentId={id} /><h2 style={{ fontSize: '1.1rem', margin: 0 }}>{t('nav.exams')}</h2><ExamList studentId={id} canTake={false} /></div>}</WithChild></PortalShell>;
}
