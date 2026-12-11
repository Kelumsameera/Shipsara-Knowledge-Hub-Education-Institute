// Help Center visibility rules, shared by the API (enforcement) and the docs tooling (manual audiences).
// The web app never decides visibility: it only shows what the API returned.

export type HelpVisibilityValue = 'PUBLIC' | 'SIGNED_IN' | 'RESTRICTED';
export type HelpStatusValue = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';

export interface HelpViewer { authenticated: boolean; role?: string | null; permissions?: readonly string[] }
export interface HelpGate { status: HelpStatusValue; visibility: HelpVisibilityValue; roles: readonly string[]; permissions: readonly string[] }

/** True only for a PUBLISHED article this viewer may read. Drafts/archived are never visible here (admins use the admin API). */
export function canViewHelp(a: HelpGate, v: HelpViewer): boolean {
  if (a.status !== 'PUBLISHED') return false;
  if (a.visibility === 'PUBLIC') return true;
  if (!v.authenticated) return false;
  if (a.visibility === 'SIGNED_IN') return true;
  const role = v.role === 'ASSISTANT_TEACHER' && a.roles.includes('TEACHER') ? 'TEACHER' : v.role;
  if (role && a.roles.includes(role)) return true;
  const perms = v.permissions ?? [];
  return a.permissions.some((p) => perms.includes(p));
}

/** Contextual help anchors used by the (?) icons in the web app. Each maps to the article that explains the screen. */
export const HELP_CONTEXTS = {
  'admissions.register': 'student-registration',
  'admissions.review': 'admissions-review',
  'classes.create': 'create-a-class',
  'timetable.weekly': 'weekly-timetable',
  'timetable.pause': 'pause-and-resume-classes',
  'timetable.substitute': 'substitute-teachers',
  'attendance.mark': 'taking-attendance',
  'attendance.scan': 'qr-scanning',
  'finance.invoices': 'invoices',
  'finance.payments': 'recording-payments',
  'finance.refunds': 'refunds',
  'assignments.manage': 'assignments',
  'exams.results': 'exam-results',
  'idcards.designer': 'id-card-designer',
  'online.classes': 'online-classes',
  'settings.notifications': 'notification-settings',
  'settings.integrations': 'integrations',
} as const;
export type HelpContextKey = keyof typeof HELP_CONTEXTS;

/** Manual audiences. `roles` decides who may download the generated manual (empty = public). */
export const MANUALS = [
  { key: 'public', roles: [] as string[], titleEn: 'Public website guide', titleSi: 'පොදු වෙබ් අඩවි මාර්ගෝපදේශය' },
  { key: 'student', roles: ['STUDENT'], titleEn: 'Student manual', titleSi: 'සිසු අත්පොත' },
  { key: 'parent', roles: ['PARENT'], titleEn: 'Parent manual', titleSi: 'දෙමාපිය අත්පොත' },
  { key: 'teacher', roles: ['TEACHER', 'ASSISTANT_TEACHER'], titleEn: 'Teacher manual', titleSi: 'ගුරු අත්පොත' },
  { key: 'finance', roles: ['ACCOUNTANT', 'RECEPTIONIST'], titleEn: 'Finance and cashier manual', titleSi: 'මූල්‍ය සහ මුදල් අයකැමි අත්පොත' },
  { key: 'admin', roles: ['INSTITUTE_ADMIN', 'BRANCH_MANAGER', 'ACADEMIC_COORDINATOR', 'CONTENT_MANAGER', 'EXAMINATION_OFFICER', 'SUPPORT_OFFICER', 'ATTENDANCE_OFFICER'], titleEn: 'Administrator manual', titleSi: 'පරිපාලක අත්පොත' },
  { key: 'super-admin', roles: ['SUPER_ADMIN'], titleEn: 'Super administrator manual', titleSi: 'ප්‍රධාන පරිපාලක අත්පොත' },
] as const;
export type ManualKey = (typeof MANUALS)[number]['key'];

/** Who may download a manual. Super admins may download all of them. */
export function canDownloadManual(key: string, v: HelpViewer): boolean {
  const m = MANUALS.find((x) => x.key === key);
  if (!m) return false;
  if (m.roles.length === 0) return true;
  if (!v.authenticated) return false;
  if (v.role === 'SUPER_ADMIN' || (v.permissions ?? []).includes('docs.manage')) return true;
  return !!v.role && (m.roles as readonly string[]).includes(v.role);
}

export const HELP_SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
