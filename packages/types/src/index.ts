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
