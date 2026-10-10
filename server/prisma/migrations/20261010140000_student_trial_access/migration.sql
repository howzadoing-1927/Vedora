-- AlterTable
ALTER TABLE "User" ADD COLUMN "complimentaryAccess" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "User" ADD COLUMN "trialEndsAt" TIMESTAMP(3);
