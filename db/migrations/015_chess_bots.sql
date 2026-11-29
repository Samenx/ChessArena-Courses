-- Personalized chess bots: a bot imitates one real player, built from their games.
-- A bot is data (versions, decisions, opening tree, a trained move model), never a program.

CREATE TABLE IF NOT EXISTS bots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE, -- one bot per user
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
  source_platform TEXT NOT NULL CHECK (source_platform IN ('lichess','chesscom','pgn')),
  source_username TEXT NOT NULL CHECK (char_length(source_username) BETWEEN 1 AND 60),
  active_version_id UUID,
  share_token TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS bot_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bot_id UUID NOT NULL REFERENCES bots(id) ON DELETE CASCADE,
  version INT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('import','refresh','upload')),
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','analysing','ready','failed','archived')),
  stage TEXT NOT NULL DEFAULT 'queued',
  progress INT NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
  error TEXT,
  game_count INT NOT NULL DEFAULT 0,
  decision_count INT NOT NULL DEFAULT 0,
  profile JSONB,       -- human-readable findings with sample sizes
  model JSONB,         -- trained move-ranking weights and calibrated temperatures
  validation JSONB,    -- held-out agreement and strength measurements
  upload_pgn TEXT,     -- the uploaded PGN text for 'upload' versions (kept for reprocessing)
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ,
  UNIQUE (bot_id, version)
);
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='bots_active_version_fk') THEN
    ALTER TABLE bots ADD CONSTRAINT bots_active_version_fk FOREIGN KEY (active_version_id) REFERENCES bot_versions(id) ON DELETE SET NULL;
  END IF;
END $$;

-- Imported games for one version, normalized across Lichess, Chess.com and PGN uploads.
CREATE TABLE IF NOT EXISTS bot_source_games (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  version_id UUID NOT NULL REFERENCES bot_versions(id) ON DELETE CASCADE,
  platform TEXT NOT NULL,
  external_id TEXT NOT NULL,
  played_at TIMESTAMPTZ,
  time_class TEXT NOT NULL,
  player_color CHAR(1) NOT NULL CHECK (player_color IN ('w','b')),
  player_rating INT,
  opponent_rating INT,
  result TEXT NOT NULL CHECK (result IN ('win','loss','draw')),
  split TEXT NOT NULL DEFAULT 'train' CHECK (split IN ('train','test')),
  pgn TEXT NOT NULL,
  UNIQUE (version_id, external_id)
);

-- Every decision the player made: the position before their move, the move, and its analysis.
CREATE TABLE IF NOT EXISTS bot_decisions (
  id BIGSERIAL PRIMARY KEY,
  version_id UUID NOT NULL REFERENCES bot_versions(id) ON DELETE CASCADE,
  game_id UUID NOT NULL REFERENCES bot_source_games(id) ON DELETE CASCADE,
  ply INT NOT NULL,
  fen TEXT NOT NULL,
  pos_key TEXT NOT NULL,         -- board, side, castling, en passant (no move counters)
  struct_key TEXT NOT NULL,      -- pawn structure + side to move, for similar-position lookup
  material_key TEXT NOT NULL,    -- piece counts, for similar-position lookup
  move_uci TEXT NOT NULL,
  move_san TEXT NOT NULL,
  phase TEXT NOT NULL CHECK (phase IN ('opening','middlegame','endgame')),
  time_class TEXT NOT NULL,
  clock_ms INT,
  split TEXT NOT NULL,
  context JSONB NOT NULL,        -- position context (material, king safety, open/closed, ...)
  candidates JSONB,              -- evaluated candidate moves with features, set by the engine pass
  played_eval INT,               -- centipawns for the mover after the played move
  best_eval INT,
  cp_loss INT,
  tags TEXT[] NOT NULL DEFAULT '{}' -- motif and mistake classifications
);
CREATE INDEX IF NOT EXISTS bot_decisions_pos_idx ON bot_decisions(version_id, pos_key);
CREATE INDEX IF NOT EXISTS bot_decisions_struct_idx ON bot_decisions(version_id, struct_key);
CREATE INDEX IF NOT EXISTS bot_decisions_game_idx ON bot_decisions(game_id, ply);

-- Engine results shared by every bot, so common positions are analysed once.
CREATE TABLE IF NOT EXISTS engine_cache (
  key TEXT PRIMARY KEY,
  result JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Background jobs (the worker claims them with SKIP LOCKED).
CREATE TABLE IF NOT EXISTS bot_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  version_id UUID NOT NULL REFERENCES bot_versions(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','done','failed')),
  attempts INT NOT NULL DEFAULT 0,
  locked_by TEXT,
  heartbeat_at TIMESTAMPTZ,
  error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS bot_jobs_status_idx ON bot_jobs(status, created_at);

-- People a bot was shared with (the owner is not listed here).
CREATE TABLE IF NOT EXISTS bot_access (
  bot_id UUID NOT NULL REFERENCES bots(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (bot_id, user_id)
);

-- The one free game: scope 'own' for the user's own bot (survives deleting and recreating it),
-- or the bot id for a shared bot.
CREATE TABLE IF NOT EXISTS bot_free_games (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  scope TEXT NOT NULL,
  used_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, scope)
);

-- Monthly bot subscriptions, paid manually and confirmed by an admin.
CREATE TABLE IF NOT EXISTS bot_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','rejected')),
  amount NUMERIC(10,2) NOT NULL CHECK (amount >= 0),
  currency TEXT NOT NULL,
  days INT NOT NULL CHECK (days > 0),
  reference TEXT NOT NULL DEFAULT '',
  starts_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS bot_subscriptions_one_pending ON bot_subscriptions(user_id) WHERE status='pending';
CREATE INDEX IF NOT EXISTS bot_subscriptions_user_idx ON bot_subscriptions(user_id, ends_at DESC);

-- Games people play against bots. Never fed back into the bot's profile.
CREATE TABLE IF NOT EXISTS bot_games (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bot_id UUID NOT NULL REFERENCES bots(id) ON DELETE CASCADE,
  version_id UUID REFERENCES bot_versions(id) ON DELETE SET NULL,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_color CHAR(1) NOT NULL CHECK (user_color IN ('w','b')),
  time_class TEXT NOT NULL,
  moves TEXT[] NOT NULL DEFAULT '{}',
  reasons JSONB NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','finished')),
  result TEXT CHECK (result IN ('win','loss','draw')),
  ending TEXT,
  free BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS bot_games_one_active ON bot_games(bot_id, user_id) WHERE status='active';

INSERT INTO app_settings(key,value) VALUES ('bots', '{"enabled":true,"price":5,"days":30,"instructions":""}'::jsonb)
ON CONFLICT(key) DO NOTHING;
