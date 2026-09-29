-- Tutor Stage 1. New tables only.
-- The foreign key is declared inside CREATE TABLE "TutorTurn".
-- Prisma migrate diff emits that foreign key as its own statement. It is inlined
-- here so this file does not change any existing table.

-- CreateTable
CREATE TABLE "TutorAccess" (
    "id" TEXT NOT NULL,
    "scopeType" TEXT NOT NULL,
    "scopeId" TEXT NOT NULL,
    "channels" TEXT[] DEFAULT ARRAY['text']::TEXT[],
    "policyVersion" TEXT NOT NULL DEFAULT 'tutor-policy@1.0.0',
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TutorAccess_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TutorSession" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "submissionId" TEXT NOT NULL,
    "questionNumber" TEXT NOT NULL,
    "worksheetQuestionId" TEXT,
    "classId" TEXT NOT NULL,
    "sourceGradeId" TEXT NOT NULL,
    "sourceHash" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "language" TEXT NOT NULL DEFAULT 'en',
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "outcome" TEXT,
    "maxRungReached" TEXT,
    "answerReleased" BOOLEAN NOT NULL DEFAULT false,
    "parallelCorrect" BOOLEAN,
    "diagnosisVersion" TEXT NOT NULL,
    "diagnosis" JSONB NOT NULL,
    "content" JSONB NOT NULL,
    "contentSource" TEXT NOT NULL,
    "policyVersion" TEXT NOT NULL,
    "promptVersion" TEXT,
    "model" TEXT,
    "experimentArm" TEXT,
    "state" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "studentSummary" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TutorSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TutorTurn" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "speaker" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "rung" TEXT,
    "text" TEXT,
    "latex" TEXT,
    "action" JSONB,
    "decision" JSONB,
    "check" JSONB,
    "explanationLabel" TEXT,
    "asrConfidence" DOUBLE PRECISION,
    "latencyMs" INTEGER,
    "policyVersion" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TutorTurn_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "TutorTurn_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "TutorSession"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "TutorAccess_scopeType_scopeId_key" ON "TutorAccess"("scopeType", "scopeId");

-- CreateIndex
CREATE INDEX "TutorSession_studentId_startedAt_idx" ON "TutorSession"("studentId", "startedAt");

-- CreateIndex
CREATE INDEX "TutorSession_submissionId_questionNumber_idx" ON "TutorSession"("submissionId", "questionNumber");

-- CreateIndex
CREATE INDEX "TutorSession_status_startedAt_idx" ON "TutorSession"("status", "startedAt");

-- CreateIndex
CREATE INDEX "TutorTurn_sessionId_createdAt_idx" ON "TutorTurn"("sessionId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "TutorTurn_sessionId_seq_key" ON "TutorTurn"("sessionId", "seq");
