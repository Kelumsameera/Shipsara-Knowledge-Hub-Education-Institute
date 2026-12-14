export interface ApiSuccess<T> {
  data: T;
  meta?: { page: number; pageSize: number; total: number };
  requestId?: string;
}

export interface ApiError {
  error: { code: string; message: string; details?: unknown };
  requestId?: string;
}

export interface AuthUser {
  id: string;
  displayName: string;
  locale: 'si' | 'en';
  roles: { key: string; branchId: string | null }[];
  activeRole: string;
  permissions: string[];
  studentId?: string;
  guardianId?: string;
  teacherId?: string;
}

export interface ScanResult {
  status: 'RECORDED' | 'DUPLICATE' | 'TOO_SOON' | 'PENDING_REVIEW';
  /** TOO_SOON only: earliest time a check-out will be accepted. */
  checkOutAllowedAt?: string;
  minStayMinutes?: number;
  studentName: string;
  studentNo: string | null;
  attendanceStatus: string;
  at: string;
  /** Present on live (non-replayed) responses. */
  studentId?: string;
  direction?: 'IN' | 'OUT';
  className?: string;
  classNameSi?: string | null;
  hasPhoto?: boolean;
  /** Parent notification outcome: SENT = in-app created now (+ external queued), QUEUED = worker will send, NONE = no linked parent. */
  notification?: { status: 'SENT' | 'QUEUED' | 'NONE'; parents: number; external: number };
}

export type ManualAttendanceStatus =
  | 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED' | 'NOT_MARKED';

export type AttendanceOrigin = 'QR' | 'MANUAL' | 'MIXED' | null;

export interface ManualMarkResult {
  studentId: string;
  action: 'MARK_STATUS' | 'CHECK_IN' | 'CHECK_OUT' | 'EDIT_TIMES' | 'CLEAR';
  outcome: 'RECORDED' | 'CORRECTED' | 'CLEARED' | 'DUPLICATE';
  attendanceStatus: ManualAttendanceStatus | string;
  origin: AttendanceOrigin;
  source: string;
  eventType: string;
  checkInAt: string | null;
  checkOutAt: string | null;
  reason: string | null;
  notification?: ScanResult['notification'];
}

// ── Institute visits & presence ─────────────────────────

export interface VisitTypeDto {
  id: string;
  code: string;
  nameEn: string;
  nameSi: string;
  descriptionEn?: string | null;
  descriptionSi?: string | null;
  colour?: string | null;
  isSystem: boolean;
  isActive: boolean;
  sortOrder: number;
}

/** A visit purpose segment. One visit may contain several activities; only the last is open while inside. */
export interface VisitActivityDto {
  id: string;
  visitTypeId: string;
  visitType?: VisitTypeDto | null;
  startedAt: string;
  endedAt: string | null;
  note?: string | null;
  staffId?: string | null;
}

export interface VisitDto {
  id: string;
  studentId: string;
  branchId: string;
  status: 'ACTIVE' | 'CLOSED' | 'CANCELLED';
  checkedInAt: string;
  checkedOutAt: string | null;
  durationMinutes: number | null;
  checkInSource: string;
  checkOutSource: string | null;
  location: string | null;
  note: string | null;
  visitType?: VisitTypeDto | null;
  activities?: VisitActivityDto[];
  student?: { studentNo: string | null; fullNameEn: string; fullNameSi: string | null; preferredName: string | null } | null;
  branch?: { id: string; name: string; nameSi: string | null } | null;
}

export interface VisitScanResult {
  status: 'RECORDED' | 'DUPLICATE' | 'TOO_SOON' | 'CHANGED';
  action: 'CHECK_IN' | 'CHECK_OUT' | 'CHANGE_TYPE';
  studentId?: string;
  studentName: string;
  studentNo: string | null;
  visitId: string;
  visitStatus: 'ACTIVE' | 'CLOSED' | 'CANCELLED';
  visitType?: { id: string; code: string; nameEn: string; nameSi: string } | null;
  at: string;
  checkedInAt: string;
  checkedOutAt?: string | null;
  durationMinutes?: number | null;
  /** TOO_SOON only: earliest time a check-out will be accepted. */
  checkOutAllowedAt?: string;
  minStayMinutes?: number;
  hasPhoto?: boolean;
  notification?: ScanResult['notification'];
}
