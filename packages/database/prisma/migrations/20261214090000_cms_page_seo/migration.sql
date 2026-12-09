-- Per-page SEO metadata and hero image for CMS pages. Additive, nullable.
ALTER TABLE "CmsPage" ADD COLUMN "seoTitleEn" TEXT, ADD COLUMN "seoTitleSi" TEXT, ADD COLUMN "seoDescEn" TEXT, ADD COLUMN "seoDescSi" TEXT, ADD COLUMN "heroImage" TEXT;
