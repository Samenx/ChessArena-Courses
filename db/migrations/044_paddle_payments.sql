-- Card payments on the website through Paddle. One row per checkout opened, once per Paddle transaction.
-- Nothing is unlocked while a row is 'open': only Paddle's signed webhook makes it 'granted'.
CREATE TABLE IF NOT EXISTS paddle_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  transaction_id TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('course','pass')),
  -- what was sold and at which price, fixed when the checkout opened
  quote JSONB NOT NULL,
  amount NUMERIC(10,2) NOT NULL CHECK (amount > 0),
  currency CHAR(3) NOT NULL DEFAULT 'USD',
  -- 'review': paid, but something did not match, so a person has to look at it
  state TEXT NOT NULL DEFAULT 'open' CHECK (state IN ('open','granted','review','revoked')),
  order_id UUID REFERENCES orders(id) ON DELETE SET NULL,
  subscription_id UUID REFERENCES bot_subscriptions(id) ON DELETE SET NULL,
  -- Paddle's line item id -> course id, to take back one course of a larger order
  line_items JSONB NOT NULL DEFAULT '{}',
  -- approved refunds and chargebacks: adjustment id -> amount in cents
  refunds JSONB NOT NULL DEFAULT '{}',
  refunded_books JSONB NOT NULL DEFAULT '[]',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  granted_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS paddle_payments_user_idx ON paddle_payments(user_id);
CREATE INDEX IF NOT EXISTS paddle_payments_order_idx ON paddle_payments(order_id) WHERE order_id IS NOT NULL;
