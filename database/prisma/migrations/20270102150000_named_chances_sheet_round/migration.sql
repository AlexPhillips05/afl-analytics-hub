-- The round whose team sheet a chance comes from: its own, or an earlier one's (after_sheet.py).
ALTER TABLE "fantasy_named_chances" ADD COLUMN "sheet_round" INTEGER;
UPDATE "fantasy_named_chances" SET "sheet_round" = "round";
ALTER TABLE "fantasy_named_chances" ALTER COLUMN "sheet_round" SET NOT NULL;
