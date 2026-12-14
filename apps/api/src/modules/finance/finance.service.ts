import { publicSiteUrl } from "@skh/config/dist/siteUrl";
import { Injectable } from "@nestjs/common";
import { sendEventSoon } from "../../common/dispatch";
import { createHash } from "node:crypto";
import {
  AuthContext,
  Errors,
  PrismaService,
  Tx,
  audit,
  emit,
  nextDocumentNumber,
  safeEqual,
} from "../../common/core";
import { getSetting } from "../../common/settings";

// PayHere's checkout and notify signatures are defined by PayHere as upper-case MD5; not used for passwords or secrets storage.
const md5U = (s: string) => // NOSONAR
  createHash("md5").update(s).digest("hex").toUpperCase();
/** PayHere amounts are decimal strings with exactly two places. */
export const payhereAmount = (minor: number) => (minor / 100).toFixed(2);

export interface PayHereConfig {
  merchantId: string;
  secret: string;
  sandbox: boolean;
  returnUrl: string;
  cancelUrl: string;
  notifyUrl: string;
}
export function payhereConfig(): PayHereConfig | null {
  const merchantId = process.env.PAYHERE_MERCHANT_ID,
    secret = process.env.PAYHERE_MERCHANT_SECRET;
  if (!merchantId || !secret) return null;
  const web = publicSiteUrl();
  return {
    merchantId,
    secret,
    sandbox: process.env.PAYHERE_SANDBOX !== "false",
    returnUrl: `${web}/portal/payments/return`,
    cancelUrl: `${web}/portal/payments/cancel`,
    notifyUrl:
      process.env.PAYHERE_NOTIFY_URL ??
      `${process.env.API_PUBLIC_URL ?? "http://localhost:4000"}/api/v1/payments/payhere/notify`,
  };
}
export const payhereCheckoutHash = (
  c: PayHereConfig,
  orderId: string,
  amount: string,
  currency: string,
) => md5U(c.merchantId + orderId + amount + currency + md5U(c.secret));
export const payhereNotifySig = (secret: string, f: Record<string, string>) =>
  md5U(
    f.merchant_id +
      f.order_id +
      f.payhere_amount +
      f.payhere_currency +
      f.status_code +
      md5U(secret),
  );

@Injectable()
export class FinanceService {
  constructor(private db: PrismaService) {}

  // ── Invoices ────────────────────────────────────────────
  async createInvoice(
    tx: Tx,
    a: AuthContext | null,
    p: {
      studentId: string;
      branchId: string;
      items: {
        description: string;
        quantity: number;
        unitPrice: number;
        refType?: string;
        refId?: string;
      }[];
      discount?: number;
      dueDate?: Date | null;
      periodKey?: string;
    },
  ) {
    const items = p.items.map((i) => ({
      ...i,
      amount: i.quantity * i.unitPrice,
    }));
    const subtotal = items.reduce((s, i) => s + i.amount, 0);
    const discount = Math.min(p.discount ?? 0, subtotal);
    const finance = await getSetting(tx, "settings.finance");
    const number = await nextDocumentNumber(
      tx,
      "INVOICE",
      finance.invoiceFormat,
    );
    const dueDate =
      p.dueDate ?? new Date(Date.now() + finance.invoiceDueDays * 86_400_000);
    const total = subtotal - discount;
    const inv = await tx.invoice.create({
      data: {
        number,
        studentId: p.studentId,
        branchId: p.branchId,
        subtotal,
        discount,
        total,
        status: total === 0 ? "PAID" : "ISSUED",
        dueDate,
        periodKey: p.periodKey,
        createdById: a?.userId,
        items: { create: items },
      },
      include: { items: true },
    });
    await emit(
      tx,
      "invoice.issued",
      { invoiceId: inv.id, studentId: p.studentId },
      `invoice.issued:${inv.id}`,
    );
    if (total === 0) await this.onInvoicePaid(tx, inv.id);
    return inv;
  }

