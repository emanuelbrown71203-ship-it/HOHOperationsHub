-- Show the store's checklists first and the hidden starter lists last (Setup -> Checklists).
update public.checklist_templates t set sort_order = o.n
from (values ('Opening Checklist', 1), ('Pre-Peak Morning', 2), ('Closing Lead', 3), ('General Closing', 4),
             ('Dishes Closing', 5), ('Weekly Deep Clean', 6), ('AM Opening', 7), ('Shift Swap', 8), ('PM Close', 9)) as o(name, n)
where t.name = o.name;
