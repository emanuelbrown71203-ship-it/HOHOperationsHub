-- Checklist tasks can have a "do by" time and a short how-to note, and the store's own checklists
-- (copied from the owner's previous app) replace the generic starter lists.

alter table public.checklist_items
  add column due_time time,
  add column details text;

-- Hide (not delete) the generic starter lists these replace. Setup -> Checklists can show them again.
update public.checklist_templates set active = false
where frequency = 'daily' and name in ('AM Opening', 'Shift Swap', 'PM Close');

do $$
declare t uuid;
begin
  -- AM ---------------------------------------------------------------------
  insert into public.checklist_templates (name, shift, frequency, sort_order)
  values ('Opening Checklist', 'AM', 'daily', 5) returning id into t;
  insert into public.checklist_items (template_id, sort_order, label, due_time, details, requires_photo) values
    (t, 1, 'Remove Teflon, Wipe Off, Spray Off, Air Dry til 6am', '05:14', null, false),
    (t, 2, 'All Filters Cleaned Including Both Fries', '07:00', null, false),
    (t, 3, 'Running Breaks', null, null, false),
    (t, 4, 'Cooking Prep Chicken', null, null, false),
    (t, 5, 'Fry Count Completed? Fry Fridge and Freezer', null, null, false),
    (t, 6, 'Assign/Delegate Pre Peak Checklist', null, null, false),
    (t, 7, 'Pre Peak Checklist Done?', null, null, false),
    (t, 8, 'Check AM Cleaning Items + One Monthly', null, null, false),
    (t, 9, 'Leave Positive Feedback On Someone', null, null, false),
    (t, 10, 'Print Batch of Boards Labels', null, null, false);

  insert into public.checklist_templates (name, shift, frequency, sort_order)
  values ('Pre-Peak Morning', 'AM', 'daily', 6) returning id into t;
  insert into public.checklist_items (template_id, sort_order, label, due_time, details, requires_photo) values
    (t, 1, '4 Pans of Mac Cooked', null, null, false),
    (t, 2, 'Fry Hennys Filtered', null, null, false),
    (t, 3, '2 Stacks of 7 Bun Racks (28 Total)', null, null, false),
    (t, 4, '3 Bags of Multigrain Buns Brought Up', null, null, false),
    (t, 5, 'Fill the Fry Fridge', null, null, false),
    (t, 6, 'Change and Re-Label Sani Buckets', null, null, false),
    (t, 7, 'Pour Soup', null, null, false),
    (t, 8, 'Do a Trash Run', null, null, false),
    (t, 9, 'Clean Counters and Sweep Floors', null, null, false),
    (t, 10, 'Run Bathroom Breaks', null, null, false);

  -- PM ---------------------------------------------------------------------
  insert into public.checklist_templates (name, shift, frequency, sort_order)
  values ('Closing Lead', 'PM', 'daily', 7) returning id into t;
  insert into public.checklist_items (template_id, sort_order, label, due_time, details, requires_photo) values
    (t, 1, 'Bring Back Dishes', null, null, false),
    (t, 2, 'Clean 1st Dump Station', '19:00', null, false),
    (t, 3, 'Clean 1st Grill', '19:00', null, false),
    (t, 4, 'Clean the Side Wall of the Right Grill', '19:00', null, false),
    (t, 5, 'Put Up Clean Dishes', '20:00', null, false),
    (t, 6, 'Floors in Order', '21:00', '(Middle Aisle, Back Aisle, Walk-In Towards Back Door) Secondary, Swing Door to Dish Cart, Primary, Behind Machines, Machine Aisle & Under Breading Table', false),
    (t, 7, 'Do ALL Floors', '21:30', null, false),
    (t, 8, 'Take Out Trash & Leave Open Dumpster Doors', '22:00', null, false),
    (t, 9, 'Post Waste Photos', '22:00', 'Log tonight''s waste with a photo in the Waste Log.', false),
    (t, 10, 'Wrap ST and Cooldown (ST to Freezer & CD to Walk-In)', '22:00', null, false),
    (t, 11, 'Help Dishes', '22:15', null, false),
    (t, 12, 'Today''s PM Cleaning and 1 Monthly Cleaning', null, null, false),
    (t, 13, 'Put 2 Trash Bags in Each Trash Can', null, null, false);

  insert into public.checklist_templates (name, shift, frequency, sort_order)
  values ('General Closing', 'PM', 'daily', 8) returning id into t;
  insert into public.checklist_items (template_id, sort_order, label, due_time, details, requires_photo) values
    (t, 1, 'Stock Thaw Rack', null, null, false),
    (t, 2, 'Breader Clean Backsplash', null, null, false),
    (t, 3, 'Stock and Wipe All Secondary Surfaces', null, null, false),
    (t, 4, 'Breader Cleans Exterior of Pull Cabinets', null, null, false),
    (t, 5, 'Scrub Floors Fries and Fridges On Primary', null, null, false),
    (t, 6, 'Break Down Cold Well', null, null, false),
    (t, 7, 'Close 2nd Henny (4 Hennys Open Now)', null, null, false),
    (t, 8, 'Swap Coater Pans', null, null, false),
    (t, 9, 'Push Empty Bun Racks Outside', null, null, false),
    (t, 10, 'Wipe Down Raw Table', null, null, false),
    (t, 11, 'Wipe Down Primary Surfaces', null, null, false),
    (t, 12, 'Close 3rd Henny', null, null, false),
    (t, 13, 'Close 4th Henny (USE THIS HENNY IF NEEDED)', null, null, false),
    (t, 14, 'Go Down to One Pan of Grilled', null, null, false),
    (t, 15, 'Wipe Bun Toaster', null, null, false),
    (t, 16, 'Stock Primary & Wipe All Bump Bars', null, null, false),
    (t, 17, 'Take Fry Station To Dish', null, null, false),
    (t, 18, 'Clean 2nd Grill', null, null, false),
    (t, 19, 'Stock the Fry Fridge With 4 Hash & 4 Fries', null, null, false),
    (t, 20, 'Ice Bath Soup', null, null, false),
    (t, 21, 'Cup Up Soup', null, null, false),
    (t, 22, 'Stock Coater For Tomorrow', null, null, false);

  insert into public.checklist_templates (name, shift, frequency, sort_order)
  values ('Dishes Closing', 'PM', 'daily', 9) returning id into t;
  insert into public.checklist_items (template_id, sort_order, label, due_time, details, requires_photo) values
    (t, 1, 'Clean Trash Cart Area', '18:20', 'Pick up all the trash in the vicinity.', true),
    (t, 2, 'Scrub and Squeegee Walk-In Fridge and O2', null, null, false),
    (t, 3, 'Take Out Trash and Trash Carts', null, null, false),
    (t, 4, 'Wash All Dishes', null, null, false),
    (t, 5, 'Place All Table Dishes on Raw Table', null, null, true),
    (t, 6, 'Scrape Teflon & Soak in Degreaser Water Overnight', null, null, false),
    (t, 7, 'Clean/Organize Mop Sink', null, null, false),
    (t, 8, 'Clean Inside and Out of Dishwasher and Turn Off', null, null, false),
    (t, 9, 'Clean Raw Bin and Leave Upside Down', null, null, true),
    (t, 10, 'Clean Sink & Sink Drain', null, null, false);
end $$;