  /** One invoice per active enrolment per month; the unique (studentId, periodKey) makes reruns safe. */
  async generateMonthly(a: AuthContext, month: string, classId?: string) {
    const [y, m] = month.split("-").map(Number);
    const dueDay = (await getSetting(this.db, "settings.finance"))
      .monthlyDueDay;
    const due = new Date(Date.UTC(y, m - 1, dueDay));
    const enrollments = await this.db.enrollment.findMany({
      where: {
        status: "ACTIVE",
        class: {
          monthlyFee: { gt: 0 },
          isActive: true,
          ...(classId ? { id: classId } : {}),
          ...(a.branchIds ? { branchId: { in: a.branchIds } } : {}),
        },
      },
      select: {
        studentId: true,
        class: {
          select: { id: true, nameEn: true, monthlyFee: true, branchId: true },
        },
      },
    });
    // Students in classes that have no fee yet get no invoice; report them so nobody is missed unnoticed.
    const noFee = await this.db.enrollment.count({
      where: {
        status: "ACTIVE",
        class: {
          monthlyFee: 0,
          isActive: true,
          ...(classId ? { id: classId } : {}),
          ...(a.branchIds ? { branchId: { in: a.branchIds } } : {}),
        },
      },
    });
    let created = 0,
      skipped = 0;
    for (const e of enrollments) {
      const periodKey = `CLASS:${e.class.id}:${month}`;
      const exists = await this.db.invoice.findUnique({
        where: { studentId_periodKey: { studentId: e.studentId, periodKey } },
        select: { id: true },
      });
      if (exists) {
        skipped++;
        continue;
      }
      try {
        await this.db.$transaction((tx) =>
          this.createInvoice(tx, a, {
            studentId: e.studentId,
            branchId: e.class.branchId,
            dueDate: due,
            periodKey,
            items: [
              {
                description: `${e.class.nameEn} — ${month}`,
                quantity: 1,
                unitPrice: e.class.monthlyFee,
                refType: "CLASS",
                refId: e.class.id,
              },
            ],
          }),
        );
        created++;
      } catch (err) {
        if ((err as { code?: string }).code === "P2002") skipped++;
        else throw err;
      }
    }
    await audit(
      this.db,
      a,
      "invoices.generated_monthly",
      "Invoice",
      undefined,
      { month, classId, created, skipped, noFee },
    );
    return { created, skipped, noFee };
  }

  async voidInvoice(a: AuthContext, id: string, reason: string) {
    return this.db.$transaction(async (tx) => {
      const [inv] = await tx.$queryRaw<
        { id: string; status: string; paidAmount: number; branchId: string }[]
      >`SELECT id, status::text, "paidAmount", "branchId" FROM "Invoice" WHERE id = ${id} FOR UPDATE`;
      if (!inv) throw Errors.notFound();
      if (a.branchIds && !a.branchIds.includes(inv.branchId))
        throw Errors.forbidden("BRANCH_SCOPE");
      if (inv.paidAmount > 0 || inv.status === "VOID")
        throw Errors.conflict("INVOICE_HAS_PAYMENTS_OR_VOID");
      const r = await tx.invoice.update({
        where: { id },
        data: { status: "VOID" },
      });
      await tx.subscription.updateMany({
        where: { invoiceId: id, status: "PENDING" },
        data: { status: "CANCELLED" },
      });
      await audit(
        tx,
        a,
        "invoice.voided",
        "Invoice",
        id,
        { reason },
        inv.branchId,
      );
      return r;
    });
  }

