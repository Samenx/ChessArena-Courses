-- Editable cover designs. NULL keeps the generated typeset cover.
ALTER TABLE books ADD COLUMN IF NOT EXISTS cover_design JSONB;
