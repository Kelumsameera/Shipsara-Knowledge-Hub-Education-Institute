-- Durable (S3-compatible) video storage and resumable multipart uploads. Additive only.
ALTER TABLE "VideoAsset" ADD COLUMN "storage" TEXT NOT NULL DEFAULT 'local', ADD COLUMN "uploadId" TEXT, ADD COLUMN "pendingLessonId" TEXT, ADD COLUMN "uploadedById" TEXT, ADD COLUMN "originalName" TEXT;
CREATE INDEX "VideoAsset_status_createdAt_idx" ON "VideoAsset"("status", "createdAt");
