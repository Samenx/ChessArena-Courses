-- Kinds of bot and of subscription.
--   bot_versions.tier: fast (latest 50 games, free), deep (200 games, Pro), master (up to 2,000 games, Premium).
--   bot_subscriptions.tier: pro (bots) or premium (bots, Master bots and every course).
-- Versions built before this were made from 200 games, so they are In-depth; subscriptions are Pro.
ALTER TABLE bot_versions ADD COLUMN IF NOT EXISTS tier TEXT NOT NULL DEFAULT 'deep';
ALTER TABLE bot_versions DROP CONSTRAINT IF EXISTS bot_versions_tier_check;
ALTER TABLE bot_versions ADD CONSTRAINT bot_versions_tier_check CHECK (tier IN ('fast','deep','master'));

ALTER TABLE bot_subscriptions ADD COLUMN IF NOT EXISTS tier TEXT NOT NULL DEFAULT 'pro';
ALTER TABLE bot_subscriptions DROP CONSTRAINT IF EXISTS bot_subscriptions_tier_check;
ALTER TABLE bot_subscriptions ADD CONSTRAINT bot_subscriptions_tier_check CHECK (tier IN ('pro','premium'));

-- Several bots per account (a subscription feature). One of them is the account's free bot: the one
-- that keeps playing without a subscription.
ALTER TABLE bots DROP CONSTRAINT IF EXISTS bots_owner_id_key;
CREATE INDEX IF NOT EXISTS bots_owner_idx ON bots(owner_id, created_at);
ALTER TABLE bots ADD COLUMN IF NOT EXISTS is_free_pick BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE bots ADD COLUMN IF NOT EXISTS free_pick_at TIMESTAMPTZ;
UPDATE bots SET is_free_pick = true;
CREATE UNIQUE INDEX IF NOT EXISTS bots_one_free_pick ON bots(owner_id) WHERE is_free_pick;
