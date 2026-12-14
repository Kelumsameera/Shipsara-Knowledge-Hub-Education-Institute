import { z } from "zod";

/** Normalise a Sri Lankan phone number to E.164 (+94XXXXXXXXX). Returns null if invalid. */
export function normalizeLkPhone(input: string): string | null {
  const digits = input.replace(/[\s\-()]/g, "");
  let local: string;
  if (/^\+94\d{9}$/.test(digits)) local = digits.slice(3);
  else if (/^94\d{9}$/.test(digits)) local = digits.slice(2);
  else if (/^0\d{9}$/.test(digits)) local = digits.slice(1);
  else if (/^\d{9}$/.test(digits)) local = digits;
  else return null;
  // Mobile 7X, landlines start 1-9 (area codes). Reject leading 0.
  if (!/^[1-9]\d{8}$/.test(local)) return null;
  return `+94${local}`;
}

export const isLkMobile = (e164: string) => /^\+947[0-8]\d{7}$/.test(e164);

export const lkPhone = z
  .string()
  .trim()
  .transform((v, ctx) => {
    const n = normalizeLkPhone(v);
    if (!n) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "validation.phone",
      });
      return z.NEVER;
    }
    return n;
  });

export const password = z
  .string()
  .min(10, "validation.passwordLength")
  .max(128)
  .regex(/[A-Za-z]/, "validation.passwordLetter")
  .regex(/\d/, "validation.passwordDigit");

export const loginSchema = z.object({
  identifier: z.string().trim().min(3).max(120), // email, phone, or student ID
  password: z.string().min(1).max(128),
  mfaCode: z
    .string()
    .regex(/^\d{6}$/)
    .optional(),
});

export const guardianInput = z.object({
  fullName: z.string().trim().min(2).max(120),
  phone: lkPhone,
  email: z.string().email().optional().or(z.literal("")),
  relation: z.enum(["MOTHER", "FATHER", "GUARDIAN", "OTHER"]),
});

export const studentRegistrationSchema = z.object({
  branchId: z.string().uuid(),
  fullNameEn: z.string().trim().min(2).max(150),
  fullNameSi: z.string().trim().max(150).optional(),
  preferredName: z.string().trim().max(60).optional(),
  dateOfBirth: z.coerce
    .date()
    .refine((d) => d < new Date(), "validation.dobPast"),
  school: z.string().trim().max(150).optional(),
  gradeId: z.string().uuid().optional(),
  medium: z.enum(["SINHALA", "ENGLISH", "TAMIL"]).default("SINHALA"),
  address: z.string().trim().max(300).optional(),
  phone: lkPhone.optional(),
  email: z.string().email().optional(),
  emergencyName: z.string().trim().max(120).optional(),
  emergencyPhone: lkPhone.optional(),
  guardian: guardianInput,
  classIds: z.array(z.string().uuid()).max(20).default([]),
  courseIds: z.array(z.string().uuid()).max(20).default([]),
  consentDataProcessing: z.literal(true, {
    error: "validation.consentRequired",
  }),
  consentRecording: z.boolean().default(false),
});
export type StudentRegistrationInput = z.infer<
  typeof studentRegistrationSchema
>;

export const scanSchema = z
  .object({
    sessionId: z.string().uuid(),
    qr: z.string().min(8).max(512).optional(),
    studentNo: z.string().max(40).optional(),
    direction: z.enum(["IN", "OUT"]),
    idempotencyKey: z.string().min(8).max(100),
    deviceTime: z.coerce.date(),
    offline: z.boolean().default(false),
  })
  .refine((v) => v.qr || v.studentNo, { message: "validation.qrOrId" });
export type ScanInput = z.infer<typeof scanSchema>;

export const manualAttendanceEntrySchema = z.object({
  studentId: z.string().uuid(),
  action: z.enum(["MARK_STATUS", "CHECK_IN", "CHECK_OUT", "EDIT_TIMES", "CLEAR"]),
  /** Stable per-change key: replaying a save must never append a second event or notification. */
  idempotencyKey: z.string().min(8).max(100),
  status: z.enum(["PRESENT", "ABSENT", "LATE", "EXCUSED"]).optional(),
  checkInAt: z.coerce.date().nullable().optional(),
  checkOutAt: z.coerce.date().nullable().optional(),
  reason: z.string().trim().max(500).optional(),
  confirmOverwriteQr: z.boolean().optional(),
  confirmOverwriteExisting: z.boolean().optional(),
  notifyParents: z.boolean().optional(),
});

