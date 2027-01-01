-- What an admin asks to change in single lessons when sending a book back: [{ "lessonId": …, "note": … }].
-- Shown with review_note, and cleared with it.
ALTER TABLE books ADD COLUMN IF NOT EXISTS review_lesson_notes JSONB NOT NULL DEFAULT '[]'::jsonb;
