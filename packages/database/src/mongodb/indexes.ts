import type { Db, IndexDescription } from 'mongodb';

/**
 * Runtime MongoDB indexes. This is intentionally idempotent: startup may call
 * it repeatedly, while the PostgreSQL migration remains available as rollback.
 */
const indexes: Record<string, IndexDescription[]> = {
  users: [
    { key: { email: 1 }, name: 'users_email_unique', unique: true, partialFilterExpression: { email: { $type: 'string' } } },
    { key: { phone: 1 }, name: 'users_phone_unique', unique: true, partialFilterExpression: { phone: { $type: 'string' } } },
    { key: { status: 1, createdAt: -1 }, name: 'users_status_createdAt' },
  ],
  sessions: [
    { key: { tokenHash: 1 }, name: 'sessions_tokenHash_unique', unique: true },
    { key: { userId: 1, expiresAt: 1 }, name: 'sessions_user_expiresAt' },
  ],
  students: [
    { key: { studentNo: 1 }, name: 'students_studentNo_unique', unique: true, partialFilterExpression: { studentNo: { $type: 'string' } } },
    { key: { branchId: 1, status: 1, createdAt: -1 }, name: 'students_branch_status_createdAt' },
    { key: { email: 1 }, name: 'students_email' },
  ],
  enrollments: [
    { key: { studentId: 1, classId: 1 }, name: 'enrollments_student_class_unique', unique: true },
    { key: { classId: 1, status: 1 }, name: 'enrollments_class_status' },
  ],
  classes: [
    { key: { branchId: 1, status: 1, name: 1 }, name: 'classes_branch_status_name' },
  ],
  classSessions: [
    { key: { classId: 1, startsAt: 1 }, name: 'classSessions_class_startsAt' },
    { key: { scheduleId: 1, dateKey: 1 }, name: 'classSessions_schedule_date_unique', unique: true, partialFilterExpression: { scheduleId: { $type: 'string' } } },
  ],
  attendanceEvents: [
    { key: { sessionId: 1, studentId: 1, idempotencyKey: 1 }, name: 'attendanceEvents_replay_unique', unique: true },
    { key: { studentId: 1, occurredAt: -1 }, name: 'attendanceEvents_student_occurredAt' },
  ],
  invoices: [
    { key: { invoiceNo: 1 }, name: 'invoices_invoiceNo_unique', unique: true },
    { key: { studentId: 1, status: 1, dueDate: 1 }, name: 'invoices_student_status_dueDate' },
  ],
  payments: [
    { key: { provider: 1, providerReference: 1 }, name: 'payments_provider_reference_unique', unique: true, partialFilterExpression: { providerReference: { $type: 'string' } } },
    { key: { studentId: 1, createdAt: -1 }, name: 'payments_student_createdAt' },
  ],
  certificates: [
    { key: { number: 1 }, name: 'certificates_number_unique', unique: true },
    { key: { verificationCode: 1 }, name: 'certificates_verificationCode_unique', unique: true },
  ],
  outboxEvents: [
    { key: { dedupeKey: 1 }, name: 'outboxEvents_dedupeKey_unique', unique: true, sparse: true },
    { key: { processedAt: 1, createdAt: 1 }, name: 'outboxEvents_claimable' },
  ],
  auditLogs: [
    { key: { createdAt: -1 }, name: 'auditLogs_createdAt' },
    { key: { actorId: 1, createdAt: -1 }, name: 'auditLogs_actor_createdAt' },
  ],
  notifications: [
    { key: { userId: 1, readAt: 1, createdAt: -1 }, name: 'notifications_user_unread' },
  ],
  documentSequences: [
    { key: { key: 1 }, name: 'documentSequences_key_unique', unique: true },
  ],
};

export async function ensureMongoIndexes(db: Db): Promise<void> {
  for (const [collection, definitions] of Object.entries(indexes)) {
    await db.collection(collection).createIndexes(definitions);
  }
}

export const mongoIndexDefinitions = indexes;
