-- AlterTable
ALTER TABLE "Assignment" ADD COLUMN     "attachmentName" TEXT,
ADD COLUMN     "studentIds" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "ExamResult" ADD COLUMN     "enteredById" TEXT,
ADD COLUMN     "publishedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Examination" ADD COLUMN     "approvedAt" TIMESTAMP(3),
ADD COLUMN     "approvedById" TEXT,
ADD COLUMN     "courseId" TEXT,
ADD COLUMN     "instructionsEn" TEXT,
ADD COLUMN     "instructionsSi" TEXT,
ADD COLUMN     "passMarks" INTEGER,
ADD COLUMN     "resultsAt" TIMESTAMP(3),
ADD COLUMN     "termId" TEXT,
ADD COLUMN     "type" TEXT NOT NULL DEFAULT 'QUIZ';

-- AlterTable
ALTER TABLE "OnlineAttendance" ADD COLUMN     "externalKey" TEXT,
ADD COLUMN     "source" TEXT NOT NULL DEFAULT 'ZOOM';

-- AlterTable
ALTER TABLE "QuestionBank" ADD COLUMN     "isActive" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "modelAnswerSi" TEXT;

-- AlterTable
ALTER TABLE "Submission" ADD COLUMN     "fileName" TEXT,
ADD COLUMN     "history" JSONB,
ADD COLUMN     "markedAt" TIMESTAMP(3),
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Teacher" ADD COLUMN     "zoomUserEmail" TEXT;

-- AlterTable
ALTER TABLE "ZoomMeeting" ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "durationMin" INTEGER,
ADD COLUMN     "hostUser" TEXT,
ADD COLUMN     "isDev" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "recordingPasscode" TEXT,
ADD COLUMN     "recordingUrl" TEXT,
ADD COLUMN     "scheduledFor" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "ExamAccommodation" (
    "id" TEXT NOT NULL,
    "examinationId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "extraMinutes" INTEGER NOT NULL,
    "reason" TEXT,

    CONSTRAINT "ExamAccommodation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Achievement" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "titleEn" TEXT NOT NULL,
    "titleSi" TEXT,
    "description" TEXT,
    "awardedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "awardedById" TEXT NOT NULL,

    CONSTRAINT "Achievement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProgressComment" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "termId" TEXT,
    "classId" TEXT,
    "authorId" TEXT NOT NULL,
    "comment" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProgressComment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ExamAccommodation_examinationId_studentId_key" ON "ExamAccommodation"("examinationId", "studentId");

-- CreateIndex
CREATE INDEX "Achievement_studentId_idx" ON "Achievement"("studentId");

-- CreateIndex
CREATE INDEX "ProgressComment_studentId_termId_idx" ON "ProgressComment"("studentId", "termId");

-- CreateIndex
CREATE UNIQUE INDEX "OnlineAttendance_externalKey_key" ON "OnlineAttendance"("externalKey");

-- AddForeignKey
ALTER TABLE "ExamAccommodation" ADD CONSTRAINT "ExamAccommodation_examinationId_fkey" FOREIGN KEY ("examinationId") REFERENCES "Examination"("id") ON DELETE CASCADE ON UPDATE CASCADE;

