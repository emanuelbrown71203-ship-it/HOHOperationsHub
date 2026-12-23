-- 1.17.0: the Closing Lead page, everything for the close in one place, and the general Cleaning Hub back as its own section.
-- name: what the page is called. list_id: the checklist shown on it (null = the closing list that has the cleaning on it).
-- hide: parts an admin left off (expectations, lists, waste, handoff, crew). Setup → Closing Lead page.
alter table public.app_settings add column if not exists closing_page jsonb not null default '{"name": "Closing Lead", "list_id": null, "hide": []}'::jsonb
  check (jsonb_typeof(closing_page) = 'object');
