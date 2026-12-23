-- 1.14.0: cleaning is given out by day (each person has their own day, and that day has its own tasks) or by area
-- (each area has its person). Setup → Cleaning crew. In "day" mode cleaning_tasks.crew_id is kept but not used.
-- Also: a task on certain days can come around less often than weekly ("every month, on a Tuesday").
-- "Task" instead of "job" in texts: the store has a position called Jobs.
alter table public.app_settings add column if not exists cleaning_split text not null default 'day' check (cleaning_split in ('day', 'area'));

-- The page's name is its own setting; it used to change along with cleaning_owner.
alter table public.app_settings add column if not exists cleaning_hub_name text not null default 'Closing Lead Cleaning Hub' check (length(trim(cleaning_hub_name)) between 1 and 40);

alter table public.app_settings alter column cleaning_expectations set default 'Finish every cleaning task on your day, and check each one off when it’s done. This is a chance to step out of operations and do self-paced work that helps the whole team.';
alter table public.app_settings alter column cleaning_consequences set default 'If the cleaning isn’t done consistently or isn’t done well, you’ll be taken off the cleaning crew.';
update public.app_settings set cleaning_expectations = 'Finish every cleaning task on your day, and check each one off when it’s done. This is a chance to step out of operations and do self-paced work that helps the whole team.'
  where cleaning_expectations = 'Finish every job on your list on your nights, and check each one off when it’s done. This is a chance to step out of operations and do self-paced work that helps the whole team.';
update public.app_settings set cleaning_consequences = 'If the cleaning isn’t done consistently or isn’t done well, you’ll be taken off the cleaning crew.'
  where cleaning_consequences = 'If the jobs aren’t done consistently or aren’t done well, you’ll be taken off the cleaning crew.';

create or replace function public.require_cleaning_photo() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and new.photo_path is null
     and ((select requires_photo from public.cleaning_tasks where id = new.task_id)
       or ((select cleaning_crew_photo from public.app_settings where id = 1) and exists (select 1 from public.cleaning_crew where active))) then
    raise exception 'This cleaning task needs a photo';
  end if;
  return new;
end $$;

-- Who is on which task on a day. By day: everything due is shared between the people on that day. By area: a task is its
-- person's, on their days; what can't wait for them (every-day tasks, tasks with set days) goes to whoever is on.
-- Same rules as src/lib/useCleaning.ts.
create or replace function private.cleaning_people(p_date date) returns table (task_id uuid, crew_id uuid, crew_name text)
language sql stable security definer set search_path = '' as $$
  with d as (
    select extract(dow from p_date)::smallint as dow, public.show_test_data() as test_on,
      (select s.cleaning_split = 'area' from public.app_settings s where s.id = 1) as by_area
  ),
  on_duty as (
    select array_agg(c.id order by c.sort_order, c.name, c.id) as ids
    from public.cleaning_crew c, d where c.active and d.dow = any (c.days)
  ),
  t as (
    select k.id, k.sort_order, k.name, k.days, k.every_days, d.dow, coalesce(c.days, '{}') as owner_days,
      case when c.id is null or d.dow = any (c.days) then c.id
        when cardinality(k.days) > 0 or k.every_days <= 1 then null
        else c.id end as owner,
      (select max(l.done_on) from public.cleaning_logs l where l.task_id = k.id and l.done_on < p_date and (d.test_on or not l.is_test)) as last_done,
      exists (select 1 from public.cleaning_logs l where l.task_id = k.id and l.done_on = p_date and (d.test_on or not l.is_test)) as done_today
    from public.cleaning_tasks k
    cross join d
    left join public.cleaning_crew c on c.id = k.crew_id and c.active and d.by_area
    where k.active
  ),
  due as (
    select *, row_number() over (partition by owner is null order by sort_order, name, id) as n
    from t
    where done_today
      or case
        when cardinality(days) > 0 then dow = any (days) and (every_days <= 7 or last_done is null or last_done + every_days <= p_date)
        else (last_done is null or last_done + every_days <= p_date)
          and (owner is null or cardinality(owner_days) = 0 or dow = any (owner_days))
      end
  )
  select due.id, c.id, c.name
  from due
  cross join on_duty
  join public.cleaning_crew c on c.id = coalesce(due.owner, on_duty.ids[((due.n - 1) % cardinality(on_duty.ids)) + 1])
$$;
revoke execute on function private.cleaning_people(date) from public, anon, authenticated;
