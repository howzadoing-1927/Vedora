CREATE TABLE "practice_papers" (
    "id" TEXT NOT NULL,
    "student_id" TEXT NOT NULL,
    "chapter_code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "question_ids" JSONB NOT NULL,
    "elapsed_ms" INTEGER NOT NULL DEFAULT 0,
    "question_elapsed" JSONB NOT NULL DEFAULT '{}',
    "active_question_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "practice_papers_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "practice_papers_student_id_created_at_idx" ON "practice_papers"("student_id", "created_at");
