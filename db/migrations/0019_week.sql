-- The week planner. planned_look is what the app proposes for a day. current_look stays what the person chose, and it always goes first.
ALTER TABLE app.day_plans ADD COLUMN planned_look uuid[];
GRANT UPDATE (planned_look) ON app.day_plans TO garderobe_app;
-- A day without an occasion of its own has the one that is usual for its weekday, and follows when that changes.
ALTER TABLE app.day_plans ALTER COLUMN occasion DROP NOT NULL;
-- One occasion per weekday, Monday first. Empty: every day has default_occasion.
ALTER TABLE app.profiles ADD COLUMN week_occasions text[] NOT NULL DEFAULT '{}' CHECK (cardinality(week_occasions) IN (0, 7));
GRANT UPDATE (week_occasions) ON app.profiles TO garderobe_app;