  /**
   * Cancels a subscription. An ACTIVE one keeps the access already paid for until its end date (its
   * entitlements carry that date). A PENDING one was never paid, so its invoice is voided with it;
   * otherwise the family would be reminded about, and could pay, a package that can no longer start.
   */
  async cancelSubscription(a: AuthContext, id: string, reason: string) {
    return this.db.$transaction(async (tx) => {
      const ref = await tx.subscription.findUniqueOrThrow({
        where: { id },
        select: { invoiceId: true },
      });
      // Same lock order as payments (invoice first), so a payment arriving now is either fully before or after this.
      const [inv] = ref.invoiceId
        ? await tx.$queryRaw<
            { id: string; paidAmount: number; status: string }[]
          >`SELECT id, "paidAmount", status::text FROM "Invoice" WHERE id = ${ref.invoiceId} FOR UPDATE`
        : [];
      const sub = await tx.subscription.findUniqueOrThrow({ where: { id } });
      if (["CANCELLED", "EXPIRED", "REFUNDED"].includes(sub.status))
        throw Errors.conflict("SUBSCRIPTION_NOT_ACTIVE");
      const pending = sub.status === "PENDING";
      if (pending && inv && inv.paidAmount > 0)
        throw Errors.conflict("INVOICE_HAS_PAYMENTS_OR_VOID");
      const row = await tx.subscription.update({
        where: { id },
        data: { status: "CANCELLED", autoRenew: false },
      });
      const voided = pending && inv?.status === "ISSUED";
      if (voided)
        await tx.invoice.update({
          where: { id: inv.id },
          data: { status: "VOID" },
        });
      await audit(tx, a, "subscription.cancelled", "Subscription", id, {
        reason,
        previousStatus: sub.status,
        ...(voided ? { voidedInvoiceId: inv.id } : {}),
      });
      return row;
    });
  }

  // ── Payments ────────────────────────────────────────────
  /**
   * Apply a completed payment to invoices (a named one, else oldest open first), assign a receipt number,
   * activate subscriptions whose invoices became paid, and notify. Invoice rows are locked to serialise payments.
   */
  async completePayment(
    tx: Tx,
    paymentId: string,
    invoiceId?: string | null,
    verifiedById?: string,
  ) {
    const pay = await tx.payment.findUniqueOrThrow({
      where: { id: paymentId },
    });
    if (pay.status === "COMPLETED") return pay;
    const open = invoiceId
      ? await tx.$queryRaw<
          { id: string; total: number; paidAmount: number }[]
        >`SELECT id, total, "paidAmount" FROM "Invoice" WHERE id = ${invoiceId} AND "studentId" = ${pay.studentId} AND status IN ('ISSUED','PARTIALLY_PAID') FOR UPDATE`
      : await tx.$queryRaw<
          { id: string; total: number; paidAmount: number }[]
        >`SELECT id, total, "paidAmount" FROM "Invoice" WHERE "studentId" = ${pay.studentId} AND status IN ('ISSUED','PARTIALLY_PAID') ORDER BY "dueDate" ASC NULLS LAST, "issuedAt" ASC, id ASC FOR UPDATE`;
    let left = pay.amount;
    for (const inv of open) {
      if (left <= 0) break;
      const take = Math.min(left, inv.total - inv.paidAmount);
      if (take <= 0) continue;
      left -= take;
      const paid = inv.paidAmount + take;
      await tx.paymentAllocation.create({
        data: { paymentId, invoiceId: inv.id, amount: take },
      });
      await tx.invoice.update({
        where: { id: inv.id },
        data: {
          paidAmount: paid,
          status: paid >= inv.total ? "PAID" : "PARTIALLY_PAID",
        },
      });
      if (paid >= inv.total) await this.onInvoicePaid(tx, inv.id);
    }
    const receiptNo = await nextDocumentNumber(
      tx,
      "RECEIPT",
      (await getSetting(tx, "settings.finance")).receiptFormat,
    );
    const done = await tx.payment.update({
      where: { id: paymentId },
      data: {
        status: "COMPLETED",
        receiptNo,
        ...(verifiedById ? { verifiedById, verifiedAt: new Date() } : {}),
      },
    });
    // Any unallocated remainder stays on the payment as student credit (visible as amount − allocations).
    await emit(
      tx,
      "payment.completed",
      { paymentId, studentId: pay.studentId, amount: pay.amount, receiptNo, eventId: `pay-${paymentId}` },
      `payment.completed:${paymentId}`,
    );
    sendEventSoon(this.db, `payment.completed:${paymentId}`);
    return done;
  }

