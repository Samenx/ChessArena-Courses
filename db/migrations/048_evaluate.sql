-- Evaluate the Position: calm positions from real master games where the best move is a quiet,
-- strategic idea. Players judge the position and find the move. Their notes stay on their own device
-- and are never stored here.
CREATE TABLE IF NOT EXISTS eval_positions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  fen TEXT NOT NULL,
  signature TEXT NOT NULL UNIQUE, -- the first four FEN fields: one position is kept once
  -- the engine: [{ move, cp, pv }], best first, scores for the side to move
  lines JSONB NOT NULL,
  eval_cp INT NOT NULL, -- the position's score from White's side
  best_uci TEXT NOT NULL,
  depth INT NOT NULL DEFAULT 0,
  -- the idea
  theme TEXT NOT NULL CHECK (theme IN ('pawn_break','outpost','open_file','weak_pawn','worst_piece','prophylaxis','king_safety','space','restrict','improve')),
  explanation TEXT NOT NULL DEFAULT '', -- an admin's own sentence; empty = the theme's sentence
  route TEXT[] NOT NULL DEFAULT '{}', -- squares of the plan, for the page's background
  quality INT NOT NULL DEFAULT 0,
  -- the game it comes from
  master_uci TEXT,
  next_moves TEXT[] NOT NULL DEFAULT '{}', -- what the game went on with (up to 6 half-moves), to show the plan
  white TEXT NOT NULL DEFAULT '',
  black TEXT NOT NULL DEFAULT '',
  white_elo INT,
  black_elo INT,
  event TEXT NOT NULL DEFAULT '',
  year INT,
  game_url TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'broadcast' CHECK (source IN ('broadcast','studio','import')),
  -- 'review': found automatically but not sure enough; an admin approves or drops it
  status TEXT NOT NULL DEFAULT 'review' CHECK (status IN ('live','review','hidden')),
  rating INT NOT NULL,
  rating_min INT NOT NULL,
  rating_max INT NOT NULL,
  plays INT NOT NULL DEFAULT 0,
  wins INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS eval_positions_live_idx ON eval_positions(rating) WHERE status = 'live';

-- One position a day, the same for everyone.
CREATE TABLE IF NOT EXISTS eval_daily (
  day DATE PRIMARY KEY,
  position_id UUID NOT NULL REFERENCES eval_positions(id) ON DELETE CASCADE
);

-- One answer per player and position (visitors play the daily one with a browser id).
CREATE TABLE IF NOT EXISTS eval_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  position_id UUID NOT NULL REFERENCES eval_positions(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  client_id TEXT,
  daily BOOLEAN NOT NULL DEFAULT FALSE,
  judgment INT,
  move_uci TEXT,
  mark TEXT,
  candidates TEXT[] NOT NULL DEFAULT '{}',
  think_ms INT,
  score INT,
  delta INT NOT NULL DEFAULT 0,
  owed INT NOT NULL DEFAULT 0, -- points a missed position took; they come back when it is solved on its return
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  answered_at TIMESTAMPTZ,
  CHECK (user_id IS NOT NULL OR client_id IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS eval_attempts_user_pos ON eval_attempts(position_id, user_id) WHERE user_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS eval_attempts_client_pos ON eval_attempts(position_id, client_id) WHERE user_id IS NULL;
CREATE INDEX IF NOT EXISTS eval_attempts_user_idx ON eval_attempts(user_id, created_at DESC);
-- a visitor's answers, found again when they sign in (on every page load, so it must not read the whole table)
CREATE INDEX IF NOT EXISTS eval_attempts_visitor_idx ON eval_attempts(client_id) WHERE user_id IS NULL;

-- A player's positional rating and skill map.
CREATE TABLE IF NOT EXISTS eval_players (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  rating INT NOT NULL,
  data JSONB NOT NULL DEFAULT '{}', -- played, streak, peak, history, themes, sinceRematch
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Broadcast tournaments already read, so they are fetched once.
CREATE TABLE IF NOT EXISTS eval_sources (
  tour_id TEXT PRIMARY KEY,
  name TEXT NOT NULL DEFAULT '',
  games INT NOT NULL DEFAULT 0,
  found INT NOT NULL DEFAULT 0,
  scanned_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
