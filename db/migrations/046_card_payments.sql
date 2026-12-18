-- Card payments on the website through Polar. One row per checkout opened.
-- Nothing is unlocked while a row is 'open': only Polar's signed webhook makes it 'granted'.
CREATE TABLE IF NOT EXISTS card_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  -- Polar's checkout, and the order once there is one
  session_id TEXT NOT NULL UNIQUE,
  payment_id TEXT UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('course','pass')),
  -- what was sold and at which price, fixed when the checkout opened
  quote JSONB NOT NULL,
  amount NUMERIC(10,2) NOT NULL CHECK (amount > 0),
  currency CHAR(3) NOT NULL DEFAULT 'USD',
  -- 'review': paid, but something did not match, so a person has to look at it
  state TEXT NOT NULL DEFAULT 'open' CHECK (state IN ('open','granted','review','revoked')),
  order_id UUID REFERENCES orders(id) ON DELETE SET NULL,
  subscription_id UUID REFERENCES bot_subscriptions(id) ON DELETE SET NULL,
  -- refund id -> amount in cents
  refunds JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  granted_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS card_payments_user_idx ON card_payments(user_id);

-- The card provider used before was never switched on, so its table holds no real payment.
DROP TABLE IF EXISTS paddle_payments;
