-- Consecutive clean recalls of a saved line; drives the spaced-repetition interval.
ALTER TABLE study_lines ADD COLUMN IF NOT EXISTS review_streak INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS study_lines_due_idx ON study_lines(user_id, next_review_at);
