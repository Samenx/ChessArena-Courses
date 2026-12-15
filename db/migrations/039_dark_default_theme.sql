-- The site opens in the dark theme by default. Visitors who picked a theme themselves keep it.
UPDATE app_settings SET value = jsonb_set(value, '{theme}', '"dark"') WHERE key = 'brand';
