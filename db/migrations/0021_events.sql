-- An event, such as a wedding, is a day with a name. Its look, occasion and note stay where every day has them, so a day still has one plan.
ALTER TABLE app.day_plans ADD COLUMN event text CHECK (length(event) BETWEEN 1 AND 60);
GRANT UPDATE (event) ON app.day_plans TO garderobe_app;
