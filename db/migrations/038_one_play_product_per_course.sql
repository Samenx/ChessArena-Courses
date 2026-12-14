-- One Google Play product per course: the language editions of a course share it, since buying
-- either edition unlocks both. Existing pairs move to the English edition's product ID.
DROP INDEX IF EXISTS books_play_product_idx;
CREATE INDEX IF NOT EXISTS books_play_product_lookup_idx ON books(play_product_id) WHERE play_product_id IS NOT NULL;

UPDATE books o SET play_product_id = s.play_product_id
FROM (
  SELECT DISTINCT ON (edition_group) edition_group, play_product_id
  FROM books
  WHERE edition_group IS NOT NULL AND play_product_id IS NOT NULL
  ORDER BY edition_group, (language = 'en') DESC, created_at
) s
WHERE o.edition_group = s.edition_group AND o.play_product_id IS DISTINCT FROM s.play_product_id;
