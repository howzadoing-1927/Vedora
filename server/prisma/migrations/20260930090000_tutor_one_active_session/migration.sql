CREATE UNIQUE INDEX "TutorSession_one_active_idx" ON "TutorSession"("studentId","submissionId","questionNumber") WHERE "status" = 'ACTIVE';
