-- Help Center and onboarding (additive only)
CREATE TYPE "HelpStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');
CREATE TYPE "HelpVisibility" AS ENUM ('PUBLIC', 'SIGNED_IN', 'RESTRICTED');
CREATE TYPE "HelpKind" AS ENUM ('ARTICLE', 'FAQ', 'RELEASE_NOTE');

CREATE TABLE "HelpCategory" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "titleEn" TEXT NOT NULL,
    "titleSi" TEXT NOT NULL,
    "descEn" TEXT,
    "descSi" TEXT,
    "icon" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "HelpCategory_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "HelpCategory_slug_key" ON "HelpCategory"("slug");

CREATE TABLE "HelpArticle" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "categoryId" TEXT,
    "kind" "HelpKind" NOT NULL DEFAULT 'ARTICLE',
    "status" "HelpStatus" NOT NULL DEFAULT 'DRAFT',
    "visibility" "HelpVisibility" NOT NULL DEFAULT 'RESTRICTED',
    "roles" TEXT[],
    "permissions" TEXT[],
    "titleEn" TEXT NOT NULL,
    "titleSi" TEXT NOT NULL,
    "summaryEn" TEXT,
    "summarySi" TEXT,
    "bodyEn" TEXT NOT NULL,
    "bodySi" TEXT NOT NULL,
    "tags" TEXT[],
    "keywords" TEXT[],
    "contextKeys" TEXT[],
    "related" TEXT[],
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "publishedAt" TIMESTAMP(3),
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "HelpArticle_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "HelpArticle_slug_key" ON "HelpArticle"("slug");
CREATE INDEX "HelpArticle_status_visibility_idx" ON "HelpArticle"("status", "visibility");
CREATE INDEX "HelpArticle_categoryId_sortOrder_idx" ON "HelpArticle"("categoryId", "sortOrder");
ALTER TABLE "HelpArticle" ADD CONSTRAINT "HelpArticle_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "HelpCategory"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "HelpArticleRevision" (
    "id" TEXT NOT NULL,
    "articleId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "snapshot" JSONB NOT NULL,
    "note" TEXT,
    "authorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "HelpArticleRevision_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "HelpArticleRevision_articleId_version_key" ON "HelpArticleRevision"("articleId", "version");
ALTER TABLE "HelpArticleRevision" ADD CONSTRAINT "HelpArticleRevision_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "HelpArticle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "OnboardingState" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "step" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "OnboardingState_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "OnboardingState_userId_role_key" ON "OnboardingState"("userId", "role");
