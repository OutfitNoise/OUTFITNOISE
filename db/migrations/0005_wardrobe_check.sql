-- What the person said about garments on outfit photos. 'same' = it is this item, 'other' = it is not, 'ignore' = never ask again.
-- facts are the visible attributes at that moment; no picture is kept.
CREATE TABLE app.sightings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL REFERENCES app.profiles(user_id) ON DELETE CASCADE,
  item_id uuid,
  verdict text NOT NULL CHECK (verdict IN ('same', 'other', 'ignore')),
  facts jsonb NOT NULL CHECK (jsonb_typeof(facts) = 'object' AND pg_column_size(facts) < 4096),
  created_at timestamptz NOT NULL DEFAULT now(),
  -- The pair of both columns: nobody can point at a garment of someone else.
  FOREIGN KEY (user_id, item_id) REFERENCES app.items(user_id, id) ON DELETE CASCADE,
  CHECK ((verdict = 'ignore') = (item_id IS NULL))
);
CREATE INDEX sightings_user ON app.sightings (user_id, item_id, created_at DESC);
ALTER TABLE app.sightings ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.sightings FORCE ROW LEVEL SECURITY;
CREATE POLICY own_select ON app.sightings FOR SELECT TO garderobe_app USING (user_id = (SELECT app.current_user_id()));
CREATE POLICY own_insert ON app.sightings FOR INSERT TO garderobe_app WITH CHECK (user_id = (SELECT app.current_user_id()));
CREATE POLICY own_delete ON app.sightings FOR DELETE TO garderobe_app USING (user_id = (SELECT app.current_user_id()));
GRANT SELECT, INSERT, DELETE ON app.sightings TO garderobe_app;
