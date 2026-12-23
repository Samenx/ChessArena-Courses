-- Admin account view: what an admin changed on someone's account (a course or a subscription given
-- or taken back), and a fast way to read one person's activity.
CREATE TABLE IF NOT EXISTS admin_actions (
  id BIGSERIAL PRIMARY KEY,
  admin_id UUID REFERENCES users(id) ON DELETE SET NULL,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  detail JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS admin_actions_user_idx ON admin_actions(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS admin_actions_time_idx ON admin_actions(created_at DESC);

-- Courses an admin gave: kept apart from free-course enrollments so taking one back never touches
-- a course the person enrolled in or paid for.
ALTER TABLE course_enrollments ADD COLUMN IF NOT EXISTS granted_by UUID REFERENCES users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS analytics_events_user_time_idx ON analytics_events(user_id, created_at DESC) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS analytics_events_time_idx ON analytics_events(created_at DESC);
CREATE INDEX IF NOT EXISTS puzzle_attempts_user_time_idx ON puzzle_attempts(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS bot_games_user_time_idx ON bot_games(user_id, created_at DESC);
