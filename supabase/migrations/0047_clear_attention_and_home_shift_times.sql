-- Needs attention: what each director or admin has cleared from their own list. Only the exact things that were on it, so anything new still shows.
create table public.attention_cleared (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  item text not null check (char_length(item) <= 200),
  created_at timestamptz not null default now(),
  unique (user_id, item)
);
alter table public.attention_cleared enable row level security;
revoke all on public.attention_cleared from anon, authenticated;
grant select, insert, delete on public.attention_cleared to authenticated;
create policy "attention_cleared: read own" on public.attention_cleared for select to authenticated using (user_id = (select auth.uid()));
create policy "attention_cleared: add own" on public.attention_cleared for insert to authenticated with check (user_id = (select auth.uid()) and public.is_active_user());
create policy "attention_cleared: remove own" on public.attention_cleared for delete to authenticated using (user_id = (select auth.uid()));
alter publication supabase_realtime add table public.attention_cleared;

-- Home: how long before a shift starts its card shows, and how long after it the card of the shift before stays (minutes; 1440 = all day).
alter table public.app_settings
  add column home_next_before int not null default 60 check (home_next_before between 0 and 1440),
  add column home_prev_after int not null default 60 check (home_prev_after between 0 and 1440);
