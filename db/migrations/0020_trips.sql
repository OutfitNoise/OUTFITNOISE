-- Journeys and their packing lists. The looks of the days stay in day_plans, so that every day has one plan, at home and away.
CREATE TABLE app.trips (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL REFERENCES app.profiles(user_id) ON DELETE CASCADE,
  place text NOT NULL CHECK (length(place) BETWEEN 1 AND 120),
  latitude double precision NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude double precision NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  first_day date NOT NULL,
  last_day date NOT NULL,
  bag text NOT NULL CHECK (bag IN ('backpack', 'cabin', 'suitcase')),
  washes boolean NOT NULL DEFAULT false,
  -- What most days are for. The usual week at home does not count on a journey.
  occasion text NOT NULL CHECK (length(occasion) <= 40),
  -- The weather there, only for these days. weather_at is the last attempt, also when no service answered.
  weather jsonb,
  weather_at timestamptz,
  -- True when the bag was packed for the forecast of every day, or the person decided that it stays as it is.
  settled boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, id),
  CHECK (last_day >= first_day AND last_day - first_day < 14)
);
CREATE INDEX trips_days_idx ON app.trips (user_id, first_day);

-- An entry is a garment of the closet or own words such as "charger".
CREATE TABLE app.trip_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  trip_id uuid NOT NULL,
  item_id uuid,
  label text CHECK (length(label) BETWEEN 1 AND 80),
  count smallint NOT NULL DEFAULT 1 CHECK (count BETWEEN 1 AND 99),
  packed boolean NOT NULL DEFAULT false,
  -- The person put it on the list. The app never takes it off again.
  by_hand boolean NOT NULL DEFAULT false,
  -- Not now(): entries that are written together keep their order.
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (trip_id, item_id),
  CHECK (num_nonnulls(item_id, label) = 1),
  -- The pairs of both columns: nobody can point at a journey or a garment of someone else.
  FOREIGN KEY (user_id, trip_id) REFERENCES app.trips (user_id, id) ON DELETE CASCADE,
  FOREIGN KEY (user_id, item_id) REFERENCES app.items (user_id, id) ON DELETE CASCADE
);
CREATE INDEX trip_items_trip_idx ON app.trip_items (user_id, trip_id);
CREATE INDEX trip_items_item_idx ON app.trip_items (user_id, item_id);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['trips', 'trip_items']
  LOOP
    EXECUTE format('ALTER TABLE app.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE app.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY own_select ON app.%I FOR SELECT TO garderobe_app USING (user_id = (SELECT app.current_user_id()))', t);
    EXECUTE format('CREATE POLICY own_insert ON app.%I FOR INSERT TO garderobe_app WITH CHECK (user_id = (SELECT app.current_user_id()))', t);
    EXECUTE format('CREATE POLICY own_update ON app.%I FOR UPDATE TO garderobe_app USING (user_id = (SELECT app.current_user_id())) WITH CHECK (user_id = (SELECT app.current_user_id()))', t);
    EXECUTE format('CREATE POLICY own_delete ON app.%I FOR DELETE TO garderobe_app USING (user_id = (SELECT app.current_user_id()))', t);
    EXECUTE format('GRANT SELECT, INSERT, DELETE ON app.%I TO garderobe_app', t);
  END LOOP;
END $$;
GRANT UPDATE (place, latitude, longitude, first_day, last_day, bag, washes, occasion, weather, weather_at, settled, updated_at) ON app.trips TO garderobe_app;
GRANT UPDATE (count, packed, by_hand) ON app.trip_items TO garderobe_app;
