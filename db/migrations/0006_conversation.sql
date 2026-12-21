-- One ongoing conversation per person. data holds the proposed looks and what the conversation is about; no picture is kept.
CREATE TABLE app.chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL REFERENCES app.profiles(user_id) ON DELETE CASCADE,
  request_key uuid NOT NULL,
  role text NOT NULL CHECK (role IN ('person', 'noise')),
  text text NOT NULL CHECK (length(text) <= 2000),
  data jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(data) = 'object' AND pg_column_size(data) < 16384),
  feedback jsonb CHECK (jsonb_typeof(feedback) = 'object' AND pg_column_size(feedback) < 4096),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (user_id, request_key, role)
);
CREATE INDEX chat_messages_user ON app.chat_messages (user_id, created_at DESC);
ALTER TABLE app.chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.chat_messages FORCE ROW LEVEL SECURITY;
CREATE POLICY own_select ON app.chat_messages FOR SELECT TO garderobe_app USING (user_id = (SELECT app.current_user_id()));
CREATE POLICY own_insert ON app.chat_messages FOR INSERT TO garderobe_app WITH CHECK (user_id = (SELECT app.current_user_id()));
CREATE POLICY own_update ON app.chat_messages FOR UPDATE TO garderobe_app USING (user_id = (SELECT app.current_user_id())) WITH CHECK (user_id = (SELECT app.current_user_id()));
CREATE POLICY own_delete ON app.chat_messages FOR DELETE TO garderobe_app USING (user_id = (SELECT app.current_user_id()));
GRANT SELECT, INSERT, DELETE ON app.chat_messages TO garderobe_app;
GRANT UPDATE (feedback) ON app.chat_messages TO garderobe_app;

-- Something Noise AI would like to remember. It counts only after the person has agreed.
ALTER TABLE app.memories ADD COLUMN confirmed boolean NOT NULL DEFAULT true;
GRANT UPDATE (confirmed) ON app.memories TO garderobe_app;

ALTER TABLE app.outfit_ratings ADD COLUMN feedback jsonb CHECK (jsonb_typeof(feedback) = 'object' AND pg_column_size(feedback) < 4096);
GRANT UPDATE (feedback) ON app.outfit_ratings TO garderobe_app;
ALTER TABLE app.outfit_feedback ADD COLUMN note text NOT NULL DEFAULT '' CHECK (length(note) <= 300);
GRANT UPDATE (note) ON app.outfit_feedback TO garderobe_app;
