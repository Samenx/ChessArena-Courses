-- The free trial is the same in every book: its first 3 lessons, in reading order (see server/lib/trial.js).
UPDATE lessons t SET is_preview = (r.n <= 3)
FROM (
  SELECT l.id, ROW_NUMBER() OVER (PARTITION BY c.book_id ORDER BY c.position, c.id, l.position, l.id) AS n
  FROM lessons l JOIN chapters c ON c.id = l.chapter_id
) r
WHERE t.id = r.id AND t.is_preview IS DISTINCT FROM (r.n <= 3);
