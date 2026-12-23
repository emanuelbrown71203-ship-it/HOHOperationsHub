-- 1.17.0: subtasks. A checklist task can sit under a bigger one (parent_id). Only the big tasks count: in the ring, in "finished
-- checklist" points and in the report. Subtasks can be ticked off (same checklist_checks table), but nobody has to.
alter table public.checklist_items add column if not exists parent_id uuid references public.checklist_items (id) on delete cascade;
create index if not exists checklist_items_parent_idx on public.checklist_items (parent_id) where parent_id is not null;

create or replace function private.daily_lists_done(p_date date, p_shift text) returns int
language sql stable security definer set search_path = '' as $$
  with due as (
    select i.id, i.template_id
    from public.checklist_templates t
    join public.checklist_items i on i.template_id = t.id and i.active and i.parent_id is null
      and (cardinality(i.days) = 0 or extract(dow from p_date)::smallint = any (i.days))
    where t.active and t.frequency = 'daily' and t.shift = p_shift
  )
  select count(*)::int from (
    select d.template_id
    from due d
    left join public.checklist_checks c on c.item_id = d.id and c.check_date = p_date
    group by d.template_id
    having bool_and(c.id is not null)
  ) finished
$$;
