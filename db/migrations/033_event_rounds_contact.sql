-- Events: how the rounds are played, joining by contacting the organizer (WhatsApp, Facebook,
-- Instagram), the choice to hide how many people registered, and people the organizer adds by hand.
ALTER TABLE chess_events ADD COLUMN IF NOT EXISTS pairing TEXT NOT NULL DEFAULT '';
ALTER TABLE chess_events ADD COLUMN IF NOT EXISTS rounds INTEGER CHECK (rounds IS NULL OR rounds BETWEEN 1 AND 99);
ALTER TABLE chess_events ADD COLUMN IF NOT EXISTS rounds_note TEXT NOT NULL DEFAULT '';
ALTER TABLE chess_events ADD COLUMN IF NOT EXISTS join_contact JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE chess_events ADD COLUMN IF NOT EXISTS show_registered BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE chess_events DROP CONSTRAINT IF EXISTS chess_events_join_mode_check;
ALTER TABLE chess_events ADD CONSTRAINT chess_events_join_mode_check CHECK (join_mode IN ('register','external','contact','none'));

-- Someone the organizer added by hand has no account here; added_by says who added them.
ALTER TABLE chess_event_registrations ALTER COLUMN user_id DROP NOT NULL;
ALTER TABLE chess_event_registrations ADD COLUMN IF NOT EXISTS added_by UUID REFERENCES users(id) ON DELETE SET NULL;