  /** Activate subscriptions billed on this invoice and grant course access. */
  async onInvoicePaid(tx: Tx, invoiceId: string) {
    const subs = await tx.subscription.findMany({
      where: { invoiceId, status: "PENDING" },
      include: { package: { include: { items: true } } },
    });
    const now = new Date();
    for (const s of subs) {
      // Renewals start when the current active period ends.
      const current = await tx.subscription.findFirst({
        where: {
          studentId: s.studentId,
          packageId: s.packageId,
          status: "ACTIVE",
          endsAt: { gt: now },
        },
        orderBy: { endsAt: "desc" },
      });
      const startsAt = current?.endsAt ?? now;
      const endsAt = s.package.durationDays
        ? new Date(startsAt.getTime() + s.package.durationDays * 86_400_000)
        : null;
      const graceEndsAt = endsAt
        ? new Date(endsAt.getTime() + s.package.graceDays * 86_400_000)
        : null;
      await tx.subscription.update({
        where: { id: s.id },
        data: { status: "ACTIVE", startsAt, endsAt, graceEndsAt },
      });
      if (s.package.items.length)
        await tx.accessEntitlement.createMany({
          data: s.package.items.map((i) => ({
            subscriptionId: s.id,
            studentId: s.studentId,
            courseId: i.courseId,
            validFrom: startsAt,
            validUntil: graceEndsAt,
          })),
        });
      await emit(
        tx,
        "subscription.activated",
        { subscriptionId: s.id, studentId: s.studentId },
        `subscription.activated:${s.id}`,
      );
    }
  }

  async recordPayment(
    a: AuthContext,
    p: {
      studentId: string;
      method: "CASH" | "BANK_TRANSFER" | "CARD" | "OTHER";
      amount: number;
      invoiceId?: string;
      note?: string;
      reference?: string;
      idempotencyKey?: string;
    },
  ) {
    if (p.idempotencyKey) {
      const prior = await this.db.payment.findUnique({
        where: { idempotencyKey: p.idempotencyKey },
      });
      if (prior) return prior;
    }
    // Bank transfers are checked against the statement before they count; cash/card at the counter count now.
    const needsVerification = p.method === "BANK_TRANSFER";
    return this.db.$transaction(async (tx) => {
      const pay = await tx.payment.create({
        data: {
          studentId: p.studentId,
          method: p.method,
          amount: p.amount,
          status: needsVerification ? "PENDING_VERIFICATION" : "PENDING",
          receivedById: a.userId,
          note: p.note,
          providerRef: p.reference,
          provider: p.reference ? `MANUAL_${p.method}` : null,
          idempotencyKey: p.idempotencyKey,
        },
      });
      await audit(tx, a, "payment.recorded", "Payment", pay.id, { ...p });
      if (needsVerification) return pay;
      return this.completePayment(tx, pay.id, p.invoiceId);
    });
  }

  async verifyPayment(
    a: AuthContext,
    id: string,
    approve: boolean,
    invoiceId?: string,
    note?: string,
  ) {
    return this.db.$transaction(async (tx) => {
      const [pay] = await tx.$queryRaw<
        { id: string; status: string; receivedById: string | null }[]
      >`SELECT id, status::text, "receivedById" FROM "Payment" WHERE id = ${id} FOR UPDATE`;
      if (!pay) throw Errors.notFound();
      if (pay.status !== "PENDING_VERIFICATION")
        throw Errors.conflict("NOT_PENDING_VERIFICATION");
      // Separation of duties: the person who entered a transfer cannot verify it.
      if (pay.receivedById === a.userId) throw Errors.forbidden("SAME_USER");
      await audit(
        tx,
        a,
        approve ? "payment.verified" : "payment.rejected",
        "Payment",
        id,
        { invoiceId, note },
      );
      if (!approve)
        return tx.payment.update({
          where: { id },
          data: {
            status: "FAILED",
            verifiedById: a.userId,
            verifiedAt: new Date(),
            note,
          },
        });
      return this.completePayment(tx, id, invoiceId, a.userId);
    });
  }

