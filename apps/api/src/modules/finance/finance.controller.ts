import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { z } from "zod";
import {
  Auth,
  AuthContext,
  Errors,
  PrismaService,
  Public,
  RequirePermissions,
  ZodPipe, patchOf,
  assertBranch,
  audit,
  branchFilter,
} from "../../common/core";
import { AccessService } from "../../common/access.service";
import { FinanceService, payhereConfig } from "./finance.service";
import { colomboDay } from "../attendance/attendance.service";

const uuid = z.string().uuid();
const minor = z.number().int().min(1).max(100_000_000); // up to LKR 1,000,000.00
const listQ = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
  status: z.string().max(30).optional(),
  studentId: uuid.optional(),
  q: z.string().max(60).optional(),
});
type ListQ = z.infer<typeof listQ>;

const invoiceInclude = {
  items: true,
  student: {
    select: { id: true, studentNo: true, fullNameEn: true, fullNameSi: true },
  },
  branch: { select: { name: true } },
  allocations: {
    select: {
      amount: true,
      payment: {
        select: { id: true, receiptNo: true, method: true, createdAt: true },
      },
    },
  },
} as const;

@ApiTags("finance")
@Controller()
export class FinanceController {
  constructor(
    private db: PrismaService,
    private access: AccessService,
    private fin: FinanceService,
  ) {}

  /** Staff acting on a student's account: permission + branch of the student. */
  private async staffStudent(a: AuthContext, studentId: string) {
    const s = await this.db.student.findFirst({
      where: { id: studentId, deletedAt: null },
      select: { id: true, branchId: true },
    });
    if (!s) throw Errors.notFound();
    assertBranch(a, s.branchId);
    return s;
  }
  private isFamily(a: AuthContext) {
    return a.role === "STUDENT" || a.role === "PARENT";
  }

