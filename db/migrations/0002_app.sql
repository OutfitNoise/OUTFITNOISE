-- Domain tables. Every user-owned table has ENABLE + FORCE row-level security.
-- UPDATE is granted per column: id and user_id can never change owner.
GRANT USAGE ON SCHEMA app TO garderobe_app;
GRANT SELECT ON app.schema_migrations TO garderobe_app;

CREATE FUNCTION app.current_user_id() RETURNS text LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('app.user_id', true), '') $$;
GRANT EXECUTE ON FUNCTION app.current_user_id() TO garderobe_app;

CREATE TABLE app.profiles (
  user_id text PRIMARY KEY REFERENCES auth."user"(id) ON DELETE CASCADE,
  display_name text NOT NULL DEFAULT '',
  location_name text,
  latitude double precision CHECK (latitude BETWEEN -90 AND 90),
  longitude double precision CHECK (longitude BETWEEN -180 AND 180),
  timezone text NOT NULL DEFAULT 'Europe/Berlin',
  style_text text NOT NULL DEFAULT '',
  style_tags text[] NOT NULL DEFAULT '{}',
  favorite_colors text[] NOT NULL DEFAULT '{}',
  contrast smallint NOT NULL DEFAULT 0 CHECK (contrast BETWEEN -2 AND 2),
  never_terms text[] NOT NULL DEFAULT '{}',
  commute text NOT NULL DEFAULT 'walk' CHECK (commute IN ('bike', 'walk', 'transit', 'car')),
  default_occasion text NOT NULL DEFAULT 'casual',
  store_rating_photos boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE app.items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL REFERENCES app.profiles(user_id) ON DELETE CASCADE,
  upload_key uuid,
  name text NOT NULL DEFAULT '',
  category text NOT NULL CHECK (category IN ('top', 'pants', 'skirt', 'dress', 'outerwear', 'shoes', 'accessory')),
  layer text CHECK (layer IN ('base', 'mid')),
  subcategory text,
  color_name text,
  color_hex text CHECK (color_hex ~ '^#[0-9a-f]{6}$'),
  secondary_colors jsonb NOT NULL DEFAULT '[]',
  pattern text,
  material text,
  warmth smallint CHECK (warmth BETWEEN 1 AND 5),
  formality smallint CHECK (formality BETWEEN 1 AND 5),
  waterproof boolean,
  length text CHECK (length IN ('short', 'regular', 'long')),
  seasons text[] NOT NULL DEFAULT '{}',
  style_tags text[] NOT NULL DEFAULT '{}',
  detail text,
  provenance jsonb NOT NULL DEFAULT '{}',
  crop jsonb,
  availability text NOT NULL DEFAULT 'available' CHECK (availability IN ('available', 'laundry', 'lent')),
  never_wear boolean NOT NULL DEFAULT false,
  price_cents integer CHECK (price_cents >= 0),
  analysis_status text NOT NULL DEFAULT 'none' CHECK (analysis_status IN ('none', 'queued', 'running', 'done', 'failed')),
  analysis_error text,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, id),
  UNIQUE (user_id, upload_key)
);
CREATE INDEX items_user_category_idx ON app.items (user_id, category, availability);

-- A confirmed fact about two own items. For the fit relations item_a is worn under item_b.
CREATE TABLE app.item_pairs (
  user_id text NOT NULL,
  item_a uuid NOT NULL,
  item_b uuid NOT NULL,
  relation text NOT NULL CHECK (relation IN ('fits_over', 'not_over', 'never_together')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, item_a, item_b),
  CHECK (item_a <> item_b),
  FOREIGN KEY (user_id, item_a) REFERENCES app.items (user_id, id) ON DELETE CASCADE,
  FOREIGN KEY (user_id, item_b) REFERENCES app.items (user_id, id) ON DELETE CASCADE
);

CREATE TABLE app.outfits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL REFERENCES app.profiles(user_id) ON DELETE CASCADE,
  combo_key text NOT NULL,
  title text,
  source text NOT NULL CHECK (source IN ('suggestion', 'manual')),
  saved boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, id),
  UNIQUE (user_id, combo_key)
);

