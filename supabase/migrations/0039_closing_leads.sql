-- 1.18.0: closing leads. The cleaning crew list is now the list of hand-picked closing leads: some are HOH Leads, some aren't.
-- Everything logged on a shared device is credited through hoh_leads.lead_id, so each closing lead points at a row there:
-- their own when they are an HOH Lead, otherwise a row marked closing_only, which every HOH Lead list in the app leaves out.
alter table public.hoh_leads add column if not exists closing_only boolean not null default false;
alter table public.cleaning_crew add column if not exists lead_id uuid references public.hoh_leads (id) on delete set null;
create index if not exists cleaning_crew_lead_idx on public.cleaning_crew (lead_id);

-- Adding or renaming a closing lead finds (or makes) the row their work is credited to.
create or replace function public.link_closing_lead() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_name text := trim(new.name);
  v_only boolean;
  v_match uuid;
begin
  if tg_op = 'UPDATE' and new.lead_id is not null and new.name is not distinct from old.name then
    return new;
  end if;
  select closing_only into v_only from public.hoh_leads where id = new.lead_id;
  if v_only is false then
    return new;  -- an HOH Lead keeps their link whatever they are called here
  end if;
  select id into v_match from public.hoh_leads where lower(trim(name)) = lower(v_name) order by closing_only, active desc limit 1;
  if v_match is not null then
    new.lead_id := v_match;
  elsif v_only then
    update public.hoh_leads set name = v_name where id = new.lead_id;
  else
    insert into public.hoh_leads (name, closing_only, sort_order)
      values (v_name, true, coalesce((select max(sort_order) from public.hoh_leads), 0) + 1)
      returning id into new.lead_id;
  end if;
  return new;
end $$;
revoke execute on function public.link_closing_lead() from public, anon, authenticated;
create trigger cleaning_crew_link before insert or update on public.cleaning_crew
  for each row execute function public.link_closing_lead();
update public.cleaning_crew set lead_id = null where lead_id is null;

-- Who an entry is credited to (0022), now also for a closing lead who isn't an HOH Lead.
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
      raise exception 'Pick a name before logging';
    end if;
    select l.name into v_name from public.hoh_leads l where l.id = p_lead_id
      and ((l.active and not l.closing_only) or exists (select 1 from public.cleaning_crew c where c.lead_id = l.id and c.active));
    if v_name is null then
      raise exception 'That name is not on the HOH Leads or Closing leads list anymore';
    end if;
  end if;
  return coalesce(nullif(trim(v_name), ''), 'Unknown');
end $$;

-- Typing a closing lead's name into the schedule makes them an HOH Lead as well.
create or replace function public.add_hoh_lead(p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_name text := nullif(trim(p_name), '');
  v_id uuid;
begin
  if not public.can_schedule() then
    raise exception 'Only directors and admins can add HOH Leads';
  end if;
  if v_name is null then
    raise exception 'Type a name';
  end if;
  select id into v_id from public.hoh_leads where lower(name) = lower(v_name) order by closing_only limit 1;
  if v_id is not null then
    update public.hoh_leads set active = true, closing_only = false where id = v_id and (not active or closing_only);
    return v_id;
  end if;
  insert into public.hoh_leads (name, sort_order)
    values (v_name, coalesce((select max(sort_order) from public.hoh_leads), 0) + 1)
    returning id into v_id;
  return v_id;
end $$;

-- The starter wording said "cleaning crew"; only changed where nobody has rewritten it.
alter table public.app_settings alter column cleaning_consequences set default 'If the cleaning isn’t done consistently or isn’t done well, you’ll be taken off closing.';
update public.app_settings set cleaning_consequences = 'If the cleaning isn’t done consistently or isn’t done well, you’ll be taken off closing.'
  where cleaning_consequences = 'If the cleaning isn’t done consistently or isn’t done well, you’ll be taken off the cleaning crew.';

-- A handoff is led by an HOH Lead, never by a closing lead who isn't one.
create or replace function public.actor_lead_id(p_lead_id uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select case when public.app_role() = 'kitchen'
    then (select id from public.hoh_leads where id = p_lead_id and active and not closing_only)
    else (select id from public.hoh_leads where profile_id = auth.uid() and active limit 1)
  end
$$;
