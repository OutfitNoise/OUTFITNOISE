ALTER TABLE app.ai_settings
  ADD COLUMN product_search boolean NOT NULL DEFAULT true,
  ADD COLUMN search_used boolean NOT NULL DEFAULT false,
  ADD COLUMN search_country text NOT NULL DEFAULT 'DE' CHECK (search_country ~ '^[A-Z]{2}$');
GRANT UPDATE (product_search, search_used, search_country) ON app.ai_settings TO garderobe_app;

-- What an online search found, so that the same question is not paid for twice. Addresses and facts only, no picture.
CREATE TABLE app.product_searches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL REFERENCES app.profiles(user_id) ON DELETE CASCADE,
  item_id uuid,
  query text NOT NULL CHECK (length(query) <= 200),
  options text NOT NULL CHECK (length(options) <= 20),
  candidates jsonb NOT NULL CHECK (jsonb_typeof(candidates) = 'array' AND pg_column_size(candidates) < 65536),
  -- Fingerprint of the photo the candidates were compared with.
  compared_with text CHECK (length(compared_with) = 64),
  rejected boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (user_id, item_id) REFERENCES app.items(user_id, id) ON DELETE CASCADE
);
CREATE INDEX product_searches_user ON app.product_searches (user_id, created_at DESC);
ALTER TABLE app.product_searches ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.product_searches FORCE ROW LEVEL SECURITY;
CREATE POLICY own_select ON app.product_searches FOR SELECT TO garderobe_app USING (user_id = (SELECT app.current_user_id()));
CREATE POLICY own_insert ON app.product_searches FOR INSERT TO garderobe_app WITH CHECK (user_id = (SELECT app.current_user_id()));
CREATE POLICY own_update ON app.product_searches FOR UPDATE TO garderobe_app USING (user_id = (SELECT app.current_user_id())) WITH CHECK (user_id = (SELECT app.current_user_id()));
CREATE POLICY own_delete ON app.product_searches FOR DELETE TO garderobe_app USING (user_id = (SELECT app.current_user_id()));
GRANT SELECT, INSERT, DELETE ON app.product_searches TO garderobe_app;
GRANT UPDATE (candidates, compared_with, rejected) ON app.product_searches TO garderobe_app;
