-- Keep every round's projection (live from 2027) and the 2022-2026 backtest replays.
ALTER TABLE "ladder_projections" ADD COLUMN "after_round" INTEGER, ADD COLUMN "source" TEXT;

UPDATE "ladder_projections" p
SET "source" = 'live',
    "after_round" = COALESCE((SELECT max(m."round_number") FROM "matches" m
                              WHERE m."season" = p."season" AND NOT m."is_final" AND m."date" <= p."as_of"), -1);

ALTER TABLE "ladder_projections" ALTER COLUMN "after_round" SET NOT NULL, ALTER COLUMN "source" SET NOT NULL;
ALTER TABLE "ladder_projections" DROP CONSTRAINT "ladder_projections_pkey";
ALTER TABLE "ladder_projections" ADD CONSTRAINT "ladder_projections_pkey"
    PRIMARY KEY ("season", "after_round", "source", "team_id");
