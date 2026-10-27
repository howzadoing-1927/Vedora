-- The 7-day trial no longer locks students. Clear every stored end date.
UPDATE "User" SET "trialEndsAt" = NULL WHERE "trialEndsAt" IS NOT NULL;
