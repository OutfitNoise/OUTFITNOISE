-- The language of the interface. Everybody who is here already has used German so far. New profiles get the language of the request.
ALTER TABLE app.profiles
  ADD COLUMN locale text NOT NULL DEFAULT 'en' CHECK (locale ~ '^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$'),
  -- Region, hour cycle, units: only what the person chose themselves.
  ADD COLUMN formats jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(formats) = 'object');
GRANT UPDATE (locale, formats) ON app.profiles TO garderobe_app;

-- The language of the invitation page.
ALTER TABLE auth.invitation ADD COLUMN locale text CHECK (locale ~ '^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$');

-- Answers and attributes were stored as German words. They become ids. Words that are not in this list are the person's own
-- and stay as they are.
CREATE TABLE app.word_ids (scope text NOT NULL, word text NOT NULL, id text NOT NULL, PRIMARY KEY (scope, word));
INSERT INTO app.word_ids (scope, word, id) VALUES
  ('color', 'schwarz', 'black'),
  ('color', 'anthrazit', 'anthracite'),
  ('color', 'grau', 'grey'),
  ('color', 'hellgrau', 'light_grey'),
  ('color', 'weiß', 'white'),
  ('color', 'offwhite', 'off_white'),
  ('color', 'beige', 'beige'),
  ('color', 'camel', 'camel'),
  ('color', 'braun', 'brown'),
  ('color', 'dunkelblau', 'navy'),
  ('color', 'blau', 'blue'),
  ('color', 'hellblau', 'light_blue'),
  ('color', 'petrol', 'petrol'),
  ('color', 'dunkelgrün', 'dark_green'),
  ('color', 'olivgrün', 'olive'),
  ('color', 'grün', 'green'),
  ('color', 'bordeaux', 'burgundy'),
  ('color', 'rot', 'red'),
  ('color', 'rosa', 'pink'),
  ('color', 'violett', 'purple'),
  ('color', 'orange', 'orange'),
  ('color', 'gelb', 'yellow'),
  ('pattern', 'uni', 'plain'),
  ('pattern', 'gestreift', 'striped'),
  ('pattern', 'kariert', 'checked'),
  ('pattern', 'gepunktet', 'dotted'),
  ('pattern', 'geblümt', 'floral'),
  ('pattern', 'print', 'print'),
  ('pattern', 'camouflage', 'camouflage'),
  ('pattern', 'batik', 'tie_dye'),
  ('material', 'baumwolle', 'cotton'),
  ('material', 'leinen', 'linen'),
  ('material', 'wolle', 'wool'),
  ('material', 'kaschmir', 'cashmere'),
  ('material', 'seide', 'silk'),
  ('material', 'denim', 'denim'),
  ('material', 'leder', 'leather'),
  ('material', 'kunstleder', 'faux_leather'),
  ('material', 'cord', 'corduroy'),
  ('material', 'fleece', 'fleece'),
  ('material', 'polyester', 'polyester'),
  ('material', 'viskose', 'viscose'),
  ('season', 'frühling', 'spring'),
  ('season', 'sommer', 'summer'),
  ('season', 'herbst', 'autumn'),
  ('season', 'winter', 'winter'),
  ('sizes', 'oberteile', 'tops'),
  ('sizes', 'hosen', 'trousers'),
  ('sizes', 'kleider und röcke', 'dresses_skirts'),
  ('sizes', 'jacken', 'jackets'),
  ('sizes', 'schuhe', 'shoes'),
  ('ageGroup', 'unter 18', 'under_18'),
  ('ageGroup', 'ab 65', '65_plus'),
  ('gender', 'frau', 'woman'),
  ('gender', 'mann', 'man'),
  ('gender', 'nicht-binär', 'non_binary'),
  ('gender', 'anders', 'other'),
  ('colors', 'schwarz', 'black'),
  ('colors', 'anthrazit', 'anthracite'),
  ('colors', 'grau', 'grey'),
  ('colors', 'hellgrau', 'light_grey'),
  ('colors', 'weiß', 'white'),
  ('colors', 'offwhite', 'off_white'),
  ('colors', 'beige', 'beige'),
  ('colors', 'camel', 'camel'),
  ('colors', 'braun', 'brown'),
  ('colors', 'dunkelblau', 'navy'),
  ('colors', 'blau', 'blue'),
  ('colors', 'hellblau', 'light_blue'),
  ('colors', 'petrol', 'petrol'),
  ('colors', 'dunkelgrün', 'dark_green'),
  ('colors', 'olivgrün', 'olive'),
  ('colors', 'grün', 'green'),
  ('colors', 'bordeaux', 'burgundy'),
  ('colors', 'rot', 'red'),
  ('colors', 'rosa', 'pink'),
  ('colors', 'violett', 'purple'),
  ('colors', 'orange', 'orange'),
  ('colors', 'gelb', 'yellow'),
  ('patterns', 'uni', 'plain'),
  ('patterns', 'gestreift', 'striped'),
  ('patterns', 'kariert', 'checked'),
  ('patterns', 'gepunktet', 'dotted'),
  ('patterns', 'geblümt', 'floral'),
  ('patterns', 'print', 'print'),
  ('patterns', 'camouflage', 'camouflage'),
  ('patterns', 'batik', 'tie_dye'),
  ('palette', 'einfarbig', 'one_color'),
  ('palette', 'wenige farben', 'few_colors'),
  ('palette', 'farbenfroh', 'colorful'),
  ('newColors', 'lieber nicht', 'rather_not'),
  ('newColors', 'als akzent', 'as_accent'),
  ('newColors', 'gern', 'gladly'),
  ('accents', 'schwarz', 'black'),
  ('accents', 'anthrazit', 'anthracite'),
  ('accents', 'grau', 'grey'),
  ('accents', 'hellgrau', 'light_grey'),
  ('accents', 'weiß', 'white'),
  ('accents', 'offwhite', 'off_white'),
  ('accents', 'beige', 'beige'),
  ('accents', 'camel', 'camel'),
  ('accents', 'braun', 'brown'),
  ('accents', 'dunkelblau', 'navy'),
  ('accents', 'blau', 'blue'),
  ('accents', 'hellblau', 'light_blue'),
  ('accents', 'petrol', 'petrol'),
  ('accents', 'dunkelgrün', 'dark_green'),
  ('accents', 'olivgrün', 'olive'),
  ('accents', 'grün', 'green'),
  ('accents', 'bordeaux', 'burgundy'),
  ('accents', 'rot', 'red'),
  ('accents', 'rosa', 'pink'),
  ('accents', 'violett', 'purple'),
  ('accents', 'orange', 'orange'),
  ('accents', 'gelb', 'yellow'),
  ('garments', 't-shirts', 't_shirts'),
  ('garments', 'graphic shirts', 'graphic_shirts'),
  ('garments', 'bandshirts', 'band_shirts'),
  ('garments', 'hemden', 'shirts'),
  ('garments', 'blusen', 'blouses'),
  ('garments', 'hoodies', 'hoodies'),
  ('garments', 'zip-hoodies', 'zip_hoodies'),
  ('garments', 'sweatshirts', 'sweatshirts'),
  ('garments', 'pullover', 'sweaters'),
  ('garments', 'jacken', 'jackets'),
  ('garments', 'mäntel', 'coats'),
  ('garments', 'westen', 'vests'),
  ('garments', 'jeans', 'jeans'),
  ('garments', 'cargo-hosen', 'cargo_trousers'),
  ('garments', 'stoffhosen', 'cloth_trousers'),
  ('garments', 'shorts', 'shorts'),
  ('garments', 'röcke', 'skirts'),
  ('garments', 'kleider', 'dresses'),
  ('garments', 'sneaker', 'sneakers'),
  ('garments', 'boots', 'boots'),
  ('materials', 'baumwolle', 'cotton'),
  ('materials', 'leinen', 'linen'),
  ('materials', 'wolle', 'wool'),
  ('materials', 'kaschmir', 'cashmere'),
  ('materials', 'seide', 'silk'),
  ('materials', 'denim', 'denim'),
  ('materials', 'leder', 'leather'),
  ('materials', 'kunstleder', 'faux_leather'),
  ('materials', 'cord', 'corduroy'),
  ('materials', 'fleece', 'fleece'),
  ('materials', 'polyester', 'polyester'),
  ('materials', 'viskose', 'viscose'),
  ('fabricWeight', 'leicht', 'light'),
  ('fabricWeight', 'mittel', 'medium'),
  ('fabricWeight', 'schwer', 'heavy'),
  ('layering', 'lieber wenige', 'few'),
  ('layering', 'manchmal', 'sometimes'),
  ('layering', 'gern mehrere', 'several'),
  ('trouserLength', 'kurz', 'short'),
  ('trouserLength', 'knöchelfrei', 'ankle'),
  ('trouserLength', 'regulär', 'regular'),
  ('trouserLength', 'lang mit falten', 'stacked'),
  ('silhouettes', 'gerade', 'straight'),
  ('silhouettes', 'oben weit, unten schmal', 'wide_top'),
  ('silhouettes', 'oben schmal, unten weit', 'wide_bottom'),
  ('silhouettes', 'durchgehend weit', 'wide'),
  ('silhouettes', 'tailliert', 'waisted'),
  ('accessories', 'halsketten', 'necklaces'),
  ('accessories', 'armbänder', 'bracelets'),
  ('accessories', 'ringe', 'rings'),
  ('accessories', 'ohrringe', 'earrings'),
  ('accessories', 'piercings', 'piercings'),
  ('accessories', 'uhren', 'watches'),
  ('accessories', 'gürtel', 'belts'),
  ('accessories', 'caps', 'caps'),
  ('accessories', 'beanies', 'beanies'),
  ('accessories', 'sonnenbrillen', 'sunglasses'),
  ('accessories', 'brillen', 'glasses'),
  ('accessories', 'taschen', 'bags'),
  ('accessories', 'rucksäcke', 'backpacks'),
  ('accessories', 'schals', 'scarves'),
  ('accessories', 'socken', 'socks'),
  ('metals', 'silber', 'silver'),
  ('metals', 'gold', 'gold'),
  ('metals', 'roségold', 'rose_gold'),
  ('metals', 'schwarz', 'black'),
  ('metals', 'leder', 'leather'),
  ('metals', 'holz', 'wood'),
  ('metals', 'perlen', 'pearls'),
  ('jewelry', 'dezent', 'subtle'),
  ('jewelry', 'mal so, mal so', 'mixed'),
  ('jewelry', 'auffällig', 'bold'),
  ('chainWidth', 'fein', 'fine'),
  ('chainWidth', 'mittel', 'medium'),
  ('chainWidth', 'kräftig', 'chunky'),
  ('chainLength', 'eng am hals', 'choker'),
  ('chainLength', 'schlüsselbein', 'collarbone'),
  ('chainLength', 'brust', 'chest'),
  ('accessoryCount', 'keine', 'none'),
  ('accessoryCount', '5 und mehr', '5_plus'),
  ('genres', 'klassik', 'Classical'),
  ('life', 'büro', 'office'),
  ('life', 'homeoffice', 'home_office'),
  ('life', 'freizeit', 'leisure'),
  ('life', 'sport', 'sport'),
  ('life', 'spaziergänge', 'walks'),
  ('life', 'konzerte', 'concerts'),
  ('life', 'festivals', 'festivals'),
  ('life', 'familienfeiern', 'family'),
  ('life', 'restaurant', 'restaurant'),
  ('life', 'dates', 'dates'),
  ('life', 'reisen', 'travel'),
  ('life', 'draußen aktiv', 'outdoors'),
  ('dresscode', 'keiner', 'none'),
  ('dresscode', 'leger', 'casual'),
  ('dresscode', 'gepflegt', 'neat'),
  ('dresscode', 'förmlich', 'formal'),
  ('dresscode', 'arbeitskleidung', 'workwear'),
  ('movement', 'egal', 'any'),
  ('movement', 'wichtig', 'important'),
  ('movement', 'sehr wichtig', 'very_important'),
  ('morning', 'unter 2 minuten', 'under_2'),
  ('morning', 'etwa 5 minuten', 'about_5'),
  ('morning', 'ich nehme mir zeit', 'take_time'),
  ('changes', 'nie', 'never'),
  ('changes', 'manchmal', 'sometimes'),
  ('changes', 'oft', 'often'),
  ('goals', 'eigenen stil finden', 'find_style'),
  ('goals', 'stil verbessern', 'improve_style'),
  ('goals', 'mutiger werden', 'bolder'),
  ('goals', 'erwachsener wirken', 'more_mature'),
  ('goals', 'alternativer wirken', 'more_alternative'),
  ('goals', 'eleganter wirken', 'more_elegant'),
  ('goals', 'professioneller wirken', 'more_professional'),
  ('goals', 'mehr abwechslung', 'more_variety'),
  ('goals', 'vorhandenes besser nutzen', 'use_existing'),
  ('goals', 'weniger kaufen', 'buy_less'),
  ('goals', 'nachhaltiger leben', 'sustainable'),
  ('goals', 'capsule wardrobe', 'capsule_wardrobe'),
  ('goals', 'signature look', 'signature_look'),
  ('goals', 'selbstbewusster auftreten', 'more_confident'),
  ('goals', 'fehlkäufe vermeiden', 'fewer_mistakes'),
  ('price', 'günstig', 'low'),
  ('price', 'mittel', 'medium'),
  ('price', 'hochwertig', 'high'),
  ('price', 'luxus', 'luxury'),
  ('secondhand', 'nein', 'no'),
  ('secondhand', 'auch', 'also'),
  ('secondhand', 'am liebsten', 'preferred'),
  ('sustainability', 'egal', 'any'),
  ('sustainability', 'wichtig', 'important'),
  ('sustainability', 'sehr wichtig', 'very_important'),
  ('quality', 'hauptsache günstig', 'cheap'),
  ('quality', 'gutes verhältnis', 'balanced'),
  ('quality', 'soll jahre halten', 'lasting'),
  ('frequency', 'selten', 'rarely'),
  ('frequency', 'einige male im jahr', 'yearly'),
  ('frequency', 'jeden monat', 'monthly'),
  ('newBrands', 'lieber bekanntes', 'familiar'),
  ('newBrands', 'gern', 'gladly'),
  ('tone', 'direkt und ehrlich', 'direct'),
  ('tone', 'konstruktiv', 'constructive'),
  ('tone', 'motivierend', 'motivating'),
  ('tone', 'zurückhaltend', 'reserved'),
  ('tone', 'kritisch', 'critical'),
  ('tone', 'locker', 'relaxed'),
  ('tone', 'professionell', 'professional'),
  ('length', 'kurz', 'short'),
  ('length', 'normal', 'normal'),
  ('length', 'ausführlich', 'detailed'),
  ('focus', 'das ganze outfit', 'whole'),
  ('focus', 'jedes teil einzeln', 'pieces'),
  ('focus', 'beides', 'both'),
  ('omit', 'noten', 'scores'),
  ('omit', 'verbesserungsvorschläge', 'improvements'),
  ('omit', 'alternativer look', 'alternative'),
  ('omit', 'accessoires', 'accessories');

