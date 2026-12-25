DO $$ BEGIN
  CREATE TYPE "Role" AS ENUM ('FAN', 'ADMIN');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "User" (
  "id" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "passwordHash" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "role" "Role" NOT NULL DEFAULT 'FAN',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "User_email_key" ON "User"("email");

CREATE TABLE IF NOT EXISTS "Match" (
  "id" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'LIVE',
  "teamA" TEXT NOT NULL,
  "teamB" TEXT NOT NULL,
  "nextSeq" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Match_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "Ball" (
  "id" TEXT NOT NULL,
  "matchId" TEXT NOT NULL,
  "seq" INTEGER NOT NULL,
  "innings" INTEGER NOT NULL,
  "over" INTEGER NOT NULL,
  "ball" INTEGER NOT NULL,
  "runs" INTEGER NOT NULL,
  "batterRuns" INTEGER NOT NULL,
  "extras" INTEGER NOT NULL DEFAULT 0,
  "wicket" BOOLEAN NOT NULL DEFAULT false,
  "legal" BOOLEAN NOT NULL DEFAULT true,
  "commentary" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Ball_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "Ball" DROP CONSTRAINT IF EXISTS "Ball_matchId_fkey";
ALTER TABLE "Ball" ADD CONSTRAINT "Ball_matchId_fkey"
  FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE UNIQUE INDEX IF NOT EXISTS "Ball_matchId_seq_key" ON "Ball"("matchId", "seq");
CREATE INDEX IF NOT EXISTS "Ball_matchId_innings_over_idx" ON "Ball"("matchId", "innings", "over");

CREATE TABLE IF NOT EXISTS "Prediction" (
  "id" TEXT NOT NULL,
  "matchId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "innings" INTEGER NOT NULL,
  "over" INTEGER NOT NULL,
  "bucket" TEXT NOT NULL,
  "points" INTEGER NOT NULL DEFAULT 0,
  "scored" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Prediction_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "Prediction" DROP CONSTRAINT IF EXISTS "Prediction_matchId_fkey";
ALTER TABLE "Prediction" DROP CONSTRAINT IF EXISTS "Prediction_userId_fkey";
ALTER TABLE "Prediction" ADD CONSTRAINT "Prediction_matchId_fkey"
  FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Prediction" ADD CONSTRAINT "Prediction_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE UNIQUE INDEX IF NOT EXISTS "Prediction_matchId_userId_innings_over_key"
  ON "Prediction"("matchId", "userId", "innings", "over");

CREATE TABLE IF NOT EXISTS "ChatMessage" (
  "id" TEXT NOT NULL,
  "matchId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "text" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ChatMessage_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "ChatMessage" DROP CONSTRAINT IF EXISTS "ChatMessage_matchId_fkey";
ALTER TABLE "ChatMessage" DROP CONSTRAINT IF EXISTS "ChatMessage_userId_fkey";
ALTER TABLE "ChatMessage" ADD CONSTRAINT "ChatMessage_matchId_fkey"
  FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ChatMessage" ADD CONSTRAINT "ChatMessage_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE INDEX IF NOT EXISTS "ChatMessage_matchId_createdAt_idx"
  ON "ChatMessage"("matchId", "createdAt");

ALTER TABLE "Match" ADD COLUMN IF NOT EXISTS "nextSeq" INTEGER NOT NULL DEFAULT 0;
UPDATE "Match" m
SET "nextSeq" = COALESCE((
  SELECT MAX(b."seq")
  FROM "Ball" b
  WHERE b."matchId" = m."id"
), 0);
