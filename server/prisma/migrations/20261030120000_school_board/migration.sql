-- Student board stays null until the student chooses. Existing teacher classes are CBSE.
CREATE TYPE "SchoolBoard" AS ENUM ('CBSE', 'ICSE');

ALTER TABLE "User" ADD COLUMN "board" "SchoolBoard";

ALTER TABLE "TeacherClass" ADD COLUMN "board" "SchoolBoard" NOT NULL DEFAULT 'CBSE';
