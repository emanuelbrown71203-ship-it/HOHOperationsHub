-- 1.11.0: each position checklist can have a typed to-do list next to its attached photo or PDF.
-- Admins write the list; the team checks it off, and it starts fresh every shift.
create table if not exists public.position_tasks (
  id uuid primary key default gen_random_uuid(),
  position_id uuid not null references public.positions (id) on delete cascade,
  label text not null check (length(trim(label)) > 0),
  sort_order int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists position_tasks_position_idx on public.position_tasks (position_id);

create table if not exists public.position_checks (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.position_tasks (id) on delete cascade,
  check_date date not null,
  shift text not null,
  checked_at timestamptz not null default now(),
  user_id uuid references auth.users (id) on delete set null,
  lead_id uuid references public.hoh_leads (id) on delete set null,
  performed_by_name text not null default 'Unknown',
  is_test boolean not null default false,
  unique (task_id, check_date, shift)
);
create index if not exists position_checks_date_idx on public.position_checks (check_date);

alter table public.position_tasks enable row level security;
alter table public.position_checks enable row level security;
revoke all on public.position_tasks, public.position_checks from anon, authenticated;
grant select, insert, update, delete on public.position_tasks to authenticated;
grant select, insert, delete on public.position_checks to authenticated;

create policy "position_tasks: read" on public.position_tasks for select to authenticated using (public.is_active_user());
create policy "position_tasks: insert" on public.position_tasks for insert to authenticated with check (public.is_admin());
create policy "position_tasks: update" on public.position_tasks for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "position_tasks: delete" on public.position_tasks for delete to authenticated using (public.is_admin());

create policy "position_checks: read" on public.position_checks for select to authenticated using (public.is_active_user());
create policy "position_checks: insert" on public.position_checks for insert to authenticated with check (public.is_active_user());
create policy "position_checks: delete" on public.position_checks for delete to authenticated
  using (public.is_active_user() and (user_id = auth.uid() or public.is_manager()));
create policy "position_checks: hide sample data" on public.position_checks as restrictive for select to authenticated
  using ((not is_test) or (select public.show_test_data()));

create trigger position_checks_attribution before insert on public.position_checks
  for each row execute function public.set_attribution();
create trigger position_checks_test_flag before insert or update on public.position_checks
  for each row execute function public.keep_test_flag();

alter publication supabase_realtime add table public.position_tasks, public.position_checks;
