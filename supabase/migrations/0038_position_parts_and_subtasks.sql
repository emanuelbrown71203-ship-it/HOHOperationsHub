-- 1.17.0: position to-dos sit in the same parts of the day as the checklists (app_settings.day_parts key; empty = any time),
-- and can have subtasks like checklist tasks do. A to-do with a part of the day is checked once that day; one without starts
-- fresh every shift, as before (the app decides which check-offs to show; position_checks keeps date and shift).
alter table public.position_tasks add column if not exists part text;
alter table public.position_tasks add column if not exists parent_id uuid references public.position_tasks (id) on delete cascade;
create index if not exists position_tasks_parent_idx on public.position_tasks (parent_id) where parent_id is not null;
