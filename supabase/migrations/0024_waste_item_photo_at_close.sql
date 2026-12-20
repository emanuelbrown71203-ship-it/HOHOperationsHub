-- 1.9.1: the owner wants BOTH at night: a photo with every item logged on the closing shift, and the one
-- picture of all the waste together (0023). Each has its own switch in Setup → Waste Log.
alter table public.app_settings add column if not exists waste_item_photo_at_close boolean not null default true;

create or replace function public.require_waste_photo() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.is_count_photo then
    if new.photo_path is null then
      raise exception 'Take the picture of the waste first';
    end if;
  elsif auth.uid() is not null and new.photo_path is null
     and coalesce((select waste_item_photo_at_close from public.app_settings where id = 1), false)
     and new.shift = public.closing_shift() then
    raise exception 'Take a photo of this item first (required on the % shift)', new.shift;
  end if;
  return new;
end $$;
revoke execute on function public.require_waste_photo() from public, anon, authenticated;
