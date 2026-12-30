-- 1.24.0: the change log. Every change to how the app is set up (lists, tasks, times, settings, people, schedule, announcements) is written
-- down by the database itself, with who did it and what it was before. Only admins can read it, and nobody can add to, edit or empty it from the app.
create table if not exists public.change_log (
  id bigint generated always as identity primary key,
  changed_at timestamptz not null default now(),
  actor_id uuid,               -- no link to the account, so the log outlives it; empty = not someone signed in to the app
  actor_name text not null,
  area text not null,          -- the table, or 'accounts'
  row_id text,
  action text not null,        -- added, changed, hidden, shown, deleted, reordered, or an account action
  item text,                   -- what it was called at the time
  place text,                  -- the checklist or position it's on
  changes jsonb not null default '{}'::jsonb,  -- field -> {from, to}
  contents text[]              -- what was on a list that got deleted, in the form Setup takes when pasting
);
create index if not exists change_log_changed_at on public.change_log (changed_at desc, id desc);
create index if not exists change_log_row on public.change_log (area, row_id);
alter table public.change_log enable row level security;
revoke all on public.change_log from anon, authenticated;
grant select on public.change_log to authenticated;
create policy "change_log: admins read" on public.change_log for select to authenticated using (public.is_admin());

-- Names instead of ids, as they are right now (the row behind an id can be gone by the time someone reads the log).
create or replace function private.log_value(p_field text, v jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case
    when v is null or v = 'null'::jsonb then null
    when p_field = 'lead_id' then (select to_jsonb(name) from public.hoh_leads where id = (v #>> '{}')::uuid)
    when p_field = 'crew_id' then (select to_jsonb(name) from public.cleaning_crew where id = (v #>> '{}')::uuid)
    when p_field = 'profile_id' then (select to_jsonb(full_name) from public.profiles where id = (v #>> '{}')::uuid)
    when p_field = 'template_id' then (select to_jsonb(name) from public.checklist_templates where id = (v #>> '{}')::uuid)
    when p_field = 'position_id' then (select to_jsonb(name) from public.positions where id = (v #>> '{}')::uuid)
    when p_field = 'parent_id' then coalesce(
      (select to_jsonb(label) from public.checklist_items where id = (v #>> '{}')::uuid),
      (select to_jsonb(label) from public.position_tasks where id = (v #>> '{}')::uuid))
    when p_field = 'checklist_ids' then (select coalesce(jsonb_agg(t.name order by t.sort_order), '[]'::jsonb) from public.checklist_templates t where t.id::text in (select jsonb_array_elements_text(v)))
    when p_field = 'closing_page' and v ->> 'list_id' is not null then
      jsonb_set(v, '{list_id}', coalesce((select to_jsonb(name) from public.checklist_templates where id = (v ->> 'list_id')::uuid), 'null'::jsonb))
    else v
  end
$$;

create or replace function private.log_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  skip constant text[] := array['id','created_at','updated_at','created_by','created_by_name','notified_at','reminded_at','is_guest','path','content_type','closing_only','sort_order'];
  o jsonb := case when tg_op = 'INSERT' then '{}'::jsonb else to_jsonb(old) end;
  n jsonb := case when tg_op = 'DELETE' then '{}'::jsonb else to_jsonb(new) end;
  r jsonb;
  k text;
  a text;
  ch jsonb := '{}'::jsonb;
  v_action text := case tg_op when 'INSERT' then 'added' when 'DELETE' then 'deleted' else 'changed' end;
  v_item text;
  v_place text;
  v_contents text[];
  v_actor uuid := auth.uid();
  v_name text;
  last public.change_log;
begin
  -- A change that follows from another one (the tasks of a deleted list) isn't its own entry. Accounts are deleted through their sign-in.
  if pg_trigger_depth() > 1 and tg_table_name <> 'profiles' then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  begin
    r := case when tg_op = 'DELETE' then o else n end;
    if tg_table_name = 'profiles' and coalesce((r ->> 'is_guest')::boolean, false) then
      if tg_op = 'DELETE' then return old; end if;
      return new;
    end if;

    for k in select jsonb_object_keys(r) loop
      continue when k = any (skip);
      if (o -> k) is distinct from (n -> k) then
        ch := ch || jsonb_build_object(k, jsonb_build_object('from', private.log_value(k, o -> k), 'to', private.log_value(k, n -> k)));
      end if;
    end loop;

    if tg_op = 'UPDATE' then
      if ch = '{}'::jsonb then
        if (o -> 'sort_order') is not distinct from (n -> 'sort_order') then return new; end if;
        v_action := 'reordered';
      elsif (select count(*) from jsonb_object_keys(ch)) = 1 and ch ? 'active' then
        v_action := case when (n ->> 'active')::boolean then 'shown' else 'hidden' end;
      end if;
    end if;

    v_item := case tg_table_name
      when 'app_settings' then null
      when 'shift_schedule' then to_char((r ->> 'shift_date')::date, 'Dy, Mon FMDD') || ' ' || (r ->> 'shift')
      else coalesce(r ->> 'label', r ->> 'name', r ->> 'title', r ->> 'full_name', r ->> 'file_name') end;
    -- The old name, when the name is what changed.
    if tg_op = 'UPDATE' and tg_table_name <> 'shift_schedule' then
      v_item := coalesce(o ->> 'label', o ->> 'name', o ->> 'title', o ->> 'full_name', o ->> 'file_name', v_item);
      if tg_table_name = 'app_settings' then v_item := null; end if;
    end if;
    v_place := case
      when tg_table_name = 'checklist_items' then (private.log_value('template_id', r -> 'template_id')) #>> '{}'
      when tg_table_name in ('position_tasks', 'position_files') then (private.log_value('position_id', r -> 'position_id')) #>> '{}' end;
    ch := ch - 'template_id' - 'position_id' - 'shift_date';
    if v_action = 'reordered' then v_item := null; end if;

    -- What was on it, so a deleted list can be read (and pasted back in).
    if tg_op = 'DELETE' then
      if tg_table_name = 'checklist_templates' then
        select array_agg(line order by at, big, sub) into v_contents from (
          select coalesce(p.due_time, i.due_time, time '23:59:59') as at, lpad(coalesce(p.sort_order, i.sort_order)::text, 6, '0') || coalesce(p.id, i.id)::text as big,
            case when p.id is null then -1 else i.sort_order end as sub,
            case when p.id is null then coalesce(to_char(i.due_time, 'FMHH12:MI AM') || ' ', '') || i.label else '> ' || i.label end as line
          from public.checklist_items i left join public.checklist_items p on p.id = i.parent_id
          where i.template_id = (o ->> 'id')::uuid and i.active and coalesce(p.active, true)) x;
      elsif tg_table_name = 'positions' then
        select array_agg(line order by at, big, sub) into v_contents from (
          select coalesce(p.start_time, i.start_time, time '23:59:59') as at, lpad(coalesce(p.sort_order, i.sort_order)::text, 6, '0') || coalesce(p.id, i.id)::text as big,
            case when p.id is null then -1 else i.sort_order end as sub,
            case when p.id is null then coalesce(to_char(i.start_time, 'FMHH12:MI AM') || ' ', '') || i.label else '> ' || i.label end as line
          from public.position_tasks i left join public.position_tasks p on p.id = i.parent_id
          where i.position_id = (o ->> 'id')::uuid and i.active and coalesce(p.active, true)) x;
      end if;
    end if;

    select nullif(trim(full_name), '') into v_name from public.profiles where id = v_actor;
    v_name := case when v_actor is not null then coalesce(v_name, 'Unknown') when tg_table_name = 'profiles' then 'An admin' else 'App update' end;

    if tg_op = 'UPDATE' then
      -- Dragging a list saves several rows, and tapping days or typing saves step by step: one entry each, not twenty.
      perform pg_advisory_xact_lock(hashtext('public.change_log'));
      select * into last from public.change_log l
        where l.area = tg_table_name and l.actor_id is not distinct from v_actor and l.changed_at > now() - interval '5 minutes'
          and (case when v_action = 'reordered' then l.action = 'reordered' and l.place is not distinct from v_place else l.row_id = r ->> 'id' end)
        order by l.id desc limit 1;
      if last.id is not null and last.action = v_action and v_action = 'reordered' then
        update public.change_log set changed_at = now() where id = last.id;
        return new;
      elsif last.id is not null and last.action = 'changed' and v_action = 'changed'
        and (select array_agg(x order by x) from jsonb_object_keys(last.changes) x) = (select array_agg(x order by x) from jsonb_object_keys(ch) x) then
        select jsonb_object_agg(e.key, jsonb_build_object('from', last.changes -> e.key -> 'from', 'to', e.value -> 'to')) into o from jsonb_each(ch) e;
        -- Put back the way it was: that is worth its own line.
        if exists (select 1 from jsonb_each(o) e where e.value -> 'from' is distinct from e.value -> 'to') then
          update public.change_log set changed_at = now(), changes = o where id = last.id;
          return new;
        end if;
      end if;
    end if;

    insert into public.change_log (actor_id, actor_name, area, row_id, action, item, place, changes, contents)
    values (v_actor, v_name, tg_table_name, case when v_action = 'reordered' then null else r ->> 'id' end, v_action, v_item, v_place, ch, v_contents);
  exception when others then
    -- Keeping the log must never stop someone from saving their work.
    raise warning 'change log: %', sqlerrm;
  end;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['app_settings','checklist_templates','checklist_items','positions','position_tasks','position_files','cleaning_tasks','cleaning_crew','hoh_leads','waste_items','announcements','shift_schedule'] loop
    execute format('create trigger zz_change_log after insert or update on public.%I for each row execute function private.log_change()', t);
    execute format('create trigger zz_change_log_deleted before delete on public.%I for each row execute function private.log_change()', t);
  end loop;
end $$;
create trigger zz_change_log after update on public.profiles for each row execute function private.log_change();
create trigger zz_change_log_deleted before delete on public.profiles for each row execute function private.log_change();

-- Account actions that go through a server function: the app says which one right after it worked, the database fills in who.
create or replace function public.note_account_change(p_action text, p_person uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_name text;
  v_person text;
  v_id bigint;
begin
  if not public.is_admin() then raise exception 'Only admins can do this'; end if;
  if p_action not in ('password', 'passkeys', 'signin_code', 'team_link', 'deleted') then raise exception 'Unknown action'; end if;
  select coalesce(nullif(trim(full_name), ''), 'Unknown') into v_name from public.profiles where id = auth.uid();
  if p_action = 'deleted' then
    -- The deletion itself is already in the log, without a name.
    select id into v_id from public.change_log where area = 'profiles' and action = 'deleted' and row_id = p_person::text and actor_id is null and changed_at > now() - interval '5 minutes' order by id desc limit 1;
    update public.change_log set actor_id = auth.uid(), actor_name = v_name where id = v_id;
    return;
  end if;
  select nullif(trim(full_name), '') into v_person from public.profiles where id = p_person;
  insert into public.change_log (actor_id, actor_name, area, row_id, action, item) values (auth.uid(), v_name, 'accounts', p_person::text, p_action, v_person);
end $$;
revoke all on function public.note_account_change(text, uuid) from public, anon;
grant execute on function public.note_account_change(text, uuid) to authenticated;
revoke all on function private.log_change() from public, anon, authenticated;
revoke all on function private.log_value(text, jsonb) from public, anon, authenticated;

alter publication supabase_realtime add table public.change_log;
