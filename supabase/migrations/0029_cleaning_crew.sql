-- 1.13.0: the cleaning crew. A few people each own certain nights and a fair share of the jobs. Each night the database
-- writes down who was on which job (cleaning_plan), so the record of done and missed jobs is fair even if the plan changes later.
create table if not exists public.cleaning_crew (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  days smallint[] not null default '{}',          -- nights they clean, 0 = Sunday
  sort_order int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.cleaning_tasks add column if not exists crew_id uuid references public.cleaning_crew (id) on delete set null;  -- null = whoever is on that night
alter table public.cleaning_tasks add column if not exists time_block smallint check (time_block in (1, 2));                      -- 1 = first block, 2 = until close
create index if not exists cleaning_tasks_crew_idx on public.cleaning_tasks (crew_id);

create table if not exists public.cleaning_plan (
  work_date date not null,
  task_id uuid not null references public.cleaning_tasks (id) on delete cascade,
  crew_id uuid references public.cleaning_crew (id) on delete set null,
  crew_name text not null,
  primary key (work_date, task_id)
);
create index if not exists cleaning_plan_task_idx on public.cleaning_plan (task_id);
create index if not exists cleaning_plan_crew_idx on public.cleaning_plan (crew_id);

alter table public.app_settings add column if not exists cleaning_start text not null default '18:00';
alter table public.app_settings add column if not exists cleaning_focus_start text not null default '20:00';
alter table public.app_settings add column if not exists cleaning_goal int not null default 90 check (cleaning_goal between 0 and 100);
alter table public.app_settings add column if not exists cleaning_expectations text not null default 'Finish every job on your list on your nights, and check each one off when it’s done. This is a chance to step out of operations and do self-paced work that helps the whole team.';
alter table public.app_settings add column if not exists cleaning_consequences text not null default 'If the jobs aren’t done consistently or aren’t done well, you’ll be taken off the cleaning crew.';

alter table public.app_settings add column if not exists cleaning_crew_photo boolean not null default true;

-- While there is a cleaning crew, every finished job needs a picture (switch: Setup → Cleaning crew).
create or replace function public.require_cleaning_photo() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and new.photo_path is null
     and ((select requires_photo from public.cleaning_tasks where id = new.task_id)
       or ((select cleaning_crew_photo from public.app_settings where id = 1) and exists (select 1 from public.cleaning_crew where active))) then
    raise exception 'This cleaning job needs a photo';
  end if;
  return new;
end $$;

alter table public.cleaning_crew enable row level security;
alter table public.cleaning_plan enable row level security;
revoke all on public.cleaning_crew, public.cleaning_plan from anon, authenticated;
grant select, insert, update, delete on public.cleaning_crew to authenticated;
grant select on public.cleaning_plan to authenticated;
create policy "cleaning_crew: read" on public.cleaning_crew for select to authenticated using (public.is_active_user());
create policy "cleaning_crew: insert" on public.cleaning_crew for insert to authenticated with check (public.is_admin());
create policy "cleaning_crew: update" on public.cleaning_crew for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "cleaning_crew: delete" on public.cleaning_crew for delete to authenticated using (public.is_admin());
-- Each person's record is for directors and admins only.
create policy "cleaning_plan: read" on public.cleaning_plan for select to authenticated using (public.can_schedule());

-- Who is on which job on a day. A job with its own person is theirs, on their nights; the rest are shared evenly between
-- the people on that night. Same rules as src/lib/useCleaning.ts.
create or replace function private.cleaning_people(p_date date) returns table (task_id uuid, crew_id uuid, crew_name text)
language sql stable security definer set search_path = '' as $$
  with d as (select extract(dow from p_date)::smallint as dow, public.show_test_data() as test_on),
  on_duty as (
    select array_agg(c.id order by c.sort_order, c.name, c.id) as ids
    from public.cleaning_crew c, d where c.active and d.dow = any (c.days)
  ),
  t as (
    select k.id, k.sort_order, k.name, k.days, k.every_days, c.id as owner, coalesce(c.days, '{}') as owner_days, d.dow,
      (select max(l.done_on) from public.cleaning_logs l where l.task_id = k.id and l.done_on < p_date and (d.test_on or not l.is_test)) as last_done,
      exists (select 1 from public.cleaning_logs l where l.task_id = k.id and l.done_on = p_date and (d.test_on or not l.is_test)) as done_today
    from public.cleaning_tasks k
    cross join d
    left join public.cleaning_crew c on c.id = k.crew_id and c.active
    where k.active
  ),
  due as (
    select *, row_number() over (partition by owner is null order by sort_order, name, id) as n
    from t
    where done_today
      or case
        when cardinality(days) > 0 then dow = any (days)
        else (last_done is null or last_done + every_days <= p_date)
          and (cardinality(owner_days) = 0 or dow = any (owner_days))
      end
  )
  select due.id, c.id, c.name
  from due
  cross join on_duty
  join public.cleaning_crew c on c.id = coalesce(due.owner, on_duty.ids[((due.n - 1) % cardinality(on_duty.ids)) + 1])
$$;
revoke execute on function private.cleaning_people(date) from public, anon, authenticated;

create or replace function public.cleaning_people(p_date date) returns table (task_id uuid, crew_id uuid, crew_name text)
language sql stable security definer set search_path = '' as $$
  select * from private.cleaning_people(p_date) where public.is_active_user()
$$;
revoke execute on function public.cleaning_people(date) from public, anon;
grant execute on function public.cleaning_people(date) to authenticated;

-- Runs through the day; yesterday and earlier are never touched again.
create or replace function private.save_cleaning_plan() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_today date;
  v_closed boolean;
begin
  select (now() at time zone s.timezone)::date, extract(dow from now() at time zone s.timezone)::smallint = any (s.closed_days)
    into v_today, v_closed from public.app_settings s where s.id = 1;
  if v_closed then return; end if;
  delete from public.cleaning_plan p where p.work_date = v_today
    and not exists (select 1 from private.cleaning_people(v_today) x where x.task_id = p.task_id);
  insert into public.cleaning_plan (work_date, task_id, crew_id, crew_name)
    select v_today, x.task_id, x.crew_id, x.crew_name from private.cleaning_people(v_today) x
    on conflict (work_date, task_id) do update set crew_id = excluded.crew_id, crew_name = excluded.crew_name;
end $$;
revoke execute on function private.save_cleaning_plan() from public, anon, authenticated;

select cron.schedule('hoh-cleaning-plan', '7,22,37,52 * * * *', 'select private.save_cleaning_plan()');

alter publication supabase_realtime add table public.cleaning_crew, public.cleaning_plan;
