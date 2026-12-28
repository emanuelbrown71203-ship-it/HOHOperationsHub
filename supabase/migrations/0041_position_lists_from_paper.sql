-- The store's printed position checklists (Primary, Buns, Fries, Secondary, Machines, Breading, Griddle), typed in by part of the day.
-- What was already there stays: Primary's to-dos were its opening list and Fries' three its lunch transition, so they only get their part
-- of the day. Everything under "Closing" on paper goes to the closing position checklists (0040). A line that starts with ">" is a
-- subtask of the line above it. Nothing is added twice when this runs again.
do $$
declare
  r record;
  v_line text;
  v_label text;
  v_pos uuid;
  v_parent uuid;
  v_top uuid;
begin
  -- Griddle only has a closing list. It shows when the other closing lists do.
  insert into public.positions (name, closing, active, sort_order)
    select 'Griddle', true, coalesce(bool_or(active) filter (where closing), true), coalesce(max(sort_order), 0) + 1 from public.positions
    having count(*) filter (where closing and lower(name) = 'griddle') = 0;

  update public.position_tasks t set part = x.part
    from (values ('Primary', 'opening'), ('Fries', 'lunch')) as x (pos, part), public.positions p
    where p.id = t.position_id and p.name = x.pos and not p.closing and t.part is null and t.active;

  for r in select * from (values
      ('Primary', false, 'opening', 'Turn on & check all electrical equipment:
> Chutes
Add ice and water to the cold well
Refresh lean screen
Make sure enough bread is thawed
Fill hash brown menu tab Kanban'),

      ('Primary', false, 'lunch', 'Stock soup warmer and restock soup cooker
Utensils changed
Muffin toaster turned off and wiped out
Floors swept
Trash taken out'),

      ('Primary', false, 'shift-change', 'Cold well restocked
Sandwich bags, grilled sleeves, and clamshells restocked
Utensils changed'),

      ('Primary', true, null, 'Wipe out lowboys and fridge gaskets
Clean and wipe out warming drawers
Wipe pickle lid top, top of low boy, and foil wrapper holder
Wipe down the top and sides of chutes
Restock sandwich bags, grilled sleeves, and clamshells
Clean chicken Kanban warmer
Wipe down iPad and sensor strip
Wipe down bump bar
Put cheese in quart container and label
Cool down chicken and label
Wipe down stainless steel
Reset breakfast chicken pans with false bottoms in chicken Kanban warmer
Bring up red tray, biscuit knife, butter holder, and butter brush
Trash taken out
Sweep and scrub under all equipment
Turn off equipment
> Warming drawers
> Chutes
Check electrical equipment is plugged in
> Low boy
> Freezer
> Cheese fridge'),

      ('Buns', false, 'lunch', 'Stock pickle container
Start with one tray of each of the buns toasted, then toast the rest of the trays of buns
Stock soup warmer and restock soup cooker'),

      ('Buns', false, 'shift-change', 'Thaw rack, multigrain and gluten free buns thawed (re-label)
Put bacon in the oven for shift change
Stock soup warmer and restock soup cooker
Rotate bun racks and take empty racks out back
Floors swept
Trash taken out'),

      ('Buns', true, null, 'Put soup bags in 12 qt with ice water and label (put in lowboy under soup warmer)
Clean both soup warmers after turning off
Clean bun toaster after turning off
Take Teflon to dishwasher
Thaw multigrain (re-label)
Thaw gluten free buns (re-label)
Rotate bun racks and take empty racks out back
Floors swept
Trash taken out'),

      ('Fries', false, 'shift-change', 'Stock fry cartons
Stock fry boxes in fry freezer
Filter and polish both fryers'),

      ('Fries', true, null, 'Fry Hennys filtered and cleaned, turn off
Fry fridge: 5 fry boxes and 3 hash brown boxes (empty on Saturday)
Fry cartons with extra under
Reset up fry station and fill menu tab Kanban with smalls and mediums
Sweep fry freezer'),

      ('Secondary', false, 'opening', 'Stagger turn on and check all electrical equipment
> Egg griddles
> Mini warmer
> Low boy
> Cold well
> Chicken Kanban warming station
> Warming drawers
> Warming chutes
> Fry station
> Fry fryer
Make sure bacon, sausage, citrus and folded egg Kanbans have false bottoms
Put 1 bag of shredded cheese in cold well
Grab 4 honey butter containers to leave in room temperature
Put 4 packs of tortillas in warming drawer
Put 4 pans of mini bread in oven
Put 1 pan of bacon in oven
Cook 2 scrambled egg Kanbans and 6 eggs for each folded egg Kanban
Fill 4ct mini tab Kanban
Lean chutes of minis
Start build tos of burritos'),

      ('Secondary', false, 'lunch', 'Put 4 pans of mac in the ovens
Tabs, bowls and lids restocked
Utensils changed
Cutting board washed
Floors swept
Trash taken out'),

      ('Secondary', false, 'shift-change', 'Tabs, bowls and lids restocked
Utensils changed
Cutting board washed
Floors swept
Trash taken out
At 2 PM: wrap 4 pans worth of cookies and build to 4 bags of 6 count cookies'),

      ('Secondary', true, null, 'Wipe down mac and cheese warmer, bring metal lids to dishes
Clean and wipe out warming drawers
Wipe foil wrapper holder
Wipe down the top and sides of chutes
Clean cold well and put back together
Bring back fry station if dirty and put back together
Wipe down stainless steel and white shelving
Tabs, bowls and lids restocked
Set up 1 pan with sheet for bacon
Set up 4 pans of mini bread
Wipe down iPad and sensor bar
Wipe down bump bar
Set up egg scoop, cheese scoop, honey butter brush
Trash taken out
Sweep and scrub under all equipment
Turn off equipment
> Mac warmer
> Chicken Kanban warming station
> Warming drawers
> Chutes
> Fry station
> Fry fryer
> Cold well
Check electrical equipment is on
> Egg griddles low boy
> Low boy'),

      ('Machines', false, 'lunch', 'Change sanitizer bucket (re-label)
Get all lunch chicken Kanbans and false bottoms'),

      ('Machines', false, 'shift-change', 'All machines at 5
Change sanitizer bucket (re-label)
All machines wiped down: exterior, doors both inside and out
Both grills wiped down: front and tops
Floors swept
Trash taken out'),

      ('Machines', true, null, 'All machines at 5
Detail clean inside, outside, sides of machines
Fill machines with oil
Detail inside, outside, sides of both grills
Wipe down vent ceiling, front and hood top lip
Take sanitizer bucket to dishwasher
Sweep and scrub under machines and wheels on machines
Turn off all machines and both grills'),

      ('Griddle', true, null, 'Clean all 3 griddles with degreaser (turn off before cleaning)
Clean griddle table base, bar, and open table lid
Wash griddle parts
> Griddle lids
> Egg shapers
> Egg side catchers
> All spatulas
> Spatula holder
Set griddle back up and close lid
Label and restock eggs and bacon
Cook a full pan of bacon to start lunch'),

      ('Breading', false, 'opening', 'Stagger turn on all Hennys and grills
Sanitizer bucket and towel with label for machines
All Henny filters and fry filter (take boxes directly to the dumpster!)
Finish setting up breading tables
Wash milk wash buckets in dishwasher
Cook prep grilled chicken'),

      ('Breading', false, 'lunch', 'Shift and add coater to table
Clean off breading tables
Wipe down the top and undercarriage of the coater shelving and back splash
Wipe down doors and handles to each dirty cabinet
Change and re-label transfer pans'),

      ('Breading', false, 'shift-change', 'Restock regular and spicy coater
Shift and add coater to table
Clean off breading tables
Wipe down the top and undercarriage of the coater shelving and back splash
Wipe down doors and handles to each dirty cabinet
Change and re-label transfer pans'),

      ('Breading', true, null, 'Clean inside and outside of breading tables (put back together, except on Saturday)
Clean coater shelf top and undercarriage
Clean back splash
Clean pull cabinet door, gasket, and bottom
Cover all chicken in cabinets
Take back transfer pans to dishes
Saran wrap any open bags of chicken, label, and place in designated thaw cabinet
Sweep and scrub underneath breading table and pull cabinet')
    ) as v (pos, closing, part, lines)
  loop
    select id into v_pos from public.positions where name = r.pos and closing = r.closing order by active desc limit 1;
    continue when v_pos is null;
    v_top := null;
    foreach v_line in array string_to_array(r.lines, E'\n') loop
      v_label := ltrim(v_line, '> ');
      v_parent := case when v_line like '>%' then v_top end;
      if not exists (select 1 from public.position_tasks where position_id = v_pos and lower(trim(label)) = lower(v_label)
          and part is not distinct from r.part and parent_id is not distinct from v_parent) then
        insert into public.position_tasks (position_id, part, parent_id, label, sort_order)
          values (v_pos, r.part, v_parent, v_label, (select coalesce(max(sort_order), 0) + 1 from public.position_tasks where position_id = v_pos));
      end if;
      if v_parent is null then
        select id into v_top from public.position_tasks where position_id = v_pos and lower(trim(label)) = lower(v_label)
          and part is not distinct from r.part and parent_id is null limit 1;
      end if;
    end loop;
  end loop;

  -- Primary's opening list in the order it has on paper, the older to-dos and the new ones together.
  update public.position_tasks t set sort_order = array_position(array['Turn on & check all electrical equipment:',
      'Add ice and water to the cold well', 'Stock sliced cheese, lettuce, and tomatoes to coldwell', 'Check catering', 'Refresh lean screen',
      'Make sure enough bread is thawed', 'Stock soup warmer', 'Fill hash brown menu tab Kanban', 'Cut & toast english muffins',
      'Drop sausage & hash browns'], t.label)
    from public.positions p
    where p.id = t.position_id and p.name = 'Primary' and not p.closing and t.part = 'opening' and t.parent_id is null
      and t.label in ('Turn on & check all electrical equipment:', 'Add ice and water to the cold well',
      'Stock sliced cheese, lettuce, and tomatoes to coldwell', 'Check catering', 'Refresh lean screen', 'Make sure enough bread is thawed',
      'Stock soup warmer', 'Fill hash brown menu tab Kanban', 'Cut & toast english muffins', 'Drop sausage & hash browns');

  -- The times on paper differ a little by position, so each one says its own.
  update public.positions p set description = x.note
    from (values
      ('Primary', 'On this position the lunch transition starts at 9:45 AM and the shift change at 1:30 PM.'),
      ('Secondary', 'On this position the lunch transition starts at 9:45 AM and the shift change at 1:30 PM.'),
      ('Breading', 'On this position the lunch transition starts at 9:45 AM and the shift change at 1:30 PM.'),
      ('Buns', 'On this position the lunch transition starts at 10:00 AM and the shift change at 1:30 PM.'),
      ('Fries', 'On this position the lunch transition starts at 10:00 AM and the shift change at 1:30 PM.'),
      ('Machines', 'On this position the lunch transition starts at 10:00 AM and the shift change at 1:30 PM.')
    ) as x (pos, note)
    where p.name = x.pos and not p.closing and p.description is null;
end $$;
