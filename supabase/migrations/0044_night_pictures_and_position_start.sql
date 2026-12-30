-- 1.19.0: one place for the pictures taken at the end of the night: what goes to Shared Table (never part of the Waste Log), the closing
-- pictures of the whole kitchen, and cleaning tasks that need more than one picture. And a start time for position checklists.
alter table public.positions add column if not exists start_time time;
-- A checklist task can also open one of the picture pages.
alter table public.checklist_items add column if not exists opens_photos text check (opens_photos in ('shared', 'closing'));
-- How many pictures a cleaning task needs, when it needs any.
alter table public.cleaning_tasks add column if not exists photo_count smallint not null default 1 check (photo_count between 1 and 12);
-- "Made by ..." at the bottom of every page; empty = not shown.
alter table public.app_settings add column if not exists made_by text not null default '' check (length(made_by) <= 80);
-- One spot per closing picture; an empty name reads "Picture 1", "Picture 2"...
alter table public.app_settings add column if not exists closing_photos jsonb not null default '{"on": true, "spots": ["", "", "", "", ""]}'::jsonb
  check (jsonb_typeof(closing_photos) = 'object');

create table public.night_photos (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('shared', 'closing', 'cleaning')),
  log_date date not null,
  shift text not null,
  path text not null,
  note text,
  spot smallint,
  task_id uuid references public.cleaning_tasks (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete set null,
  lead_id uuid references public.hoh_leads (id) on delete set null,
  performed_by_name text not null default 'Unknown',
  is_test boolean not null default false,
  created_at timestamptz not null default now(),
  check ((kind = 'cleaning') = (task_id is not null))
);
create index on public.night_photos (kind, log_date);
create index on public.night_photos (task_id, log_date);
alter table public.night_photos enable row level security;
revoke all on public.night_photos from anon, authenticated;
grant select, insert, delete on public.night_photos to authenticated;
create policy "night_photos: read" on public.night_photos for select to authenticated using (public.is_active_user());
create policy "night_photos: insert" on public.night_photos for insert to authenticated with check (public.is_active_user());
create policy "night_photos: delete" on public.night_photos for delete to authenticated
  using (public.is_active_user() and (user_id = auth.uid() or public.is_manager()));
create policy "night_photos: hide sample data" on public.night_photos as restrictive for select to authenticated
  using (not is_test or (select public.show_test_data()));
create trigger night_photos_attribution before insert on public.night_photos for each row execute function public.set_attribution();
create trigger night_photos_test_flag before insert or update on public.night_photos for each row execute function public.keep_test_flag();
alter publication supabase_realtime add table public.night_photos;

-- A cleaning task that asks for several pictures is only done once they are all in.
create or replace function public.require_cleaning_photo() returns trigger
language plpgsql security definer set search_path = '' as $$
declare need int; have int;
begin
  if auth.uid() is null then return new; end if;
  select case when k.requires_photo or (s.cleaning_crew_photo and exists (select 1 from public.cleaning_crew c where c.active)) then k.photo_count else 0 end
    into need from public.cleaning_tasks k, public.app_settings s where k.id = new.task_id and s.id = 1;
  if need > 0 and new.photo_path is null then
    raise exception 'This cleaning task needs a photo';
  end if;
  if need > 1 then
    select count(*) into have from public.night_photos p where p.kind = 'cleaning' and p.task_id = new.task_id and p.log_date = new.done_on;
    if have < need then raise exception 'This cleaning task needs % pictures, and % are in', need, have; end if;
  end if;
  return new;
end $$;
revoke execute on function public.require_cleaning_photo() from public, anon, authenticated;

-- The store's own "Post Share Table Photos" task gets the button.
update public.checklist_items set opens_photos = 'shared' where active and opens is null and opens_photos is null and label ~* 'shared? table';
