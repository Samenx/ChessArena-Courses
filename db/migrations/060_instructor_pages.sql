-- An instructor's public page (/instructors/<handle>), the mark an admin gives after checking who they are,
-- and the instructor's answer to a review.
ALTER TABLE users ADD COLUMN IF NOT EXISTS instructor_handle TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS instructor_verified_at TIMESTAMPTZ;
CREATE UNIQUE INDEX IF NOT EXISTS users_instructor_handle_idx ON users(instructor_handle) WHERE instructor_handle IS NOT NULL;
UPDATE users SET instructor_handle='coach-'||substr(md5(id::text),1,10) WHERE role='instructor' AND instructor_handle IS NULL;
ALTER TABLE course_reviews ADD COLUMN IF NOT EXISTS reply TEXT NOT NULL DEFAULT '';
ALTER TABLE course_reviews ADD COLUMN IF NOT EXISTS replied_at TIMESTAMPTZ;
