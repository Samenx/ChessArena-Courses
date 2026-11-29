-- One row per learner per local day with any study activity (lessons, exercises, reviews).
CREATE TABLE IF NOT EXISTS learning_days (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day DATE NOT NULL,
  actions INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (user_id, day)
);
-- Days a week the learner wants to study.
ALTER TABLE users ADD COLUMN IF NOT EXISTS weekly_goal SMALLINT NOT NULL DEFAULT 3 CHECK (weekly_goal BETWEEN 1 AND 7);
