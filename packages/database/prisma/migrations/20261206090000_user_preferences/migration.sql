-- CreateTable
CREATE TABLE "UserPreference" (
    "userId" TEXT NOT NULL,
    "theme" TEXT NOT NULL DEFAULT 'light',
    "accentColour" TEXT,
    "sidebarCollapsed" BOOLEAN NOT NULL DEFAULT false,
    "sidebarStyle" TEXT NOT NULL DEFAULT 'brand',
    "density" TEXT NOT NULL DEFAULT 'comfortable',
    "fontScale" INTEGER NOT NULL DEFAULT 100,
    "reducedMotion" BOOLEAN NOT NULL DEFAULT false,
    "radius" TEXT NOT NULL DEFAULT 'medium',
    "tableDensity" TEXT NOT NULL DEFAULT 'comfortable',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserPreference_pkey" PRIMARY KEY ("userId")
);

-- AddForeignKey
ALTER TABLE "UserPreference" ADD CONSTRAINT "UserPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

