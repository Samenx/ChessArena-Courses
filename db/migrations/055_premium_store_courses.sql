-- Premium opens the store's own courses, not the books instructors sell themselves. The Pricing page's saved
-- words still had the old default line; only that exact line is changed, whatever else the admin wrote stays.
UPDATE app_settings SET value = replace(replace(value::text,
  '"Every chess course included"', '"Every Chess Arena course included"'),
  '"كل دورات الشطرنج مشمولة"', '"كل دورات Chess Arena مشمولة"')::jsonb
WHERE key = 'bots' AND value::text LIKE '%"Every chess course included"%';