/** Reason and confirmation may be set once for the batch or per entry; entry values win. */
export const manualAttendanceSchema = z.object({
  entries: z.array(manualAttendanceEntrySchema).min(1).max(200),
  reason: z.string().trim().max(500).optional(),
  confirmOverwriteQr: z.boolean().optional(),
  confirmOverwriteExisting: z.boolean().optional(),
  notifyParents: z.boolean().optional(),
  finalizeAfterSave: z.boolean().optional(),
}).superRefine((v, ctx) => {
  const issue = (path: (string | number)[], message: string) =>
    ctx.addIssue({ code: z.ZodIssueCode.custom, path, message });
  v.entries.forEach((e, i) => {
    const reason = e.reason ?? v.reason;
    const confirmQr = e.confirmOverwriteQr ?? v.confirmOverwriteQr ?? false;
    const confirmExisting = e.confirmOverwriteExisting ?? v.confirmOverwriteExisting ?? confirmQr;
    const notify = e.notifyParents ?? v.notifyParents ?? false;
    if (e.action === "MARK_STATUS" && !e.status) issue(["entries", i, "status"], "validation.manualStatus");
    if (e.action === "MARK_STATUS" && (e.checkInAt !== undefined || e.checkOutAt !== undefined))
      issue(["entries", i], "validation.manualTimes");
    if (e.action === "CHECK_IN" && e.checkInAt == null) issue(["entries", i, "checkInAt"], "validation.manualCheckIn");
    if (e.action === "CHECK_OUT" && e.checkOutAt == null) issue(["entries", i, "checkOutAt"], "validation.manualCheckOut");
    if (e.action === "EDIT_TIMES" && e.checkInAt === undefined && e.checkOutAt === undefined)
      issue(["entries", i], "validation.manualTimesRequired");
    if ((e.action === "EDIT_TIMES" || e.action === "CLEAR" || confirmQr || confirmExisting) && (!reason || reason.length < 3))
      issue(["entries", i, "reason"], "errors.reasonRequired");
    if (reason && reason.length < 3) issue(["entries", i, "reason"], "errors.reasonRequired");
    if (e.checkInAt && e.checkOutAt && e.checkOutAt.getTime() <= e.checkInAt.getTime())
      issue(["entries", i, "checkOutAt"], "errors.endBeforeStart");
    if (notify && !["MARK_STATUS", "CHECK_IN", "CHECK_OUT", "EDIT_TIMES"].includes(e.action))
      issue(["entries", i, "notifyParents"], "validation.manualNotify");
    if (notify && e.action === "MARK_STATUS" && ["ABSENT", "EXCUSED"].includes(e.status ?? "PRESENT"))
      issue(["entries", i, "notifyParents"], "validation.manualNotify");
  });
});
export type ManualAttendanceEntryInput = z.infer<typeof manualAttendanceEntrySchema>;
export type ManualAttendanceInput = z.infer<typeof manualAttendanceSchema>;

// ── Institute visits & presence ─────────────────────────

const visitRef = z
  .object({
    qr: z.string().min(8).max(512).optional(),
    studentNo: z.string().trim().max(40).optional(),
  })
  .refine((v) => Boolean(v.qr || v.studentNo), { message: "validation.qrOrId" });

/** Identify a student (QR/ID) and show current presence without recording anything. */
export const visitLookupSchema = visitRef;

export const visitScanSchema = z.object({ qr: z.string().min(8).max(512) })
  .and(
    z.object({
      action: z.enum(["CHECK_IN", "CHECK_OUT", "CHANGE_TYPE"]),
      visitTypeId: z.string().uuid().optional(),
      classroomId: z.string().uuid().optional(),
      location: z.string().trim().max(120).optional(),
      note: z.string().trim().max(500).optional(),
      idempotencyKey: z.string().min(8).max(100),
      deviceTime: z.coerce.date().optional(),
    }),
  )
  .superRefine((v, ctx) => {
    if ((v.action === "CHECK_IN" || v.action === "CHANGE_TYPE") && !v.visitTypeId)
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["visitTypeId"], message: "validation.visitPurpose" });
  });
export type VisitScanInput = z.infer<typeof visitScanSchema>;

