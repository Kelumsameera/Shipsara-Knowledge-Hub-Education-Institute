CREATE TYPE "CourseStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');

ALTER TABLE "Course"
  ADD COLUMN "shortDescriptionEn" TEXT,
  ADD COLUMN "shortDescriptionSi" TEXT,
  ADD COLUMN "fullDescriptionEn" TEXT,
  ADD COLUMN "fullDescriptionSi" TEXT,
  ADD COLUMN "category" TEXT,
  ADD COLUMN "coverKey" TEXT,
  ADD COLUMN "courseFee" INTEGER,
  ADD COLUMN "registrationFee" INTEGER,
  ADD COLUMN "durationTextEn" TEXT,
  ADD COLUMN "durationTextSi" TEXT,
  ADD COLUMN "ageRange" TEXT,
  ADD COLUMN "targetAudienceEn" TEXT,
  ADD COLUMN "targetAudienceSi" TEXT,
  ADD COLUMN "entryRequirementsEn" TEXT,
  ADD COLUMN "entryRequirementsSi" TEXT,
  ADD COLUMN "objectivesEn" JSONB,
  ADD COLUMN "objectivesSi" JSONB,
  ADD COLUMN "syllabusEn" JSONB,
  ADD COLUMN "syllabusSi" JSONB,
  ADD COLUMN "deliveryModes" JSONB,
  ADD COLUMN "association" TEXT,
  ADD COLUMN "certificatesApplicable" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "assignmentsAvailable" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "examinationsAvailable" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "recordedLessonsAvailable" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "enrollmentOpen" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "isFeatured" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "seoTitleEn" TEXT,
  ADD COLUMN "seoTitleSi" TEXT,
  ADD COLUMN "seoDescriptionEn" TEXT,
  ADD COLUMN "seoDescriptionSi" TEXT,
  ADD COLUMN "status" "CourseStatus" NOT NULL DEFAULT 'DRAFT';

UPDATE "Course" SET "status" = 'PUBLISHED' WHERE "isPublished" = true;

CREATE TABLE "CourseTeacher" (
  "courseId" TEXT NOT NULL,
  "teacherId" TEXT NOT NULL,
  CONSTRAINT "CourseTeacher_pkey" PRIMARY KEY ("courseId","teacherId"),
  CONSTRAINT "CourseTeacher_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "CourseTeacher_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "Teacher"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "CourseGrade" (
  "courseId" TEXT NOT NULL,
  "gradeId" TEXT NOT NULL,
  CONSTRAINT "CourseGrade_pkey" PRIMARY KEY ("courseId","gradeId"),
  CONSTRAINT "CourseGrade_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "CourseGrade_gradeId_fkey" FOREIGN KEY ("gradeId") REFERENCES "Grade"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "StudentCourseInterest" (
  "id" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "courseId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StudentCourseInterest_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "StudentCourseInterest_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "StudentCourseInterest_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "StudentCourseInterest_studentId_courseId_key" ON "StudentCourseInterest"("studentId","courseId");
CREATE INDEX "StudentCourseInterest_courseId_idx" ON "StudentCourseInterest"("courseId");
