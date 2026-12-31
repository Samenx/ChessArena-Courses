-- Instructors sell their paid books themselves, on WhatsApp.
--   users.whatsapp: the number a student writes to (digits, with the country code).
--   promo_codes.created_by: the instructor who made the code. It works only on that instructor's books.
--     NULL = made by an admin, as before.
--   books.fee_paid_at: when an admin marked the one-time book fee as paid.
ALTER TABLE users ADD COLUMN IF NOT EXISTS whatsapp TEXT;
ALTER TABLE promo_codes ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES users(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS promo_codes_created_by_idx ON promo_codes(created_by) WHERE created_by IS NOT NULL;
ALTER TABLE books ADD COLUMN IF NOT EXISTS fee_paid_at TIMESTAMPTZ;
