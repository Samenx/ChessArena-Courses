-- Games against a book's opening computer are kept with the bot games, so every game a player has
-- played shows in one history and uses the same review. A game has a bot or a book, never neither.
ALTER TABLE bot_games ALTER COLUMN bot_id DROP NOT NULL;
ALTER TABLE bot_games ADD COLUMN IF NOT EXISTS book_id TEXT REFERENCES books(id) ON DELETE CASCADE;
-- Opening practice details: { mode: 'free' | 'drill', rating, bookPlies, mistakes }.
ALTER TABLE bot_games ADD COLUMN IF NOT EXISTS practice JSONB;
DO $$ BEGIN
  ALTER TABLE bot_games ADD CONSTRAINT bot_games_opponent CHECK (bot_id IS NOT NULL OR book_id IS NOT NULL);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE INDEX IF NOT EXISTS bot_games_user_created ON bot_games(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS bot_games_bot_created ON bot_games(bot_id, created_at DESC);
