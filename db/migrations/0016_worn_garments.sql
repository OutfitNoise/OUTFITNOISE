-- Garments a person confirmed as worn after a rating. A look of the app is a complete combination and stays in wear_log;
-- what a photo shows can be half of one, or two garments of the same kind.
CREATE TABLE app.item_wears (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL REFERENCES app.profiles(user_id) ON DELETE CASCADE,
  item_id uuid NOT NULL,
  -- The day stays in the history when the rating goes.
  rating_id uuid,
  worn_on date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (rating_id, item_id),
  -- The pairs of both columns: nobody can point at a garment or a rating of someone else.
  FOREIGN KEY (user_id, item_id) REFERENCES app.items (user_id, id) ON DELETE CASCADE,
  FOREIGN KEY (user_id, rating_id) REFERENCES app.outfit_ratings (user_id, id) ON DELETE SET NULL (rating_id)
);
CREATE INDEX item_wears_item_idx ON app.item_wears (user_id, item_id, worn_on DESC);
ALTER TABLE app.item_wears ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.item_wears FORCE ROW LEVEL SECURITY;
CREATE POLICY own_select ON app.item_wears FOR SELECT TO garderobe_app USING (user_id = (SELECT app.current_user_id()));
CREATE POLICY own_insert ON app.item_wears FOR INSERT TO garderobe_app WITH CHECK (user_id = (SELECT app.current_user_id()));
CREATE POLICY own_delete ON app.item_wears FOR DELETE TO garderobe_app USING (user_id = (SELECT app.current_user_id()));
GRANT SELECT, INSERT, DELETE ON app.item_wears TO garderobe_app;