  // ── Invoices ────────────────────────────────────────────
  @Get("finance/invoices")
  @RequirePermissions("finance.read")
  async invoices(@Auth() a: AuthContext, @Query(new ZodPipe(listQ)) q: ListQ) {
    const where = {
      ...branchFilter(a),
      ...(q.status ? { status: q.status as never } : {}),
      ...(q.studentId ? { studentId: q.studentId } : {}),
      ...(q.q
        ? {
            OR: [
              { number: { contains: q.q, mode: "insensitive" as const } },
              {
                student: {
                  studentNo: { contains: q.q, mode: "insensitive" as const },
                },
              },
              {
                student: {
                  fullNameEn: { contains: q.q, mode: "insensitive" as const },
                },
              },
            ],
          }
        : {}),
    };
    const [data, total] = await Promise.all([
      this.db.invoice.findMany({
        where,
        include: { student: { select: { studentNo: true, fullNameEn: true } } },
        orderBy: { issuedAt: "desc" },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.db.invoice.count({ where }),
    ]);
    return { data, meta: { page: q.page, pageSize: q.pageSize, total } };
  }

  @Get("finance/invoices/:id")
  async invoice(
    @Auth() a: AuthContext,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    const inv = await this.db.invoice.findUnique({
      where: { id },
      include: invoiceInclude,
    });
    if (!inv) throw Errors.notFound();
    if (this.isFamily(a))
      await this.access.assertStudent(a, inv.studentId, "fees");
    else {
      if (
        !a.permissions.includes("finance.read") &&
        !a.permissions.includes("finance.collect")
      )
        throw Errors.forbidden();
      assertBranch(a, inv.branchId);
    }
    return { data: inv };
  }

  @Post("finance/invoices")
  @RequirePermissions("finance.collect")
  async createInvoice(
    @Auth() a: AuthContext,
    @Body(
      new ZodPipe(
        z.object({
          studentId: uuid,
          dueDate: z.coerce.date().optional(),
          discount: z.number().int().min(0).default(0),
          items: z
            .array(
              z.object({
                description: z.string().trim().min(2).max(200),
                quantity: z.number().int().min(1).max(100),
                unitPrice: minor,
                refType: z
                  .enum(["CLASS", "EXAM", "REGISTRATION", "OTHER"])
                  .optional(),
              }),
            )
            .min(1)
            .max(30),
        }),
      ),
    )
    b: {
      studentId: string;
      dueDate?: Date;
      discount: number;
      items: {
        description: string;
        quantity: number;
        unitPrice: number;
        refType?: string;
      }[];
    },
  ) {
    const s = await this.staffStudent(a, b.studentId);
    const inv = await this.db.$transaction(async (tx) => {
      const r = await this.fin.createInvoice(tx, a, {
        ...b,
        branchId: s.branchId,
      });
      await audit(tx, a, "invoice.created", "Invoice", r.id, b, s.branchId);
      return r;
    });
    return { data: inv };
  }

  @Post("finance/invoices/generate-monthly")
  @RequirePermissions("finance.collect")
  async generate(
    @Auth() a: AuthContext,
    @Body(
      new ZodPipe(
        z.object({
          month: z.string().regex(/^20\d\d-(0[1-9]|1[0-2])$/),
          classId: uuid.optional(),
        }),
      ),
    )
    b: { month: string; classId?: string },
  ) {
    return { data: await this.fin.generateMonthly(a, b.month, b.classId) };
  }

  @Post("finance/invoices/:id/void")
  @HttpCode(200)
  @RequirePermissions("finance.verify")
  async voidInvoice(
    @Auth() a: AuthContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodPipe(z.object({ reason: z.string().trim().min(3).max(300) })))
    b: { reason: string },
  ) {
    return { data: await this.fin.voidInvoice(a, id, b.reason) };
  }

  // ── Payments ────────────────────────────────────────────
  @Get("finance/payments")
  @RequirePermissions("finance.read")
  async payments(@Auth() a: AuthContext, @Query(new ZodPipe(listQ)) q: ListQ) {
    const where = {
      ...(a.branchIds ? { student: { branchId: { in: a.branchIds } } } : {}),
      ...(q.status ? { status: q.status as never } : {}),
      ...(q.studentId ? { studentId: q.studentId } : {}),
      ...(q.q
        ? {
            OR: [
              { receiptNo: { contains: q.q, mode: "insensitive" as const } },
              { providerRef: { contains: q.q, mode: "insensitive" as const } },
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.db.payment.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: {
          allocations: {
            select: { amount: true, invoice: { select: { number: true } } },
          },
        },
      }),
      this.db.payment.count({ where }),
    ]);
    const students = await this.db.student.findMany({
      where: { id: { in: [...new Set(rows.map((r) => r.studentId))] } },
      select: { id: true, studentNo: true, fullNameEn: true },
    });
    const byId = new Map(students.map((s) => [s.id, s]));
    return {
      data: rows.map((r) => ({ ...r, student: byId.get(r.studentId) ?? null })),
      meta: { page: q.page, pageSize: q.pageSize, total },
    };
  }

  @Post("finance/payments")
  @RequirePermissions("finance.collect")
  async record(
    @Auth() a: AuthContext,
    @Body(
      new ZodPipe(
        z.object({
          studentId: uuid,
          method: z.enum(["CASH", "BANK_TRANSFER", "CARD", "OTHER"]),
          amount: minor,
          invoiceId: uuid.optional(),
          note: z.string().max(300).optional(),
          reference: z.string().trim().max(80).optional(),
          idempotencyKey: z.string().min(8).max(80).optional(),
        }),
      ),
    )
    b: Parameters<FinanceService["recordPayment"]>[1],
  ) {
    await this.staffStudent(a, b.studentId);
    try {
      return { data: await this.fin.recordPayment(a, b) };
    } catch (e) {
      if ((e as { code?: string }).code === "P2002")
        throw Errors.conflict("DUPLICATE_REFERENCE");
      throw e;
    }
  }

  @Post("finance/payments/:id/verify")
  @HttpCode(200)
  @RequirePermissions("finance.verify")
  async verify(
    @Auth() a: AuthContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(
      new ZodPipe(
        z.object({
          approve: z.boolean(),
          invoiceId: uuid.optional(),
          note: z.string().max(300).optional(),
        }),
      ),
    )
    b: { approve: boolean; invoiceId?: string; note?: string },
  ) {
    const p = await this.db.payment.findUnique({
      where: { id },
      select: { studentId: true },
    });
    if (!p) throw Errors.notFound();
    await this.staffStudent(a, p.studentId);
    return {
      data: await this.fin.verifyPayment(a, id, b.approve, b.invoiceId, b.note),
    };
  }

  /** Receipt data for printing; visible to finance staff and to the family with fee access. */
  @Get("finance/payments/:id/receipt")
  async receipt(
    @Auth() a: AuthContext,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    const p = await this.db.payment.findUnique({
      where: { id },
      include: {
        allocations: {
          include: {
            invoice: {
              select: {
                number: true,
                total: true,
                paidAmount: true,
                status: true,
              },
            },
          },
        },
      },
    });
    if (!p || p.status !== "COMPLETED" || !p.receiptNo) throw Errors.notFound();
    if (this.isFamily(a))
      await this.access.assertStudent(a, p.studentId, "fees");
    else {
      if (
        !a.permissions.includes("finance.read") &&
        !a.permissions.includes("finance.collect")
      )
        throw Errors.forbidden();
      await this.staffStudent(a, p.studentId);
    }
    const student = await this.db.student.findUniqueOrThrow({
      where: { id: p.studentId },
      select: {
        studentNo: true,
        fullNameEn: true,
        fullNameSi: true,
        branch: { select: { name: true, address: true, phone: true } },
      },
    });
    const receivedBy = p.receivedById
      ? await this.db.user.findUnique({
          where: { id: p.receivedById },
          select: { displayName: true },
        })
      : null;
    return {
      data: {
        receiptNo: p.receiptNo,
        date: p.verifiedAt ?? p.createdAt,
        method: p.method,
        amount: p.amount,
        currency: p.currency,
        providerRef: p.providerRef,
        student,
        receivedBy: receivedBy?.displayName ?? null,
        allocations: p.allocations.map((x) => ({
          invoice: x.invoice.number,
          amount: x.amount,
          invoiceStatus: x.invoice.status,
        })),
        unallocated: p.amount - p.allocations.reduce((s, x) => s + x.amount, 0),
      },
    };
  }

  // ── Online payments (PayHere) ───────────────────────────
  @Public()
  @Get("payments/config")
  config() {
    const c = payhereConfig();
    return {
      data: {
        payhere: c
          ? { configured: true, sandbox: c.sandbox }
          : { configured: false },
      },
    };
  }

  @Post("payments/payhere/checkout")
  @HttpCode(200)
  async checkout(
    @Auth() a: AuthContext,
    @Body(new ZodPipe(z.object({ invoiceId: uuid }))) b: { invoiceId: string },
  ) {
    const inv = await this.db.invoice.findUnique({
      where: { id: b.invoiceId },
      select: { studentId: true, branchId: true },
    });
    if (!inv) throw Errors.notFound();
    if (this.isFamily(a))
      await this.access.assertStudent(a, inv.studentId, "pay");
    else {
      if (!a.permissions.includes("finance.collect")) throw Errors.forbidden();
      assertBranch(a, inv.branchId);
    }
    return { data: await this.fin.payhereCheckout(a, b.invoiceId) };
  }

  @Public()
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Post("payments/payhere/notify")
  @HttpCode(200)
  async notify(@Body() body: Record<string, string>) {
    return { data: await this.fin.payhereNotify(body ?? {}) };
  }

  // ── Refunds ─────────────────────────────────────────────
  @Post("finance/payments/:id/refunds")
  @RequirePermissions("finance.refund.request")
  async requestRefund(
    @Auth() a: AuthContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(
      new ZodPipe(
        z.object({ amount: minor, reason: z.string().trim().min(5).max(500) }),
      ),
    )
    b: { amount: number; reason: string },
  ) {
    const p = await this.db.payment.findUnique({
      where: { id },
      select: { studentId: true },
    });
    if (!p) throw Errors.notFound();
    await this.staffStudent(a, p.studentId);
    return { data: await this.fin.requestRefund(a, id, b.amount, b.reason) };
  }

  @Get("finance/refunds")
  @RequirePermissions("finance.read")
  async refunds(
    @Auth() a: AuthContext,
    @Query(
      new ZodPipe(
        z.object({
          status: z
            .enum(["REQUESTED", "APPROVED", "REJECTED", "PROCESSED"])
            .optional(),
        }),
      ),
    )
    q: { status?: string },
  ) {
    const rows = await this.db.refund.findMany({
      where: { ...(q.status ? { status: q.status } : {}) },
      include: {
        payment: {
          select: {
            receiptNo: true,
            studentId: true,
            amount: true,
            method: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 200,
    });
    if (!a.branchIds) return { data: rows };
    const ok = new Set(
      (
        await this.db.student.findMany({
          where: {
            id: { in: rows.map((r) => r.payment.studentId) },
            branchId: { in: a.branchIds },
          },
          select: { id: true },
        })
      ).map((s) => s.id),
    );
    return { data: rows.filter((r) => ok.has(r.payment.studentId)) };
  }

  @Post("finance/refunds/:id/:decision")
  @HttpCode(200)
  @RequirePermissions("finance.refund.approve")
  async decide(
    @Auth() a: AuthContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Param("decision") decision: string,
  ) {
    if (decision !== "approve" && decision !== "reject")
      throw Errors.notFound();
    const r = await this.db.refund.findUnique({
      where: { id },
      select: { payment: { select: { studentId: true } } },
    });
    if (!r) throw Errors.notFound();
    await this.staffStudent(a, r.payment.studentId);
    return { data: await this.fin.decideRefund(a, id, decision === "approve") };
  }

  // ── Packages, discounts, subscriptions ──────────────────
  @Public()
  @Get("packages")
  async packages() {
    return {
      data: await this.db.coursePackage.findMany({
        where: { isActive: true },
        include: {
          items: {
            select: {
              course: { select: { id: true, titleEn: true, titleSi: true } },
            },
          },
        },
        orderBy: { price: "asc" },
      }),
    };
  }

  /** Every package for the management screen: switched-off ones too, so they can be switched on again. */
  @Get("finance/packages")
  @RequirePermissions("packages.manage")
  async managePackages() {
    return {
      data: await this.db.coursePackage.findMany({
        include: {
          items: {
            select: {
              course: { select: { id: true, titleEn: true, titleSi: true } },
            },
          },
        },
        orderBy: [{ isActive: "desc" }, { price: "asc" }, { code: "asc" }],
      }),
    };
  }

  /** Courses a package can include. Finance staff choose them without needing the course editor permissions. */
  @Get("finance/package-courses")
  @RequirePermissions("packages.manage")
  async packageCourses() {
    return {
      data: await this.db.course.findMany({
        where: { status: { not: "ARCHIVED" } },
        select: { id: true, titleEn: true, titleSi: true, status: true },
        orderBy: { titleEn: "asc" },
      }),
    };
  }

  private static pkg = z.object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9-]{2,20}$/),
    nameEn: z.string().trim().min(2).max(120),
    nameSi: z.string().max(120).optional().nullable(),
    type: z.enum([
      "FREE",
      "SINGLE_COURSE",
      "MONTHLY",
      "TERM",
      "ANNUAL",
      "PHYSICAL_CLASS",
      "ONLINE_CLASS",
      "HYBRID_CLASS",
      "SUBJECT_BUNDLE",
      "GRADE_BUNDLE",
      "TRIAL",
      "LIFETIME",
    ]),
    price: z.number().int().min(0).max(100_000_000),
    durationDays: z.number().int().min(1).max(3660).nullable().optional(),
    graceDays: z.number().int().min(0).max(60).default(3),
    isActive: z.boolean().default(true),
    maxEnrollments: z.number().int().min(1).nullable().optional(),
    courseIds: z.array(uuid).max(100).default([]),
  });

