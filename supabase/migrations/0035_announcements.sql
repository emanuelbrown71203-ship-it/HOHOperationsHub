-- 1.16.0: announcements that people acknowledge under their own name. Directors and admins post them; what's unread pops up as soon
-- as a HOH Lead picks their name (or someone signs in). Raising `version` asks everyone again. Taken down = active false, never deleted.
create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) > 0),
  body text not null default '',
  audience text not null default 'leads' check (audience in ('leads', 'team')),  -- team = HOH Leads and team members
  version int not null default 1,
  active boolean not null default true,
  created_by uuid references auth.users (id) on delete set null,
  created_by_name text not null default 'Unknown',
  created_at timestamptz not null default now()
);
alter table public.announcements enable row level security;
revoke all on public.announcements from anon, authenticated;
grant select, insert on public.announcements to authenticated;
grant update (title, body, audience, version, active) on public.announcements to authenticated;
create policy "announcements: read" on public.announcements for select to authenticated using (public.is_active_user());
create policy "announcements: insert" on public.announcements for insert to authenticated with check (public.can_schedule());
create policy "announcements: update" on public.announcements for update to authenticated using (public.can_schedule()) with check (public.can_schedule());
create trigger announcements_created_by before insert on public.announcements
  for each row execute function public.set_created_by();
alter publication supabase_realtime add table public.announcements;

-- An acknowledgment is for an announcement, or for the closing expectations when this is empty.
alter table public.lead_acknowledgments add column if not exists announcement_id uuid references public.announcements (id) on delete cascade;
create index if not exists lead_acknowledgments_announcement_idx on public.lead_acknowledgments (announcement_id);
