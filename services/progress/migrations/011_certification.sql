-- rollback: older-code-runs
-- One lockable aggregate per learner and immutable curriculum revision.
CREATE TABLE IF NOT EXISTS certification_progress (
    user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    course_version TEXT NOT NULL,
    state JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(state) = 'object'),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, course_version)
);
