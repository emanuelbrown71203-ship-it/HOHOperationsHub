-- 1.10.0: make it plain who is rated. Each shift rates the open shift right before it, so the app needs to know
-- which days the store is closed (Monday AM rates Saturday PM, not a Sunday that never happened).
-- 0 = Sunday … 6 = Saturday. Edited in Setup → Store name & shift times.
alter table public.app_settings add column if not exists closed_days smallint[] not null default '{0}';

-- Whether the rating card names the HOH Lead being rated, or only the shift. Edited in Setup → Shift ratings.
alter table public.app_settings add column if not exists show_rated_lead boolean not null default true;
