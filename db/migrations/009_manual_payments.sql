CREATE TABLE IF NOT EXISTS manual_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID REFERENCES users(id) ON DELETE SET NULL,
  book_id TEXT REFERENCES books(id) ON DELETE SET NULL,
  amount_jod NUMERIC(10,2) NOT NULL CHECK (amount_jod >= 0),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','rejected')),
  reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS manual_payments_one_pending_per_student_course
  ON manual_payments(student_id, book_id) WHERE status='pending' AND student_id IS NOT NULL AND book_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS manual_payments_status_created_idx ON manual_payments(status, created_at DESC);

INSERT INTO app_settings(key,value) VALUES ('manual_payment', '{"whatsapp":"","instructions":""}'::jsonb)
ON CONFLICT(key) DO NOTHING;
