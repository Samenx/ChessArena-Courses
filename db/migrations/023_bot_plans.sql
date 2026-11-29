-- Bot subscriptions can be bought as one of several plans (monthly, 3 months, yearly...).
ALTER TABLE bot_subscriptions ADD COLUMN IF NOT EXISTS plan TEXT NOT NULL DEFAULT '';
