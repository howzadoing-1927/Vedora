CREATE TABLE "pyq_attempts" (
    "id" TEXT NOT NULL,
    "student_id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "paper_id" TEXT,
    "question_ids" JSONB NOT NULL,
    "title" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "class_level" TEXT NOT NULL,
    "grading_status" TEXT NOT NULL DEFAULT 'QUEUED',
    "grading_stage" TEXT,
    "grading_error" TEXT,
    "student_report" JSONB,
    "submitted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "graded_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pyq_attempts_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "pyq_attempt_files" (
    "id" TEXT NOT NULL,
    "attempt_id" TEXT NOT NULL,
    "file_name" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "blob_key" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "page_number" INTEGER NOT NULL,

    CONSTRAINT "pyq_attempt_files_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "pyq_attempts_student_id_submitted_at_idx" ON "pyq_attempts"("student_id", "submitted_at");

CREATE INDEX "pyq_attempt_files_attempt_id_idx" ON "pyq_attempt_files"("attempt_id");

ALTER TABLE "pyq_attempt_files" ADD CONSTRAINT "pyq_attempt_files_attempt_id_fkey" FOREIGN KEY ("attempt_id") REFERENCES "pyq_attempts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
