-- 1.15.0: the Cleaning Hub works like the closing lead's list: today's PM cleaning, then one monthly cleaning (pick one a night;
-- a monthly task done this calendar month is gone until the 1st).
alter table public.cleaning_tasks add column if not exists monthly boolean not null default false;
alter table public.app_settings add column if not exists cleaning_monthly_per_night smallint not null default 1 check (cleaning_monthly_per_night between 1 and 5);

-- Who is on which task on a day. Same as 0031, plus monthly tasks: the ones done that day, and while the night is still short,
-- the next ones on the list, so a night without its monthly cleaning shows as missed. Same rules as src/lib/useCleaning.ts.
create or replace function private.cleaning_people(p_date date) returns table (task_id uuid, crew_id uuid, crew_name text)
language sql stable security definer set search_path = '' as $$
  with d as (
    select extract(dow from p_date)::smallint as dow, public.show_test_data() as test_on,
      (select s.cleaning_split = 'area' from public.app_settings s where s.id = 1) as by_area,
      (select s.cleaning_monthly_per_night from public.app_settings s where s.id = 1) as per_night
  ),
  on_duty as (
    select array_agg(c.id order by c.sort_order, c.name, c.id) as ids
    from public.cleaning_crew c, d where c.active and d.dow = any (c.days)
  ),
  t as (
    select k.id, k.sort_order, k.name, k.days, k.every_days, k.monthly, d.dow, coalesce(c.days, '{}') as owner_days,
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
  next_monthly as (
    select x.id from (
      select t.id, row_number() over (order by t.sort_order, t.name, t.id) as n
      from t where t.monthly and not t.done_today and (t.last_done is null or t.last_done < date_trunc('month', p_date)::date)
    ) x, d
    where x.n <= d.per_night - (select count(*) from t where t.monthly and t.done_today)
  ),
  due as (
    select *, row_number() over (partition by owner is null order by monthly, sort_order, name, id) as n
    from t
    where done_today
      or case
        when monthly then id in (select id from next_monthly)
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
