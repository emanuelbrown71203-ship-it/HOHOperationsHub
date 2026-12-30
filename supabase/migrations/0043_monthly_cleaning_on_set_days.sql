-- 1.19.0: every monthly cleaning task has its own set day instead of being picked from a list.
-- month_slot = which open day of the month (1 = the first day the store is open, 2 = the second…). Closed days are skipped, so there is
-- always one a day. A slot past the end of a short month lands on its last open day.
alter table public.cleaning_tasks add column if not exists month_slot smallint check (month_slot between 1 and 31);

/** The date of that slot in p_date's month. */
create or replace function private.monthly_day(p_slot int, p_date date) returns date
language sql stable security definer set search_path = '' as $$
  select x.d from (
    select g::date as d, row_number() over (order by g) as n, count(*) over () as c
    from generate_series(date_trunc('month', p_date::timestamp), date_trunc('month', p_date::timestamp) + interval '1 month - 1 day', interval '1 day') g
    where not extract(dow from g)::smallint = any (coalesce((select s.closed_days from public.app_settings s where s.id = 1), '{}'))
  ) x
  where x.n = least(p_slot, x.c)
$$;
revoke execute on function private.monthly_day(int, date) from public, anon, authenticated;

-- A new monthly task (or one that comes back) takes the first day with the fewest tasks on it, so nothing doubles up while a day is free.
create or replace function private.set_month_slot() returns trigger
language plpgsql security definer set search_path = '' as $$
declare days int;
begin
  if not new.monthly or not new.active then return new; end if;
  if new.month_slot is not null and not (tg_op = 'UPDATE' and not old.active
    and exists (select 1 from public.cleaning_tasks t where t.active and t.monthly and t.id <> new.id and t.month_slot = new.month_slot)) then
    return new;
  end if;
  select greatest(1, 31 - 4 * cardinality(s.closed_days)) into days from public.app_settings s where s.id = 1;
  select g into new.month_slot
  from generate_series(1, coalesce(days, 31)) g
  order by (select count(*) from public.cleaning_tasks t where t.active and t.monthly and t.id <> new.id and t.month_slot = g), g
  limit 1;
  return new;
end $$;
revoke execute on function private.set_month_slot() from public, anon, authenticated;
create or replace trigger set_month_slot before insert or update on public.cleaning_tasks for each row execute function private.set_month_slot();

-- The tasks already on the list: one a day, in the order of the list.
update public.cleaning_tasks t
set month_slot = 1 + (x.n - 1) % (select greatest(1, 31 - 4 * cardinality(s.closed_days)) from public.app_settings s where s.id = 1)
from (select id, row_number() over (order by sort_order, name, id) as n from public.cleaning_tasks where monthly and active) x
where x.id = t.id;

-- Who is on which task on a day. Same as 0032, but a monthly task is due on its own day (unless it was already done this month).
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
    select k.id, k.sort_order, k.name, k.days, k.every_days, k.monthly, k.month_slot, d.dow, coalesce(c.days, '{}') as owner_days,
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
