-- CreateTable
CREATE TABLE "player_trends" (
    "season" INTEGER NOT NULL,
    "after_round" INTEGER NOT NULL,
    "window_games" INTEGER NOT NULL,
    "source" TEXT NOT NULL,
    "player_id" TEXT NOT NULL,
    "team_id" INTEGER NOT NULL,
    "games" INTEGER NOT NULL,
    "season_fp" DOUBLE PRECISION NOT NULL,
    "recent_fp" DOUBLE PRECISION NOT NULL,
    "impact" DOUBLE PRECISION,
    "unusual" DOUBLE PRECISION NOT NULL,
    "drivers" JSONB NOT NULL,
    "measures" JSONB NOT NULL,
    "model_version" TEXT NOT NULL,
    "generated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "player_trends_pkey" PRIMARY KEY ("season","after_round","window_games","source","player_id")
);

-- CreateIndex
CREATE INDEX "player_trends_season_source_after_round_window_games_idx" ON "player_trends"("season", "source", "after_round", "window_games");

-- AddForeignKey
ALTER TABLE "player_trends" ADD CONSTRAINT "player_trends_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "player_trends" ADD CONSTRAINT "player_trends_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
