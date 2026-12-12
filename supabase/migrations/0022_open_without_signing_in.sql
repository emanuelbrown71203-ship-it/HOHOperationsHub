-- The app can be opened without signing in (Setup → Open without signing in, app_settings.guest_access):
--   'off'     everyone signs in
--   'link'    people who open the store's private team link get in (the link goes in another app's menu)
--   'anyone'  anyone who opens the app's address gets in
-- People who come in this way all share one built-in account that works like the store tablet
-- (role 'kitchen': shift view, entries credited to the Shift Lead chosen on the device). It is marked
-- profiles.is_guest. Leaders still sign in to their own account to see their own scores.
--
-- A session of the shared account only counts while it is "admitted": the account function checked the
-- link and wrote the session down in private.guest_sessions. Turning the switch off, or making a new link,
-- stops every admitted session at once. A session of the shared account that got in any other way never counts.

alter table public.profiles add column if not exists is_guest boolean not null default false;
-- There is one shared account at most.
create unique index if not exists profiles_single_guest on public.profiles (is_guest) where is_guest;

-- On for the link from the start: nobody has the link until an admin copies it from Setup.
alter table public.app_settings add column if not exists guest_access text not null default 'link';
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'app_settings_guest_access_check') then
    alter table public.app_settings add constraint app_settings_guest_access_check check (guest_access in ('off', 'link', 'anyone'));
  end if;
end $$;

-- The link's key and its generation live outside the public API, like the notification keys.
create table if not exists private.guest_link (
  id int primary key default 1 check (id = 1),
  key text not null,
  epoch int not null default 1,
  updated_at timestamptz not null default now()
);
insert into private.guest_link (id, key) values (1, replace(gen_random_uuid()::text, '-', '')) on conflict (id) do nothing;

create table if not exists private.guest_sessions (
  session_id uuid primary key,
  epoch int not null,
  via_key boolean not null,
  created_at timestamptz not null default now()
);

-- Only the functions below (which run as the owner) read or write these two tables.
alter table private.guest_link enable row level security;
alter table private.guest_sessions enable row level security;

-- Is this session of the shared account allowed in right now?
create or replace function public.guest_session_ok() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case s.guest_access
      when 'anyone' then true
      when 'link' then g.via_key and g.epoch = (select l.epoch from private.guest_link l where l.id = 1)
      else false
    end
    from private.guest_sessions g, public.app_settings s
    where s.id = 1 and g.session_id = nullif(auth.jwt() ->> 'session_id', '')::uuid
  ), false)
$$;
revoke execute on function public.guest_session_ok() from public, anon;
grant execute on function public.guest_session_ok() to authenticated;

-- The shared account is an active user only through an admitted session; otherwise it is treated
-- exactly like an account waiting for approval. Everyone else is unchanged.
create or replace function public.is_active_user() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select p.role <> 'pending' and case when p.is_guest then public.guest_session_ok() else true end
    from public.profiles p where p.id = auth.uid()
  ), false)
$$;

create or replace function public.app_role() returns text
language sql stable security definer set search_path = '' as $$
  select case when p.is_guest and not public.guest_session_ok() then 'pending' else p.role end
  from public.profiles p where p.id = auth.uid()
$$;

create or replace function public.actor_name(p_lead_id uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  v_role text;
  v_name text;
begin
  select role, full_name into v_role, v_name from public.profiles where id = auth.uid();
  if v_role is null or v_role = 'pending' or not public.is_active_user() then
    raise exception 'Your account is not approved yet';
  end if;
  if v_role = 'kitchen' then
    if p_lead_id is null then
      raise exception 'Select the Shift Lead before logging';
    end if;
    select name into v_name from public.hoh_leads where id = p_lead_id and active;
    if v_name is null then
      raise exception 'That Shift Lead is not on the active HOH Leads list';
    end if;
  end if;
  return coalesce(nullif(trim(v_name), ''), 'Unknown');
end $$;

-- Nobody using the app can change the shared account (its name, role or admin switch), or turn another
-- account into it. Only the account function (server side) sets it up.
create or replace function public.guard_profile_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.id := old.id;
  new.created_at := old.created_at;
  if auth.uid() is not null and (old.is_guest or new.is_guest) then
    if new.is_guest is distinct from old.is_guest or new.role is distinct from old.role
       or new.is_admin is distinct from old.is_admin or new.full_name is distinct from old.full_name then
      raise exception 'The built-in account for opening the app without signing in can''t be changed';
    end if;
  end if;
  if new.role is distinct from old.role or new.is_admin is distinct from old.is_admin then
    if auth.uid() is not null and not public.is_admin() then
      raise exception 'Only admins can change roles';
    end if;
    if old.is_admin and old.role <> 'pending' and (not new.is_admin or new.role = 'pending')
       and (select count(*) from public.profiles where is_admin and role <> 'pending') <= 1 then
      raise exception 'There must be at least one admin';
    end if;
  end if;
  return new;
end $$;

-- A shared account can't sign a phone up for notifications (they are about one person's shifts).
create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_device text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_active_user() then
    raise exception 'Your account is not approved yet';
  end if;
  if (select p.is_guest from public.profiles p where p.id = auth.uid()) then
    raise exception 'Sign in to your own account to get notifications';
  end if;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, device)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth, nullif(trim(p_device), ''))
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, device = excluded.device;
end $$;

-- For the account function only (it runs with the service key and checks the caller itself).
create or replace function public.guest_link_read() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('key', l.key, 'epoch', l.epoch) from private.guest_link l where l.id = 1
$$;

-- A new link: the old one stops letting people in, and everyone who came in through it is stopped.
create or replace function public.guest_link_renew() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v jsonb;
begin
  update private.guest_link set key = replace(gen_random_uuid()::text, '-', ''), epoch = epoch + 1, updated_at = now() where id = 1;
  select jsonb_build_object('key', l.key, 'epoch', l.epoch) into v from private.guest_link l where l.id = 1;
  return v;
end $$;

create or replace function public.guest_session_admit(p_session uuid, p_via_key boolean) returns void
language sql security definer set search_path = '' as $$
  insert into private.guest_sessions (session_id, epoch, via_key)
  values (p_session, (select l.epoch from private.guest_link l where l.id = 1), p_via_key)
  on conflict (session_id) do update set epoch = excluded.epoch, via_key = excluded.via_key
$$;

revoke execute on function public.guest_link_read() from public, anon, authenticated;
revoke execute on function public.guest_link_renew() from public, anon, authenticated;
revoke execute on function public.guest_session_admit(uuid, boolean) from public, anon, authenticated;
grant execute on function public.guest_link_read() to service_role;
grant execute on function public.guest_link_renew() to service_role;
grant execute on function public.guest_session_admit(uuid, boolean) to service_role;
