-- An event can name its own organizer (a club, a company) without changing the organizer profile
-- or any other event. Empty: the profile's name is shown.
ALTER TABLE chess_events ADD COLUMN IF NOT EXISTS organizer_name TEXT NOT NULL DEFAULT '';
