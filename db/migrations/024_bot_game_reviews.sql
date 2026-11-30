-- Engine analysis of a finished bot game, made once by the bot worker and kept for the game review.
-- analysis = { depth, positions: [{ cp, lines: [{ cp, pv: [uci, ...] }] }] }, one entry per position
-- (0 = the start), scores in centipawns from White's side.
CREATE TABLE IF NOT EXISTS bot_game_reviews (
  game_id UUID PRIMARY KEY REFERENCES bot_games(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','done','failed')),
  progress INTEGER NOT NULL DEFAULT 0,
  depth INTEGER,
  analysis JSONB,
  attempts INTEGER NOT NULL DEFAULT 0,
  locked_by TEXT,
  heartbeat_at TIMESTAMPTZ,
  error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS bot_game_reviews_queue ON bot_game_reviews(created_at) WHERE status IN ('queued','running');
