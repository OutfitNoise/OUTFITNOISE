-- The switch once stood for one extra idea and named less data. It now lets the AI put all looks together and sends more:
-- all free pieces, what was learned, feedback, what was worn and the weather. The earlier yes did not cover that, so everybody decides again.
-- Forced row security would hide every row from the owner of the tables, too.
ALTER TABLE app.ai_settings NO FORCE ROW LEVEL SECURITY;
UPDATE app.ai_settings SET rerank_enabled = false WHERE rerank_enabled;
ALTER TABLE app.ai_settings FORCE ROW LEVEL SECURITY;
