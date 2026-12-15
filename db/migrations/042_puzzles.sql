-- The Puzzles page: rated puzzles in categories, imported in packs from a text file.
CREATE TABLE IF NOT EXISTS puzzle_packs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  author TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  source_text TEXT NOT NULL DEFAULT '', -- the last file imported, to download and edit again
  published BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS puzzle_packs_title ON puzzle_packs (LOWER(title));

CREATE TABLE IF NOT EXISTS puzzles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pack_id UUID NOT NULL REFERENCES puzzle_packs(id) ON DELETE CASCADE,
  position INT NOT NULL DEFAULT 0,
  signature TEXT NOT NULL UNIQUE, -- board, side to move and first answer: the same puzzle is never stored twice
  title TEXT NOT NULL DEFAULT '',
  step JSONB NOT NULL,
  themes TEXT[] NOT NULL, -- keys of sub-categories, the main one first; the categories live in app_settings 'puzzle_categories'
  elo_min INT NOT NULL,
  elo_max INT NOT NULL CHECK (elo_max >= elo_min),
  rating INT NOT NULL, -- drifts with results, inside elo_min..elo_max
  language TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('en','ar','both')),
  hidden BOOLEAN NOT NULL DEFAULT FALSE,
  plays INT NOT NULL DEFAULT 0,
  wins INT NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS puzzles_pack ON puzzles (pack_id, position);

-- One row per learner: their Elo, the same for every category, and their latest results (history).
CREATE TABLE IF NOT EXISTS puzzle_players (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  rating INT NOT NULL,
  peak INT NOT NULL,
  played INT NOT NULL DEFAULT 0,
  won INT NOT NULL DEFAULT 0,
  drawn INT NOT NULL DEFAULT 0,
  streak INT NOT NULL DEFAULT 0,
  best_streak INT NOT NULL DEFAULT 0,
  best_win INT NOT NULL DEFAULT 0,
  since_rematch INT NOT NULL DEFAULT 0,
  history JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- A learner's first, rated result on each puzzle. owed: points a lost puzzle took, returned by winning the rematch.
CREATE TABLE IF NOT EXISTS puzzle_attempts (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  puzzle_id UUID NOT NULL REFERENCES puzzles(id) ON DELETE CASCADE,
  result TEXT NOT NULL CHECK (result IN ('win','draw','loss')),
  called BOOLEAN NOT NULL DEFAULT FALSE,
  delta INT NOT NULL,
  owed INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  rematched_at TIMESTAMPTZ,
  PRIMARY KEY (user_id, puzzle_id)
);
CREATE INDEX IF NOT EXISTS puzzle_attempts_owed ON puzzle_attempts (user_id, created_at) WHERE owed > 0;
