-- CreateTable
CREATE TABLE "raw_afl_fixture" (
    "id" INTEGER NOT NULL,
    "provider_id" TEXT NOT NULL,
    "season" INTEGER NOT NULL,
    "round_number" INTEGER NOT NULL,
    "round_name" TEXT NOT NULL,
    "round_abbreviation" TEXT NOT NULL,
    "utc_start_time" TIMESTAMPTZ(6) NOT NULL,
    "status" TEXT NOT NULL,
    "home_team" TEXT NOT NULL,
    "away_team" TEXT NOT NULL,
    "venue" TEXT NOT NULL,
    "venue_timezone" TEXT NOT NULL,
    "fetched_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "raw_afl_fixture_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fixtures" (
    "id" TEXT NOT NULL,
    "season" INTEGER NOT NULL,
    "round_number" INTEGER NOT NULL,
    "round_name" TEXT NOT NULL,
    "is_final" BOOLEAN NOT NULL,
    "start_time" TIMESTAMPTZ(6) NOT NULL,
    "time_confirmed" BOOLEAN NOT NULL,
    "local_date" DATE NOT NULL,
    "home_team_id" INTEGER NOT NULL,
    "away_team_id" INTEGER NOT NULL,
    "venue_id" INTEGER,
    "match_id" TEXT,

    CONSTRAINT "fixtures_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "predictions" (
    "fixture_id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "model_version" TEXT NOT NULL,
    "home_elo" DOUBLE PRECISION NOT NULL,
    "away_elo" DOUBLE PRECISION NOT NULL,
    "home_vai" DOUBLE PRECISION NOT NULL,
    "away_vai" DOUBLE PRECISION NOT NULL,
    "tip_team_id" INTEGER NOT NULL,
    "home_win_prob" DOUBLE PRECISION NOT NULL,
    "pred_home_margin" DOUBLE PRECISION NOT NULL,
    "predicted_at" TIMESTAMPTZ(6) NOT NULL,
    "locked_at" TIMESTAMPTZ(6),

    CONSTRAINT "predictions_pkey" PRIMARY KEY ("fixture_id","source")
);

-- CreateTable
CREATE TABLE "elo_current" (
    "team_id" INTEGER NOT NULL,
    "rating" DOUBLE PRECISION NOT NULL,
    "as_of" DATE NOT NULL,
    "config_name" TEXT NOT NULL,

    CONSTRAINT "elo_current_pkey" PRIMARY KEY ("team_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "raw_afl_fixture_provider_id_key" ON "raw_afl_fixture"("provider_id");

-- CreateIndex
CREATE UNIQUE INDEX "fixtures_match_id_key" ON "fixtures"("match_id");

-- CreateIndex
CREATE INDEX "fixtures_season_round_number_idx" ON "fixtures"("season", "round_number");

-- AddForeignKey
ALTER TABLE "fixtures" ADD CONSTRAINT "fixtures_home_team_id_fkey" FOREIGN KEY ("home_team_id") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fixtures" ADD CONSTRAINT "fixtures_away_team_id_fkey" FOREIGN KEY ("away_team_id") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fixtures" ADD CONSTRAINT "fixtures_venue_id_fkey" FOREIGN KEY ("venue_id") REFERENCES "venues"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fixtures" ADD CONSTRAINT "fixtures_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "matches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_fixture_id_fkey" FOREIGN KEY ("fixture_id") REFERENCES "fixtures"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_tip_team_id_fkey" FOREIGN KEY ("tip_team_id") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "elo_current" ADD CONSTRAINT "elo_current_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
