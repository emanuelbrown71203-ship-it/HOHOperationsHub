-- 1.18.0: closing position checklists. The same as the position checklists (to-do list and a photo or PDF), in an area of their own.
alter table public.positions add column if not exists closing boolean not null default false;
-- The owner asked for the same positions there: each one starts with an empty closing list, ready to fill in.
insert into public.positions (name, sort_order, closing)
  select p.name, p.sort_order, true from public.positions p
  where p.active and not p.closing and not exists (select 1 from public.positions c where c.closing);
