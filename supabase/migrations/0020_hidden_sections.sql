-- Parts of the app an admin turned off for the team while it gets rolled out (Setup → Sections).
-- Turned-off sections disappear for HOH Leads, team members and the store tablet; directors and admins
-- still see them, marked "Off for the team". Nothing is deleted. Keys: checklists, cleaning, handoff,
-- issues, waste, schedule, leaderboard, focus.
alter table public.app_settings
  add column if not exists hidden_sections text[] not null default '{}';
