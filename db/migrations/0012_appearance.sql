-- How the interface looks: a theme of themes/registry.ts and light, dark or as the device says. Everybody keeps the original look.
-- The app checks the id against its registry; here only the form counts, so that a new theme needs no migration.
ALTER TABLE app.profiles
  ADD COLUMN theme_id text NOT NULL DEFAULT 'noise' CHECK (theme_id ~ '^[a-z]{2,20}$'),
  ADD COLUMN appearance_mode text NOT NULL DEFAULT 'dark' CHECK (appearance_mode IN ('light', 'dark', 'system')),
  -- Empty: this person has not decided yet, so the app may offer the choice once.
  ADD COLUMN theme_updated_at timestamptz;
GRANT UPDATE (theme_id, appearance_mode, theme_updated_at) ON app.profiles TO garderobe_app;
