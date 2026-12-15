-- The home page's first hero shows the feature slider instead of its text (it can be turned off in Site settings).
UPDATE app_settings SET value = jsonb_set(value, '{sections}', (
  SELECT jsonb_agg(CASE WHEN n = first_hero THEN jsonb_set(section, '{content,slider}', 'true') ELSE section END ORDER BY n)
  FROM (
    SELECT section, n, min(n) FILTER (WHERE section->>'type' = 'hero') OVER () AS first_hero
    FROM jsonb_array_elements(value->'sections') WITH ORDINALITY AS s(section, n)
  ) AS numbered
))
WHERE key = 'home' AND jsonb_typeof(value->'sections') = 'array' AND jsonb_array_length(value->'sections') > 0;
