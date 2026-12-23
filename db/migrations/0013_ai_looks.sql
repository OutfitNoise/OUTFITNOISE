-- The looks that the person's AI provider put together for this day: [{ itemIds, title, reason }]. NULL means: not asked yet.
-- One answer serves the whole day, so opening the page again costs nothing.
ALTER TABLE app.day_plans ADD COLUMN ai_looks jsonb;
GRANT UPDATE (ai_looks) ON app.day_plans TO garderobe_app;
