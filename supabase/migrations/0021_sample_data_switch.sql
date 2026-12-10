-- The made-up "(test)" entries the app was seeded with can be shown or hidden with one switch
-- (Setup → Sample data, app_settings.show_test_data). Nothing is deleted: sample rows are marked
-- is_test, and a row-level rule hides them from everyone while the switch is off.

alter table public.app_settings add column if not exists show_test_data boolean not null default true;

alter table public.checklist_checks add column if not exists is_test boolean not null default false;
alter table public.cleaning_logs    add column if not exists is_test boolean not null default false;
alter table public.coaching_notes   add column if not exists is_test boolean not null default false;
alter table public.kitchen_requests add column if not exists is_test boolean not null default false;
alter table public.shift_handoffs   add column if not exists is_test boolean not null default false;
alter table public.shift_ratings    add column if not exists is_test boolean not null default false;
alter table public.waste_entries    add column if not exists is_test boolean not null default false;

-- Mark what is there now: everything logged under a "(test)" name, written by "Sample data",
-- or logged from the Test Member account while trying the app out.
update public.checklist_checks set is_test = true where performed_by_name like '%(test)';
update public.cleaning_logs    set is_test = true where performed_by_name like '%(test)';
update public.coaching_notes   set is_test = true where created_by_name = 'Sample data' or subject_name like '%(test)';
update public.kitchen_requests set is_test = true where performed_by_name like '%(test)';
update public.shift_handoffs   set is_test = true where lead_name like '%(test)';
update public.shift_ratings r  set is_test = true
  where r.rated_by_name like '%(test)'
     or exists (select 1 from public.shift_handoffs h where h.id = r.handoff_id and h.is_test);
update public.waste_entries    set is_test = true where performed_by_name like '%(test)' or performed_by_name = 'Test Member';

-- Whether sample rows are showing (read by the row-level rules below).
create or replace function public.show_test_data() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select s.show_test_data from public.app_settings s where s.id = 1), true)
$$;
revoke execute on function public.show_test_data() from public, anon;
grant execute on function public.show_test_data() to authenticated;

-- The app can't mark an entry as sample data (which would hide it) or unmark one; only the database owner can.
create or replace function public.keep_test_flag() returns trigger
language plpgsql set search_path = '' as $$
begin
  if auth.uid() is not null then
    if tg_op = 'INSERT' then new.is_test := false; else new.is_test := old.is_test; end if;
  end if;
  return new;
end $$;
revoke execute on function public.keep_test_flag() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['checklist_checks', 'cleaning_logs', 'coaching_notes', 'kitchen_requests', 'shift_handoffs', 'shift_ratings', 'waste_entries'] loop
    execute format('create trigger %I before insert or update on public.%I for each row execute function public.keep_test_flag()', t || '_test_flag', t);
    -- Restrictive: on top of the normal read rule, a sample row is readable only while the switch is on.
    execute format(
      'create policy %I on public.%I as restrictive for select to authenticated using (not is_test or (select public.show_test_data()))',
      t || ': hide sample data', t);
  end loop;
end $$;

-- How many sample rows exist (they can't be counted from the app while they're hidden). Admins only.
create or replace function public.sample_data_counts() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when not public.is_admin() then null else jsonb_build_object(
    'checklist_checks', (select count(*) from public.checklist_checks where is_test),
    'cleaning_logs',    (select count(*) from public.cleaning_logs where is_test),
    'shift_handoffs',   (select count(*) from public.shift_handoffs where is_test),
    'shift_ratings',    (select count(*) from public.shift_ratings where is_test),
    'waste_entries',    (select count(*) from public.waste_entries where is_test),
    'kitchen_requests', (select count(*) from public.kitchen_requests where is_test),
    'coaching_notes',   (select count(*) from public.coaching_notes where is_test)
  ) end
$$;
revoke execute on function public.sample_data_counts() from public, anon;
grant execute on function public.sample_data_counts() to authenticated;
