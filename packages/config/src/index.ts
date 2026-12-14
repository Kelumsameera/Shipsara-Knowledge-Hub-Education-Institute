// Central permission catalogue and default system role grants.
// Backend enforces these; frontend uses them only to hide unavailable actions.

export const PERMISSIONS = [
  'users.read', 'users.manage', 'roles.manage',
  'branches.read', 'branches.manage',
  'students.read', 'students.manage', 'students.approve', 'students.export',
  'guardians.read', 'guardians.manage', 'guardians.verify',
  'teachers.read', 'teachers.manage',
  'academics.read', 'academics.manage',
  'classes.read', 'classes.manage', 'enrollments.manage',
  'schedules.manage', 'sessions.manage',
  'attendance.read', 'attendance.scan', 'attendance.correct',
  'visits.read', 'visits.scan', 'visits.manage',
  'zoom.manage',
  'courses.read', 'courses.manage',
  'packages.manage', 'subscriptions.read', 'subscriptions.manage',
  'finance.read', 'finance.collect', 'finance.verify', 'finance.refund.request', 'finance.refund.approve', 'finance.export',
  'exams.read', 'exams.manage', 'exams.mark', 'results.publish',
  'assignments.manage', 'resources.manage',
  'certificates.issue', 'certificates.revoke',
  'documents.view', 'documents.preview', 'documents.print', 'documents.export',
  'documents.template.create', 'documents.template.edit', 'documents.template.publish',
  'documents.issue', 'documents.reissue', 'documents.revoke', 'documents.signature.manage',
  'notifications.send', 'announcements.manage',
  'reports.read', 'reports.export',
  'cms.manage', 'settings.manage', 'integrations.manage', 'backups.manage', 'audit.read',
  'support.handle',
  'docs.manage',
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export const SYSTEM_ROLES = {
  SUPER_ADMIN: 'SUPER_ADMIN',
  INSTITUTE_ADMIN: 'INSTITUTE_ADMIN',
  BRANCH_MANAGER: 'BRANCH_MANAGER',
  ACADEMIC_COORDINATOR: 'ACADEMIC_COORDINATOR',
  TEACHER: 'TEACHER',
  ASSISTANT_TEACHER: 'ASSISTANT_TEACHER',
  ACCOUNTANT: 'ACCOUNTANT',
  RECEPTIONIST: 'RECEPTIONIST',
  ATTENDANCE_OFFICER: 'ATTENDANCE_OFFICER',
  STUDENT: 'STUDENT',
  PARENT: 'PARENT',
  CONTENT_MANAGER: 'CONTENT_MANAGER',
  EXAMINATION_OFFICER: 'EXAMINATION_OFFICER',
  SUPPORT_OFFICER: 'SUPPORT_OFFICER',
} as const;

export type SystemRole = keyof typeof SYSTEM_ROLES;

const ALL = [...PERMISSIONS] as Permission[];
const without = (...p: Permission[]) => ALL.filter((x) => !p.includes(x));

/** Default grants. Teacher/student/parent permissions are further scoped by ownership in services. */
export const ROLE_PERMISSIONS: Record<SystemRole, Permission[]> = {
  SUPER_ADMIN: ALL,
  INSTITUTE_ADMIN: without('integrations.manage', 'backups.manage'),
  BRANCH_MANAGER: [
    'users.read', 'branches.read', 'students.read', 'students.manage', 'students.approve',
    'guardians.read', 'guardians.manage', 'guardians.verify', 'teachers.read', 'academics.read',
    'classes.read', 'classes.manage', 'enrollments.manage', 'schedules.manage', 'sessions.manage',
    'attendance.read', 'attendance.scan', 'attendance.correct', 'visits.read', 'visits.scan', 'visits.manage',
    'finance.read', 'finance.collect',
    'finance.verify', 'finance.refund.request', 'exams.read', 'reports.read', 'reports.export',
    'announcements.manage', 'support.handle', 'subscriptions.read',
    'documents.view', 'documents.preview', 'documents.print', 'documents.export',
    'documents.template.create', 'documents.template.edit', 'documents.template.publish',
    'documents.issue', 'documents.reissue', 'documents.revoke',
  ],
  ACADEMIC_COORDINATOR: [
    'students.read', 'teachers.read', 'academics.read', 'academics.manage', 'classes.read',
    'classes.manage', 'enrollments.manage', 'schedules.manage', 'sessions.manage', 'attendance.read',
    'visits.read',
    'exams.read', 'exams.manage', 'results.publish', 'courses.read', 'reports.read', 'announcements.manage',
  ],
  TEACHER: [
    'classes.read', 'students.read', 'sessions.manage', 'attendance.read', 'attendance.scan', 'attendance.correct',
    'courses.read', 'courses.manage', 'exams.read', 'exams.manage', 'exams.mark',
    'assignments.manage', 'resources.manage', 'announcements.manage', 'zoom.manage',
  ],
  ASSISTANT_TEACHER: ['classes.read', 'students.read', 'attendance.read', 'attendance.scan', 'exams.mark', 'assignments.manage'],
  ACCOUNTANT: [
    'students.read', 'finance.read', 'finance.collect', 'finance.verify', 'finance.refund.request',
    'finance.refund.approve', 'finance.export', 'subscriptions.read', 'subscriptions.manage',
    'packages.manage', 'reports.read', 'reports.export',
  ],
  RECEPTIONIST: [
    'students.read', 'students.manage', 'guardians.read', 'guardians.manage', 'classes.read',
    'enrollments.manage', 'attendance.read', 'attendance.scan', 'visits.read', 'visits.scan', 'finance.collect', 'support.handle',
  ],
  ATTENDANCE_OFFICER: ['students.read', 'classes.read', 'attendance.read', 'attendance.scan', 'visits.read', 'visits.scan'],
  STUDENT: [],
  PARENT: [],
  CONTENT_MANAGER: ['courses.read', 'courses.manage', 'resources.manage', 'cms.manage', 'announcements.manage', 'docs.manage'],
  EXAMINATION_OFFICER: ['exams.read', 'exams.manage', 'exams.mark', 'results.publish', 'students.read', 'reports.read'],
  SUPPORT_OFFICER: ['support.handle', 'students.read', 'guardians.read'],
};

/** Roles that must use MFA when enabled institute-wide. */
export const PRIVILEGED_ROLES: SystemRole[] = ['SUPER_ADMIN', 'INSTITUTE_ADMIN', 'ACCOUNTANT', 'BRANCH_MANAGER'];

export const DEFAULTS = {
  timezone: 'Asia/Colombo',
  currency: 'LKR',
  studentIdFormat: 'SKH-{YYYY}-{SEQ6}',
  invoiceFormat: 'INV-{YYYY}-{SEQ6}',
  receiptFormat: 'RCT-{YYYY}-{SEQ6}',
  lateGraceMinutes: 10,
  qrTokenTtlSeconds: 60,
} as const;

/** Render a document number from a format string. */
export function formatSequence(format: string, year: number, seq: number): string {
  return format
    .replace('{YYYY}', String(year))
    .replace(/\{SEQ(\d+)\}/, (_, n) => String(seq).padStart(Number(n), '0'));
}
export * from './timetable';
export * from './cardFields';
export * from './contact';
export * from './markdown';
export * from './help';
