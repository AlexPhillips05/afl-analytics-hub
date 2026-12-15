-- CreateTable
CREATE TABLE "raw_afl_lineups" (
    "id" SERIAL NOT NULL,
    "provider_id" TEXT NOT NULL,
    "season" INTEGER NOT NULL,
    "round_number" INTEGER NOT NULL,
    "team" TEXT NOT NULL,
    "player_id" TEXT NOT NULL,
    "given_name" TEXT NOT NULL,
    "surname" TEXT NOT NULL,
    "position" TEXT,
    "team_status" TEXT,
    "fetched_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "raw_afl_lineups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fantasy_estimates" (
    "fixture_id" TEXT NOT NULL,
    "player_id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "position" TEXT,
    "expected_tog" DOUBLE PRECISION NOT NULL,
    "kicks" DOUBLE PRECISION NOT NULL,
    "handballs" DOUBLE PRECISION NOT NULL,
    "marks" DOUBLE PRECISION NOT NULL,
    "tackles" DOUBLE PRECISION NOT NULL,
    "frees_for" DOUBLE PRECISION NOT NULL,
    "frees_against" DOUBLE PRECISION NOT NULL,
    "hitouts" DOUBLE PRECISION NOT NULL,
    "goals" DOUBLE PRECISION NOT NULL,
    "behinds" DOUBLE PRECISION NOT NULL,
    "expected_score" DOUBLE PRECISION NOT NULL,
    "p10" DOUBLE PRECISION NOT NULL,
    "p50" DOUBLE PRECISION NOT NULL,
    "p90" DOUBLE PRECISION NOT NULL,
    "model_version" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fantasy_estimates_pkey" PRIMARY KEY ("fixture_id","player_id","source")
);

-- AddForeignKey
ALTER TABLE "fantasy_estimates" ADD CONSTRAINT "fantasy_estimates_fixture_id_fkey" FOREIGN KEY ("fixture_id") REFERENCES "fixtures"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fantasy_estimates" ADD CONSTRAINT "fantasy_estimates_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
