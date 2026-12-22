-- AlterTable
ALTER TABLE "player_trends" ADD COLUMN     "games_missed" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "last_round" INTEGER,
ADD COLUMN     "prior_games" INTEGER NOT NULL DEFAULT 0;
