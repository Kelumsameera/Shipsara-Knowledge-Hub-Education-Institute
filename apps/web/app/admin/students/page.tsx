'use client';
import { useLocale, useT } from '@/lib/i18n';
import { PortalShell } from '@/components/Portal';
import { DataTable, type Column } from '@/components/DataTable';

const STATUSES = ['APPLICANT', 'ACTIVE', 'SUSPENDED', 'WITHDRAWN', 'ALUMNI', 'REJECTED'];
const TONE: Record<string, string> = { ACTIVE: 'chip-ok', APPLICANT: 'chip-warn', SUSPENDED: 'chip-bad', REJECTED: 'chip-bad' };

function Students() {
  const t = useT(); const l = useLocale();
  const cols: Column<any>[] = [
    { key: 'studentNo', header: t('dashboard.studentId'), cell: (s) => s.studentNo ?? '—', sortable: true },
    { key: 'name', header: t('web.fullNameEn'), cell: (s) => l === 'si' ? s.fullNameSi || s.fullNameEn : s.fullNameEn, sortable: true },
    { key: 'grade', header: t('web.grade'), cell: (s) => s.grade ? (l === 'si' ? s.grade.nameSi : s.grade.nameEn) : '—' },
    { key: 'status', header: t('dt.status'), cell: (s) => <span className={`chip ${TONE[s.status] ?? ''}`}>{t(`ui.st.${s.status}`)}</span>, csv: (s) => s.status, sortable: true },
    { key: 'created', header: t('dt.createdOn'), cell: (s) => new Date(s.createdAt).toLocaleDateString(l === 'si' ? 'si-LK' : 'en-LK', { timeZone: 'Asia/Colombo' }), csv: (s) => s.createdAt?.slice(0, 10), sortable: true, hidden: true },
  ];
  return <DataTable id="students" title={t('web.studentsAdmin')} path="/students" columns={cols}
    filters={[{ key: 'status', label: t('dt.status'), options: STATUSES.map((s) => [s, t(`ui.st.${s}`)]) }]} />;
}
export default function Page() { const t = useT(); return <PortalShell title={t('web.studentsAdmin')}><Students /></PortalShell>; }
