-- Additive only: new one-off session types and an optional note.
ALTER TYPE "SessionKind" ADD VALUE IF NOT EXISTS 'EXTRA';
ALTER TYPE "SessionKind" ADD VALUE IF NOT EXISTS 'MAKEUP';
ALTER TYPE "SessionKind" ADD VALUE IF NOT EXISTS 'EXAM';
ALTER TABLE "ClassSession" ADD COLUMN IF NOT EXISTS "note" TEXT;
