-- Guess the Elo: real public Chess.com games shown without names or ratings. One game a day is shared by
-- everyone (daily_date); the rest wait in a pool for Pro players. Usernames and game links are never kept.
CREATE TABLE IF NOT EXISTS elo_games (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  daily_date DATE UNIQUE,
  band TEXT NOT NULL CHECK (band IN ('beginner','novice','club','advanced','expert','master')),
  time_class TEXT NOT NULL CHECK (time_class IN ('blitz','rapid')),
  time_control TEXT NOT NULL,
  moves TEXT[] NOT NULL,
  result TEXT NOT NULL CHECK (result IN ('1-0','0-1','1/2-1/2')),
  termination TEXT NOT NULL,
  white_rating INT NOT NULL,
  black_rating INT NOT NULL,
  source_hash TEXT NOT NULL UNIQUE, -- SHA-256 of the Chess.com game id, only to skip a game seen before
  played_month TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS elo_games_band_idx ON elo_games(band) WHERE daily_date IS NULL;

-- One row per player and game. A row with no guess yet is a Pro game handed out and not answered.
CREATE TABLE IF NOT EXISTS elo_guesses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id UUID NOT NULL REFERENCES elo_games(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  client_id TEXT,
  daily BOOLEAN NOT NULL DEFAULT FALSE,
  white_guess INT,
  black_guess INT,
  score INT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  guessed_at TIMESTAMPTZ,
  CHECK (user_id IS NOT NULL OR client_id IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS elo_guesses_user_game ON elo_guesses(game_id, user_id) WHERE user_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS elo_guesses_client_game ON elo_guesses(game_id, client_id) WHERE user_id IS NULL;
CREATE INDEX IF NOT EXISTS elo_guesses_user_idx ON elo_guesses(user_id, created_at DESC);
