import { Module } from "@nestjs/common";
import { APP_FILTER, APP_GUARD } from "@nestjs/core";
import { JwtModule } from "@nestjs/jwt";
import { ThrottlerModule } from "@nestjs/throttler";
import { AllExceptionsFilter, AuthGuard, PrismaService } from "./common/core";
import { AccessService } from "./common/access.service";
import { VisitorThrottlerGuard } from "./common/client-ip";
import { AuthController } from "./modules/auth/auth.controller";
import { ProfileController } from "./modules/auth/profile.controller";
import { AuthService } from "./modules/auth/auth.service";
import { StudentsController } from "./modules/students/students.controller";
import { StudentsService } from "./modules/students/students.service";
import {
  RecordsController,
  IdCardsController,
} from "./modules/portal/records.controller";
import { BackupController } from "./modules/portal/backup.controller";
import { NotificationsController } from "./modules/notifications/notifications.controller";
import { NotificationStreamController } from "./modules/notifications/stream.controller";
import { AttendanceController } from "./modules/attendance/attendance.controller";
import { AttendanceService } from "./modules/attendance/attendance.service";
import { VisitsController } from "./modules/visits/visits.controller";
import { VisitsService } from "./modules/visits/visits.service";
import { ClassesController } from "./modules/academics/classes.controller";
import { ClassPictureController } from "./modules/academics/class-picture.controller";
import { TeacherPhotoController } from "./modules/academics/teacher-photo.controller";
import { ClassesService } from "./modules/academics/classes.service";
import { ReferenceController } from "./modules/academics/reference.controller";
import {
  PublicController,
  MeController,
  AdminController,
} from "./modules/portal/portal.controller";
import { FinanceController } from "./modules/finance/finance.controller";
import { FinanceService } from "./modules/finance/finance.service";
import { LmsController } from "./modules/lms/lms.controller";
import { ZoomController } from "./modules/zoom/zoom.controller";
import { ZoomService } from "./modules/zoom/zoom.service";
import { ExamsController } from "./modules/exams/exams.controller";
import { ExamsService } from "./modules/exams/exams.service";
import { HealthController } from "./modules/health/health.controller";
import { AssignmentsController } from "./modules/assignments/assignments.controller";
import { UiController } from "./modules/portal/ui.controller";
import { AccessAdminController } from "./modules/portal/admin.controller";
import { CommunicationController } from "./modules/portal/communication.controller";
import { SettingsController } from "./modules/portal/settings.controller";
import { SiteContentController } from "./modules/portal/site-content.controller";
import { StorageController } from "./modules/portal/storage.controller";
import { SupportController } from "./modules/portal/support.controller";
import { DocumentsController } from "./modules/documents/documents.controller";
import { HelpController } from "./modules/help/help.controller";

@Module({
  imports: [
    JwtModule.register({
      global: true,
      secret: process.env.JWT_SECRET,
      signOptions: { issuer: "skh-api", audience: "skh" },
      verifyOptions: { issuer: "skh-api", audience: "skh" },
    }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 300 }]),
  ],
  controllers: [
    HealthController,
    AuthController,
    ProfileController,
    StudentsController,
    AttendanceController,
    VisitsController,
    NotificationStreamController,
    NotificationsController,
    ReferenceController,
    ClassesController,
    TeacherPhotoController,
    ClassPictureController,
    PublicController,
    MeController,
    AdminController,
    FinanceController,
    LmsController,
    ZoomController,
    ExamsController,
    AssignmentsController,
    UiController,
    AccessAdminController,
    CommunicationController,
    SettingsController,
    SiteContentController,
    StorageController,
    SupportController,
    DocumentsController,
    BackupController,
    RecordsController,
    IdCardsController,
    HelpController,
  ],
  providers: [
    PrismaService,
    AccessService,
    AuthService,
    StudentsService,
    AttendanceService,
    VisitsService,
    ClassesService,
    FinanceService,
    ZoomService,
    ExamsService,
    { provide: APP_GUARD, useClass: VisitorThrottlerGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}
