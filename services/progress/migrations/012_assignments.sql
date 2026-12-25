-- rollback: older-code-runs
CREATE TABLE assignment_books (
 owner_id UUID PRIMARY KEY REFERENCES users(user_id),
 book JSONB NOT NULL CHECK(jsonb_typeof(book)='object'),
 recipients TEXT[] NOT NULL DEFAULT '{}'
);
CREATE INDEX assignment_audience ON assignment_books USING gin(recipients);
CREATE TABLE assignment_audit (
 event_id BIGSERIAL PRIMARY KEY,
 actor UUID NOT NULL REFERENCES users(user_id),
 recorded_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
 command JSONB NOT NULL
);
