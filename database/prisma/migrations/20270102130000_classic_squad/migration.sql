-- CreateTable
CREATE TABLE "fantasy_classic_magic" (
    "season" INTEGER NOT NULL,
    "after_round" INTEGER NOT NULL,
    "round" INTEGER NOT NULL,
    "magic" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "fantasy_classic_magic_pkey" PRIMARY KEY ("season","after_round","round")
);

-- CreateTable
CREATE TABLE "fantasy_named_chances" (
    "season" INTEGER NOT NULL,
    "round" INTEGER NOT NULL,
    "player_id" TEXT NOT NULL,
    "team_id" INTEGER NOT NULL,
    "chance" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "fantasy_named_chances_pkey" PRIMARY KEY ("season","round","player_id")
);

-- AddForeignKey
ALTER TABLE "fantasy_named_chances" ADD CONSTRAINT "fantasy_named_chances_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fantasy_named_chances" ADD CONSTRAINT "fantasy_named_chances_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
