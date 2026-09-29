# Tutor core (Stage 1)

Socratic text tutor for one released, partially marked question. It is off unless `TUTOR_ENABLED` is the string `true` and a `TutorAccess` row with `enabled = true` matches the student, their class, or their tenant, and that row's `channels` include `text`. Every `/api/v1/tutor/*` route returns 404 otherwise.

This stage has no model calls, no UI, and no voice. Rung copy comes from a fixture. The server stores the prepared answer and the parallel answer on `TutorSession.content`. HTTP responses are built only from `toPublicSession()` and `TutorResponse`.

## Enable a student

```sql
INSERT INTO "TutorAccess" ("id", "scopeType", "scopeId", "channels", "enabled", "updatedAt")
VALUES (gen_random_uuid(), 'STUDENT', '<student user id>', ARRAY['text'], true, CURRENT_TIMESTAMP);
```

`scopeType` may also be `CLASS` (a `TeacherClass` id) or `TENANT` (the student's `User.tenantId`).

Set `TUTOR_ENABLED=true` in the server environment. The example file ships `TUTOR_ENABLED=false`.

## Calls

Routes sit behind the existing JWT guard. Replace the host and the bearer token.

```bash
curl -s -H "Authorization: Bearer $TOKEN" \
  "http://localhost:3000/api/v1/tutor/eligibility?submissionId=<uuid>"

curl -s -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"submissionId":"<uuid>","questionNumber":"1","channel":"text"}' \
  http://localhost:3000/api/v1/tutor/sessions

curl -s -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"expectedVersion":0,"action":{"type":"request_help","reason":"stuck"}}' \
  http://localhost:3000/api/v1/tutor/sessions/<sessionId>/actions

curl -s -H "Authorization: Bearer $TOKEN" \
  http://localhost:3000/api/v1/tutor/sessions/<sessionId>

curl -s -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"reason":"student_exit"}' \
  http://localhost:3000/api/v1/tutor/sessions/<sessionId>/end
```

The global interceptor wraps a success body as `{ "data": ... }`. Errors keep the existing `{ "error": { "reason": ... }, "path", "timestamp" }` shape. Reasons you will see from this module: `not_found`, `full_marks`, `needs_review`, `low_grader_confidence`, `hindi_paper`, `answer_not_checkable`, `no_solution`, `not_graded` (422), `too_long` (400), `closed`, `version_conflict`, `regraded`, `session_limit` (409), `content_unavailable` (503).

Question numbers are matched exactly as stored (`1`, `2`, `10`). A value such as `Q2` does not select question `2`. Fixture content is keyed only by `fixture-*` ids. A real question number with no prepared content returns 503 `content_unavailable` and does not open a session.

Text actions are capped at 1000 characters, answers at 200, and dispute notes at 500. C0 control characters and DEL are stripped first. Newline and tab are kept. Over the cap the response is 400 `{ "reason": "too_long" }`.

`TutorAccess.policyVersion` is stored and reserved. Stage 1 does not read it. The live policy is the `TUTOR_POLICY_V1` constant.

Creating a session for a question that already has a fresh `ACTIVE` session returns that session and the last tutor line, with `templateId` rebuilt from the stored decision. A partial unique index allows only one `ACTIVE` row per student, submission and question. Prisma ≥ 7.4 treats this manual partial index as drift unless `previewFeatures = ["partialIndexes"]` is enabled and it is declared as `@@unique([studentId, submissionId, questionNumber], map: "TutorSession_one_active_idx", where: raw("status = 'ACTIVE'"))`. Do this in the same PR as any Prisma upgrade. If that row is older than 300 seconds, measured from `startedAt`, it is closed with `statusFor('CLOSED', 'exited')`, which stores `EXITED` / `exited` (`limit`) and writes `state.phase` `CLOSED` while keeping every other state field. A new session then starts. Reading that session with `getSession` retires it in its own transaction with the same helper, so the stored row and the response both show `EXITED` and phase `CLOSED`. The next action on a still-`ACTIVE` row uses the column `startedAt` when it is older than `state.startedAtMs`, so backdating the column closes the session as `exited` / `limit` without applying the action. If the grade hash no longer matches, the row is closed as `STALE` / `superseded_by_regrade` with phase `CLOSED`. A closed row still counts toward the cap of three sessions per question. A lost race on the unique index, or a lost version race while retiring inside `createSession`, replays the active winner instead of returning 409.

## Rules

The pure engine is `TutorPolicyEngine`. The caller passes `nowMs`. The default ladder is EXPLAIN, TARGETED_QUESTION, HINT, WORKED_STEP, ANSWER. While `errorTypeStyleEnabled` is false the effective error type is `unclear`, so the slip ladder is stored but not used for live sessions.

- **R1.** A matched quote opens with "what did you do here and why?". A missing or unmatched quote opens with "walk me through your working". Nothing is released.
- **R2.** Help or a wrong check moves exactly one rung and releases that rung.
- **R3.** The second "I don't know" jumps to WORKED_STEP (or HINT on the slip ladder). Skipped rungs are not released. The decision reason contains `fast_path`.
- **R4.** An explicit `request_help` with reason `asked_answer` is one rung, never a jump. ANSWER is released only after the previous ladder rung was already released. Typing the demand does not become this action.
- **R5.** A correct original answer sets `fixed` when the furthest rung is still TARGETED_QUESTION or earlier, otherwise `fixed_with_help`. A verified parallel question is posed in the same turn. The text channel does not stop on RECAP; the reason records `recap_then_parallel` or `recap_then_close`.
- **R6.** Releasing ANSWER sets `not_fixed` and, when a parallel question is ready, moves to PARALLEL. The parallel answer is not included.
- **R7.** The parallel question allows two checked attempts, then the session closes. The ladder does not move. An unparseable attempt does not count.
- **R8.** An explanation is logged and the rung stays put. A typed answer demand ("just tell me", "answer batao", and the other listed phrases) stays a `student_message`. The rung, released rungs and phase do not change. The tutor replies with the fixed "Tap Hint…" line (`redirect_to_help_button`).
- **R9.** A silence nudge offers "keep thinking or ask for a hint". A pause waits. Neither releases a rung. Silence is not a student action.
- **R10.** End closes as `exited`. Dispute closes as `disputed` and does not write a grade. A later end does not replace an outcome that was already stored (`fixed`, `fixed_with_help`, `not_fixed`). Dispute and a regrade do replace it.
- **R11.** At 300 seconds or 40 student actions the session closes as `exited` with reason `limit` and the action is not applied.
- **R12.** An action on a closed session is HTTP 409 `closed`.
- **R13.** An answer the checker cannot parse asks the student to retry. The rung and the wrong-check count stay put. The first wrong check on a rung moves one rung (`maxWrongChecksPerRung` is 1).
- **R14.** The probe runs only when the current rung is EXPLAIN, nothing has been released, and this is the first `student_message`. The text must be empty, under five words, or a restatement of the student's own answer or the stored final answer. A restatement has exactly one number (decimals and fractions stay whole tokens; number words count), at most eight words after filler removal, and none of these operation words: times, plus, minus, multiplied, divided, added, because, so, then. There is no second probe, and a thin message after a hint is not a probe. An empty reply to that probe counts as one "I don't know" and does not otherwise advance unless the fast path fires.
- **R15.** A student explanation is labelled `names_target_line` only when the quote matched the OCR, a whole-number token from that quote matches (so "3" does not match inside "30"), and an operator from the quote is present. A correct original answer with no rung released stores `self_corrected` on the new student turn, plus `selfCorrectedOfSeq` and reason `R15:self_corrected` on that turn's decision. The earlier turn is not rewritten. The label is analysis only.

The exact checker (`checker: exact`, `checkerVersion: exact@2`) treats `%` as a unit, so "50%" matches "50" with `unitNote: missing` and does not match 0.5. Differing units are `unparseable` with reason `unit_mismatch` and the ladder holds. A unit on only one side still compares the numbers and stores `unitNote` on the turn's check JSON. Thousands separators (`1,000`, `1,00,000`, `3,500`) are one number only when the value has no whitespace. `3, 500` is an unordered list, so it matches `500, 3` and does not match `3500`. A spaced split such as `1,000, 2,000` is unparseable. `x=2, y=3` is a map, `(2, 3)` is an ordered tuple, and `2, 3` is an unordered list. Different collection forms are `unparseable` with reason `form_mismatch`. A number compared with a collection stays `incorrect`. A leading-dot decimal such as `.5` is accepted.

A regrade changes the hash of `{ marking, awardedMarks, maxMarks, markingSchemaVersion }`. The next action marks the session `STALE` with outcome `superseded_by_regrade`.

## Privacy

`TutorAccess`, `TutorSession`, and `TutorTurn` do not declare a foreign key to `User`, `AssignmentSubmission`, or `AssignmentQuestionGrade`. Deleting a user therefore does not cascade these rows. TODO: when the privacy deletion flow is extended, delete tutor rows for that `studentId` in the same job. This stage does not change that flow. A student row with `deletedAt` set is treated as missing (404), in addition to the JWT check.
