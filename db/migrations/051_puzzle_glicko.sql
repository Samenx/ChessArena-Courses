-- Puzzle ratings move to Glicko-2. rd: how unsure the rating still is; vol: how erratic the player is.
-- Empty for players from before: their RD is worked out from how many puzzles they played.
ALTER TABLE puzzle_players ADD COLUMN IF NOT EXISTS rd REAL;
ALTER TABLE puzzle_players ADD COLUMN IF NOT EXISTS vol REAL;
