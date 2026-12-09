-- Promo codes for chess bot subscriptions as well as courses.
--   promo_codes.applies_to: courses (as before), subscriptions, or all.
--   promo_codes.sub_tier: for subscription codes, only Pro or only Premium plans (NULL = any plan).
-- Codes made before this keep working on courses only.
ALTER TABLE promo_codes ADD COLUMN IF NOT EXISTS applies_to TEXT NOT NULL DEFAULT 'courses';
ALTER TABLE promo_codes DROP CONSTRAINT IF EXISTS promo_codes_applies_to_check;
ALTER TABLE promo_codes ADD CONSTRAINT promo_codes_applies_to_check CHECK (applies_to IN ('courses','subscriptions','all'));
ALTER TABLE promo_codes ADD COLUMN IF NOT EXISTS sub_tier TEXT;
ALTER TABLE promo_codes DROP CONSTRAINT IF EXISTS promo_codes_sub_tier_check;
ALTER TABLE promo_codes ADD CONSTRAINT promo_codes_sub_tier_check CHECK (sub_tier IS NULL OR sub_tier IN ('pro','premium'));

-- What a subscription request cost before and after its code.
ALTER TABLE bot_subscriptions ADD COLUMN IF NOT EXISTS promo_id UUID REFERENCES promo_codes(id) ON DELETE SET NULL;
ALTER TABLE bot_subscriptions ADD COLUMN IF NOT EXISTS list_price NUMERIC(10,2);
ALTER TABLE bot_subscriptions ADD COLUMN IF NOT EXISTS discount NUMERIC(10,2) NOT NULL DEFAULT 0;

-- A redemption comes from a course order or a subscription.
ALTER TABLE promo_redemptions ADD COLUMN IF NOT EXISTS subscription_id UUID REFERENCES bot_subscriptions(id) ON DELETE SET NULL;

-- Deleting a promo code or a subscription looks up the rows that point at it.
CREATE INDEX IF NOT EXISTS bot_subscriptions_promo_idx ON bot_subscriptions(promo_id) WHERE promo_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS promo_redemptions_subscription_idx ON promo_redemptions(subscription_id) WHERE subscription_id IS NOT NULL;
