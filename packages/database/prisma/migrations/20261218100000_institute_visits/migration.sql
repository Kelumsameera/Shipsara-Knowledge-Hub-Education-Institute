-- Institute visits & presence. Additive only: new enums, tables, indexes and the default visit purposes.
-- One physical/self-study visit is independent of class attendance; a visit may contain several activities.

CREATE TYPE "VisitStatus" AS ENUM ('ACTIVE', 'CLOSED', 'CANCELLED');
CREATE TYPE "VisitSource" AS ENUM ('QR_DIGITAL', 'QR_CARD', 'MANUAL_ID', 'TERMINAL', 'CORRECTION', 'OFFLINE_SYNC', 'SYSTEM');
CREATE TYPE "VisitEventType" AS ENUM ('CHECK_IN', 'CHECK_OUT', 'ACTIVITY_CHANGED', 'CORRECTION', 'AUTO_CLOSED', 'NOTE', 'CANCELLED');

CREATE TABLE "VisitType" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "nameSi" TEXT NOT NULL,
    "descriptionEn" TEXT,
    "descriptionSi" TEXT,
    "colour" TEXT,
    "isSystem" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "VisitType_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Visit" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "visitTypeId" TEXT NOT NULL,
    "status" "VisitStatus" NOT NULL DEFAULT 'ACTIVE',
    "checkedInAt" TIMESTAMP(3) NOT NULL,
    "checkedOutAt" TIMESTAMP(3),
    "durationMinutes" INTEGER,
    "checkInSource" "VisitSource" NOT NULL,
    "checkOutSource" "VisitSource",
    "checkInById" TEXT,
    "checkOutById" TEXT,
    "classroomId" TEXT,
    "location" TEXT,
    "note" TEXT,
    "sessionId" TEXT,
    "closedBySystem" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Visit_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "VisitActivity" (
    "id" TEXT NOT NULL,
    "visitId" TEXT NOT NULL,
    "visitTypeId" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "endedAt" TIMESTAMP(3),
    "note" TEXT,
    "staffId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "VisitActivity_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "VisitEvent" (
    "id" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "visitId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "type" "VisitEventType" NOT NULL,
    "source" "VisitSource" NOT NULL,
    "visitTypeId" TEXT,
    "at" TIMESTAMP(3) NOT NULL,
    "recordedById" TEXT,
    "reason" TEXT,
    "serverReceivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "VisitEvent_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "VisitType_code_key" ON "VisitType"("code");
CREATE INDEX "VisitType_isActive_sortOrder_idx" ON "VisitType"("isActive", "sortOrder");
CREATE INDEX "Visit_studentId_checkedInAt_idx" ON "Visit"("studentId", "checkedInAt");
CREATE INDEX "Visit_branchId_checkedInAt_idx" ON "Visit"("branchId", "checkedInAt");
CREATE INDEX "Visit_status_checkedInAt_idx" ON "Visit"("status", "checkedInAt");
CREATE INDEX "Visit_visitTypeId_checkedInAt_idx" ON "Visit"("visitTypeId", "checkedInAt");
-- A student can only be inside once: a repeated check-in cannot create a second active visit.
CREATE UNIQUE INDEX "Visit_one_active_per_student" ON "Visit"("studentId") WHERE "status" = 'ACTIVE';
CREATE INDEX "VisitActivity_visitId_startedAt_idx" ON "VisitActivity"("visitId", "startedAt");
CREATE INDEX "VisitActivity_visitTypeId_startedAt_idx" ON "VisitActivity"("visitTypeId", "startedAt");
CREATE UNIQUE INDEX "VisitEvent_idempotencyKey_key" ON "VisitEvent"("idempotencyKey");
CREATE INDEX "VisitEvent_visitId_at_idx" ON "VisitEvent"("visitId", "at");
CREATE INDEX "VisitEvent_studentId_at_idx" ON "VisitEvent"("studentId", "at");

ALTER TABLE "Visit" ADD CONSTRAINT "Visit_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Visit" ADD CONSTRAINT "Visit_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Visit" ADD CONSTRAINT "Visit_visitTypeId_fkey" FOREIGN KEY ("visitTypeId") REFERENCES "VisitType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Visit" ADD CONSTRAINT "Visit_classroomId_fkey" FOREIGN KEY ("classroomId") REFERENCES "Classroom"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Visit" ADD CONSTRAINT "Visit_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "ClassSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Visit" ADD CONSTRAINT "Visit_checkInById_fkey" FOREIGN KEY ("checkInById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Visit" ADD CONSTRAINT "Visit_checkOutById_fkey" FOREIGN KEY ("checkOutById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "VisitActivity" ADD CONSTRAINT "VisitActivity_visitId_fkey" FOREIGN KEY ("visitId") REFERENCES "Visit"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "VisitActivity" ADD CONSTRAINT "VisitActivity_visitTypeId_fkey" FOREIGN KEY ("visitTypeId") REFERENCES "VisitType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "VisitEvent" ADD CONSTRAINT "VisitEvent_visitId_fkey" FOREIGN KEY ("visitId") REFERENCES "Visit"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "VisitEvent" ADD CONSTRAINT "VisitEvent_visitTypeId_fkey" FOREIGN KEY ("visitTypeId") REFERENCES "VisitType"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Default purposes. The institute may rename or deactivate them; codes stay stable.
INSERT INTO "VisitType" ("id", "code", "nameEn", "nameSi", "isSystem", "isActive", "sortOrder", "updatedAt") VALUES
  ('3f0a1b2c-0001-4a00-8000-000000000001', 'REGULAR_CLASS', 'Regular class', 'සාමාන්‍ය පන්තිය', true, true, 10, CURRENT_TIMESTAMP),
  ('3f0a1b2c-0002-4a00-8000-000000000002', 'PRACTICAL', 'Practical session', 'ප්‍රායෝගික සැසිය', true, true, 20, CURRENT_TIMESTAMP),
  ('3f0a1b2c-0003-4a00-8000-000000000003', 'COMPUTER_LAB', 'Computer lab', 'පරිගණක විද්‍යාගාරය', true, true, 30, CURRENT_TIMESTAMP),
  ('3f0a1b2c-0004-4a00-8000-000000000004', 'SELF_STUDY', 'Self study', 'ස්වයං අධ්‍යයනය', true, true, 40, CURRENT_TIMESTAMP),
  ('3f0a1b2c-0005-4a00-8000-000000000005', 'REVISION', 'Revision', 'පුනරීක්ෂණය', true, true, 50, CURRENT_TIMESTAMP),
  ('3f0a1b2c-0006-4a00-8000-000000000006', 'GROUP_STUDY', 'Group study', 'කණ්ඩායම් අධ්‍යයනය', true, true, 60, CURRENT_TIMESTAMP),
  ('3f0a1b2c-0007-4a00-8000-000000000007', 'ASSIGNMENT', 'Assignment completion', 'පැවරුම් සම්පූර්ණ කිරීම', true, true, 70, CURRENT_TIMESTAMP),
  ('3f0a1b2c-0008-4a00-8000-000000000008', 'EXAMINATION', 'Examination', 'විභාගය', true, true, 80, CURRENT_TIMESTAMP),
  ('3f0a1b2c-0009-4a00-8000-000000000009', 'WORKSHOP', 'Workshop', 'වැඩමුළුව', true, true, 90, CURRENT_TIMESTAMP),
  ('3f0a1b2c-000a-4a00-8000-00000000000a', 'OTHER', 'Other', 'වෙනත්', true, true, 100, CURRENT_TIMESTAMP)
ON CONFLICT ("code") DO NOTHING;

CREATE UNIQUE INDEX "VisitActivity_one_open" ON "VisitActivity"("visitId") WHERE "endedAt" IS NULL;
ALTER TABLE "VisitActivity" ADD CONSTRAINT "VisitActivity_time_order" CHECK ("endedAt" IS NULL OR "endedAt" >= "startedAt");
ALTER TABLE "Visit" ADD CONSTRAINT "Visit_time_order" CHECK (
  ("checkedOutAt" IS NULL OR "checkedOutAt" > "checkedInAt") AND
  ("status" <> 'ACTIVE' OR "checkedOutAt" IS NULL) AND
  ("status" <> 'CLOSED' OR "checkedOutAt" IS NOT NULL)
);
