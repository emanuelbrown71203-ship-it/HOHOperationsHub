-- 1.11.0: a checklist, or a single task on it, can show only on certain days of the week
-- (0 = Sunday … 6 = Saturday; an empty list means every day). Edited in Setup → Checklists.
alter table public.checklist_templates add column if not exists days smallint[] not null default '{}';
alter table public.checklist_items add column if not exists days smallint[] not null default '{}';

-- How many of a shift's daily checklists were finished: every task that shows that day is checked off.
-- The checklist's own days are not looked at on purpose: a list that isn't showing can't be checked off, and moving
-- a list to other days later must not take away points already earned.
create or replace function private.daily_lists_done(p_date date, p_shift text) returns int
language sql stable security definer set search_path = '' as $$
  with due as (
    select i.id, i.template_id
    from public.checklist_templates t
    join public.checklist_items i on i.template_id = t.id and i.active
      and (cardinality(i.days) = 0 or extract(dow from p_date)::smallint = any (i.days))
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
revoke execute on function private.daily_lists_done(date, text) from public, anon, authenticated;

create or replace function public.lead_points_by_shift(p_from date, p_to date)
returns table (
  shift_date date, shift text, lead_id uuid, lead_name text,
  checklists int, handoff boolean, stars numeric, cleaning int, waste_photo boolean
)
language sql stable security definer set search_path = '' as $$
  select h.shift_date, h.shift, h.lead_id, coalesce(l.name, h.lead_name),
    private.daily_lists_done(h.shift_date, h.shift),
    h.submitted_at is not null,
    (select coalesce(r.score, r.rating) from public.shift_ratings r where r.handoff_id = h.id),
    (select count(*)::int from public.cleaning_logs cl where cl.done_on = h.shift_date and cl.shift = h.shift),
    h.shift = public.closing_shift() and exists (
      select 1 from public.waste_entries w
      where w.log_date = h.shift_date and w.shift = h.shift and w.photo_path is not null)
  from public.shift_handoffs h
  left join public.hoh_leads l on l.id = h.lead_id
  where public.can_view_scores() and h.lead_id is not null and h.shift_date between p_from and p_to
  order by h.shift_date desc, h.shift
$$;

create or replace function private.point_totals(p_from date, p_to date)
returns table (lead_id uuid, points int)
language sql stable security definer set search_path = '' as $$
  with pv as (
    select coalesce((point_values->>'checklist')::numeric, 10) as checklist,
           coalesce((point_values->>'handoff')::numeric, 5) as handoff,
           coalesce((point_values->>'star')::numeric, 2) as star,
           coalesce((point_values->>'cleaning')::numeric, 1) as cleaning,
           coalesce((point_values->>'waste_photo')::numeric, 5) as waste_photo
    from public.app_settings where id = 1
  ),
  shifts as (
    select h.lead_id,
      private.daily_lists_done(h.shift_date, h.shift) as checklists,
      (h.submitted_at is not null) as handoff,
      (select coalesce(r.score, r.rating) from public.shift_ratings r where r.handoff_id = h.id) as stars,
      (select count(*) from public.cleaning_logs cl where cl.done_on = h.shift_date and cl.shift = h.shift) as cleaning,
      (h.shift = public.closing_shift() and exists (
        select 1 from public.waste_entries w
        where w.log_date = h.shift_date and w.shift = h.shift and w.photo_path is not null)) as waste_photo
    from public.shift_handoffs h
    where h.lead_id is not null and h.shift_date between p_from and p_to
  )
  select s.lead_id, sum(
      s.checklists * pv.checklist
    + case when s.handoff then pv.handoff else 0 end
    + round(coalesce(s.stars, 0) * pv.star)
    + s.cleaning * pv.cleaning
    + case when s.waste_photo then pv.waste_photo else 0 end
  )::int
  from shifts s cross join pv
  group by s.lead_id
$$;
