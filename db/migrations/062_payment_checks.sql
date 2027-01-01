-- The address of an open card checkout, so asking again for the same thing opens the same checkout,
-- and why a paid checkout waits for an admin: 'amount', 'account', 'code' (already used) or 'owned'.
ALTER TABLE card_payments ADD COLUMN IF NOT EXISTS url TEXT;
ALTER TABLE card_payments ADD COLUMN IF NOT EXISTS note TEXT;
