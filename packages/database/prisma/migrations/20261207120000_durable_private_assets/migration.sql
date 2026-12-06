ALTER TABLE "DocumentAsset"
  ALTER COLUMN "storageKey" DROP NOT NULL,
  ADD COLUMN "data" BYTEA;

CREATE TABLE "StudentPhoto" (
  "studentId" TEXT NOT NULL,
  "data" BYTEA NOT NULL,
  "mimeType" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "StudentPhoto_pkey" PRIMARY KEY ("studentId")
);

ALTER TABLE "StudentPhoto"
  ADD CONSTRAINT "StudentPhoto_studentId_fkey"
  FOREIGN KEY ("studentId") REFERENCES "Student"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
