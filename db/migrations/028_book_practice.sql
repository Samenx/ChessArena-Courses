-- Practice computer for opening books: { enabled, minRating, maxRating }. It plays the book's lines,
-- then plays on at a level the student picks inside the author's range. Null means never set up.
ALTER TABLE books ADD COLUMN IF NOT EXISTS practice JSONB;