export const visitManualSchema = z
  .object({
    studentId: z.string().uuid(),
    action: z.enum(["CHECK_IN", "CHECK_OUT", "CHANGE_TYPE"]),
    visitTypeId: z.string().uuid().optional(),
    classroomId: z.string().uuid().optional(),
    location: z.string().trim().max(120).optional(),
    note: z.string().trim().max(500).optional(),
    reason: z.string().trim().min(3).max(500),
    idempotencyKey: z.string().min(8).max(100),
  }).strict()
  .superRefine((v, ctx) => {
    if ((v.action === "CHECK_IN" || v.action === "CHANGE_TYPE") && !v.visitTypeId)
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["visitTypeId"], message: "validation.visitPurpose" });
  });
export type VisitManualInput = z.infer<typeof visitManualSchema>;

/** Administrative correction: append-only, confirmed, and always reasoned. */
export const visitCorrectionSchema = z
  .object({
    checkedInAt: z.coerce.date().optional(),
    checkedOutAt: z.coerce.date().nullable().optional(),
    visitTypeId: z.string().uuid().optional(),
    classroomId: z.string().uuid().nullable().optional(),
    location: z.string().trim().max(120).nullable().optional(),
    note: z.string().trim().max(500).nullable().optional(),
    reason: z.string().trim().min(3).max(500),
    confirm: z.literal(true),
    notifyParents: z.boolean().optional(),
  })
  .refine(
    (v) =>
      v.checkedInAt !== undefined ||
      v.checkedOutAt !== undefined ||
      v.visitTypeId !== undefined ||
      v.classroomId !== undefined ||
      v.location !== undefined ||
      v.note !== undefined,
    { message: "validation.visitCorrectionEmpty" },
  );
export type VisitCorrectionInput = z.infer<typeof visitCorrectionSchema>;

export const visitVoidSchema = z.object({
  reason: z.string().trim().min(3).max(500),
  confirm: z.literal(true),
});

export const visitTypeCreateSchema = z
  .object({
    code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_]{2,40}$/, "validation.visitTypeCode"),
    nameEn: z.string().trim().min(2).max(80),
    nameSi: z.string().trim().min(2).max(80),
    descriptionEn: z.string().trim().max(300).optional(),
    descriptionSi: z.string().trim().max(300).optional(),
    colour: z.string().trim().max(30).optional(),
    sortOrder: z.number().int().min(0).max(9999).default(100),
    isActive: z.boolean().default(true),
  })
  .strict();

export const visitTypePatchSchema = z
  .object({
    nameEn: z.string().trim().min(2).max(80),
    nameSi: z.string().trim().min(2).max(80),
    descriptionEn: z.string().trim().max(300).nullable(),
    descriptionSi: z.string().trim().max(300).nullable(),
    colour: z.string().trim().max(30).nullable(),
    sortOrder: z.number().int().min(0).max(9999),
    isActive: z.boolean(),
  })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, { message: "validation.required" });


export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  q: z.string().trim().max(100).optional(),
  /** Column key, '-' prefix for descending. Each service maps it through its own whitelist. */
  sort: z
    .string()
    .regex(/^-?[a-zA-Z]{1,40}$/)
    .optional(),
});
/** Map a validated sort param to a Prisma orderBy using a per-endpoint whitelist. */
export function orderFrom<T extends string>(
  sort: string | undefined,
  allowed: Record<string, T>,
  fallback: Record<string, "asc" | "desc">,
) {
  if (!sort) return fallback;
  const desc = sort.startsWith("-");
  const f = allowed[sort.replace(/^-/, "")];
  return f
    ? ({ [f]: desc ? "desc" : "asc" } as Record<string, "asc" | "desc">)
    : fallback;
}

/** Parse "1500.50" LKR into minor units without floating point. */
export function parseMoney(input: string): number {
  const m = /^(\d{1,10})(?:\.(\d{1,2}))?$/.exec(input.trim());
  if (!m) throw new Error("validation.money");
  return Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
}

export function formatMoney(minor: number, locale = "en-LK"): string {
  const sign = minor < 0 ? "-" : "";
  const abs = Math.abs(minor);
  const rupees = Math.floor(abs / 100).toLocaleString(locale);
  return `${sign}Rs. ${rupees}.${String(abs % 100).padStart(2, "0")}`;
}

export { z };

export * from "./classSearch";
export * from "./courseProgress";

/** The same email rule the API uses, for forms that check before sending. */
export const isEmail = (v: string) => z.string().email().safeParse(v).success;
