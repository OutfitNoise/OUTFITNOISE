-- The looks of the day may use pictures of the pieces. The setting for these looks promised so far that no photos leave the
-- server, so nobody gets this without switching it on.
ALTER TABLE app.ai_settings ADD COLUMN looks_photos boolean NOT NULL DEFAULT false;
GRANT UPDATE (looks_photos) ON app.ai_settings TO garderobe_app;
