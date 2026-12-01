-- Bots are built on the owner's device now: the server fetches the games ('fetching'), then the
-- version waits for the owner's browser ('waiting') and is 'analysing' while that browser works.
ALTER TABLE bot_versions DROP CONSTRAINT IF EXISTS bot_versions_status_check;
ALTER TABLE bot_versions ADD CONSTRAINT bot_versions_status_check
  CHECK (status IN ('queued','fetching','waiting','analysing','ready','failed','archived'));
-- Builds the old server worker had started: games already fetched → wait for the browser;
-- otherwise fetch them again when the owner opens the bot.
UPDATE bot_versions v SET status='waiting', stage='waiting', progress=5
  WHERE v.status='analysing' AND EXISTS (SELECT 1 FROM bot_source_games g WHERE g.version_id=v.id);
UPDATE bot_versions SET status='queued', stage='queued', progress=0 WHERE status='analysing';
UPDATE bot_jobs SET status='done', finished_at=NOW() WHERE status IN ('queued','running');
