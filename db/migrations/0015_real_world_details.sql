-- A garment has a base colour and further fabric colours (secondary_colors). The colours of a print are something else.
ALTER TABLE app.items
  ADD COLUMN print_colors jsonb NOT NULL DEFAULT '[]',
  ADD COLUMN fit text CHECK (length(fit) <= 40),
  ADD COLUMN notes text CHECK (length(notes) <= 600);
GRANT UPDATE (print_colors, fit, notes) ON app.items TO garderobe_app;
-- `occasion` holds an id or the person's own words, `note` what else there is to know about the situation.
ALTER TABLE app.outfit_ratings ADD COLUMN note text CHECK (length(note) <= 300);

-- One answer about the fit becomes two, for the upper and the lower body. What only makes sense for one of them goes only there.
-- Some questions with one answer now take several.
-- Forced row security would hide every row from the owner of the tables, too.
ALTER TABLE app.profiles NO FORCE ROW LEVEL SECURITY;
UPDATE app.profiles SET style = (style - 'fits')
  || jsonb_build_object('fitsTop', (style -> 'fits') - ARRAY['Straight', 'Baggy'], 'fitsBottom', (style -> 'fits') - ARRAY['Oversized'])
  WHERE jsonb_typeof(style -> 'fits') = 'object';
UPDATE app.profiles SET style = style || (
    SELECT jsonb_object_agg(key, jsonb_build_array(value)) FROM jsonb_each(style)
    WHERE key IN ('palette', 'fabricWeight', 'trouserLength', 'chainWidth', 'chainLength', 'dresscode', 'price', 'tone') AND jsonb_typeof(value) = 'string')
  WHERE EXISTS (
    SELECT 1 FROM jsonb_each(style)
    WHERE key IN ('palette', 'fabricWeight', 'trouserLength', 'chainWidth', 'chainLength', 'dresscode', 'price', 'tone') AND jsonb_typeof(value) = 'string');
ALTER TABLE app.profiles FORCE ROW LEVEL SECURITY;
