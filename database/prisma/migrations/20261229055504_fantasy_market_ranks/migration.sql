-- CreateTable
CREATE TABLE "fantasy_market_ranks" (
    "season" INTEGER NOT NULL,
    "source" TEXT NOT NULL,
    "as_of" DATE NOT NULL,
    "player_id" TEXT NOT NULL,
    "rank" INTEGER NOT NULL,

    CONSTRAINT "fantasy_market_ranks_pkey" PRIMARY KEY ("season","source","as_of","player_id")
);

-- AddForeignKey
ALTER TABLE "fantasy_market_ranks" ADD CONSTRAINT "fantasy_market_ranks_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
