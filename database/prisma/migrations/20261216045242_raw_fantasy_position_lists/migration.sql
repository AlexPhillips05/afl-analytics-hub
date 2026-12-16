-- CreateTable
CREATE TABLE "raw_fantasy_position_lists" (
    "id" SERIAL NOT NULL,
    "season" INTEGER NOT NULL,
    "player_name" TEXT NOT NULL,
    "club" TEXT NOT NULL,
    "positions" TEXT NOT NULL,
    "source_url" TEXT NOT NULL,
    "fetched_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "raw_fantasy_position_lists_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "raw_fantasy_position_lists_season_idx" ON "raw_fantasy_position_lists"("season");