CREATE TABLE app.outfit_items (
  user_id text NOT NULL,
  outfit_id uuid NOT NULL,
  item_id uuid NOT NULL,
  slot text NOT NULL CHECK (slot IN ('top', 'mid', 'outer', 'bottom', 'dress', 'shoes', 'accessory')),
  PRIMARY KEY (outfit_id, item_id),
  FOREIGN KEY (user_id, outfit_id) REFERENCES app.outfits (user_id, id) ON DELETE CASCADE,
  FOREIGN KEY (user_id, item_id) REFERENCES app.items (user_id, id) ON DELETE CASCADE
);
CREATE INDEX outfit_items_item_idx ON app.outfit_items (user_id, item_id);
CREATE UNIQUE INDEX outfit_items_one_per_slot_idx ON app.outfit_items (outfit_id, slot) WHERE slot <> 'accessory';

CREATE TABLE app.outfit_feedback (
  user_id text NOT NULL,
  outfit_id uuid NOT NULL,
  verdict smallint NOT NULL CHECK (verdict IN (-1, 1)),
  reasons text[] NOT NULL DEFAULT '{}',
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, outfit_id),
  FOREIGN KEY (user_id, outfit_id) REFERENCES app.outfits (user_id, id) ON DELETE CASCADE
);

CREATE TABLE app.wear_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  outfit_id uuid NOT NULL,
  worn_on date NOT NULL,
  occasion text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, outfit_id, worn_on),
  FOREIGN KEY (user_id, outfit_id) REFERENCES app.outfits (user_id, id) ON DELETE CASCADE
);
CREATE INDEX wear_log_day_idx ON app.wear_log (user_id, worn_on DESC);

CREATE TABLE app.day_plans (
  user_id text NOT NULL REFERENCES app.profiles(user_id) ON DELETE CASCADE,
  day date NOT NULL,
  occasion text NOT NULL,
  evening_occasion text,
  note text NOT NULL DEFAULT '',
  pinned_item_id uuid,
  manual_weather jsonb,
  current_look uuid[],
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, day),
  FOREIGN KEY (user_id, pinned_item_id) REFERENCES app.items (user_id, id) ON DELETE SET NULL (pinned_item_id)
);

-- "Heute nicht" lives here and nowhere else, so it can never turn into a lasting dislike.
CREATE TABLE app.daily_exclusions (
  user_id text NOT NULL,
  day date NOT NULL,
  item_id uuid NOT NULL,
  PRIMARY KEY (user_id, day, item_id),
  FOREIGN KEY (user_id, item_id) REFERENCES app.items (user_id, id) ON DELETE CASCADE
);

CREATE TABLE app.learned_preferences (
  user_id text NOT NULL REFERENCES app.profiles(user_id) ON DELETE CASCADE,
  key text NOT NULL,
  weight real NOT NULL CHECK (weight BETWEEN -1 AND 1),
  evidence integer NOT NULL DEFAULT 1,
  muted boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, key)
);

CREATE TABLE app.forecasts (
  user_id text PRIMARY KEY REFERENCES app.profiles(user_id) ON DELETE CASCADE,
  latitude double precision NOT NULL,
  longitude double precision NOT NULL,
  fetched_at timestamptz NOT NULL,
  data jsonb NOT NULL
);

