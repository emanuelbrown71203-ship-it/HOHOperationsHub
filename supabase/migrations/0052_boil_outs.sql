-- 1.25.0: boil out rotation. Each Henny has a day count that goes up by itself; the AM shift is told which one to boil out and says why when it did another one.
create table if not exists public.fryers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),       -- its number, or a name
  spicy boolean not null default false,
  count_from date not null default current_date,           -- the day its count was 0, as set by hand; a later boil out takes over
  count_set_at timestamptz not null default now(),
  every_weeks smallint check (every_weeks between 1 and 12), -- set days (every 2 weeks from next_on); empty = whichever has gone the longest
  next_on date,
  out_of_service boolean not null default false,
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  check (every_weeks is null or next_on is not null)
);
create table if not exists public.boil_outs (
  id uuid primary key default gen_random_uuid(),
  work_date date not null,
  shift text not null,
  planned boolean not null default true,                   -- the answer to "today's boil out"; false = an extra one
  assigned_id uuid references public.fryers (id) on delete set null,
  assigned_name text,
  fryer_id uuid references public.fryers (id) on delete set null, -- the one that was boiled out; empty = none that day
  fryer_name text,
  days_at integer,                                         -- the day it was on
  reason text,
  note text,
  done_at timestamptz not null default now(),
  user_id uuid references auth.users (id) on delete set null,
  lead_id uuid references public.hoh_leads (id) on delete set null,
  performed_by_name text not null,
  is_test boolean not null default false
);
create unique index if not exists boil_outs_one_answer on public.boil_outs (work_date) where planned;
create index if not exists boil_outs_date on public.boil_outs (work_date desc);
alter table public.fryers enable row level security;
alter table public.boil_outs enable row level security;
revoke all on public.fryers, public.boil_outs from anon, authenticated;
grant select, insert, update, delete on public.fryers to authenticated;
grant select, insert, delete on public.boil_outs to authenticated;
create policy "fryers: read" on public.fryers for select to authenticated using (public.is_active_user());
create policy "fryers: insert" on public.fryers for insert to authenticated with check (public.is_admin());
create policy "fryers: update" on public.fryers for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "fryers: delete" on public.fryers for delete to authenticated using (public.is_admin());
create policy "boil_outs: read" on public.boil_outs for select to authenticated using (public.is_active_user());
create policy "boil_outs: hide sample data" on public.boil_outs as restrictive for select to authenticated using ((not is_test) or (select public.show_test_data()));
create policy "boil_outs: insert" on public.boil_outs for insert to authenticated with check (public.is_active_user());
create policy "boil_outs: delete" on public.boil_outs for delete to authenticated using (public.is_active_user() and (user_id = auth.uid() or public.is_manager()));

-- Setting the day by hand counts from that moment, by the database's clock.
create or replace function public.fryer_count_set() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.count_from is distinct from old.count_from or new.count_set_at is distinct from old.count_set_at then new.count_set_at := now(); end if;
  return new;
end $$;
create trigger fryers_count_set before update on public.fryers for each row execute function public.fryer_count_set();

create or replace function public.boil_out_fill() returns trigger language plpgsql set search_path = '' as $$
begin
  new.done_at := now();
  new.reason := nullif(trim(new.reason), '');
  new.note := nullif(trim(new.note), '');
  if not new.planned then new.assigned_id := null; end if;
  select case when name ~ '^\d+$' then case when spicy then 'Spicy Henny ' else 'Henny ' end || name else name end into new.assigned_name from public.fryers where id = new.assigned_id;
  select case when name ~ '^\d+$' then case when spicy then 'Spicy Henny ' else 'Henny ' end || name else name end into new.fryer_name from public.fryers where id = new.fryer_id;
  if new.fryer_id is null and not new.planned then raise exception 'Pick which Henny was boiled out'; end if;
  if new.planned and new.assigned_id is not null and new.fryer_id is distinct from new.assigned_id and new.reason is null then
    raise exception 'Say why it wasn’t %', new.assigned_name;
  end if;
  return new;
end $$;
create trigger boil_outs_attribution before insert on public.boil_outs for each row execute function public.set_attribution();
create trigger boil_outs_fill before insert on public.boil_outs for each row execute function public.boil_out_fill();
create trigger boil_outs_test_flag before insert or update on public.boil_outs for each row execute function public.keep_test_flag();
revoke all on function public.fryer_count_set() from public, anon, authenticated;
revoke all on function public.boil_out_fill() from public, anon, authenticated;

create trigger zz_change_log after insert or update on public.fryers for each row execute function private.log_change();
create trigger zz_change_log_deleted before delete on public.fryers for each row execute function private.log_change();

alter table public.app_settings add column if not exists boil_outs jsonb not null default
  '{"shift": null, "start_by": null, "start_at": 0, "count_closed": true, "how": "", "reasons": ["Another Henny’s oil was burnt", "That Henny is down", "Not enough time", "Not enough people"]}'::jsonb;

alter publication supabase_realtime add table public.fryers;
alter publication supabase_realtime add table public.boil_outs;
