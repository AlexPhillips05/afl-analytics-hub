-- DropIndex
DROP INDEX "raw_fantasy_position_lists_season_idx";

-- AlterTable
ALTER TABLE "raw_fantasy_position_lists" ADD COLUMN     "after_round" INTEGER NOT NULL DEFAULT -1,
ADD COLUMN     "old_positions" TEXT;

-- CreateTable
CREATE TABLE "raw_afl_injury_list" (
    "id" SERIAL NOT NULL,
    "updated_date" DATE NOT NULL,
    "source" TEXT NOT NULL,
    "table_index" INTEGER NOT NULL,
    "club_hint" TEXT,
    "player_name" TEXT NOT NULL,
    "injury" TEXT NOT NULL,
    "estimated_return" TEXT NOT NULL,
    "fetched_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "raw_afl_injury_list_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "injury_reports" (
    "season" INTEGER NOT NULL,
    "updated_date" DATE NOT NULL,
    "player_id" TEXT NOT NULL,
    "team_id" INTEGER NOT NULL,
    "injury" TEXT NOT NULL,
    "estimated_return" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "weeks_lo" INTEGER,
    "weeks_hi" INTEGER,
    "source" TEXT NOT NULL,

    CONSTRAINT "injury_reports_pkey" PRIMARY KEY ("updated_date","player_id")
);

-- CreateIndex
CREATE INDEX "raw_afl_injury_list_updated_date_idx" ON "raw_afl_injury_list"("updated_date");

-- CreateIndex
CREATE INDEX "injury_reports_season_updated_date_idx" ON "injury_reports"("season", "updated_date");

-- CreateIndex
CREATE INDEX "raw_fantasy_position_lists_season_after_round_idx" ON "raw_fantasy_position_lists"("season", "after_round");

-- AddForeignKey
ALTER TABLE "injury_reports" ADD CONSTRAINT "injury_reports_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "injury_reports" ADD CONSTRAINT "injury_reports_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
