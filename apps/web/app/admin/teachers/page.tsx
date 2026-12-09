'use client';
import { useLocale, useT } from '@/lib/i18n';
import { PortalShell } from '@/components/Portal';
import { Crud } from '@/components/Crud';
import { useMe, can } from '@/components/Portal';
import { TeacherPhoto } from '@/components/TeacherPhoto';

export default function Page() {
  const t = useT();
  return <PortalShell title={t('ui.n.teachers')}><Teachers /></PortalShell>;
}

/** Rendered inside PortalShell so the signed-in user (useMe) is available. */
function Teachers() {
  const t = useT(); const l = useLocale(); const me = useMe(); const pay = can(me, 'finance.read');
  const models: [string, string][] = ['FIXED_SALARY', 'PER_CLASS', 'PER_STUDENT', 'COMMISSION', 'REVENUE_SHARE'].map((m) => [m, t(`adm.pay.${m}`)]);
  return <Crud id="teachers" title={t('ui.n.teachers')} path="/teachers" managePerm="teachers.manage" canDelete={false}
    extra={(row, changed) => <TeacherPhoto teacher={row} onChange={changed} />}
    columns={[
      { key: 'name', header: t('dt.name'), cell: (r) => l === 'si' ? r.fullNameSi || r.fullName : r.fullName, sortable: true },
      { key: 'contact', header: t('adm.contact'), cell: (r) => r.user?.email ?? r.user?.phone ?? '—' },
      { key: 'classes', header: t('nav.classes'), cell: (r) => r.classTeachers?.map((c: any) => c.class.code).join(', ') || '—' },
      { key: 'public', header: t('adm.public'), cell: (r) => r.isPublic ? <span className="chip chip-ok">{t('adm.public')}</span> : '—', csv: (r) => r.isPublic ? 'yes' : 'no' },
      { key: 'status', header: t('adm.account'), cell: (r) => r.user ? <span className={`chip ${r.user.status === 'ACTIVE' ? 'chip-ok' : 'chip-warn'}`}>{t(`adm.us.${r.user.status}`)}</span> : '—', csv: (r) => r.user?.status },
      ...(pay ? [{ key: 'pay', header: t('adm.payModel'), cell: (r: any) => r.paymentModel ? t(`adm.pay.${r.paymentModel}`) : '—', hidden: true }] : []),
    ]}
    fields={[
      { name: 'fullName', label: t('ref.nameEn'), required: true }, { name: 'fullNameSi', label: t('ref.nameSi') },
      { name: 'email', label: t('ui.p.email'), type: 'email', editable: false, hint: t('adm.inviteHint') }, { name: 'phone', label: t('ui.p.phone'), type: 'tel', editable: false, hint: '+947XXXXXXXX' },
      { name: 'qualifications', label: t('adm.qualifications'), hint: t('adm.qualHint') }, { name: 'subjects', label: t('adm.subjectsEn'), hint: t('adm.subjectsHint') }, { name: 'subjectsSi', label: t('adm.subjectsSi') },
      { name: 'bio', label: t('adm.bio'), type: 'textarea' }, { name: 'bioSi', label: t('adm.bioSi'), type: 'textarea' },
      { name: 'paymentModel', label: t('adm.payModel'), type: 'select', options: models }, { name: 'isPublic', label: t('adm.publicHint'), type: 'checkbox' },
    ]} />;
}
