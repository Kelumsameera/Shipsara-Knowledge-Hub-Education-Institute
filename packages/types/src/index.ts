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
  status: 'RECORDED' | 'DUPLICATE' | 'PENDING_REVIEW';
  studentName: string;
  studentNo: string | null;
  attendanceStatus: string;
  at: string;
}