CREATE TABLE app.ai_settings (
  user_id text PRIMARY KEY REFERENCES app.profiles(user_id) ON DELETE CASCADE,
  base_url text NOT NULL,
  vision_model text NOT NULL DEFAULT '',
  text_model text NOT NULL DEFAULT '',
  key_last4 text CHECK (length(key_last4) <= 4),
  rerank_enabled boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE app.ai_credentials (
  user_id text PRIMARY KEY REFERENCES app.ai_settings(user_id) ON DELETE CASCADE,
  bound_base_url text NOT NULL,
  ciphertext bytea NOT NULL,
  iv bytea NOT NULL CHECK (octet_length(iv) = 12),
  auth_tag bytea NOT NULL CHECK (octet_length(auth_tag) = 16),
  key_version integer NOT NULL
);

-- A new provider address always drops the stored key, even for direct table changes.
CREATE FUNCTION app.drop_foreign_credentials() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.base_url IS DISTINCT FROM OLD.base_url THEN
    DELETE FROM app.ai_credentials WHERE user_id = NEW.user_id;
    NEW.key_last4 := NULL;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER ai_settings_rebind BEFORE UPDATE ON app.ai_settings
  FOR EACH ROW EXECUTE FUNCTION app.drop_foreign_credentials();

CREATE FUNCTION app.check_credential_binding() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app.ai_settings s WHERE s.user_id = NEW.user_id AND s.base_url = NEW.bound_base_url) THEN
    RAISE EXCEPTION 'credential is not bound to the current provider' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER ai_credentials_binding BEFORE INSERT OR UPDATE ON app.ai_credentials
  FOR EACH ROW EXECUTE FUNCTION app.check_credential_binding();

CREATE TABLE app.ai_usage (
  user_id text NOT NULL REFERENCES app.profiles(user_id) ON DELETE CASCADE,
  bucket text NOT NULL,
  window_start timestamptz NOT NULL,
  count integer NOT NULL,
  PRIMARY KEY (user_id, bucket, window_start)
);

CREATE TABLE app.analysis_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  item_id uuid NOT NULL,
  item_version integer NOT NULL,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'done', 'failed')),
  attempts integer NOT NULL DEFAULT 0,
  lease_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (user_id, item_id) REFERENCES app.items (user_id, id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX analysis_jobs_one_active_idx ON app.analysis_jobs (item_id) WHERE status IN ('queued', 'running');
CREATE INDEX analysis_jobs_queue_idx ON app.analysis_jobs (created_at) WHERE status IN ('queued', 'running');

CREATE TABLE app.outfit_ratings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL REFERENCES app.profiles(user_id) ON DELETE CASCADE,
  request_key uuid NOT NULL,
  occasion text NOT NULL,
  status text NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'done', 'failed')),
  result jsonb,
  error_code text,
  provider_host text NOT NULL,
  model text NOT NULL,
  photo_stored boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, id),
  UNIQUE (user_id, request_key)
);

CREATE TABLE app.media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL REFERENCES app.profiles(user_id) ON DELETE CASCADE,
  item_id uuid,
  rating_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, id),
  CHECK (num_nonnulls(item_id, rating_id) = 1),
  FOREIGN KEY (user_id, item_id) REFERENCES app.items (user_id, id) ON DELETE CASCADE,
  FOREIGN KEY (user_id, rating_id) REFERENCES app.outfit_ratings (user_id, id) ON DELETE CASCADE
);
CREATE INDEX media_item_idx ON app.media (user_id, item_id);

CREATE TABLE app.media_variants (
  user_id text NOT NULL,
  media_id uuid NOT NULL,
  variant text NOT NULL CHECK (variant IN ('full', 'card', 'thumb', 'cutout')),
  file_name text NOT NULL UNIQUE CHECK (file_name ~ '^[0-9a-f]{32}\.bin$'),
  mime text NOT NULL,
  bytes integer NOT NULL CHECK (bytes > 0),
  width integer NOT NULL,
  height integer NOT NULL,
  key_version integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (media_id, variant),
  FOREIGN KEY (user_id, media_id) REFERENCES app.media (user_id, id) ON DELETE CASCADE
);

-- Technical table without personal data: random file names that still need to be unlinked.
CREATE TABLE app.media_gc (
  file_name text PRIMARY KEY,
  queued_at timestamptz NOT NULL DEFAULT now()
);
CREATE FUNCTION app.queue_media_gc() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  INSERT INTO app.media_gc (file_name) VALUES (OLD.file_name) ON CONFLICT DO NOTHING;
  RETURN OLD;
END $$;
CREATE TRIGGER media_variants_gc AFTER DELETE ON app.media_variants
  FOR EACH ROW EXECUTE FUNCTION app.queue_media_gc();

