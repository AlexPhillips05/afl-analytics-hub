-- CreateTable
CREATE TABLE "finals_projections" (
    "season" INTEGER NOT NULL,
    "team_id" INTEGER NOT NULL,
    "after_round" INTEGER NOT NULL,
    "source" TEXT NOT NULL,
    "as_of" DATE,
    "simulations" INTEGER NOT NULL,
    "generated_at" TIMESTAMPTZ(6) NOT NULL,
    "p_finals" DOUBLE PRECISION NOT NULL,
    "p_top4" DOUBLE PRECISION NOT NULL,
    "p_last8" DOUBLE PRECISION NOT NULL,
    "p_last6" DOUBLE PRECISION NOT NULL,
    "p_prelim" DOUBLE PRECISION NOT NULL,
    "p_grand_final" DOUBLE PRECISION NOT NULL,
    "p_premier" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "finals_projections_pkey" PRIMARY KEY ("season","after_round","source","team_id")
);

-- AddForeignKey
ALTER TABLE "finals_projections" ADD CONSTRAINT "finals_projections_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
