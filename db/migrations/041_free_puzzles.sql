-- Puzzles an author opens to everyone in a paid book, besides those of its free sample lessons.
ALTER TABLE books ADD COLUMN IF NOT EXISTS free_puzzles TEXT[] NOT NULL DEFAULT '{}';
