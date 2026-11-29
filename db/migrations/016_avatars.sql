-- Face avatars: a small JSON description (skin, hair, eyes, ...) drawn as SVG in the browser.
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar JSONB;
ALTER TABLE bots ADD COLUMN IF NOT EXISTS avatar JSONB;
