-- 1.15.0: closing expectations for HOH Leads. A page they read and acknowledge from Home; directors and admins see who has.
-- The words live in app_settings.lead_expectations (Setup → Closing expectations). `show` stays off until an admin turns it on;
-- raising `version` asks every lead again; `repeat` = 'once' or 'close' (every closing shift).
alter table public.app_settings add column if not exists lead_expectations jsonb not null default '{
  "show": false, "repeat": "once", "version": 1, "title": "Closing expectations",
  "sections": [
    {"title": "What you own", "body": "The closing lead checklist, from the first task to the last\nMaking sure the other closing lists get finished"},
    {"title": "By what time", "body": ""},
    {"title": "What done looks like", "body": ""},
    {"title": "What happens when it’s missed", "body": ""}
  ]}'::jsonb check (jsonb_typeof(lead_expectations) = 'object');

create table if not exists public.lead_acknowledgments (
  id uuid primary key default gen_random_uuid(),
  version int not null,
  work_date date not null,
  acknowledged_at timestamptz not null default now(),
  user_id uuid references auth.users (id) on delete set null,
  lead_id uuid references public.hoh_leads (id) on delete set null,
  performed_by_name text not null default 'Unknown',
  is_test boolean not null default false
);
create index if not exists lead_acknowledgments_version_idx on public.lead_acknowledgments (version, work_date);
alter table public.lead_acknowledgments enable row level security;
revoke all on public.lead_acknowledgments from anon, authenticated;
-- No update or delete from the app: an acknowledgment stays on record.
grant select, insert on public.lead_acknowledgments to authenticated;
create policy "lead_acknowledgments: read" on public.lead_acknowledgments for select to authenticated using (public.is_active_user());
create policy "lead_acknowledgments: insert" on public.lead_acknowledgments for insert to authenticated with check (public.is_active_user());
create policy "lead_acknowledgments: hide sample data" on public.lead_acknowledgments as restrictive for select to authenticated
  using (not is_test or (select public.show_test_data()));
create trigger lead_acknowledgments_attribution before insert on public.lead_acknowledgments
  for each row execute function public.set_attribution();
create trigger lead_acknowledgments_test_flag before insert or update on public.lead_acknowledgments
  for each row execute function public.keep_test_flag();
alter publication supabase_realtime add table public.lead_acknowledgments;
