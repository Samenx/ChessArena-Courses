-- Manual payments (CliQ arranged on WhatsApp): a pending order carries a short reference the
-- customer quotes, expires if never paid, and records which admin approved or rejected it.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS reference TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;
CREATE UNIQUE INDEX IF NOT EXISTS orders_reference_key ON orders(reference) WHERE reference IS NOT NULL;
CREATE INDEX IF NOT EXISTS orders_pending_idx ON orders(created_at DESC) WHERE status='pending_payment';
