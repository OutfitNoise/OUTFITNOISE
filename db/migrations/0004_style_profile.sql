-- The detailed style profile. Answers are validated by lib/domain/style-profile.ts; all of them are voluntary.
ALTER TABLE app.profiles
  ADD COLUMN style jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(style) = 'object' AND pg_column_size(style) < 65536),
  ADD COLUMN onboarding text NOT NULL DEFAULT 'open' CHECK (onboarding IN ('open', 'later', 'done')),
  ADD COLUMN onboarding_step smallint NOT NULL DEFAULT 0 CHECK (onboarding_step BETWEEN 0 AND 50),
  ADD COLUMN share_body_data boolean NOT NULL DEFAULT false,
  ADD COLUMN learning_enabled boolean NOT NULL DEFAULT true;
GRANT UPDATE (style, onboarding, onboarding_step, share_body_data, learning_enabled) ON app.profiles TO garderobe_app;

-- Said "Stimmt": a one-time reason becomes something the person stands by.
ALTER TABLE app.learned_preferences ADD COLUMN confirmed boolean NOT NULL DEFAULT false;
GRANT UPDATE (confirmed) ON app.learned_preferences TO garderobe_app;

-- What Noise AI shall keep in mind, in the person's own sentences. With valid_until it is temporary.
CREATE TABLE app.memories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL REFERENCES app.profiles(user_id) ON DELETE CASCADE,
  text text NOT NULL CHECK (length(text) BETWEEN 1 AND 300),
  valid_until date,
  muted boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX memories_user ON app.memories (user_id, created_at DESC);
ALTER TABLE app.memories ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.memories FORCE ROW LEVEL SECURITY;
CREATE POLICY own_select ON app.memories FOR SELECT TO garderobe_app USING (user_id = (SELECT app.current_user_id()));
CREATE POLICY own_insert ON app.memories FOR INSERT TO garderobe_app WITH CHECK (user_id = (SELECT app.current_user_id()));
CREATE POLICY own_update ON app.memories FOR UPDATE TO garderobe_app USING (user_id = (SELECT app.current_user_id())) WITH CHECK (user_id = (SELECT app.current_user_id()));
CREATE POLICY own_delete ON app.memories FOR DELETE TO garderobe_app USING (user_id = (SELECT app.current_user_id()));
GRANT SELECT, INSERT, DELETE ON app.memories TO garderobe_app;
GRANT UPDATE (text, valid_until, muted, updated_at) ON app.memories TO garderobe_app;
