-- Optional game clock for bot games. NULL white_ms means an untimed game.
ALTER TABLE bot_games ADD COLUMN IF NOT EXISTS white_ms INTEGER;
ALTER TABLE bot_games ADD COLUMN IF NOT EXISTS black_ms INTEGER;
ALTER TABLE bot_games ADD COLUMN IF NOT EXISTS increment_ms INTEGER NOT NULL DEFAULT 0;
ALTER TABLE bot_games ADD COLUMN IF NOT EXISTS turn_started_at TIMESTAMPTZ;
