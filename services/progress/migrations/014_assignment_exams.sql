-- rollback: older-code-runs
-- Only server-issued assigned attempts enter this ledger. No answers or keys.
CREATE TABLE assignment_exams (
 attempt_id UUID PRIMARY KEY,
 owner_id UUID NOT NULL REFERENCES assignment_books(owner_id),
 learner_id UUID NOT NULL REFERENCES users(user_id),
 assignment_id UUID NOT NULL,
 assignment_version INTEGER NOT NULL CHECK (assignment_version > 0),
 course_version TEXT NOT NULL,
 form TEXT NOT NULL,
 grading_type TEXT NOT NULL CHECK (grading_type IN ('FULLY_AUTOMATED','HYBRID','INSTRUCTOR_REVIEW_REQUIRED')),
 started BIGINT NOT NULL,
 due_at_start BIGINT NOT NULL CHECK (due_at_start >= started),
 deadline BIGINT NOT NULL CHECK (deadline > started),
 total INTEGER NOT NULL CHECK(total > 0),
 sequence_id BIGSERIAL UNIQUE,
 completion JSONB CHECK (jsonb_typeof(completion)='object'),
 delivered_at TIMESTAMPTZ,
 CHECK (delivered_at IS NULL OR completion IS NOT NULL)
);
CREATE UNIQUE INDEX assignment_exam_running ON assignment_exams(learner_id,course_version) WHERE completion IS NULL;
CREATE INDEX assignment_exam_history ON assignment_exams(learner_id,assignment_id,assignment_version,sequence_id);

-- Latest eligible result wins, regardless of outbox delivery order.
-- Internal only. Readers must still scope by owner, learner and current revision.
CREATE VIEW assignment_exam_latest AS
 SELECT DISTINCT ON (owner_id, learner_id, assignment_id, assignment_version, course_version)
 owner_id, learner_id, assignment_id, assignment_version, course_version, attempt_id, completion
 FROM assignment_exams
 WHERE completion @> '{"eligible":true}'::jsonb
 ORDER BY owner_id, learner_id, assignment_id, assignment_version, course_version, sequence_id DESC;