-- Row-level security -------------------------------------------------------------------------
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['profiles','items','item_pairs','outfits','outfit_items','outfit_feedback','wear_log',
    'day_plans','daily_exclusions','learned_preferences','forecasts','ai_settings','ai_credentials','ai_usage',
    'analysis_jobs','outfit_ratings','media','media_variants']
  LOOP
    EXECUTE format('ALTER TABLE app.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE app.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY own_select ON app.%I FOR SELECT TO garderobe_app USING (user_id = (SELECT app.current_user_id()))', t);
    EXECUTE format('CREATE POLICY own_insert ON app.%I FOR INSERT TO garderobe_app WITH CHECK (user_id = (SELECT app.current_user_id()))', t);
    EXECUTE format('CREATE POLICY own_update ON app.%I FOR UPDATE TO garderobe_app USING (user_id = (SELECT app.current_user_id())) WITH CHECK (user_id = (SELECT app.current_user_id()))', t);
    EXECUTE format('CREATE POLICY own_delete ON app.%I FOR DELETE TO garderobe_app USING (user_id = (SELECT app.current_user_id()))', t);
    EXECUTE format('GRANT SELECT, INSERT ON app.%I TO garderobe_app', t);
  END LOOP;
END $$;

-- Column-level UPDATE rights: everything except id and user_id.
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT table_name, string_agg(quote_ident(column_name), ', ') AS cols
    FROM information_schema.columns
    WHERE table_schema = 'app' AND column_name NOT IN ('id', 'user_id')
      AND table_name IN ('profiles','items','item_pairs','outfits','outfit_feedback','day_plans','learned_preferences',
        'forecasts','ai_settings','ai_credentials','ai_usage','analysis_jobs','outfit_ratings')
    GROUP BY table_name
  LOOP
    EXECUTE format('GRANT UPDATE (%s) ON app.%I TO garderobe_app', r.cols, r.table_name);
  END LOOP;
END $$;

-- ai_usage, profiles and jobs stay: they can only vanish with the account or the item.
GRANT DELETE ON app.items, app.item_pairs, app.outfits, app.outfit_items, app.outfit_feedback, app.wear_log,
  app.daily_exclusions, app.day_plans, app.learned_preferences, app.forecasts, app.ai_settings, app.ai_credentials,
  app.outfit_ratings, app.media, app.media_variants TO garderobe_app;
GRANT SELECT, DELETE ON app.media_gc TO garderobe_app;

-- Two narrow cross-user functions for background work ------------------------------------------
-- They run as garderobe_owner (NOLOGIN, no members), which needs its own policies because of FORCE.
CREATE POLICY owner_claim_select ON app.analysis_jobs FOR SELECT TO garderobe_owner USING (true);
CREATE POLICY owner_claim_update ON app.analysis_jobs FOR UPDATE TO garderobe_owner USING (true);
CREATE POLICY owner_known_files ON app.media_variants FOR SELECT TO garderobe_owner USING (true);

-- Hands out one job. The owner id comes from the job row that was written under RLS and never changes.
CREATE FUNCTION app.claim_analysis_job(lease_seconds integer, max_attempts integer)
RETURNS TABLE (job_id uuid, owner_id text, item_id uuid, item_version integer, attempts integer)
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog AS $$
  UPDATE app.analysis_jobs j
     SET status = 'running', attempts = j.attempts + 1, lease_until = now() + make_interval(secs => lease_seconds)
   WHERE j.id = (
     SELECT c.id FROM app.analysis_jobs c
      WHERE c.status = 'queued'
         OR (c.status = 'running' AND c.lease_until < now() AND c.attempts <= max_attempts)
      ORDER BY c.created_at LIMIT 1 FOR UPDATE SKIP LOCKED)
  RETURNING j.id, j.user_id, j.item_id, j.item_version, j.attempts
$$;

-- Answers only "which of these random file names still belong to someone", for the orphan sweep.
CREATE FUNCTION app.known_media_files(names text[]) RETURNS SETOF text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
  SELECT v.file_name FROM app.media_variants v WHERE v.file_name = ANY (names)
$$;
GRANT EXECUTE ON FUNCTION app.claim_analysis_job(integer, integer), app.known_media_files(text[]) TO garderobe_app;