  // ── PayHere ─────────────────────────────────────────────
  async payhereCheckout(a: AuthContext, invoiceId: string) {
    const cfg = payhereConfig();
    if (!cfg) throw Errors.badRequest("PAYMENT_GATEWAY_NOT_CONFIGURED");
    const inv = await this.db.invoice.findUnique({
      where: { id: invoiceId },
      include: {
        student: { select: { id: true, studentNo: true, fullNameEn: true } },
      },
    });
    if (!inv) throw Errors.notFound();
    if (!["ISSUED", "PARTIALLY_PAID"].includes(inv.status))
      throw Errors.conflict("INVOICE_NOT_PAYABLE");
    const due = inv.total - inv.paidAmount;
    const pay = await this.db.payment.create({
      data: {
        studentId: inv.studentId,
        method: "ONLINE_GATEWAY",
        status: "PENDING",
        amount: due,
        provider: "PAYHERE",
        note: `invoice:${inv.id}`,
        receivedById: a.userId,
      },
    });
    const amount = payhereAmount(due);
    const user = await this.db.user.findUnique({
      where: { id: a.userId },
      select: { email: true, phone: true },
    });
    const [first, ...rest] = inv.student.fullNameEn.split(" ");
    return {
      action: cfg.sandbox
        ? "https://sandbox.payhere.lk/pay/checkout"
        : "https://www.payhere.lk/pay/checkout",
      sandbox: cfg.sandbox,
      fields: {
        merchant_id: cfg.merchantId,
        return_url: cfg.returnUrl,
        cancel_url: cfg.cancelUrl,
        notify_url: cfg.notifyUrl,
        order_id: pay.id,
        items: `Invoice ${inv.number}`,
        currency: inv.currency,
        amount,
        first_name: first,
        last_name: rest.join(" ") || "-",
        email: user?.email ?? "",
        phone: user?.phone ?? "",
        address: "-",
        city: "-",
        country: "Sri Lanka",
        custom_1: inv.id,
        hash: payhereCheckoutHash(cfg, pay.id, amount, inv.currency),
      },
    };
  }

  /** Server-to-server notification. Trust only a valid signature with a matching amount and currency. */
  async payhereNotify(f: Record<string, string>) {
    const cfg = payhereConfig();
    if (!cfg) throw Errors.badRequest("PAYMENT_GATEWAY_NOT_CONFIGURED");
    if (
      !f.md5sig ||
      f.merchant_id !== cfg.merchantId ||
      !safeEqual(
        payhereNotifySig(cfg.secret, f),
        String(f.md5sig).toUpperCase(),
      )
    )
      throw Errors.forbidden("BAD_SIGNATURE");
    const externalId = `${f.payment_id ?? f.order_id}:${f.status_code}:${f.payhere_amount}`;
    return this.db.$transaction(async (tx) => {
      const seen = await tx.webhookEvent.findUnique({
        where: { provider_externalId: { provider: "PAYHERE", externalId } },
      });
      if (seen) return { duplicate: true };
      const ev = await tx.webhookEvent.create({
        data: {
          provider: "PAYHERE",
          externalId,
          payload: { ...f, md5sig: "[REDACTED]" },
        },
      });
      const [pay] = await tx.$queryRaw<
        {
          id: string;
          status: string;
          amount: number;
          currency: string;
          note: string | null;
        }[]
      >`SELECT id, status::text, amount, currency, note FROM "Payment" WHERE id = ${f.order_id} AND provider = 'PAYHERE' FOR UPDATE`;
      let outcome = "ignored";
      if (!pay) outcome = "unknown_order";
      else if (
        f.payhere_amount !== payhereAmount(pay.amount) ||
        f.payhere_currency !== pay.currency
      )
        outcome = "amount_mismatch";
      else if (f.status_code === "2") {
        if (pay.status !== "COMPLETED") {
          await tx.payment.update({
            where: { id: pay.id },
            data: { providerRef: f.payment_id ?? null },
          });
          await this.completePayment(
            tx,
            pay.id,
            pay.note?.startsWith("invoice:") ? pay.note.slice(8) : null,
          );
        }
        outcome = "completed";
      } else if (
        ["-1", "-2"].includes(f.status_code) &&
        pay.status === "PENDING"
      ) {
        await tx.payment.update({
          where: { id: pay.id },
          data: { status: "FAILED" },
        });
        outcome = "failed";
      } else if (f.status_code === "-3") outcome = "chargeback_needs_review";
      await tx.webhookEvent.update({
        where: { id: ev.id },
        data: {
          processedAt: new Date(),
          error:
            outcome === "completed" || outcome === "failed" ? null : outcome,
        },
      });
      return { outcome };
    });
  }

