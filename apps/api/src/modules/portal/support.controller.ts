import { persistFile, sendStored } from "../../common/stored";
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
  Res,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { ApiTags } from "@nestjs/swagger";
import type { Response } from "express";
import { z } from "zod";
import {
  Auth,
  AuthContext,
  Errors,
  PrismaService,
  RequirePermissions,
  ZodPipe,
  audit,
  branchFilter,
} from "../../common/core";
import { AccessService } from "../../common/access.service";
import {
  Upload,
  acceptUpload,
  discard,
  DOC_TYPES,
  privateUpload,
} from "../../common/files";

const MAX_ATTACHMENT = Number(
  process.env.MAX_SUPPORT_ATTACHMENT_BYTES ?? 10 * 1024 * 1024,
);

/** Download names need an extension, otherwise Windows does not know how to open the file. */
const EXTENSION: Record<string, string> = {
  "application/pdf": ".pdf",
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/webp": ".webp",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
    ".docx",
};

const ticketInput = z.object({
  category: z.enum(["ACADEMIC", "PAYMENT", "TECHNICAL", "GENERAL"]),
  subject: z.string().trim().min(3).max(160),
  body: z.string().trim().min(1).max(5000),
  studentId: z.string().uuid().optional(),
});
const messageInput = z.object({ body: z.string().trim().min(1).max(5000) });
const listQuery = z.object({
  status: z.enum(["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"]).optional(),
});
const statusInput = z
  .object({
    status: z.enum(["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"]).optional(),
    assignedToId: z.string().uuid().nullable().optional(),
  })
  .refine((x) => x.status || x.assignedToId !== undefined, "CHANGE_REQUIRED");

@ApiTags("support")
@Controller("support")
export class SupportController {
  constructor(
    private db: PrismaService,
    private access: AccessService,
  ) {}

  private staff(a: AuthContext) {
    if (!a.permissions.includes("support.handle")) throw Errors.forbidden();
  }

  private async visible(a: AuthContext, id: string) {
    const t = await this.db.supportTicket.findUnique({ where: { id } });
    if (!t) throw Errors.notFound();
    if (a.permissions.includes("support.handle")) {
      if (t.studentId) await this.access.assertStudent(a, t.studentId, "view");
      else if (a.branchIds !== null) {
        const role = await this.db.userRole.findFirst({
          where: {
            userId: t.createdById,
            OR: [{ branchId: null }, { branchId: { in: a.branchIds } }],
          },
          select: { userId: true },
        });
        if (!role) throw Errors.forbidden("BRANCH_SCOPE");
      }
      return t;
    }
    if (t.createdById !== a.userId) throw Errors.forbidden();
    return t;
  }

