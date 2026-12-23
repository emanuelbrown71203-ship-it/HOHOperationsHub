-- 1.14.0: a checklist task can open the page where its work is logged (Setup → Checklists → the task's "Time & note").
-- 'cleaning' also shows the checklist's cleaning jobs right under that task. Empty = just a task.
alter table public.checklist_items add column if not exists opens text check (opens in ('cleaning', 'waste', 'handoff'));
