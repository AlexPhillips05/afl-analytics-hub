-- AlterTable
ALTER TABLE "predictions" ADD COLUMN     "away_lineup" DOUBLE PRECISION,
ADD COLUMN     "home_lineup" DOUBLE PRECISION,
ADD COLUMN     "lineup_notes" JSONB,
ADD COLUMN     "lineup_source" TEXT;
