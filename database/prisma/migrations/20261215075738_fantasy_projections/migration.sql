-- AlterTable
ALTER TABLE "players" ADD COLUMN     "date_of_birth" DATE,
ADD COLUMN     "debut_year" INTEGER,
ADD COLUMN     "draft_year" INTEGER;

-- CreateTable
CREATE TABLE "raw_afl_squads" (
    "id" SERIAL NOT NULL,
    "provider_id" TEXT NOT NULL,
    "team" TEXT NOT NULL,
    "season" INTEGER NOT NULL,
    "given_name" TEXT NOT NULL,
    "surname" TEXT NOT NULL,
    "date_of_birth" DATE,
    "draft_year" INTEGER,
    "debut_year" INTEGER,
    "afl_position" TEXT,
    "jumper_number" INTEGER,
    "fetched_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "raw_afl_squads_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "raw_afl_fantasy_players" (
    "id" SERIAL NOT NULL,
    "fantasy_id" INTEGER NOT NULL,
    "given_name" TEXT NOT NULL,
    "surname" TEXT NOT NULL,
    "squad" TEXT,
    "positions" TEXT,
    "status" TEXT,
    "cost" INTEGER,
    "proj_avg" DOUBLE PRECISION,
    "adp" DOUBLE PRECISION,
    "owned_by" DOUBLE PRECISION,
    "games_played" INTEGER,
    "avg_points" DOUBLE PRECISION,
    "fetched_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "raw_afl_fantasy_players_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "club_lists" (
    "season" INTEGER NOT NULL,
    "team_id" INTEGER NOT NULL,
    "player_id" TEXT NOT NULL,

    CONSTRAINT "club_lists_pkey" PRIMARY KEY ("season","team_id","player_id")
);

-- CreateTable
CREATE TABLE "fantasy_positions" (
    "season" INTEGER NOT NULL,
    "from_round" INTEGER NOT NULL,
    "player_id" TEXT NOT NULL,
    "positions" TEXT[],
    "fallback" BOOLEAN NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fantasy_positions_pkey" PRIMARY KEY ("season","from_round","player_id")
);

-- CreateTable
CREATE TABLE "fantasy_benchmarks" (
    "season" INTEGER NOT NULL,
    "round" INTEGER NOT NULL,
    "player_id" TEXT NOT NULL,
    "proj_avg" DOUBLE PRECISION,
    "status" TEXT,
    "cost" INTEGER,
    "adp" DOUBLE PRECISION,
    "owned_by" DOUBLE PRECISION,
    "fetched_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fantasy_benchmarks_pkey" PRIMARY KEY ("season","round","player_id")
);

-- CreateTable
CREATE TABLE "fantasy_season_projections" (
    "season" INTEGER NOT NULL,
    "after_round" INTEGER NOT NULL,
    "source" TEXT NOT NULL,
    "player_id" TEXT NOT NULL,
    "team_id" INTEGER NOT NULL,
    "games_so_far" INTEGER NOT NULL,
    "avg_so_far" DOUBLE PRECISION,
    "expected_games_remaining" DOUBLE PRECISION NOT NULL,
    "expected_rest_avg" DOUBLE PRECISION,
    "expected_season_avg" DOUBLE PRECISION,
    "expected_season_total" DOUBLE PRECISION NOT NULL,
    "season_avg_p10" DOUBLE PRECISION,
    "season_avg_p90" DOUBLE PRECISION,
    "season_total_p10" DOUBLE PRECISION NOT NULL,
    "season_total_p90" DOUBLE PRECISION NOT NULL,
    "chance_next" DOUBLE PRECISION,
    "remaining_rounds" INTEGER NOT NULL,
    "simulations" INTEGER NOT NULL,
    "model_version" TEXT NOT NULL,
    "generated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fantasy_season_projections_pkey" PRIMARY KEY ("season","after_round","source","player_id")
);

-- CreateTable
CREATE TABLE "fantasy_round_projections" (
    "season" INTEGER NOT NULL,
    "round" INTEGER NOT NULL,
    "player_id" TEXT NOT NULL,
    "team_id" INTEGER NOT NULL,
    "fixture_id" TEXT,
    "opponent_id" INTEGER,
    "chance_of_playing" DOUBLE PRECISION NOT NULL,
    "expected_score" DOUBLE PRECISION,
    "score_sd" DOUBLE PRECISION,
    "generated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fantasy_round_projections_pkey" PRIMARY KEY ("season","round","player_id")
);

-- CreateIndex
CREATE INDEX "raw_afl_squads_season_idx" ON "raw_afl_squads"("season");

-- CreateIndex
CREATE INDEX "club_lists_season_player_id_idx" ON "club_lists"("season", "player_id");

-- AddForeignKey
ALTER TABLE "club_lists" ADD CONSTRAINT "club_lists_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "club_lists" ADD CONSTRAINT "club_lists_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fantasy_positions" ADD CONSTRAINT "fantasy_positions_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fantasy_benchmarks" ADD CONSTRAINT "fantasy_benchmarks_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fantasy_season_projections" ADD CONSTRAINT "fantasy_season_projections_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fantasy_season_projections" ADD CONSTRAINT "fantasy_season_projections_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fantasy_round_projections" ADD CONSTRAINT "fantasy_round_projections_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fantasy_round_projections" ADD CONSTRAINT "fantasy_round_projections_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