  @Post("finance/packages")
  @RequirePermissions("packages.manage")
  async createPackage(
    @Auth() a: AuthContext,
    @Body(new ZodPipe(FinanceController.pkg))
    b: z.infer<typeof FinanceController.pkg>,
  ) {
    const { courseIds, ...data } = b;
    if (data.type !== "LIFETIME" && data.type !== "FREE" && !data.durationDays)
      throw Errors.badRequest("DURATION_REQUIRED");
    const p = await this.db.coursePackage.create({
      data: {
        ...data,
        items: { create: courseIds.map((courseId) => ({ courseId })) },
      },
    });
    await audit(this.db, a, "package.created", "CoursePackage", p.id, b);
    return { data: p };
  }

  @Patch("finance/packages/:id")
  @RequirePermissions("packages.manage")
  async updatePackage(
    @Auth() a: AuthContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodPipe(patchOf(FinanceController.pkg)))
    b: Partial<z.infer<typeof FinanceController.pkg>>,
  ) {
    const { courseIds, ...data } = b;
    const p = await this.db.$transaction(async (tx) => {
      if (courseIds) {
        await tx.coursePackageItem.deleteMany({ where: { packageId: id } });
        await tx.coursePackageItem.createMany({
          data: courseIds.map((courseId) => ({ packageId: id, courseId })),
        });
      }
      return tx.coursePackage.update({ where: { id }, data });
    });
    await audit(this.db, a, "package.updated", "CoursePackage", id, b);
    return { data: p };
  }

  @Get("finance/discounts")
  @RequirePermissions("packages.manage")
  async discounts() {
    return {
      data: await this.db.discount.findMany({ orderBy: { code: "asc" } }),
    };
  }

  @Post("finance/discounts")
  @RequirePermissions("packages.manage")
  async createDiscount(
    @Auth() a: AuthContext,
    @Body(
      new ZodPipe(
        z
          .object({
            code: z
              .string()
              .trim()
              .toUpperCase()
              .regex(/^[A-Z0-9-]{3,20}$/),
            description: z.string().max(200).optional(),
            percentBp: z.number().int().min(1).max(10_000).optional(),
            amount: minor.optional(),
            validFrom: z.coerce.date().optional(),
            validUntil: z.coerce.date().optional(),
            maxUses: z.number().int().min(1).optional(),
          })
          .refine((d) => !!d.percentBp !== !!d.amount, "percentBp xor amount"),
      ),
    )
    b: { code: string; percentBp?: number; amount?: number },
  ) {
    const d = await this.db.discount.create({ data: b });
    await audit(this.db, a, "discount.created", "Discount", d.id, b);
    return { data: d };
  }

  @Post("students/:id/subscriptions")
  async subscribe(
    @Auth() a: AuthContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(
      new ZodPipe(
        z.object({
          packageId: uuid,
          discountCode: z.string().max(20).optional(),
        }),
      ),
    )
    b: { packageId: string; discountCode?: string },
  ) {
    if (this.isFamily(a)) await this.access.assertStudent(a, id, "pay");
    else {
      if (
        !a.permissions.includes("subscriptions.manage") &&
        !a.permissions.includes("finance.collect")
      )
        throw Errors.forbidden();
      await this.staffStudent(a, id);
    }
    return {
      data: await this.fin.subscribe(a, id, b.packageId, b.discountCode),
    };
  }

  @Post("subscriptions/:id/cancel")
  @HttpCode(200)
  async cancelSubscription(
    @Auth() a: AuthContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodPipe(z.object({ reason: z.string().trim().min(3).max(300) })))
    b: { reason: string },
  ) {
    const sub = await this.db.subscription.findUnique({
      where: { id },
      select: { id: true, studentId: true },
    });
    if (!sub) throw Errors.notFound();
    if (this.isFamily(a))
      await this.access.assertStudent(a, sub.studentId, "pay");
    else {
      if (
        !a.permissions.includes("subscriptions.manage") &&
        !a.permissions.includes("finance.collect")
      )
        throw Errors.forbidden();
      await this.staffStudent(a, sub.studentId);
    }
    const row = await this.fin.cancelSubscription(a, id, b.reason);
    return { data: row };
  }

  /** Statement for the student/parent portal and the staff student profile. */
  @Get("students/:id/finance")
  async statement(
    @Auth() a: AuthContext,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    await this.access.assertStudent(a, id, "fees");
    const [invoices, payments, subscriptions] = await Promise.all([
      this.db.invoice.findMany({
        where: { studentId: id, status: { not: "VOID" } },
        include: { items: true },
        orderBy: { issuedAt: "desc" },
        take: 100,
      }),
      this.db.payment.findMany({
        where: {
          studentId: id,
          status: { in: ["COMPLETED", "PENDING_VERIFICATION", "REVERSED"] },
        },
        select: {
          id: true,
          receiptNo: true,
          method: true,
          status: true,
          amount: true,
          createdAt: true,
        },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      this.db.subscription.findMany({
        where: { studentId: id },
        include: {
          package: { select: { nameEn: true, nameSi: true, type: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
    ]);
    const outstanding = invoices
      .filter((i) => i.status === "ISSUED" || i.status === "PARTIALLY_PAID")
      .reduce((s, i) => s + i.total - i.paidAmount, 0);
    const today = colomboDay(new Date()).from;
    const overdue = invoices.filter(
      (i) =>
        (i.status === "ISSUED" || i.status === "PARTIALLY_PAID") &&
        i.dueDate &&
        i.dueDate < today,
    ).length;
    return {
      data: {
        outstanding,
        overdue,
        invoices,
        payments,
        subscriptions,
        onlinePayments: !!payhereConfig(),
      },
    };
  }

  @Get("finance/summary")
  @RequirePermissions("finance.read")
  async summary(@Auth() a: AuthContext) {
    const { from, to } = colomboDay(new Date());
    const sb = a.branchIds
      ? { student: { branchId: { in: a.branchIds } } }
      : {};
    const bf = branchFilter(a);
    const collected = {
      ...sb,
      status: "COMPLETED" as const,
      createdAt: { gte: from, lt: to },
    };
    const [byMethod, returned, open, pending, refunds] = await Promise.all([
      this.db.payment.groupBy({
        by: ["method"],
        where: collected,
        _sum: { amount: true },
        _count: true,
      }),
      // A partly refunded payment stays COMPLETED, so what was given back is taken off here.
      this.db.refund.findMany({
        where: { status: "PROCESSED", payment: collected },
        select: { amount: true, payment: { select: { method: true } } },
      }),
      this.db.invoice.aggregate({
        where: { ...bf, status: { in: ["ISSUED", "PARTIALLY_PAID"] } },
        _sum: { total: true, paidAmount: true },
        _count: true,
      }),
      this.db.payment.count({
        where: { ...sb, status: "PENDING_VERIFICATION" },
      }),
      this.db.refund.count({
        where: {
          status: "REQUESTED",
          ...(a.branchIds ? { payment: sb } : {}),
        },
      }),
    ]);
    const net: Record<string, number> = Object.fromEntries(
      byMethod.map((m) => [m.method, m._sum.amount ?? 0]),
    );
    for (const r of returned)
      net[r.payment.method] = (net[r.payment.method] ?? 0) - r.amount;
    return {
      data: {
        collectedToday: Object.values(net).reduce((s, n) => s + n, 0),
        paymentsToday: byMethod.reduce((s, m) => s + m._count, 0),
        byMethod: net,
        outstanding: (open._sum.total ?? 0) - (open._sum.paidAmount ?? 0),
        openInvoices: open._count,
        pendingVerification: pending,
        refundRequests: refunds,
      },
    };
  }
}
