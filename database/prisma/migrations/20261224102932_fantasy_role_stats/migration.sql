-- AlterTable
ALTER TABLE "player_matches" ADD COLUMN     "kick_ins_play_on" INTEGER,
ADD COLUMN     "ruck_contests" INTEGER;

-- AlterTable
ALTER TABLE "raw_afl_player_stats" ADD COLUMN     "kick_ins_play_on" INTEGER,
ADD COLUMN     "ruck_contests" INTEGER;