  // ── Refunds ─────────────────────────────────────────────
  async requestRefund(
    a: AuthContext,
    paymentId: string,
    amount: number,
    reason: string,
  ) {
    return this.db.$transaction(async (tx) => {
      // Lock the payment so two requests cannot together ask for more than was paid.
      await tx.$executeRaw`SELECT id FROM "Payment" WHERE id = ${paymentId} FOR UPDATE`;
      const pay = await tx.payment.findUnique({
        where: { id: paymentId },
        include: { refunds: true },
      });
      if (!pay) throw Errors.notFound();
      if (pay.status !== "COMPLETED")
        throw Errors.conflict("PAYMENT_NOT_COMPLETED");
      const committed = pay.refunds
        .filter((r) => r.status !== "REJECTED")
        .reduce((s, r) => s + r.amount, 0);
      if (amount > pay.amount - committed)
        throw Errors.badRequest("REFUND_EXCEEDS_PAYMENT");
      const r = await tx.refund.create({
        data: { paymentId, amount, reason, requestedById: a.userId },
      });
      await audit(tx, a, "refund.requested", "Refund", r.id, {
        paymentId,
        amount,
        reason,
      });
      return r;
    });
  }

  async decideRefund(a: AuthContext, id: string, approve: boolean) {
    return this.db.$transaction(async (tx) => {
      const [r] = await tx.$queryRaw<
        {
          id: string;
          status: string;
          paymentId: string;
          amount: number;
          requestedById: string;
        }[]
      >`SELECT id, status, "paymentId", amount, "requestedById" FROM "Refund" WHERE id = ${id} FOR UPDATE`;
      if (!r) throw Errors.notFound();
      if (r.status !== "REQUESTED") throw Errors.conflict("ALREADY_DECIDED");
      if (r.requestedById === a.userId) throw Errors.forbidden("SAME_USER");
      await audit(
        tx,
        a,
        approve ? "refund.approved" : "refund.rejected",
        "Refund",
        id,
        { amount: r.amount },
      );
      if (!approve)
        return tx.refund.update({
          where: { id },
          data: { status: "REJECTED", approvedById: a.userId },
        });
      // Lock the payment, so two refunds of it are handled one after the other, then its invoices in the same
      // order as completePayment: a payment recorded at the same moment must be neither overwritten nor deadlocked.
      await tx.$executeRaw`SELECT id FROM "Payment" WHERE id = ${r.paymentId} FOR UPDATE`;
      await tx.$executeRaw`SELECT id FROM "Invoice" WHERE id IN (SELECT "invoiceId" FROM "PaymentAllocation" WHERE "paymentId" = ${r.paymentId}) ORDER BY "dueDate" ASC NULLS LAST, "issuedAt" ASC, id ASC FOR UPDATE`;
      const pay = await tx.payment.findUniqueOrThrow({
        where: { id: r.paymentId },
        include: { refunds: { where: { status: "PROCESSED" } } },
      });
      const refunded = pay.refunds.reduce((s, x) => s + x.amount, r.amount);
      // Reverse allocations, newest first, up to the refund amount.
      const allocs = await tx.paymentAllocation.findMany({
        where: { paymentId: r.paymentId },
        orderBy: { invoice: { issuedAt: "desc" } },
        include: { invoice: true },
      });
      // Money kept as credit is refunded first; invoices give back only what the rest of the payment cannot cover.
      const allocated = allocs.reduce((s, al) => s + al.amount, 0);
      let left = Math.max(0, allocated - (pay.amount - refunded));
      for (const al of allocs) {
        if (left <= 0) break;
        const take = Math.min(left, al.amount);
        if (take <= 0) continue;
        left -= take;
        const paid = al.invoice.paidAmount - take;
        await tx.paymentAllocation.update({
          where: { id: al.id },
          data: { amount: al.amount - take },
        });
        const fullyRefunded = paid === 0 && al.invoice.status === "PAID";
        await tx.invoice.update({
          where: { id: al.invoiceId },
          data: {
            paidAmount: paid,
            status: fullyRefunded
              ? "REFUNDED"
              : paid === 0
                ? "ISSUED"
                : "PARTIALLY_PAID",
          },
        });
        if (paid < al.invoice.total) {
          // A cancelled subscription keeps its access until the end date, so it must be closed here as well.
          const subs = await tx.subscription.findMany({
            where: {
              invoiceId: al.invoiceId,
              status: { in: ["ACTIVE", "GRACE_PERIOD", "CANCELLED"] },
            },
            select: { id: true },
          });
          for (const s of subs) {
            await tx.subscription.update({
              where: { id: s.id },
              data: { status: "REFUNDED" },
            });
            await tx.accessEntitlement.updateMany({
              where: { subscriptionId: s.id, revokedAt: null },
              data: { revokedAt: new Date() },
            });
          }
        }
      }
      if (refunded >= pay.amount)
        await tx.payment.update({
          where: { id: pay.id },
          data: { status: "REVERSED" },
        });
      // Gateway refunds are completed by staff in the PayHere merchant portal; this records the decision.
      return tx.refund.update({
        where: { id },
        data: { status: "PROCESSED", approvedById: a.userId },
      });
    });
  }

