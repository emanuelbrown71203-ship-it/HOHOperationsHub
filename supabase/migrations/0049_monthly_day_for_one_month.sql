-- 1.22.0: a monthly cleaning task can be on another day in one month without changing every month.
-- month_slots = {"2027-01": 12}: the open day it's on in that month; every other month keeps month_slot.
alter table public.cleaning_tasks add column if not exists month_slots jsonb not null default '{}' check (jsonb_typeof(month_slots) = 'object');

-- Same as 0043, with that month's own day first.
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
    select k.id, k.sort_order, k.name, k.days, k.every_days, k.monthly, coalesce((k.month_slots ->> to_char(p_date, 'YYYY-MM'))::int, k.month_slot) as month_slot, d.dow, coalesce(c.days, '{}') as owner_days,
      case when c.id is null or d.dow = any (c.days) then c.id
        when cardinality(k.days) > 0 or k.every_days <= 1 then null
        else c.id end as owner,
      (select max(l.done_on) from public.cleaning_logs l where l.task_id = k.id and l.done_on < p_date and (d.test_on or not l.is_test)) as last_done,
      exists (select 1 from public.cleaning_logs l where l.task_id = k.id and l.done_on = p_date and (d.test_on or not l.is_test)) as done_today
    from public.cleaning_tasks k
    cross join d
    left join public.cleaning_crew c on c.id = k.crew_id and c.active and d.by_area and not k.monthly
    where k.active
  ),
  due as (
    select *, row_number() over (partition by owner is null order by monthly, sort_order, name, id) as n
    from t
    where done_today
      or case
        when monthly then (last_done is null or last_done < date_trunc('month', p_date)::date) and private.monthly_day(month_slot, p_date) = p_date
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
