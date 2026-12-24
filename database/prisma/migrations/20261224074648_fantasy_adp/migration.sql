-- CreateTable
CREATE TABLE "fantasy_adp" (
    "season" INTEGER NOT NULL,
    "platform" TEXT NOT NULL,
    "player_id" TEXT NOT NULL,
    "adp" DOUBLE PRECISION NOT NULL,
    "as_of" DATE NOT NULL,

    CONSTRAINT "fantasy_adp_pkey" PRIMARY KEY ("season","platform","player_id","as_of")
);

-- AddForeignKey
ALTER TABLE "fantasy_adp" ADD CONSTRAINT "fantasy_adp_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