CREATE FUNCTION app.word_id(in_scope text, in_word text) RETURNS text LANGUAGE sql STABLE AS
$$ SELECT coalesce((SELECT id FROM app.word_ids WHERE scope = in_scope AND word = lower(btrim(in_word))), in_word) $$;

CREATE FUNCTION app.answer_ids(question text, answer jsonb) RETURNS jsonb LANGUAGE sql STABLE AS $$
  SELECT CASE
    WHEN question = 'sizes' AND jsonb_typeof(answer) = 'array' THEN
      (SELECT coalesce(jsonb_agg(CASE WHEN jsonb_typeof(s) = 'object' AND s ? 'kind' THEN jsonb_set(s, '{kind}', to_jsonb(app.word_id(question, s->>'kind'))) ELSE s END ORDER BY n), '[]')
       FROM jsonb_array_elements(answer) WITH ORDINALITY AS e(s, n))
    WHEN jsonb_typeof(answer) = 'array' THEN
      (SELECT coalesce(jsonb_agg(CASE WHEN jsonb_typeof(s) = 'string' THEN to_jsonb(app.word_id(question, s #>> '{}')) ELSE s END ORDER BY n), '[]')
       FROM jsonb_array_elements(answer) WITH ORDINALITY AS e(s, n))
    WHEN jsonb_typeof(answer) = 'object' THEN
      (SELECT coalesce(jsonb_object_agg(app.word_id(question, k), v), '{}') FROM jsonb_each(answer) AS e(k, v))
    WHEN jsonb_typeof(answer) = 'string' THEN to_jsonb(app.word_id(question, answer #>> '{}'))
    ELSE answer END $$;

-- The colours of a list of {name, hex}.
CREATE FUNCTION app.color_ids(colors jsonb) RETURNS jsonb LANGUAGE sql STABLE AS $$
  SELECT CASE WHEN jsonb_typeof(colors) = 'array' THEN
    (SELECT coalesce(jsonb_agg(CASE WHEN jsonb_typeof(c->'name') = 'string' THEN jsonb_set(c, '{name}', to_jsonb(app.word_id('color', c->>'name'))) ELSE c END ORDER BY n), '[]')
     FROM jsonb_array_elements(colors) WITH ORDINALITY AS e(c, n))
    ELSE colors END $$;

-- What the AI saw on a rated photo: every attribute is {value, certainty}.
CREATE FUNCTION app.found_ids(found jsonb) RETURNS jsonb LANGUAGE sql STABLE AS $$
  SELECT found
    || CASE WHEN jsonb_typeof(found #> '{color,value,name}') = 'string' THEN jsonb_build_object('color', jsonb_set(found->'color', '{value,name}', to_jsonb(app.word_id('color', found #>> '{color,value,name}')))) ELSE '{}' END
    || CASE WHEN jsonb_typeof(found #> '{secondaryColors,value}') = 'array' THEN jsonb_build_object('secondaryColors', jsonb_set(found->'secondaryColors', '{value}', app.color_ids(found #> '{secondaryColors,value}'))) ELSE '{}' END
    || CASE WHEN jsonb_typeof(found #> '{pattern,value}') = 'string' THEN jsonb_build_object('pattern', jsonb_set(found->'pattern', '{value}', to_jsonb(app.word_id('pattern', found #>> '{pattern,value}')))) ELSE '{}' END
    || CASE WHEN jsonb_typeof(found #> '{material,value}') = 'string' THEN jsonb_build_object('material', jsonb_set(found->'material', '{value}', to_jsonb(app.word_id('material', found #>> '{material,value}')))) ELSE '{}' END
    || CASE WHEN jsonb_typeof(found #> '{seasons,value}') = 'array' THEN jsonb_build_object('seasons', jsonb_set(found->'seasons', '{value}', app.answer_ids('season', found #> '{seasons,value}'))) ELSE '{}' END $$;

-- The owner is bound by row security as well; it is lifted for this transaction only.
ALTER TABLE app.profiles NO FORCE ROW LEVEL SECURITY;
ALTER TABLE app.items NO FORCE ROW LEVEL SECURITY;
ALTER TABLE app.learned_preferences NO FORCE ROW LEVEL SECURITY;
ALTER TABLE app.sightings NO FORCE ROW LEVEL SECURITY;
ALTER TABLE app.outfit_ratings NO FORCE ROW LEVEL SECURITY;

UPDATE app.profiles SET
  locale = 'de',
  favorite_colors = ARRAY(SELECT app.word_id('color', c) FROM unnest(favorite_colors) WITH ORDINALITY AS e(c, n) ORDER BY n),
  style = (SELECT coalesce(jsonb_object_agg(k, app.answer_ids(k, v)), '{}') FROM jsonb_each(style) AS e(k, v));

UPDATE app.items SET
  color_name = app.word_id('color', color_name),
  pattern = app.word_id('pattern', pattern),
  material = app.word_id('material', material),
  seasons = ARRAY(SELECT app.word_id('season', s) FROM unnest(seasons) WITH ORDINALITY AS e(s, n) ORDER BY n),
  secondary_colors = app.color_ids(secondary_colors);

UPDATE app.learned_preferences AS l SET key = 'color:' || w.id FROM app.word_ids AS w
WHERE w.scope = 'color' AND l.key = 'color:' || w.word
  AND NOT EXISTS (SELECT 1 FROM app.learned_preferences AS o WHERE o.user_id = l.user_id AND o.key = 'color:' || w.id);

UPDATE app.sightings SET facts = facts
  || CASE WHEN jsonb_typeof(facts->'colorName') = 'string' THEN jsonb_build_object('colorName', app.word_id('color', facts->>'colorName')) ELSE '{}' END
  || CASE WHEN jsonb_typeof(facts->'pattern') = 'string' THEN jsonb_build_object('pattern', app.word_id('pattern', facts->>'pattern')) ELSE '{}' END;

UPDATE app.outfit_ratings SET result = jsonb_set(result, '{omit}', app.answer_ids('omit', result->'omit')) WHERE result ? 'omit';
UPDATE app.outfit_ratings SET result = jsonb_set(result, '{detections}',
  (SELECT coalesce(jsonb_agg(CASE WHEN jsonb_typeof(d->'found') = 'object' THEN jsonb_set(d, '{found}', app.found_ids(d->'found')) ELSE d END ORDER BY n), '[]')
   FROM jsonb_array_elements(result->'detections') WITH ORDINALITY AS e(d, n)))
WHERE jsonb_typeof(result->'detections') = 'array';

ALTER TABLE app.profiles FORCE ROW LEVEL SECURITY;
ALTER TABLE app.items FORCE ROW LEVEL SECURITY;
ALTER TABLE app.learned_preferences FORCE ROW LEVEL SECURITY;
ALTER TABLE app.sightings FORCE ROW LEVEL SECURITY;
ALTER TABLE app.outfit_ratings FORCE ROW LEVEL SECURITY;
DROP FUNCTION app.found_ids(jsonb);
DROP FUNCTION app.color_ids(jsonb);
DROP FUNCTION app.answer_ids(text, jsonb);
DROP FUNCTION app.word_id(text, text);
DROP TABLE app.word_ids;
