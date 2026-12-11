-- CreateTable
CREATE TABLE "rating_scale" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "points_per_elo" DOUBLE PRECISION NOT NULL,
    "source" TEXT NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "rating_scale_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "elo_season_ratings" (
    "season" INTEGER NOT NULL,
    "team_id" INTEGER NOT NULL,
    "rating" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "elo_season_ratings_pkey" PRIMARY KEY ("season","team_id")
);

-- AddForeignKey
ALTER TABLE "elo_season_ratings" ADD CONSTRAINT "elo_season_ratings_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
