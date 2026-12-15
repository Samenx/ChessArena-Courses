-- The Paddle customer who paid (ctm_...), from the webhook. The browser gives it to Paddle.js for Paddle Retain.
ALTER TABLE paddle_payments ADD COLUMN IF NOT EXISTS customer_id TEXT;
