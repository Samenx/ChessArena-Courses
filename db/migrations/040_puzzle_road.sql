-- Road to Queen: a learner's record for each puzzle of a book, and their best runs through it.
-- state: 1 tried, 2 solved, 3 solved without a slip. again: waiting for a second chance.
CREATE TABLE IF NOT EXISTS puzzle_results (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  puzzle_key TEXT NOT NULL,
  state SMALLINT NOT NULL CHECK (state BETWEEN 1 AND 3),
  again BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, book_id, puzzle_key)
);
CREATE TABLE IF NOT EXISTS puzzle_runs (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  mode TEXT NOT NULL CHECK (mode IN ('three_minutes','three_lives')),
  best INT NOT NULL CHECK (best >= 0),
  timeline JSONB NOT NULL DEFAULT '[]'::jsonb,
  plays INT NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, book_id, mode)
);
