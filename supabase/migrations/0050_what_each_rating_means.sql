-- 1.23.0: a description for each thing that gets rated on Shift Handoff, so nobody has to guess what the stars are for.
-- {"Clean": "Are the floors, ..."}; edited in Setup -> Shift Handoff & ratings. The words below are a first draft.
alter table public.app_settings
  add column if not exists rating_notes jsonb not null default '{
    "Stocked": "Is everything the next shift needs filled up, at every station?",
    "Clean": "Are the floors, counters and equipment clean, and is the trash out?",
    "Prepped": "Is the food for the next rush ready, wrapped, labeled and dated?",
    "Organized": "Is everything back in its place, with nothing left out or in the way?"
  }'::jsonb;
