-- CreateTable
CREATE TABLE "raw_draft_picks" (
    "id" SERIAL NOT NULL,
    "year" INTEGER NOT NULL,
    "section" TEXT NOT NULL,
    "pick" INTEGER,
    "player_name" TEXT NOT NULL,
    "club" TEXT NOT NULL,
    "fetched_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "raw_draft_picks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "player_drafts" (
    "player_id" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "pick" INTEGER,

    CONSTRAINT "player_drafts_pkey" PRIMARY KEY ("player_id","year","kind")
);

-- CreateTable
CREATE TABLE "raw_other_competition_stats" (
    "id" SERIAL NOT NULL,
    "competition" TEXT NOT NULL,
    "season" INTEGER NOT NULL,
    "provider_id" TEXT NOT NULL,
    "player_id" TEXT NOT NULL,
    "time_on_ground" DOUBLE PRECISION,
    "kicks" INTEGER,
    "handballs" INTEGER,
    "marks" INTEGER,
    "tackles" INTEGER,
    "frees_for" INTEGER,
    "frees_against" INTEGER,
    "hitouts" INTEGER,
    "goals" INTEGER,
    "behinds" INTEGER,
    "fetched_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "raw_other_competition_stats_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "raw_other_competition_stats_competition_season_idx" ON "raw_other_competition_stats"("competition", "season");

-- AddForeignKey
ALTER TABLE "player_drafts" ADD CONSTRAINT "player_drafts_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
