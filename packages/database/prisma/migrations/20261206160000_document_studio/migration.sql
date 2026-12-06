CREATE TYPE "DocumentTemplateStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');
CREATE TYPE "DocumentIssueStatus" AS ENUM ('ISSUED', 'REVOKED');

CREATE TABLE "DocumentTemplate" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "documentType" TEXT NOT NULL,
  "language" TEXT NOT NULL DEFAULT 'en',
  "status" "DocumentTemplateStatus" NOT NULL DEFAULT 'DRAFT',
  "isDefault" BOOLEAN NOT NULL DEFAULT false,
  "branchId" TEXT,
  "widthMm" DOUBLE PRECISION NOT NULL DEFAULT 210,
  "heightMm" DOUBLE PRECISION NOT NULL DEFAULT 297,
  "orientation" TEXT NOT NULL DEFAULT 'portrait',
  "definition" JSONB NOT NULL,
  "createdById" TEXT NOT NULL,
  "updatedById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "deletedAt" TIMESTAMP(3),
  CONSTRAINT "DocumentTemplate_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "DocumentTemplateVersion" (
  "id" TEXT NOT NULL,
  "templateId" TEXT NOT NULL,
  "version" INTEGER NOT NULL,
  "definition" JSONB NOT NULL,
  "widthMm" DOUBLE PRECISION NOT NULL,
  "heightMm" DOUBLE PRECISION NOT NULL,
  "orientation" TEXT NOT NULL,
  "changeNote" TEXT,
  "createdById" TEXT NOT NULL,
  "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DocumentTemplateVersion_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "DocumentAsset" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "assetType" TEXT NOT NULL,
  "mimeType" TEXT NOT NULL,
  "size" INTEGER NOT NULL,
  "storageKey" TEXT NOT NULL,
  "branchId" TEXT,
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deletedAt" TIMESTAMP(3),
  CONSTRAINT "DocumentAsset_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "DocumentIssue" (
  "id" TEXT NOT NULL,
  "documentType" TEXT NOT NULL,
  "number" TEXT,
  "status" "DocumentIssueStatus" NOT NULL DEFAULT 'ISSUED',
  "verifyCode" TEXT,
  "branchId" TEXT,
  "studentId" TEXT,
  "templateId" TEXT,
  "templateVersionId" TEXT,
  "dataSnapshot" JSONB NOT NULL,
  "issuedById" TEXT NOT NULL,
  "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "revokedAt" TIMESTAMP(3),
  "revokeReason" TEXT,
  CONSTRAINT "DocumentIssue_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "DocumentTemplateVersion_templateId_version_key" ON "DocumentTemplateVersion"("templateId", "version");
CREATE INDEX "DocumentTemplate_branchId_documentType_status_idx" ON "DocumentTemplate"("branchId", "documentType", "status");
CREATE INDEX "DocumentTemplate_documentType_isDefault_idx" ON "DocumentTemplate"("documentType", "isDefault");
CREATE INDEX "DocumentTemplateVersion_templateId_publishedAt_idx" ON "DocumentTemplateVersion"("templateId", "publishedAt");
CREATE INDEX "DocumentAsset_branchId_assetType_idx" ON "DocumentAsset"("branchId", "assetType");
CREATE UNIQUE INDEX "DocumentIssue_verifyCode_key" ON "DocumentIssue"("verifyCode");
CREATE INDEX "DocumentIssue_branchId_documentType_issuedAt_idx" ON "DocumentIssue"("branchId", "documentType", "issuedAt");
CREATE INDEX "DocumentIssue_studentId_documentType_idx" ON "DocumentIssue"("studentId", "documentType");

ALTER TABLE "DocumentTemplate" ADD CONSTRAINT "DocumentTemplate_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "DocumentTemplate" ADD CONSTRAINT "DocumentTemplate_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DocumentTemplate" ADD CONSTRAINT "DocumentTemplate_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DocumentTemplateVersion" ADD CONSTRAINT "DocumentTemplateVersion_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "DocumentTemplate"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DocumentAsset" ADD CONSTRAINT "DocumentAsset_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "DocumentAsset" ADD CONSTRAINT "DocumentAsset_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DocumentIssue" ADD CONSTRAINT "DocumentIssue_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "DocumentIssue" ADD CONSTRAINT "DocumentIssue_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "DocumentIssue" ADD CONSTRAINT "DocumentIssue_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "DocumentTemplate"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "DocumentIssue" ADD CONSTRAINT "DocumentIssue_templateVersionId_fkey" FOREIGN KEY ("templateVersionId") REFERENCES "DocumentTemplateVersion"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "DocumentIssue" ADD CONSTRAINT "DocumentIssue_issuedById_fkey" FOREIGN KEY ("issuedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
