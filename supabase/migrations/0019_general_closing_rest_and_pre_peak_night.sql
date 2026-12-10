-- The rest of General Closing (tasks 23-34) and the Pre-Peak Night checklist, from the store's previous app.

insert into public.checklist_items (template_id, sort_order, label)
select t.id, v.n, v.label
from public.checklist_templates t,
  (values
    (23, 'Breader Cleans the Top and Sides of Their Table'),
    (24, 'Filter One Side of Fry Henny'),
    (25, 'Finish Placing Dishes'),
    (26, 'Cover and Label Leftover Coater in Walk-In'),
    (27, 'Store Leftover Milkwash and Put in Walk-In'),
    (28, 'Bring Back All Raw Dishes'),
    (29, 'Filter and Wipe Down Other Side of the Fry Henny'),
    (30, 'TURN OFF ALL EQUIPMENT!!!'),
    (31, 'Wrap All Raw Chicken and Label It'),
    (32, 'Ensure Each Machine Is Filled With Oil (BLACK HANDLE UP)'),
    (33, 'Clean Breading Table Inside and Out'),
    (34, 'Post Closing Photos')
  ) as v(n, label)
where t.name = 'General Closing' and t.frequency = 'daily';

do $$
declare t uuid;
begin
  insert into public.checklist_templates (name, shift, frequency, sort_order)
  values ('Pre-Peak Night', 'PM', 'daily', 3) returning id into t;
  insert into public.checklist_items (template_id, sort_order, label) values
    (t, 1, 'All Stations Fully Stocked'),
    (t, 2, 'Run Bathroom Breaks'),
    (t, 3, '4 Pans of Mac Cooked for Dinner'),
    (t, 4, 'Fry Hennys Filtered'),
    (t, 5, 'Fill the Fry Fridge'),
    (t, 6, 'Stock Cold Well'),
    (t, 7, 'Stock Lowboy with Tomatoes and Lettuce'),
    (t, 8, 'Pan of Bacon Cooked'),
    (t, 9, 'Make Sure We Have Soup in Warmer'),
    (t, 10, 'Trash Run'),
    (t, 11, 'Change and Re-Label Sani Buckets'),
    (t, 12, 'Check Gluten Free'),
    (t, 13, '2 Stacks of 7 Bun Racks (28 Total)'),
    (t, 14, 'Dinner Positions');
end $$;

-- Pre-Peak Night comes first on the PM shift, before the closing lists.
update public.checklist_templates t set sort_order = o.n
from (values ('Opening Checklist', 1), ('Pre-Peak Morning', 2), ('Pre-Peak Night', 3), ('Closing Lead', 4),
             ('General Closing', 5), ('Dishes Closing', 6), ('Weekly Deep Clean', 7), ('AM Opening', 8),
             ('Shift Swap', 9), ('PM Close', 10)) as o(name, n)
where t.name = o.name;
