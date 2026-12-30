-- 1.20.0: each to-do on a closing position checklist has its own start time; empty = the list's start time.
alter table public.position_tasks add column if not exists start_time time;
