-- Course metadata: several categories, expected study hours, linked language editions.
ALTER TABLE books ADD COLUMN IF NOT EXISTS categories TEXT[] NOT NULL DEFAULT '{}';
UPDATE books SET categories = ARRAY[category] WHERE cardinality(categories) = 0 AND category <> '';
ALTER TABLE books ADD COLUMN IF NOT EXISTS expected_hours NUMERIC(6,1) CHECK (expected_hours IS NULL OR expected_hours >= 0);
-- Books sharing an edition_group are the same course in different languages (one per language).
ALTER TABLE books ADD COLUMN IF NOT EXISTS edition_group UUID;
CREATE UNIQUE INDEX IF NOT EXISTS books_edition_language_idx ON books(edition_group, language) WHERE edition_group IS NOT NULL;

-- Free sample lessons anyone can open before enrolling.
ALTER TABLE lessons ADD COLUMN IF NOT EXISTS is_preview BOOLEAN NOT NULL DEFAULT FALSE;

-- Completion badges. The name and title are kept as they were when the badge was earned.
CREATE TABLE IF NOT EXISTS course_badges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  book_id TEXT REFERENCES books(id) ON DELETE SET NULL,
  learner_name TEXT NOT NULL,
  book_title TEXT NOT NULL,
  quiz_score INTEGER NOT NULL DEFAULT 0 CHECK (quiz_score BETWEEN 0 AND 100),
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, book_id)
);

-- Promo codes managed by admins.
CREATE TABLE IF NOT EXISTS promo_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL,
  discount_type TEXT NOT NULL DEFAULT 'percent' CHECK (discount_type IN ('percent','amount')),
  discount_value NUMERIC(10,2) NOT NULL CHECK (discount_value > 0),
  expires_at TIMESTAMPTZ,
  max_uses INTEGER CHECK (max_uses IS NULL OR max_uses > 0),
  used_count INTEGER NOT NULL DEFAULT 0 CHECK (used_count >= 0),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (discount_type <> 'percent' OR discount_value <= 100)
);
CREATE UNIQUE INDEX IF NOT EXISTS promo_codes_code_idx ON promo_codes(UPPER(code));
CREATE TABLE IF NOT EXISTS promo_redemptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  promo_id UUID NOT NULL REFERENCES promo_codes(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  order_id UUID REFERENCES orders(id) ON DELETE SET NULL,
  redeemed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(promo_id, user_id)
);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS promo_id UUID REFERENCES promo_codes(id) ON DELETE SET NULL;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS discount NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (discount >= 0);

-- Learning and business analytics (funnel, course use, where learners struggle).
CREATE TABLE IF NOT EXISTS analytics_events (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  client_id TEXT NOT NULL DEFAULT '',
  book_id TEXT REFERENCES books(id) ON DELETE CASCADE,
  lesson_id UUID REFERENCES lessons(id) ON DELETE CASCADE,
  step_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS analytics_events_name_time_idx ON analytics_events(name, created_at DESC);
CREATE INDEX IF NOT EXISTS analytics_events_book_idx ON analytics_events(book_id, name);

-- Help requests, problem reports and account recovery requests.
CREATE TABLE IF NOT EXISTS support_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind TEXT NOT NULL CHECK (kind IN ('help','problem','recovery')),
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  email TEXT NOT NULL DEFAULT '',
  subject TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL DEFAULT '',
  context TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS support_requests_status_idx ON support_requests(status, created_at DESC);

-- One-time password reset links (issued by an admin from a recovery request).
CREATE TABLE IF NOT EXISTS password_resets (
  token_hash TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Bookmarks and notes on lesson steps.
CREATE TABLE IF NOT EXISTS study_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  lesson_id UUID NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  step_index INTEGER NOT NULL DEFAULT 0 CHECK (step_index >= 0),
  step_title TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL CHECK (kind IN ('bookmark','note')),
  body TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS study_notes_user_book_idx ON study_notes(user_id, book_id, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS study_notes_one_bookmark_idx ON study_notes(user_id, lesson_id, step_index) WHERE kind = 'bookmark';

-- Google sign-in.
ALTER TABLE users ADD COLUMN IF NOT EXISTS google_sub TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS users_google_sub_idx ON users(google_sub) WHERE google_sub IS NOT NULL;
