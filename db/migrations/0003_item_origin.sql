-- Where a garment comes from. Both are the person's own notes and never part of an AI prompt.
ALTER TABLE app.items
  ADD COLUMN brand text CHECK (length(brand) <= 60),
  ADD COLUMN shop_url text CHECK (shop_url LIKE 'https://%' AND length(shop_url) <= 2000);
GRANT UPDATE (brand, shop_url) ON app.items TO garderobe_app;
