-- Safe edits to published books. An instructor changes a private copy, then updates the live book from it.
--   draft_of: this row is the private copy of that published book (one for each book). Never published itself.
--   draft_base: what the live book looked like when the copy was made, to notice changes by someone else.
--   pending_change: { title, price, was, at }, a new title or price that waits for an admin.
--   source_id: the chapter, lesson or page of the live book that this one was copied from, so an update
--   keeps the live ids and with them the students' progress.
ALTER TABLE books ADD COLUMN IF NOT EXISTS draft_of TEXT REFERENCES books(id) ON DELETE CASCADE;
ALTER TABLE books ADD COLUMN IF NOT EXISTS draft_base TEXT;
ALTER TABLE books ADD COLUMN IF NOT EXISTS pending_change JSONB;
CREATE UNIQUE INDEX IF NOT EXISTS books_draft_of_idx ON books(draft_of) WHERE draft_of IS NOT NULL;
ALTER TABLE chapters ADD COLUMN IF NOT EXISTS source_id UUID;
ALTER TABLE lessons ADD COLUMN IF NOT EXISTS source_id UUID;
ALTER TABLE lesson_pages ADD COLUMN IF NOT EXISTS source_id UUID;

-- What a book was before each update: the last five.
CREATE TABLE IF NOT EXISTS book_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  content JSONB NOT NULL,
  lessons INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS book_versions_book_idx ON book_versions(book_id, created_at DESC);
