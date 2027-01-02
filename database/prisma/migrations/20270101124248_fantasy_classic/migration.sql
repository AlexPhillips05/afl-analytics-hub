-- CreateTable
CREATE TABLE "raw_fantasy_classic_players" (
    "id" SERIAL NOT NULL,
    "season" INTEGER NOT NULL,
    "fantasy_id" INTEGER NOT NULL,
    "given_name" TEXT NOT NULL,
    "surname" TEXT NOT NULL,
    "club" TEXT,
    "positions" TEXT NOT NULL,
    "status" TEXT,
    "round" INTEGER NOT NULL,
    "price" INTEGER NOT NULL,
    "owned_by" DOUBLE PRECISION,
    "fetched_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "raw_fantasy_classic_players_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fantasy_classic_prices" (
    "season" INTEGER NOT NULL,
    "round" INTEGER NOT NULL,
    "player_id" TEXT NOT NULL,
    "price" INTEGER NOT NULL,
    "status" TEXT,
    "owned_by" DOUBLE PRECISION,
    "fetched_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "fantasy_classic_prices_pkey" PRIMARY KEY ("season","round","player_id")
);

-- CreateTable
CREATE TABLE "fantasy_classic_values" (
    "season" INTEGER NOT NULL,
    "after_round" INTEGER NOT NULL,
    "player_id" TEXT NOT NULL,
    "price" INTEGER NOT NULL,
    "priced_at" DOUBLE PRECISION NOT NULL,
    "breakeven" DOUBLE PRECISION,
    "generated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fantasy_classic_values_pkey" PRIMARY KEY ("season","after_round","player_id")
);

-- CreateTable
CREATE TABLE "fantasy_classic_price_projections" (
    "season" INTEGER NOT NULL,
    "after_round" INTEGER NOT NULL,
    "player_id" TEXT NOT NULL,
    "round" INTEGER NOT NULL,
    "price" DOUBLE PRECISION NOT NULL,
    "price_p10" DOUBLE PRECISION NOT NULL,
    "price_p90" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "fantasy_classic_price_projections_pkey" PRIMARY KEY ("season","after_round","player_id","round")
);

-- AddForeignKey
ALTER TABLE "fantasy_classic_prices" ADD CONSTRAINT "fantasy_classic_prices_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fantasy_classic_values" ADD CONSTRAINT "fantasy_classic_values_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fantasy_classic_price_projections" ADD CONSTRAINT "fantasy_classic_price_projections_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
