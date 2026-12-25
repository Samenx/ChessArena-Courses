-- Instructors: accounts an admin promotes so they can write their own books in the Studio.
-- Their share of each sale is a percentage the admin sets per instructor.
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('student','instructor','admin'));
ALTER TABLE users ADD COLUMN IF NOT EXISTS instructor_share NUMERIC(5,2) NOT NULL DEFAULT 70
  CHECK (instructor_share >= 0 AND instructor_share <= 100);

-- An instructor's draft waiting for an admin to publish it.
ALTER TABLE books ADD COLUMN IF NOT EXISTS review_requested_at TIMESTAMPTZ;

-- Fixed at the time of sale, so a later change to the share never rewrites old earnings:
-- what the buyer paid for this line after its part of any discount, whose course it was, and their share.
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS paid_price NUMERIC(10,2);
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS instructor_id UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS instructor_share NUMERIC(5,2);
CREATE INDEX IF NOT EXISTS order_items_instructor_idx ON order_items(instructor_id) WHERE instructor_id IS NOT NULL;

-- Money the admin sent to an instructor, by hand (bank, CliQ…). Earned minus these is what is still owed.
CREATE TABLE IF NOT EXISTS instructor_payouts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  instructor_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount NUMERIC(10,2) NOT NULL CHECK (amount > 0),
  currency CHAR(3) NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  paid_by UUID REFERENCES users(id) ON DELETE SET NULL,
  paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS instructor_payouts_instructor_idx ON instructor_payouts(instructor_id, paid_at DESC);
