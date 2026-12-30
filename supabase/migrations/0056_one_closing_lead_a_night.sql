-- 1.29.1: one person closes each night. The names on a day are everyone who COULD close it, so a night's cleaning is never split between them:
-- it all belongs to whoever closed. That is the closing lead whose name is on that night's cleaning (then on the closing lists); when nothing is
-- logged yet, the only person who has that day. When it can't be known, the night is saved with no person, so nobody gets someone else's misses.
create or replace function private.night_closer(p_date date) returns uuid
language sql stable security definer set search_path = '' as $$
  with d as (
    select extract(dow from p_date)::smallint as dow, public.show_test_data() as test_on, public.closing_shift() as closing,
      (select nullif(s.closing_page ->> 'list_id', '')::uuid from public.app_settings s where s.id = 1) as list_id
  ),
  did as (
    select c.id, c.sort_order,
      (select count(*) from public.cleaning_logs l where l.lead_id = c.lead_id and l.done_on = p_date and (d.test_on or not l.is_test)) as cleaned,
      (select count(*) from public.checklist_checks k join public.checklist_templates t on t.id = k.template_id
        where k.lead_id = c.lead_id and k.check_date = p_date and (d.test_on or not k.is_test)
          and case when d.list_id is null then t.shift = d.closing and t.part = 'closing' else t.id = d.list_id end) as closed
    from public.cleaning_crew c cross join d where c.active and c.lead_id is not null
  ),
  listed as (
    select array_agg(c.id) as ids from public.cleaning_crew c, d where c.active and d.dow = any (c.days)
  )
  select coalesce(
    (select did.id from did where cleaned + closed > 0 order by cleaned desc, closed desc, sort_order, id limit 1),
    (select ids[1] from listed where cardinality(ids) = 1))
$$;
revoke execute on function private.night_closer(date) from public, anon, authenticated;

-- Same tasks as 0049; only who they belong to changes. By area, a task with its own person still goes to that person.
create or replace function private.cleaning_people(p_date date) returns table (task_id uuid, crew_id uuid, crew_name text)
language sql stable security definer set search_path = '' as $$
  with d as (
    select extract(dow from p_date)::smallint as dow, public.show_test_data() as test_on,
      (select s.cleaning_split = 'area' from public.app_settings s where s.id = 1) as by_area
  ),
  t as (
    select k.id, k.days, k.every_days, k.monthly, coalesce((k.month_slots ->> to_char(p_date, 'YYYY-MM'))::int, k.month_slot) as month_slot, d.dow, coalesce(c.days, '{}') as owner_days,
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
    select * from t
    where done_today
      or case
        when monthly then (last_done is null or last_done < date_trunc('month', p_date)::date) and private.monthly_day(month_slot, p_date) = p_date
        when cardinality(days) > 0 then dow = any (days) and (every_days <= 7 or last_done is null or last_done + every_days <= p_date)
        else (last_done is null or last_done + every_days <= p_date)
          and (owner is null or cardinality(owner_days) = 0 or dow = any (owner_days))
      end
  ),
  closer as (select private.night_closer(p_date) as id)
  select due.id, c.id, coalesce(c.name, 'No name picked')
  from due
  cross join closer
  left join public.cleaning_crew c on c.id = coalesce(due.owner, closer.id)
  where exists (select 1 from public.cleaning_crew x where x.active)
$$;
revoke execute on function private.cleaning_people(date) from public, anon, authenticated;
