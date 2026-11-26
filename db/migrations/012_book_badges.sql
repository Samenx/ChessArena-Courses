-- A completion badge is optional per book: NULL means the book has no badge.
-- { "name": "Endgame Master", "color": "#2f6690", "threshold": 80, "requireFinal": true }
ALTER TABLE books ADD COLUMN IF NOT EXISTS badge JSONB;
-- Earned badges keep the badge's name and colour as they were when it was earned.
ALTER TABLE course_badges ADD COLUMN IF NOT EXISTS badge_name TEXT NOT NULL DEFAULT '';
ALTER TABLE course_badges ADD COLUMN IF NOT EXISTS badge_color TEXT NOT NULL DEFAULT '';
