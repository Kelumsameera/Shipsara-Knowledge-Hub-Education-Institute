import {
  Body,
  Controller,
  Delete,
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
import { Throttle } from "@nestjs/throttler";
import { z } from "zod";
import {
  studentRegistrationSchema,
  paginationSchema,
  StudentRegistrationInput,
} from "@skh/validation";
import {
  Auth,
  AuthContext,
  Public,
  RequirePermissions,
  ZodPipe, patchOf,
} from "../../common/core";
import {
  Upload,
  privateUpload,
  sendPrivateInlineBytes,
} from "../../common/files";
import { StudentPatch, StudentsService } from "./students.service";

const STUDENT_PHOTO_TYPES = ["image/png", "image/jpeg", "image/webp"];

/** Staff may clear any optional detail with null; the name, date of birth and medium stay required. */
const { shape: optional } = studentRegistrationSchema;
const studentPatchSchema = patchOf(studentRegistrationSchema)
  .omit({
    consentDataProcessing: true,
    consentRecording: true,
    guardian: true,
    classIds: true,
    courseIds: true,
  })
  .extend({
    fullNameSi: optional.fullNameSi.nullable(),
    preferredName: optional.preferredName.nullable(),
    school: optional.school.nullable(),
    gradeId: optional.gradeId.nullable(),
    address: optional.address.nullable(),
    phone: optional.phone.nullable(),
    email: optional.email.nullable(),
    emergencyName: optional.emergencyName.nullable(),
    emergencyPhone: optional.emergencyPhone.nullable(),
  });

const listQuery = paginationSchema.extend({
  status: z.string().optional(),
  branchId: z.string().uuid().optional(),
});

@ApiTags("students")
@Controller("students")
export class StudentsController {
  constructor(private svc: StudentsService) {}

  /** Public online application (self or parent). Staff-assisted uses POST /students. */
  @Public()
  @Post("apply")
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async apply(
    @Body(new ZodPipe(studentRegistrationSchema)) b: StudentRegistrationInput,
  ) {
    const r = await this.svc.register(b, null);
    return { data: { id: r.id, status: r.status } };
  }

  @Post()
  @RequirePermissions("students.manage")
  async create(
    @Auth() a: AuthContext,
    @Body(new ZodPipe(studentRegistrationSchema)) b: StudentRegistrationInput,
  ) {
    return { data: await this.svc.register(b, a) };
  }

  @Get()
  @RequirePermissions("students.read")
  list(
    @Auth() a: AuthContext,
    @Query(new ZodPipe(listQuery)) q: z.infer<typeof listQuery>,
  ) {
    return this.svc.list(a, q);
  }

  @Get(":id")
  async get(@Auth() a: AuthContext, @Param("id", ParseUUIDPipe) id: string) {
    return { data: await this.svc.get(a, id) };
  }

  @Post(":id/photo")
  @RequirePermissions("students.manage")
  @UseInterceptors(
    FileInterceptor(
      "file",
      privateUpload("student-photos", 2 * 1024 * 1024, STUDENT_PHOTO_TYPES),
    ),
  )
  async uploadPhoto(
    @Auth() a: AuthContext,
    @Param("id", ParseUUIDPipe) id: string,
    @UploadedFile() file?: Upload,
  ) {
    return { data: await this.svc.updatePhoto(a, id, file) };
  }

  @Delete(":id/photo")
  @HttpCode(204)
  @RequirePermissions("students.manage")
  async removePhoto(
    @Auth() a: AuthContext,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    await this.svc.removePhoto(a, id);
  }

  @Get(":id/photo")
  async photo(
    @Auth() a: AuthContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Res() res: Response,
  ) {
    const photo = await this.svc.getPhoto(a, id);
    sendPrivateInlineBytes(res, photo.data, "student-photo", photo.mimeType);
  }

  @Patch(":id")
  @RequirePermissions("students.manage")
  async update(
    @Auth() a: AuthContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodPipe(studentPatchSchema)) b: StudentPatch,
  ) {
    return { data: await this.svc.update(a, id, b) };
  }

  @Post(":id/consent")
  @RequirePermissions("students.manage")
  async consent(
    @Auth() a: AuthContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(
      new ZodPipe(
        z.object({ type: z.literal("RECORDING"), granted: z.boolean() }),
      ),
    )
    b: { type: "RECORDING"; granted: boolean },
  ) {
    return { data: await this.svc.setConsent(a, id, b.type, b.granted) };
  }

  @Post(":id/approve")
  @RequirePermissions("students.approve")
  async approve(
    @Auth() a: AuthContext,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return { data: await this.svc.approve(a, id) };
  }

  @Post(":id/reject")
  @HttpCode(204)
  @RequirePermissions("students.approve")
  reject(
    @Auth() a: AuthContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodPipe(z.object({ reason: z.string().min(3).max(500) })))
    b: { reason: string },
  ) {
    return this.svc.reject(a, id, b.reason);
  }

  @Delete(":id")
  @HttpCode(204)
  @RequirePermissions("students.manage")
  remove(
    @Auth() a: AuthContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodPipe(z.object({ reason: z.string().trim().min(3).max(500) }))) b: { reason: string },
  ) {
    return this.svc.remove(a, id, b.reason);
  }

  @Post(":id/status")
  @HttpCode(204)
  @RequirePermissions("students.manage")
  status(
    @Auth() a: AuthContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(
      new ZodPipe(
        z.object({
          status: z.enum(["SUSPENDED", "ACTIVE", "WITHDRAWN", "ALUMNI"]),
          reason: z.string().max(500).optional(),
        }),
      ),
    )
    b: {
      status: "SUSPENDED" | "ACTIVE" | "WITHDRAWN" | "ALUMNI";
      reason?: string;
    },
  ) {
    return this.svc.setStatus(a, id, b.status, b.reason);
  }

  @Post(":id/enrollments")
  @RequirePermissions("enrollments.manage")
  async enroll(
    @Auth() a: AuthContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodPipe(z.object({ classId: z.string().uuid() })))
    b: { classId: string },
  ) {
    return { data: await this.svc.enroll(a, id, b.classId) };
  }

  @Delete(":id/enrollments/:classId")
  @HttpCode(204)
  @RequirePermissions("enrollments.manage")
  withdraw(
    @Auth() a: AuthContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Param("classId", ParseUUIDPipe) classId: string,
  ) {
    return this.svc.withdrawEnrollment(a, id, classId);
  }
}
