-- A person can use their own ChatGPT plan instead of an API key. Both stay stored; `access` says which one the app uses.
-- Everybody keeps the key they have. An empty base_url means that there is no provider with a key.
ALTER TABLE app.ai_settings ADD COLUMN access text NOT NULL DEFAULT 'key' CHECK (access IN ('key', 'chatgpt'));
GRANT UPDATE (access) ON app.ai_settings TO garderobe_app;

-- client_id and subject stay after signing out: OpenAI wants the same registration for the next sign-in of the same account.
CREATE TABLE app.chatgpt_accounts (
  user_id text PRIMARY KEY REFERENCES app.profiles(user_id) ON DELETE CASCADE,
  state text NOT NULL CHECK (state IN ('connected', 'expired', 'disconnected')),
  client_id text NOT NULL CHECK (length(client_id) BETWEEN 1 AND 200),
  subject text NOT NULL CHECK (length(subject) BETWEEN 1 AND 300),
  vision_model text NOT NULL DEFAULT '',
  text_model text NOT NULL DEFAULT '',
  -- Access and refresh token together, encrypted.
  ciphertext bytea,
  iv bytea CHECK (octet_length(iv) = 12),
  auth_tag bytea CHECK (octet_length(auth_tag) = 16),
  key_version integer,
  expires_at timestamptz,
  -- Every refresh token works once, so only one request at a time may renew.
  renewing_until timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((state = 'connected') = (ciphertext IS NOT NULL)),
  CHECK (num_nulls(ciphertext, iv, auth_tag, key_version, expires_at) IN (0, 5))
);
ALTER TABLE app.chatgpt_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.chatgpt_accounts FORCE ROW LEVEL SECURITY;
CREATE POLICY own_select ON app.chatgpt_accounts FOR SELECT TO garderobe_app USING (user_id = (SELECT app.current_user_id()));
CREATE POLICY own_insert ON app.chatgpt_accounts FOR INSERT TO garderobe_app WITH CHECK (user_id = (SELECT app.current_user_id()));
CREATE POLICY own_update ON app.chatgpt_accounts FOR UPDATE TO garderobe_app USING (user_id = (SELECT app.current_user_id())) WITH CHECK (user_id = (SELECT app.current_user_id()));
GRANT SELECT, INSERT ON app.chatgpt_accounts TO garderobe_app;
GRANT UPDATE (state, client_id, subject, vision_model, text_model, ciphertext, iv, auth_tag, key_version, expires_at, renewing_until, updated_at) ON app.chatgpt_accounts TO garderobe_app;
