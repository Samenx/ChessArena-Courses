-- A promo code can be limited to one course (and that course's other language edition).
-- NULL means the code applies to the whole cart.
ALTER TABLE promo_codes ADD COLUMN IF NOT EXISTS book_id TEXT REFERENCES books(id) ON DELETE CASCADE;
