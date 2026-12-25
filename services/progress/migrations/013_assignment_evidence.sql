-- rollback: older-code-runs
-- No historical backfill. Only a full verification under a reviewed rubric can stamp a pass.
CREATE TABLE assignment_evidence (
  attempt_id UUID PRIMARY KEY REFERENCES lab_attempts(attempt_id) ON DELETE CASCADE,
  rubric TEXT NOT NULL CHECK (length(rubric) = 64),
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
