ALTER TABLE "Match" ADD COLUMN "nextSeq" INTEGER NOT NULL DEFAULT 0;

UPDATE "Match" m
SET "nextSeq" = COALESCE((
  SELECT MAX(b."seq")
  FROM "Ball" b
  WHERE b."matchId" = m."id"
), 0);
