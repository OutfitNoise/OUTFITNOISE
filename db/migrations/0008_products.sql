-- lettering: readable text on the garment. size: the person's own note, never taken from a shop. product: what the shop page said.
ALTER TABLE app.items
  ADD COLUMN lettering text CHECK (length(lettering) <= 80),
  ADD COLUMN size text CHECK (length(size) <= 20),
  ADD COLUMN product jsonb CHECK (jsonb_typeof(product) = 'object' AND pg_column_size(product) < 2048);
GRANT UPDATE (lettering, size, product) ON app.items TO garderobe_app;
