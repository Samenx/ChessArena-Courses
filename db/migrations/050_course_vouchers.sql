-- Vouchers for finishing a course, and promo codes that discount any one course.
--   promo_codes.one_book: the discount comes off one course in the cart (the most expensive one).
--   course_rewards: finishing book_id (in any language edition) gives the learner a personal voucher.
--   promo_codes.owner_id: a personal voucher works only for this account; reward_id and earned_from say where it came from.

ALTER TABLE promo_codes ADD COLUMN IF NOT EXISTS one_book BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS course_rewards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  book_id TEXT NOT NULL UNIQUE REFERENCES books(id) ON DELETE CASCADE,
  discount_type TEXT NOT NULL CHECK (discount_type IN ('percent','amount')),
  discount_value NUMERIC(10,2) NOT NULL CHECK (discount_value > 0),
  target_book_id TEXT REFERENCES books(id) ON DELETE SET NULL,
  one_book BOOLEAN NOT NULL DEFAULT false,
  valid_days INTEGER CHECK (valid_days IS NULL OR valid_days > 0),
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE promo_codes ADD COLUMN IF NOT EXISTS owner_id UUID REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE promo_codes ADD COLUMN IF NOT EXISTS reward_id UUID REFERENCES course_rewards(id) ON DELETE SET NULL;
ALTER TABLE promo_codes ADD COLUMN IF NOT EXISTS earned_from TEXT REFERENCES books(id) ON DELETE SET NULL;
-- one voucher per learner per course, however often the course is finished again
CREATE UNIQUE INDEX IF NOT EXISTS promo_codes_earned_idx ON promo_codes(owner_id, earned_from) WHERE owner_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS promo_codes_reward_idx ON promo_codes(reward_id) WHERE reward_id IS NOT NULL;
