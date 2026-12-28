-- 1.18.1, from the owner's answers.
-- The handoff, the ratings and the schedule are the HOH Lead's, so the Closing Lead page leaves the handoff out unless it's switched on in Setup.
alter table public.app_settings alter column closing_page set default '{"name": "Closing Lead", "list_id": null, "hide": ["handoff"]}'::jsonb;
update public.app_settings set closing_page = jsonb_set(closing_page, '{hide}', '["handoff"]') where closing_page -> 'hide' = '[]'::jsonb;
-- "Shift change is at 2 but you start prepping at 1": a part of the day can have a prep time next to its start.
update public.app_settings set day_parts = (
    select jsonb_agg(case when x ->> 'key' = 'shift-change' and x -> 'prep' is null then x || '{"prep": "13:00"}' else x end order by o)
    from jsonb_array_elements(day_parts) with ordinality q (x, o))
  where jsonb_array_length(day_parts) > 0;
-- The paper said 1:30, 5 and 3 boxes, and "Shift" for "Sift".
update public.position_tasks t set label = 'Sift and add coater to table'
  from public.positions p where p.id = t.position_id and p.name = 'Breading' and t.label = 'Shift and add coater to table';
update public.position_tasks t set label = 'Fry fridge: 4 fry boxes and 4 hash brown boxes (empty on Saturday)'
  from public.positions p where p.id = t.position_id and p.name = 'Fries' and p.closing
    and t.label = 'Fry fridge: 5 fry boxes and 3 hash brown boxes (empty on Saturday)';