  @Get("tickets")
  async list(
    @Auth() a: AuthContext,
    @Query(new ZodPipe(listQuery)) q: z.infer<typeof listQuery>,
  ) {
    const isStaff = a.permissions.includes("support.handle");
    let where: any = isStaff
      ? { ...(q.status ? { status: q.status } : {}) }
      : { createdById: a.userId, ...(q.status ? { status: q.status } : {}) };
    if (isStaff && a.branchIds !== null) {
      const ids = (
        await this.db.student.findMany({
          where: { ...branchFilter(a), deletedAt: null },
          select: { id: true },
        })
      ).map((s) => s.id);
      const creatorIds = (
        await this.db.userRole.findMany({
          where: {
            OR: [{ branchId: null }, { branchId: { in: a.branchIds } }],
          },
          select: { userId: true },
          distinct: ["userId"],
        })
      ).map((x) => x.userId);
      where = {
        ...where,
        OR: [
          { studentId: { in: ids } },
          { studentId: null, createdById: { in: creatorIds } },
        ],
      };
    }
    const rows = await this.db.supportTicket.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      take: 200,
    });
    const userIds = [
      ...new Set(
        rows.flatMap(
          (r) => [r.createdById, r.assignedToId].filter(Boolean) as string[],
        ),
      ),
    ];
    const users = await this.db.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, displayName: true },
    });
    const names = Object.fromEntries(users.map((u) => [u.id, u.displayName]));
    return {
      data: rows.map((r) => ({
        ...r,
        createdBy: names[r.createdById] ?? "—",
        assignedTo: r.assignedToId ? (names[r.assignedToId] ?? "—") : null,
      })),
    };
  }

  @Get("agents")
  @RequirePermissions("support.handle")
  async agents(@Auth() a: AuthContext) {
    const users = await this.db.user.findMany({
      where: {
        status: "ACTIVE",
        roles: {
          some: {
            ...(a.branchIds === null
              ? {}
              : {
                  OR: [{ branchId: null }, { branchId: { in: a.branchIds } }],
                }),
            role: {
              permissions: { some: { permission: { key: "support.handle" } } },
            },
          },
        },
      },
      select: { id: true, displayName: true },
      orderBy: { displayName: "asc" },
    });
    return { data: users };
  }

  @Post("tickets")
  async create(
    @Auth() a: AuthContext,
    @Body(new ZodPipe(ticketInput)) b: z.infer<typeof ticketInput>,
  ) {
    const studentId = b.studentId ?? a.studentId;
    if (a.role === "STUDENT" || a.role === "PARENT") {
      if (!studentId) throw Errors.badRequest("STUDENT_REQUIRED");
      await this.access.assertStudent(a, studentId, "view");
    } else this.staff(a);
    const t = await this.db.$transaction(async (tx) => {
      const row = await tx.supportTicket.create({
        data: {
          createdById: a.userId,
          studentId: studentId ?? null,
          category: b.category,
          subject: b.subject,
          messages: { create: { authorId: a.userId, body: b.body } },
        },
      });
      await audit(tx, a, "support.ticket.created", "SupportTicket", row.id, {
        category: row.category,
        studentId: row.studentId,
      });
      return row;
    });
    return { data: t };
  }

  @Get("tickets/:id")
  async detail(@Auth() a: AuthContext, @Param("id", ParseUUIDPipe) id: string) {
    await this.visible(a, id);
    const row = await this.db.supportTicket.findUnique({
      where: { id },
      include: { messages: { orderBy: { createdAt: "asc" } } },
    });
    if (!row) throw Errors.notFound();
    return {
      data: {
        ...row,
        messages: row.messages.map(({ attachmentKey, ...m }) => ({
          ...m,
          hasAttachment: !!attachmentKey,
          attachmentUrl: attachmentKey
            ? `/api/v1/support/messages/${m.id}/attachment`
            : null,
        })),
      },
    };
  }

  @Post("tickets/:id/messages")
  async message(
    @Auth() a: AuthContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodPipe(messageInput)) b: z.infer<typeof messageInput>,
  ) {
    const t = await this.visible(a, id);
    if (t.status === "CLOSED" && !a.permissions.includes("support.handle"))
      throw Errors.conflict("TICKET_CLOSED");
    const row = await this.db.$transaction(async (tx) => {
      const m = await tx.supportMessage.create({
        data: { ticketId: id, authorId: a.userId, body: b.body },
      });
      await tx.supportTicket.update({
        where: { id },
        data: {
          status:
            a.permissions.includes("support.handle") && t.status === "OPEN"
              ? "IN_PROGRESS"
              : t.status,
        },
      });
      await audit(tx, a, "support.message.created", "SupportMessage", m.id, {
        ticketId: id,
      });
      return m;
    });
    return { data: row };
  }

  @Post("tickets/:id/messages/attachment")
  @UseInterceptors(
    FileInterceptor(
      "file",
      privateUpload("support", MAX_ATTACHMENT, DOC_TYPES),
    ),
  )
  async messageAttachment(
    @Auth() a: AuthContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() raw: { body?: string },
    @UploadedFile() file?: Upload,
  ) {
    const t = await this.visible(a, id);
    if (t.status === "CLOSED" && !a.permissions.includes("support.handle")) {
      discard(file);
      throw Errors.conflict("TICKET_CLOSED");
    }
    try {
      const body = String(raw?.body ?? "").trim();
      if (!body) throw Errors.badRequest("MESSAGE_REQUIRED");
      const key = acceptUpload(file, "support");
      await persistFile(this.db, key, file!);
      const row = await this.db.$transaction(async (tx) => {
        const m = await tx.supportMessage.create({
          data: { ticketId: id, authorId: a.userId, body, attachmentKey: key },
        });
        await tx.supportTicket.update({
          where: { id },
          data: {
            status:
              a.permissions.includes("support.handle") && t.status === "OPEN"
                ? "IN_PROGRESS"
                : t.status,
          },
        });
        await audit(
          tx,
          a,
          "support.message.attachment.created",
          "SupportMessage",
          m.id,
          { ticketId: id },
        );
        return m;
      });
      return { data: row };
    } catch (e) {
      discard(file);
      throw e;
    }
  }

  @Get("messages/:id/attachment")
  async attachment(
    @Auth() a: AuthContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Res() res: Response,
  ) {
    const m = await this.db.supportMessage.findUnique({
      where: { id },
      select: { body: true, attachmentKey: true, ticketId: true },
    });
    if (!m?.attachmentKey) throw Errors.notFound();
    await this.visible(a, m.ticketId);
    // The key has no extension; the type checked at upload is stored with the file.
    const file = await this.db.storedFile.findUnique({
      where: { key: m.attachmentKey },
      select: { mimeType: true },
    });
    const mime = file?.mimeType ?? "application/octet-stream";
    await sendStored(
      this.db,
      res,
      m.attachmentKey,
      `support-attachment${EXTENSION[mime] ?? ""}`,
      mime,
    );
  }

  @Patch("tickets/:id")
  @HttpCode(200)
  @RequirePermissions("support.handle")
  async update(
    @Auth() a: AuthContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodPipe(statusInput)) b: z.infer<typeof statusInput>,
  ) {
    const t = await this.visible(a, id);
    if (b.assignedToId) {
      const agent = await this.db.user.findFirst({
        where: {
          id: b.assignedToId,
          status: "ACTIVE",
          roles: {
            some: {
              ...(a.branchIds === null
                ? {}
                : {
                    OR: [{ branchId: null }, { branchId: { in: a.branchIds } }],
                  }),
              role: {
                permissions: {
                  some: { permission: { key: "support.handle" } },
                },
              },
            },
          },
        },
        select: { id: true },
      });
      if (!agent) throw Errors.forbidden("SUPPORT_AGENT_SCOPE");
    }
    const row = await this.db.supportTicket.update({
      where: { id },
      data: {
        ...(b.status ? { status: b.status } : {}),
        ...(b.assignedToId !== undefined
          ? { assignedToId: b.assignedToId }
          : {}),
      },
    });
    await audit(this.db, a, "support.ticket.updated", "SupportTicket", id, {
      from: t.status,
      ...b,
    });
    return { data: row };
  }
}
