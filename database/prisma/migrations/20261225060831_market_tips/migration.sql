-- CreateTable
CREATE TABLE "raw_squiggle_tips" (
    "game_id" INTEGER NOT NULL,
    "source_id" INTEGER NOT NULL,
    "source" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "round" INTEGER NOT NULL,
    "date" TEXT NOT NULL,
    "hteam" TEXT NOT NULL,
    "ateam" TEXT NOT NULL,
    "tip" TEXT,
    "hconfidence" DOUBLE PRECISION,
    "hmargin" DOUBLE PRECISION,
    "correct" INTEGER,
    "bits" DOUBLE PRECISION,
    "err" DOUBLE PRECISION,
    "updated" TEXT,
    "fetched_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "raw_squiggle_tips_pkey" PRIMARY KEY ("game_id","source_id")
);

-- CreateTable
CREATE TABLE "market_tips" (
    "fixture_id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "home_win_prob" DOUBLE PRECISION NOT NULL,
    "pred_home_margin" DOUBLE PRECISION,
    "squiggle_game_id" INTEGER NOT NULL,
    "loaded_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "market_tips_pkey" PRIMARY KEY ("fixture_id","source")
);

-- AddForeignKey
ALTER TABLE "market_tips" ADD CONSTRAINT "market_tips_fixture_id_fkey" FOREIGN KEY ("fixture_id") REFERENCES "fixtures"("id") ON DELETE CASCADE ON UPDATE CASCADE;
