-- CreateTable
CREATE TABLE "brownlow_projections" (
    "season" INTEGER NOT NULL,
    "round" INTEGER NOT NULL,
    "source" TEXT NOT NULL,
    "player_id" TEXT NOT NULL,
    "team_id" INTEGER NOT NULL,
    "votes_so_far" DOUBLE PRECISION NOT NULL,
    "expected_total" DOUBLE PRECISION NOT NULL,
    "low" DOUBLE PRECISION NOT NULL,
    "high" DOUBLE PRECISION NOT NULL,
    "p_win" DOUBLE PRECISION,
    "p_top3" DOUBLE PRECISION NOT NULL,
    "ineligible" BOOLEAN NOT NULL,
    "simulations" INTEGER NOT NULL,
    "generated_at" TIMESTAMPTZ(6) NOT NULL,
    "model_version" TEXT NOT NULL,

    CONSTRAINT "brownlow_projections_pkey" PRIMARY KEY ("season","round","source","player_id")
);

-- AddForeignKey
ALTER TABLE "brownlow_projections" ADD CONSTRAINT "brownlow_projections_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "brownlow_projections" ADD CONSTRAINT "brownlow_projections_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
