-- Model that may remove a background. Empty means: no picture is ever edited by an AI.
ALTER TABLE app.ai_settings ADD COLUMN image_model text NOT NULL DEFAULT '';
GRANT UPDATE (image_model) ON app.ai_settings TO garderobe_app;

-- A cutout drawn by an AI is marked as such. The photo it was made from stays next to it.
ALTER TABLE app.media_variants ADD COLUMN ai_edited boolean NOT NULL DEFAULT false;
