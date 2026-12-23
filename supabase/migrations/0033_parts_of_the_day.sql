-- 1.15.0: places on the Checklists page for each part of the day (the owner's five), with a start time shown on the front of
-- every list. A list uses its own start time, or its place's. Setup → Checklists.
alter table public.app_settings add column if not exists day_parts jsonb not null default '[
  {"key": "opening", "name": "Opening checklist", "start": null},
  {"key": "lunch", "name": "Lunch transition", "start": null},
  {"key": "shift-change", "name": "Shift change", "start": null},
  {"key": "dinner", "name": "Dinner prep", "start": null},
  {"key": "closing", "name": "Closing", "start": null}
]'::jsonb check (jsonb_typeof(day_parts) = 'array');
alter table public.checklist_templates add column if not exists part text;        -- a key in day_parts; null = "Other checklists"
alter table public.checklist_templates add column if not exists start_time time;  -- null = its place's start time
