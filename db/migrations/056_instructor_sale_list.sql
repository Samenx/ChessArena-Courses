-- Instructors' own sales: who asked to buy a book on WhatsApp, and who got it.
--   waiting: the student pressed Buy. The price (and the discount code) is what they were shown.
--   sold: the student has the book. Only now does a discount code count as used.
--   dismissed: the instructor took the request off the list.
-- The student's name is read from their account, so deleting the account leaves the sale without a person.
CREATE TABLE IF NOT EXISTS instructor_sales (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  instructor_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  book_id TEXT REFERENCES books(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  price NUMERIC(10,2) NOT NULL CHECK (price >= 0),
  currency TEXT NOT NULL,
  promo_id UUID REFERENCES promo_codes(id) ON DELETE SET NULL,
  code TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting','sold','dismissed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  sold_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS instructor_sales_one_waiting ON instructor_sales(user_id, book_id) WHERE status='waiting';
CREATE INDEX IF NOT EXISTS instructor_sales_list_idx ON instructor_sales(instructor_id, status, created_at DESC);
-- A code made for a student who has paid: using it is a sale at the book's price, not a gift.
ALTER TABLE promo_codes ADD COLUMN IF NOT EXISTS paid_student BOOLEAN NOT NULL DEFAULT FALSE;
-- What an admin wrote when they sent a book back to its instructor.
ALTER TABLE books ADD COLUMN IF NOT EXISTS review_note TEXT;
