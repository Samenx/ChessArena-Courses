-- A bot built from a Chess.com player shows that player's profile photo (until its owner draws a face).
ALTER TABLE bots ADD COLUMN IF NOT EXISTS photo TEXT;

-- Language editions are one course: a free sample lesson is free in every edition. Lessons match by
-- chapter order and lesson order. Earlier, marking a sample in one edition did not reach the others, so
-- every lesson that is a sample in any edition becomes one in all of them.
WITH ranked AS (
  SELECT l.id, l.is_preview, b.id AS book_id, b.edition_group,
    DENSE_RANK() OVER (PARTITION BY b.id ORDER BY c.position, c.id) AS ch,
    ROW_NUMBER() OVER (PARTITION BY c.id ORDER BY l.position, l.id) AS ln
  FROM books b JOIN chapters c ON c.book_id = b.id JOIN lessons l ON l.chapter_id = c.id
  WHERE b.edition_group IS NOT NULL
)
UPDATE lessons t SET is_preview = true
FROM ranked o, ranked s
WHERE t.id = o.id AND s.edition_group = o.edition_group AND s.book_id <> o.book_id
  AND s.ch = o.ch AND s.ln = o.ln AND s.is_preview AND NOT o.is_preview;
