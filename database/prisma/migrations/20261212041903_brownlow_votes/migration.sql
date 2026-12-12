-- CreateTable
CREATE TABLE "raw_afl_player_stats" (
    "id" SERIAL NOT NULL,
    "provider_id" TEXT NOT NULL,
    "season" INTEGER NOT NULL,
    "round_number" INTEGER NOT NULL,
    "round_name" TEXT NOT NULL,
    "utc_start_time" TIMESTAMPTZ(6) NOT NULL,
    "home_team" TEXT NOT NULL,
    "away_team" TEXT NOT NULL,
    "team" TEXT NOT NULL,
    "player_id" TEXT NOT NULL,
    "given_name" TEXT NOT NULL,
    "surname" TEXT NOT NULL,
    "jumper_number" INTEGER,
    "position" TEXT,
    "captain" BOOLEAN,
    "time_on_ground" INTEGER,
    "kicks" INTEGER,
    "handballs" INTEGER,
    "disposals" INTEGER,
    "marks" INTEGER,
    "contested_marks" INTEGER,
    "tackles" INTEGER,
    "goals" INTEGER,
    "behinds" INTEGER,
    "goal_assists" INTEGER,
    "score_involvements" INTEGER,
    "clearances" INTEGER,
    "centre_clearances" INTEGER,
    "stoppage_clearances" INTEGER,
    "contested_possessions" INTEGER,
    "uncontested_possessions" INTEGER,
    "hitouts" INTEGER,
    "kick_ins" INTEGER,
    "intercept_marks" INTEGER,
    "intercepts" INTEGER,
    "spoils" INTEGER,
    "metres_gained" INTEGER,
    "inside_50s" INTEGER,
    "centre_bounce_attendances" INTEGER,
    "frees_for" INTEGER,
    "frees_against" INTEGER,
    "rating_points" DOUBLE PRECISION,
    "fantasy_points" INTEGER,
    "fetched_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "raw_afl_player_stats_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "raw_coaches_votes" (
    "id" SERIAL NOT NULL,
    "season" INTEGER NOT NULL,
    "round_index" INTEGER NOT NULL,
    "home_team" TEXT NOT NULL,
    "away_team" TEXT NOT NULL,
    "player_name" TEXT NOT NULL,
    "coaches_votes" DOUBLE PRECISION NOT NULL,
    "fetched_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "raw_coaches_votes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "players" (
    "id" TEXT NOT NULL,
    "given_name" TEXT NOT NULL,
    "surname" TEXT NOT NULL,

    CONSTRAINT "players_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "player_matches" (
    "match_id" TEXT NOT NULL,
    "player_id" TEXT NOT NULL,
    "team_id" INTEGER NOT NULL,
    "position" TEXT,
    "captain" BOOLEAN,
    "time_on_ground" INTEGER,
    "kicks" INTEGER,
    "handballs" INTEGER,
    "disposals" INTEGER,
    "marks" INTEGER,
    "contested_marks" INTEGER,
    "tackles" INTEGER,
    "goals" INTEGER,
    "behinds" INTEGER,
    "goal_assists" INTEGER,
    "score_involvements" INTEGER,
    "clearances" INTEGER,
    "centre_clearances" INTEGER,
    "stoppage_clearances" INTEGER,
    "contested_possessions" INTEGER,
    "uncontested_possessions" INTEGER,
    "hitouts" INTEGER,
    "kick_ins" INTEGER,
    "intercept_marks" INTEGER,
    "intercepts" INTEGER,
    "spoils" INTEGER,
    "metres_gained" INTEGER,
    "inside_50s" INTEGER,
    "centre_bounce_attendances" INTEGER,
    "frees_for" INTEGER,
    "frees_against" INTEGER,
    "rating_points" DOUBLE PRECISION,
    "fantasy_points" INTEGER,
    "coaches_votes" INTEGER,
    "brownlow_votes" INTEGER,

    CONSTRAINT "player_matches_pkey" PRIMARY KEY ("match_id","player_id")
);

-- CreateTable
CREATE TABLE "brownlow_estimates" (
    "fixture_id" TEXT NOT NULL,
    "player_id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "p3" DOUBLE PRECISION NOT NULL,
    "p2" DOUBLE PRECISION NOT NULL,
    "p1" DOUBLE PRECISION NOT NULL,
    "expected_votes" DOUBLE PRECISION NOT NULL,
    "model_version" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "brownlow_estimates_pkey" PRIMARY KEY ("fixture_id","player_id","source")
);

-- CreateIndex
CREATE INDEX "raw_afl_player_stats_season_idx" ON "raw_afl_player_stats"("season");

-- CreateIndex
CREATE INDEX "raw_coaches_votes_season_round_index_idx" ON "raw_coaches_votes"("season", "round_index");

-- CreateIndex
CREATE INDEX "player_matches_player_id_idx" ON "player_matches"("player_id");

-- AddForeignKey
ALTER TABLE "player_matches" ADD CONSTRAINT "player_matches_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "matches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "player_matches" ADD CONSTRAINT "player_matches_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "player_matches" ADD CONSTRAINT "player_matches_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "brownlow_estimates" ADD CONSTRAINT "brownlow_estimates_fixture_id_fkey" FOREIGN KEY ("fixture_id") REFERENCES "fixtures"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "brownlow_estimates" ADD CONSTRAINT "brownlow_estimates_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