  // ── Packages & subscriptions ────────────────────────────
  async subscribe(
    a: AuthContext,
    studentId: string,
    packageId: string,
    discountCode?: string,
  ) {
    const pkg = await this.db.coursePackage.findUnique({
      where: { id: packageId },
      include: {
        _count: {
          select: {
            subscriptions: {
              where: { status: { in: ["ACTIVE", "GRACE_PERIOD"] } },
            },
          },
        },
      },
    });
    if (!pkg || !pkg.isActive) throw Errors.notFound();
    if (pkg.maxEnrollments && pkg._count.subscriptions >= pkg.maxEnrollments)
      throw Errors.conflict("PACKAGE_FULL");
    const pending = await this.db.subscription.findFirst({
      where: {
        studentId,
        packageId,
        status: "PENDING",
        invoice: { status: { in: ["ISSUED", "PARTIALLY_PAID"] } },
      },
      include: { invoice: true },
    });
    if (pending) return pending; // reuse the unpaid invoice instead of issuing another
    const student = await this.db.student.findUniqueOrThrow({
      where: { id: studentId },
      select: { branchId: true },
    });
    return this.db.$transaction(async (tx) => {
      let discount = 0;
      if (discountCode) {
        const now = new Date();
        const d = await tx.discount.findUnique({
          where: { code: discountCode.toUpperCase() },
        });
        if (
          !d ||
          !d.isActive ||
          (d.validFrom && d.validFrom > now) ||
          (d.validUntil && d.validUntil < now)
        )
          throw Errors.badRequest("INVALID_DISCOUNT");
        const used = await tx.discount.updateMany({
          where: {
            id: d.id,
            ...(d.maxUses ? { usedCount: { lt: d.maxUses } } : {}),
          },
          data: { usedCount: { increment: 1 } },
        });
        if (!used.count) throw Errors.conflict("DISCOUNT_EXHAUSTED");
        discount =
          d.amount ?? Math.floor((pkg.price * (d.percentBp ?? 0)) / 10_000);
      }
      const sub = await tx.subscription.create({
        data: { studentId, packageId, status: "PENDING" },
      });
      const inv = await this.createInvoice(tx, a, {
        studentId,
        branchId: student.branchId,
        discount,
        items: [
          {
            description: pkg.nameEn,
            quantity: 1,
            unitPrice: pkg.price,
            refType: "PACKAGE",
            refId: pkg.id,
          },
        ],
      });
      await tx.subscription.update({
        where: { id: sub.id },
        data: { invoiceId: inv.id },
      });
      if (inv.status === "PAID") await this.onInvoicePaid(tx, inv.id);
      await audit(tx, a, "subscription.created", "Subscription", sub.id, {
        packageId,
        discountCode,
      });
      return tx.subscription.findUniqueOrThrow({
        where: { id: sub.id },
        include: { invoice: true, package: true },
      });
    });
  }
}
