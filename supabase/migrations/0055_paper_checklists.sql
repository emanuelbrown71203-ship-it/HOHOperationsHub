-- 1.29.0: checklists that are printed. The team works from the paper; a QR code on it opens only the tasks that need a picture.
alter table public.checklist_templates add column if not exists on_paper boolean not null default false;
alter table public.positions add column if not exists on_paper boolean not null default false;
-- Position to-dos can ask for a picture too, like checklist tasks.
alter table public.position_tasks add column if not exists requires_photo boolean not null default false;
alter table public.position_checks add column if not exists photo_path text;
-- The name someone typed at the top of the pictures page, on a phone that isn't signed in.
alter table public.checklist_checks add column if not exists taken_by text;
alter table public.position_checks add column if not exists taken_by text;

create or replace function public.set_attribution() returns trigger
language plpgsql security definer set search_path to '' as $$
declare
  j jsonb := to_jsonb(new);
  v_typed text := nullif(trim(left(j ->> 'taken_by', 40)), '');
begin
  if auth.uid() is null then
    return new;
  end if;
  new.user_id := auth.uid();
  -- A picture from a printed checklist, on a device that isn't signed in: the name they typed. Everything else goes by the picked lead or the account.
  if v_typed is not null and j ->> 'photo_path' is not null and public.app_role() = 'kitchen' and public.is_active_user() then
    new.performed_by_name := v_typed;
    new.lead_id := null;
    return new;
  end if;
  new.performed_by_name := public.actor_name(new.lead_id);
  if public.app_role() <> 'kitchen' then
    new.lead_id := null;
  end if;
  return new;
end $$;

create or replace function public.require_position_photo() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if auth.uid() is not null and new.photo_path is null
     and (select requires_photo from public.position_tasks where id = new.task_id) then
    raise exception 'This task needs a photo';
  end if;
  return new;
end $$;
revoke execute on function public.require_position_photo() from public, anon, authenticated;
create or replace trigger position_checks_photo before insert on public.position_checks
  for each row execute function public.require_position_photo();

-- Points: a printed checklist is finished when all of its pictures are in, because nobody can see what was ticked on paper.
create or replace function private.daily_lists_done(p_date date, p_shift text) returns integer
language sql stable security definer set search_path to '' as $$
  with due as (
    select i.id, i.template_id
    from public.checklist_templates t
    join public.checklist_items i on i.template_id = t.id and i.active and i.parent_id is null
      and (cardinality(i.days) = 0 or extract(dow from p_date)::smallint = any (i.days))
      and (not t.on_paper or i.requires_photo)
    where t.active and t.frequency = 'daily' and t.shift = p_shift
  )
  select count(*)::int from (
    select d.template_id
    from due d
    left join public.checklist_checks c on c.item_id = d.id and c.check_date = p_date
    group by d.template_id
    having bool_and(c.id is not null)
  ) finished
$$;
