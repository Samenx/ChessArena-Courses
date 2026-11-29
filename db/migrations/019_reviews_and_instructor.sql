-- Learner ratings and reviews. One per learner per course; a course's editions share them.
CREATE TABLE IF NOT EXISTS course_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  body TEXT NOT NULL DEFAULT '' CHECK (char_length(body) <= 2000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, book_id)
);
CREATE INDEX IF NOT EXISTS course_reviews_book_idx ON course_reviews(book_id, created_at DESC);

-- A short instructor biography shown on the course page.
ALTER TABLE books ADD COLUMN IF NOT EXISTS author_bio TEXT NOT NULL DEFAULT '';
