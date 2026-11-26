CREATE TABLE IF NOT EXISTS books (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  author TEXT NOT NULL DEFAULT '',
  language TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('en','ar')),
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'Openings',
  level TEXT NOT NULL DEFAULT 'Beginner',
  price NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (price >= 0),
  list_price NUMERIC(10,2),
  cover TEXT NOT NULL DEFAULT 'cover-new',
  cover_image TEXT,
  cover_media_type TEXT NOT NULL DEFAULT 'image',
  duration TEXT NOT NULL DEFAULT 'New book',
  objectives JSONB NOT NULL DEFAULT '[]'::jsonb,
  rating TEXT NOT NULL DEFAULT 'New',
  review_count INTEGER NOT NULL DEFAULT 0 CHECK (review_count >= 0),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','archived')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE books ADD COLUMN IF NOT EXISTS cover_media_type TEXT NOT NULL DEFAULT 'image';
ALTER TABLE books ADD COLUMN IF NOT EXISTS cover_design JSONB;

CREATE TABLE IF NOT EXISTS chapters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  UNIQUE(book_id, position)
);

CREATE TABLE IF NOT EXISTS lessons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chapter_id UUID NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  pgn TEXT NOT NULL DEFAULT '',
  starting_fen TEXT,
  key_idea TEXT NOT NULL DEFAULT '',
  content JSONB NOT NULL DEFAULT '[]'::jsonb,
  position INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(chapter_id, position)
);
ALTER TABLE lessons ADD COLUMN IF NOT EXISTS content JSONB NOT NULL DEFAULT '[]'::jsonb;

CREATE TABLE IF NOT EXISTS move_annotations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lesson_id UUID NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  ply INTEGER NOT NULL CHECK (ply >= 0),
  explanation TEXT NOT NULL,
  UNIQUE(lesson_id, ply)
);

CREATE TABLE IF NOT EXISTS orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number TEXT NOT NULL UNIQUE,
  customer_email TEXT,
  client_key TEXT NOT NULL DEFAULT 'legacy',
  user_id UUID,
  status TEXT NOT NULL DEFAULT 'pending_payment' CHECK (status IN ('pending_payment','test_paid','paid','failed','cancelled','refunded')),
  currency CHAR(3) NOT NULL DEFAULT 'USD',
  subtotal NUMERIC(10,2) NOT NULL CHECK (subtotal >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE orders ADD COLUMN IF NOT EXISTS client_key TEXT NOT NULL DEFAULT 'legacy';
ALTER TABLE orders ADD COLUMN IF NOT EXISTS user_id UUID;

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  display_name TEXT NOT NULL,
  email TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'student' CHECK (role IN ('student','admin')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_idx ON users (LOWER(email));
ALTER TABLE books ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES users(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS books_created_by_idx ON books(created_by);

CREATE TABLE IF NOT EXISTS user_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS user_sessions_expiry_idx ON user_sessions(expires_at);
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='orders_user_id_fk') THEN
    ALTER TABLE orders ADD CONSTRAINT orders_user_id_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  book_id TEXT NOT NULL REFERENCES books(id) ON DELETE RESTRICT,
  title_at_purchase TEXT NOT NULL,
  unit_price NUMERIC(10,2) NOT NULL CHECK (unit_price >= 0),
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0)
);

CREATE TABLE IF NOT EXISTS payment_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  provider_event_id TEXT NOT NULL UNIQUE,
  event_type TEXT NOT NULL,
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS purchases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_key TEXT NOT NULL,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  book_id TEXT NOT NULL REFERENCES books(id) ON DELETE RESTRICT,
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  purchased_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(client_key, book_id),
  UNIQUE(user_id, book_id),
  UNIQUE(order_id, book_id)
);
ALTER TABLE purchases ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES users(id) ON DELETE CASCADE;

CREATE TABLE IF NOT EXISTS course_progress (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  lesson_index INTEGER NOT NULL DEFAULT 0 CHECK (lesson_index >= 0),
  progress INTEGER NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_lesson_id UUID REFERENCES lessons(id) ON DELETE SET NULL,
  last_page_index INTEGER NOT NULL DEFAULT 0 CHECK (last_page_index >= 0),
  PRIMARY KEY(user_id, book_id)
);

CREATE TABLE IF NOT EXISTS lesson_progress (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  lesson_id UUID NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  page_index INTEGER NOT NULL DEFAULT 0 CHECK (page_index >= 0),
  completed_exercises JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(completed_exercises) = 'array'),
  completed_at TIMESTAMPTZ,
  last_opened_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(user_id, lesson_id)
);
CREATE INDEX IF NOT EXISTS lesson_progress_book_idx ON lesson_progress(user_id, book_id, completed_at);

CREATE TABLE IF NOT EXISTS lesson_pages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lesson_id UUID NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL CHECK (position >= 0),
  schema_version SMALLINT NOT NULL DEFAULT 1 CHECK (schema_version >= 1),
  blocks JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(blocks) = 'array'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (lesson_id, position)
);
CREATE INDEX IF NOT EXISTS lesson_pages_order_idx ON lesson_pages(lesson_id, position);
ALTER TABLE lesson_progress
  ADD COLUMN IF NOT EXISTS page_id UUID REFERENCES lesson_pages(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS cart_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  client_key TEXT NOT NULL,
  book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(client_key, book_id)
);
CREATE INDEX IF NOT EXISTS cart_items_user_idx ON cart_items(user_id, created_at);

CREATE TABLE IF NOT EXISTS course_categories (
  name TEXT PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
INSERT INTO course_categories(name) VALUES ('Openings'),('Middlegame'),('Tactics'),('Strategy'),('Endgames') ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS manual_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID REFERENCES users(id) ON DELETE SET NULL,
  book_id TEXT REFERENCES books(id) ON DELETE SET NULL,
  amount_jod NUMERIC(10,2) NOT NULL CHECK (amount_jod >= 0),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','rejected')),
  reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS manual_payments_one_pending_per_student_course
  ON manual_payments(student_id, book_id) WHERE status='pending' AND student_id IS NOT NULL AND book_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS manual_payments_status_created_idx ON manual_payments(status, created_at DESC);

CREATE TABLE IF NOT EXISTS line_folders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS line_folders_user_name_idx ON line_folders(user_id, LOWER(name));

CREATE TABLE IF NOT EXISTS study_lines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  folder_id UUID NOT NULL REFERENCES line_folders(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  pgn TEXT NOT NULL,
  user_color CHAR(1) NOT NULL DEFAULT 'w' CHECK (user_color IN ('w','b')),
  review_count INTEGER NOT NULL DEFAULT 0,
  last_reviewed_at TIMESTAMPTZ,
  next_review_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS study_lines_folder_idx ON study_lines(folder_id, created_at);

CREATE INDEX IF NOT EXISTS chapters_book_position_idx ON chapters(book_id, position);
CREATE INDEX IF NOT EXISTS lessons_chapter_position_idx ON lessons(chapter_id, position);
CREATE INDEX IF NOT EXISTS orders_created_idx ON orders(created_at DESC);
CREATE INDEX IF NOT EXISTS purchases_client_idx ON purchases(client_key);
