-- Moderating course reviews (Google Play's user-generated content policy): learners report a review,
-- admins hide or restore it. A review reported by 3 different people is hidden until an admin looks.
ALTER TABLE course_reviews ADD COLUMN IF NOT EXISTS hidden_at TIMESTAMPTZ;
ALTER TABLE course_reviews ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ; -- an admin decided; reports before this are settled

CREATE TABLE IF NOT EXISTS review_reports (
  review_id UUID NOT NULL REFERENCES course_reviews(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason TEXT NOT NULL CHECK (reason IN ('spam','offensive','off_topic','other')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (review_id, user_id)
);
CREATE INDEX IF NOT EXISTS review_reports_created_idx ON review_reports(created_at DESC);
