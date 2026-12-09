-- Google Play billing for the Android app.
-- A course is sold in the app as a one-time Play product; its id is set in the Studio.
ALTER TABLE books ADD COLUMN IF NOT EXISTS play_product_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS books_play_product_idx ON books(play_product_id) WHERE play_product_id IS NOT NULL;

-- Every Play purchase, once per purchase token. Courses get a paid order (so they appear with the
-- other payments); Pro and Premium passes (products like pro_d30) get an active subscription.
CREATE TABLE IF NOT EXISTS play_purchases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  purchase_token TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('course','pass')),
  product_id TEXT NOT NULL,
  google_order_id TEXT,
  order_id UUID REFERENCES orders(id) ON DELETE SET NULL,
  book_id TEXT REFERENCES books(id) ON DELETE SET NULL,
  subscription_id UUID REFERENCES bot_subscriptions(id) ON DELETE SET NULL,
  amount NUMERIC(10,2),
  currency CHAR(3),
  state TEXT NOT NULL DEFAULT 'granted' CHECK (state IN ('granted','revoked')),
  -- told Google we delivered it (acknowledged, or consumed for a pass); retried until it works
  settled BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS play_purchases_user_idx ON play_purchases(user_id);
CREATE INDEX IF NOT EXISTS play_purchases_unsettled_idx ON play_purchases(created_at) WHERE NOT settled;
