-- Anyone with a confirmed email address can start teaching (POST /api/instructor/start).
--   instructor_terms_at: when they accepted the instructor terms.
--   instructor_blocked_at: an admin took the role away, so they cannot take it back themselves.
--   instructor_profile: { photo, title, bio }, what students read about them.
ALTER TABLE users ADD COLUMN IF NOT EXISTS instructor_terms_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS instructor_blocked_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS instructor_profile JSONB NOT NULL DEFAULT '{}'::jsonb;

-- Who uploaded each file and how big it is, so one account cannot fill the disk. Files from before are not listed.
CREATE TABLE IF NOT EXISTS media_files (
  name TEXT PRIMARY KEY,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  bytes BIGINT NOT NULL CHECK (bytes >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS media_files_user_idx ON media_files(user_id);
