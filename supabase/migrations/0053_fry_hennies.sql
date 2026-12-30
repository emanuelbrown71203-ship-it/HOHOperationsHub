-- 1.26.0: fry Hennies (canola oil) have their own boil out rotation, on Saturdays, next to the chicken ones (refined peanut oil).
alter table public.fryers add column if not exists kind text not null default 'chicken' check (kind in ('chicken', 'fry'));
-- `planned` stays the answer to the chicken boil out; `for_fry` is the answer to the fry one, so a Saturday can have both.
alter table public.boil_outs add column if not exists for_fry boolean not null default false;
create unique index if not exists boil_outs_one_fry_answer on public.boil_outs (work_date) where for_fry;

create or replace function public.boil_out_fill() returns trigger language plpgsql set search_path = '' as $$
begin
  new.done_at := now();
  new.reason := nullif(trim(new.reason), '');
  new.note := nullif(trim(new.note), '');
  if new.for_fry then new.planned := false; end if;
  if not (new.planned or new.for_fry) then new.assigned_id := null; end if;
  select case when name ~ '^\d+$' then case when kind = 'fry' then 'Fry Henny ' when spicy then 'Spicy Henny ' else 'Henny ' end || name else name end into new.assigned_name from public.fryers where id = new.assigned_id;
  select case when name ~ '^\d+$' then case when kind = 'fry' then 'Fry Henny ' when spicy then 'Spicy Henny ' else 'Henny ' end || name else name end into new.fryer_name from public.fryers where id = new.fryer_id;
  if new.fryer_id is null and not (new.planned or new.for_fry) then raise exception 'Pick which Henny was boiled out'; end if;
  if (new.planned or new.for_fry) and new.assigned_id is not null and new.fryer_id is distinct from new.assigned_id and new.reason is null then
    raise exception 'Say why it wasn’t %', new.assigned_name;
  end if;
  return new;
end $$;
