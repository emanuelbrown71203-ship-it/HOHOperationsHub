-- 1.9.0: the Waste Log says what it is not (Shared Table), and the closing shift takes ONE picture of all the
-- night's waste together (a "count photo") instead of a photo with every entry.

-- A notice shown at the top of the Waste Log; admins edit it in Setup → Waste Log (empty hides it).
alter table public.app_settings add column if not exists waste_note text not null
  default 'The Waste Log is not Shared Table. Food going to Shared Table is not waste, so don’t log it here. Only log food that is being thrown away.';

-- The count photo is a row of waste_entries marked as such, so it keeps the same name stamp, rules, test-data
-- handling and points as every other entry. It is left out of totals, lists and reports.
alter table public.waste_entries add column if not exists is_count_photo boolean not null default false;

-- A photo is no longer required with each entry at close; only a count photo must carry its picture.
create or replace function public.require_waste_photo() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.is_count_photo and new.photo_path is null then
    raise exception 'Take the picture of the waste first';
  end if;
  return new;
end $$;
revoke execute on function public.require_waste_photo() from public, anon, authenticated;
