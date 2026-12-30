-- 1.28.0: nobody has to ask to be let in. A new account starts as a Team Member right away and the change log says who joined;
-- an admin changes the role whenever they like. Setup → Team accounts can put it back to "no access until I give them a role".
alter table public.app_settings add column if not exists signup_role text not null default 'team_member'
  constraint app_settings_signup_role_check check (signup_role in ('team_member', 'pending'));

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path to '' as $$
declare
  v_first boolean := not exists (select 1 from public.profiles);
  -- The account behind "Open without signing in" isn't a person: the account function gives it its role itself.
  v_guest boolean := coalesce(new.email like 'guest-%', false);
  v_name text := coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'), ''), split_part(new.email, '@', 1));
  v_role text;
begin
  v_role := case
    when v_first then 'director'
    when v_guest then 'pending'
    else coalesce((select s.signup_role from public.app_settings s where s.id = 1), 'pending') end;

  insert into public.profiles (id, full_name, role, is_admin) values (new.id, v_name, v_role, v_first);

  if not v_guest then
    begin
      insert into public.change_log (actor_id, actor_name, area, row_id, action, item, changes)
      values (new.id, coalesce(nullif(left(v_name, 60), ''), 'Unknown'), 'profiles', new.id::text, 'joined', left(v_name, 60),
        jsonb_build_object('role', jsonb_build_object('from', null, 'to', v_role)));
    exception when others then
      raise warning 'change log: %', sqlerrm; -- never stop someone from making an account over the log
    end;
  end if;
  return new;
end $$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
