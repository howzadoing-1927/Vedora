-- CreateEnum
CREATE TYPE "StudentStream" AS ENUM ('PCM', 'PCB', 'COMMERCE', 'ARTS');

-- AlterTable
ALTER TABLE "User" ADD COLUMN "schoolName" TEXT;
ALTER TABLE "User" ADD COLUMN "stream" "StudentStream";
ALTER TABLE "User" ADD COLUMN "promoCode" TEXT;
