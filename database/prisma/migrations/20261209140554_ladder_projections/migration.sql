-- CreateTable
CREATE TABLE "ladder_projections" (
    "season" INTEGER NOT NULL,
    "team_id" INTEGER NOT NULL,
    "as_of" DATE,
    "simulations" INTEGER NOT NULL,
    "generated_at" TIMESTAMPTZ(6) NOT NULL,
    "expected_wins" DOUBLE PRECISION NOT NULL,
    "expected_points" DOUBLE PRECISION NOT NULL,
    "expected_percentage" DOUBLE PRECISION NOT NULL,
    "p_finals" DOUBLE PRECISION NOT NULL,
    "p_top4" DOUBLE PRECISION NOT NULL,
    "p_first" DOUBLE PRECISION NOT NULL,
    "positions" DOUBLE PRECISION[],

    CONSTRAINT "ladder_projections_pkey" PRIMARY KEY ("season","team_id")
);

-- AddForeignKey
ALTER TABLE "ladder_projections" ADD CONSTRAINT "ladder_projections_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
