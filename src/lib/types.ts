import type { SectionKey } from './sections';
export type Role = 'pending' | 'team_member' | 'lead' | 'director' | 'kitchen';

export const ROLE_LABELS: Record<Role, string> = {
  pending: 'No access',
  team_member: 'Team Member',
  lead: 'HOH Lead',
  director: 'Director',
  kitchen: 'Shared Kitchen Device',
};

export interface Profile {
  id: string;
  full_name: string;
  role: Role;
  /** Admins configure the app (Setup, team accounts, who sees lead scores). */
  is_admin: boolean;
  /** The one built-in account shared by everyone who opens the app without signing in (Setup → Open without signing in). */
  is_guest?: boolean;
  created_at: string;
}

export interface HohLead {
  id: string;
  name: string;
  active: boolean;
  sort_order: number;
  /** The person's own account, if an admin linked one (their handoffs are then credited to them). */
  profile_id: string | null;
  /** A closing lead who isn't an HOH Lead: only there so their work is credited to them. Left out of every HOH Lead list. */
  closing_only?: boolean;
}

export interface ChecklistTemplate {
  id: string;
  name: string;
  shift: string;
  frequency: 'daily' | 'weekly';
  /** Days of the week it shows (0 = Sunday); empty = every day. Weekly lists show all week. */
  days?: number[];
  /** Its place on the Checklists page: a key in `day_parts`; empty = "Other checklists". */
  part?: string | null;
  /** When to start it; empty = its place's start time. */
  start_time?: string | null;
  /** Printed: the team works from the paper, and only its pictures go in the app (/pictures/list/<id>). */
  on_paper?: boolean;
  sort_order: number;
  active: boolean;
}

/** What HOH Leads read and acknowledge from Home (Setup → Closing expectations). */
export interface LeadExpectations {
  /** Off = only directors and admins see it. */
  show: boolean;
  /** Asked once, or every closing shift. */
  repeat: 'once' | 'close';
  /** Goes up when every lead should read it again. */
  version: number;
  title: string;
  sections: { title: string; body: string }[];
}

/** Something the team reads and acknowledges under their own name (the Announcements page). */
export interface Announcement {
  id: string;
  title: string;
  body: string;
  /** `team` = HOH Leads and team members. */
  audience: 'leads' | 'team';
  /** Goes up when everyone should read it again. */
  version: number;
  active: boolean;
  created_by_name: string;
  created_at: string;
}

export interface LeadAcknowledgment {
  id: string;
  /** Empty = the closing expectations. */
  announcement_id: string | null;
  version: number;
  work_date: string;
  acknowledged_at: string;
  user_id: string | null;
  lead_id: string | null;
  performed_by_name: string;
}

/** A place on the Checklists page, like "Lunch transition". */
export interface DayPart {
  key: string;
  name: string;
  /** "10:30", or null until someone sets it. */
  start: string | null;
  /** When to start prepping for it, like "13:00" for a 2:00 PM shift change; empty = no prep time shown. */
  prep?: string | null;
}

export interface ChecklistItem {
  id: string;
  template_id: string;
  label: string;
  sort_order: number;
  active: boolean;
  /** The task can only be checked off with a photo. */
  requires_photo: boolean;
  /** Optional "start by" time (it was a do-by time until 1.23.0, hence the name), HH:MM(:SS) in the store's time. */
  due_time?: string | null;
  /** Days of the week the task shows (0 = Sunday); empty = every day its checklist shows. */
  days?: number[];
  /** Optional short how-to note shown under the task. */
  details?: string | null;
  /** The bigger task this one sits under. Subtasks stay folded away and never count. */
  parent_id?: string | null;
  /** The page where this task's work is logged; the task gets a button to it. */
  opens?: TaskPage | null;
  /** Or a button to one of the picture pages (its own column: `opens` only takes the first three). */
  opens_photos?: PhotoPage | null;
}

export type TaskPage = 'cleaning' | 'waste' | 'handoff';
/** Shared Table, or the closing pictures of the kitchen. */
export type PhotoPage = 'shared' | 'closing';

export interface ChecklistCheck {
  id: string;
  template_id: string;
  item_id: string;
  check_date: string;
  checked_at: string;
  user_id: string | null;
  lead_id: string | null;
  performed_by_name: string;
  photo_path: string | null;
}

export interface WasteItem {
  id: string;
  name: string;
  default_unit: string;
  sort_order: number;
  active: boolean;
}

export interface WasteEntry {
  id: string;
  logged_at: string;
  log_date: string;
  shift: string;
  item_name: string;
  quantity: number;
  unit: string;
  reason: string;
  notes: string | null;
  user_id: string | null;
  performed_by_name: string;
  photo_path: string | null;
  /** One picture of all of a night's waste together (not an item; left out of totals). */
  is_count_photo?: boolean;
  /** Already entered on the back end? null/undefined = never asked. */
  in_back_end?: boolean | null;
}

export interface Equipment {
  id: string;
  name: string;
  category: string;
  sort_order: number;
  active: boolean;
}

/** 'issue' is special (open until resolved); every other value is an action name from Settings. */
export type EquipmentLogType = string;

export interface EquipmentLog {
  id: string;
  equipment_id: string;
  log_type: EquipmentLogType;
  notes: string | null;
  status: 'done' | 'open' | 'resolved';
  logged_at: string;
  log_date: string;
  shift: string;
  user_id: string | null;
  performed_by_name: string;
  resolved_at: string | null;
  resolved_by_name: string | null;
  resolution_notes: string | null;
  photo_path: string | null;
}

export interface WeeklyFocus {
  week_start: string;
  focus: string;
  created_by_name: string;
  updated_at: string;
}

export interface Shoutout {
  id: string;
  lead_id: string | null;
  lead_name: string;
  message: string;
  created_by_name: string;
  created_at: string;
}

export interface ShiftHandoff {
  id: string;
  shift_date: string;
  shift: string;
  notes: string | null;
  notes_by_name: string | null;
  notes_at: string | null;
  submitted_at: string | null;
  submitted_by_name: string | null;
  /** The HOH Lead who ran this shift (the one its rating counts for). */
  lead_id: string | null;
  lead_name: string | null;
  /** Everyone can see that a shift was rated and by whom; the score itself is in shift_ratings. */
  rated_by_name: string | null;
  rated_at: string | null;
}

/** A rating (readable only by people allowed to see lead scores). */
export interface ShiftRating {
  handoff_id: string;
  rating: number;
  comment: string | null;
  rated_by_name: string;
  rated_at: string;
  /** Exact average of the category stars (rating is this, rounded). */
  score: number | null;
  category_scores: Record<string, number> | null;
}

/** One row of the lead score record (the lead_rating_history view). */
export interface RatingRecord {
  handoff_id: string;
  shift_date: string;
  shift: string;
  lead_id: string | null;
  lead_name: string | null;
  rating: number;
  comment: string | null;
  rated_by_name: string;
  rated_at: string;
  handoff_submitted: boolean;
  photo_count: number;
  /** Exact average of the category stars; equals rating for single-star ratings. */
  score: number;
  category_scores: Record<string, number> | null;
}

/** Who is scheduled to lead a shift. */
export interface ScheduleEntry {
  id: string;
  shift_date: string;
  shift: string;
  lead_id: string;
  created_by_name: string;
  updated_at: string;
}

export interface LeadOfMonth {
  lead_id: string;
  name: string;
  month: string;
  ratings: number | null;
  avg: number | null;
}

/** A cleaning task in the Cleaning Hub, repeating every `every_days` days. */
export interface CleaningTask {
  id: string;
  name: string;
  area: string;
  every_days: number;
  /** A shift name, or 'Any'. */
  shift: string;
  /** Certain days of the week (0 = Sunday); empty = every `every_days` days. */
  days?: number[];
  /** Monthly cleaning: once per calendar month, on its own day. `days` and `every_days` don't apply. */
  monthly?: boolean;
  /** Which open day of the month it's on (1 = the first day the store is open). The database gives a new one the next free day. */
  month_slot?: number | null;
  /** The months it's on another day than usual: { '2027-01': 12 }. */
  month_slots?: Record<string, number>;
  /** How many pictures it needs, when it needs any. */
  photo_count?: number;
  created_at?: string;
  /** By area only: whose task it is; empty = whoever closes that night. */
  crew_id?: string | null;
  /** 1 = the first part of the night, 2 = the second part, until close. */
  time_block?: 1 | 2 | null;
  /** The HOH Lead checklists it also shows on. */
  checklist_ids?: string[];
  requires_photo: boolean;
  instructions: string | null;
  sort_order: number;
  active: boolean;
}

/** A closing lead (hand-picked; an HOH Lead or not) and the nights they close. The table keeps its first name, cleaning_crew. */
export interface CleaningCrewMember {
  id: string;
  name: string;
  days: number[];
  sort_order: number;
  active: boolean;
  /** The hoh_leads row their work is credited to (filled in by the database). */
  lead_id: string | null;
}

export interface CleaningLog {
  id: string;
  task_id: string;
  done_on: string;
  done_at: string;
  shift: string | null;
  photo_path: string | null;
  user_id: string | null;
  lead_id?: string | null;
  performed_by_name: string;
}

/** A post on Equipment & Supplies: something broken, or something the kitchen needs. */
export interface KitchenRequest {
  id: string;
  kind: 'broken' | 'need';
  title: string;
  details: string | null;
  photo_path: string | null;
  status: 'open' | 'done';
  shift: string | null;
  created_at: string;
  user_id: string | null;
  performed_by_name: string;
  resolved_at: string | null;
  resolved_by_name: string | null;
  resolution_note: string | null;
}

/** A director's or admin's note about an HOH Lead (or anyone on the team). */
export interface CoachingNote {
  id: string;
  lead_id: string | null;
  subject_name: string;
  kind: 'coaching' | 'praise';
  note: string;
  follow_up_on: string | null;
  follow_up_done_at: string | null;
  shared_with_lead: boolean;
  created_by_name: string;
  created_at: string;
}

/** Someone on the team list for "Who's Trained" (no account needed). */
export interface TeamMember {
  id: string;
  name: string;
  active: boolean;
  sort_order: number;
}

export interface PositionSignoff {
  id: string;
  member_id: string;
  position_id: string;
  status: 'training' | 'trained';
  created_by_name: string;
  updated_at: string;
}

export type ScoresVisibility = 'directors' | 'managers' | 'everyone';

export const SCORES_VISIBILITY_LABELS: Record<ScoresVisibility, string> = {
  directors: 'Admins and directors',
  managers: 'Admins, directors and HOH Leads',
  everyone: 'Everyone on the team',
};

export interface HandoffPhoto {
  id: string;
  handoff_id: string;
  path: string;
  user_id: string | null;
  uploaded_by_name: string;
  created_at: string;
}

export interface Position {
  id: string;
  name: string;
  description: string | null;
  sort_order: number;
  active: boolean;
  /** A closing position checklist: in its own area, and every to-do is done once a night. */
  closing: boolean;
  /** Its own start time; empty = the times of the parts of the day its to-dos are in (a closing position: the Closing part). */
  start_time?: string | null;
  /** Printed: only its pictures go in the app (/pictures/position/<id>). */
  on_paper?: boolean;
}

/** A picture taken at the end of the night: what goes to Shared Table, the whole kitchen after closing, or one of several for a cleaning task. */
export interface NightPhoto {
  id: string;
  kind: 'shared' | 'closing' | 'cleaning';
  log_date: string;
  shift: string;
  path: string;
  note: string | null;
  /** Closing pictures: which spot (0 = the first). */
  spot: number | null;
  task_id: string | null;
  user_id: string | null;
  performed_by_name: string;
  created_at: string;
}

/** One line of a position's typed to-do list. */
export interface PositionTask {
  id: string;
  position_id: string;
  label: string;
  /** Needs a picture to be checked off. */
  requires_photo?: boolean;
  sort_order: number;
  active: boolean;
  /** Key of the part of the day it belongs to (settings.day_parts); empty = any time, fresh every shift. */
  part?: string | null;
  /** Closing positions: when to start this one; empty = when the list starts. */
  start_time?: string | null;
  /** The bigger to-do this one sits under. Subtasks stay folded away and never count. */
  parent_id?: string | null;
}

export interface PositionCheck {
  id: string;
  task_id: string;
  check_date: string;
  shift: string;
  checked_at: string;
  user_id: string | null;
  performed_by_name: string;
  photo_path?: string | null;
}

export interface PositionFile {
  id: string;
  position_id: string;
  path: string;
  file_name: string;
  content_type: string | null;
  created_at: string;
}

export type HennyKind = 'chicken' | 'fry';

/** A Henny (pressure fryer) in the boil out rotation. */
export interface Fryer {
  id: string;
  name: string;
  /** Chicken (spicy or not) and fry Hennies each have their own rotation. */
  kind: HennyKind;
  spicy: boolean;
  count_from: string;
  count_set_at: string;
  /** Set days: every so many weeks from next_on. Empty = whichever has gone the longest. */
  every_weeks: number | null;
  next_on: string | null;
  out_of_service: boolean;
  active: boolean;
  sort_order: number;
  created_at: string;
}

export interface BoilOut {
  id: string;
  work_date: string;
  shift: string;
  /** The answer to that day's chicken boil out. Neither this nor for_fry = an extra one. */
  planned: boolean;
  /** The answer to that day's fry Henny boil out. */
  for_fry: boolean;
  assigned_id: string | null;
  assigned_name: string | null;
  /** Empty = none was boiled out that day. */
  fryer_id: string | null;
  fryer_name: string | null;
  days_at: number | null;
  reason: string | null;
  note: string | null;
  done_at: string;
  user_id: string | null;
  lead_id: string | null;
  performed_by_name: string;
}

export interface BoilOutSettings {
  /** The shift that does it; empty = the first shift of the day. */
  shift: string | null;
  start_by: string | null;
  /** The day a Henny is on right after its boil out. */
  start_at: 0 | 1;
  /** Whether the count goes up on days the store is closed too. */
  count_closed: boolean;
  how: string;
  reasons: string[];
  /** The weekdays fry Hennies are boiled out on (0 = Sunday). */
  fry_days: number[];
  chicken_oil: string;
  fry_oil: string;
}

export interface ShiftDef {
  name: string;
  /** Start time, 24-hour "HH:MM". */
  start: string;
}

/** Parts of the Closing Lead page that can be left off; the checklist and the cleaning are always there. */
export type ClosingPart = 'expectations' | 'lists' | 'shared' | 'waste' | 'handoff' | 'crew' | 'positions';

export interface ClosingPage {
  name: string;
  /** The checklist shown on it; null picks the closing list that has the cleaning on it. */
  list_id: string | null;
  hide: ClosingPart[];
}

export interface AppSettings {
  store_name: string;
  /** "Made by …" at the bottom of every page; empty = not shown. */
  made_by: string;
  shifts: ShiftDef[];
  waste_reasons: string[];
  waste_units: string[];
  scores_visibility: ScoresVisibility;
  /** What the incoming shift rates, each 1 to 5 stars. Empty = one overall rating. */
  rating_categories: string[];
  boil_outs: BoilOutSettings;
  /** What each of them means, shown under its name on the rating card (Setup → Shift Handoff & ratings). */
  rating_notes: Record<string, string>;
  fryer_filter_hours: number;
  fryer_oil_days: number;
  notifications_enabled: boolean;
  timezone: string;
  /** Which notifications are on (each can be switched off in Setup → Phone notifications). */
  notify_kinds: Record<NotifyKind, boolean>;
  /** When close-out should be done (the last shift "ends" here, for handoff reminders). */
  close_time: string;
  /** Waste logged on the closing shift needs a photo. */
  waste_photo_at_close: boolean;
  /** A photo with every item logged on the closing shift (separate from the one picture of everything). */
  waste_item_photo_at_close: boolean;
  /** Notice at the top of the Waste Log (Setup → Waste Log). Empty hides it. */
  waste_note: string;
  /** Days the store is closed (0 = Sunday), so ratings skip to the last open shift. */
  closed_days: number[];
  /** Name the HOH Lead on the rating card, or only the shift. */
  show_rated_lead: boolean;
  /** closing: all cleaning belongs to the closing lead. shifts: each job goes by its own shift. */
  /** The places on the Checklists page, in order. */
  day_parts: DayPart[];
  lead_expectations: LeadExpectations;
  closing_page: ClosingPage;
  /** The closing pictures: one spot for each, named or not. */
  closing_photos: { on: boolean; spots: string[] };
  /** Home: minutes before a shift starts that its card shows, and minutes after it that the card of the shift before stays. */
  home_next_before: number;
  home_prev_after: number;
  cleaning_owner: 'closing' | 'shifts';
  /** The heading over the closing lead's cleaning, on the Closing Lead page and on checklists. (The separate Cleaning Hub keeps its plain name.) */
  cleaning_hub_name: string;
  /** The cleaning crew's night: first part from here… */
  cleaning_start: string;
  /** …and the main part from here to close. */
  cleaning_focus_start: string;
  /** Share of their jobs (%) each person is expected to get done. */
  cleaning_goal: number;
  cleaning_expectations: string;
  cleaning_consequences: string;
  /** day: whoever closes that night does all of that day's tasks. area: each area has its person. */
  cleaning_split: 'day' | 'area';
  /** While there is a cleaning crew, every finished job needs a picture. */
  cleaning_crew_photo: boolean;
  /** The Waste Log asks whether each entry is already entered on the back end. */
  waste_ask_back_end: boolean;
  /** Points a HOH Lead earns for each thing their shift gets done. */
  point_values: PointValues;
  /** Sections turned off for the team (Setup → Sections on or off); directors and admins still see them. */
  hidden_sections: SectionKey[];
  /** Whether the made-up "(test)" entries are shown (Setup → Test data). Off hides them for everyone; nothing is deleted. */
  show_test_data: boolean;
  /** Who can open the app without signing in (Setup → Open without signing in). */
  guest_access: GuestAccess;
  /** What someone who makes an account starts as (Setup → Team accounts). */
  signup_role: SignupRole;
}

export type SignupRole = 'team_member' | 'pending';
export const SIGNUP_ROLE_LABELS: Record<SignupRole, string> = {
  team_member: 'They come right in as a Team Member',
  pending: 'No access until I give them a role',
};

/** off: everyone signs in. link: people who use the store's team link come straight in. anyone: the plain address opens for anybody. */
export type GuestAccess = 'off' | 'link' | 'anyone';
export const GUEST_ACCESS_LABELS: Record<GuestAccess, string> = {
  off: 'Nobody',
  link: 'People who use the team link',
  anyone: 'Anyone who opens the app',
};

export interface PointValues {
  checklist: number;
  handoff: number;
  star: number;
  cleaning: number;
  waste_photo: number;
}

export type NotifyKind = 'handoff_missed' | 'requests' | 'ratings';

export const DEFAULT_SETTINGS: AppSettings = {
  store_name: 'Our Store',
  made_by: '',
  shifts: [
    { name: 'AM', start: '05:00' },
    { name: 'PM', start: '14:00' },
  ],
  waste_reasons: ['Overcooked / burnt', 'Hold time expired', 'Dropped / contaminated', 'Overproduction', 'Quality issue', 'Customer return', 'Other'],
  waste_units: ['each', 'lbs', 'orders', 'pans', 'bags', 'trays', 'cases'],
  scores_visibility: 'directors',
  rating_categories: ['Stocked', 'Clean', 'Prepped', 'Organized'],
  rating_notes: {
    Stocked: 'Is everything the next shift needs filled up, at every station?',
    Clean: 'Are the floors, counters and equipment clean, and is the trash out?',
    Prepped: 'Is the food for the next rush ready, wrapped, labeled and dated?',
    Organized: 'Is everything back in its place, with nothing left out or in the way?',
  },
  boil_outs: { shift: null, start_by: null, start_at: 0, count_closed: true, how: '', reasons: ['Another Henny’s oil was burnt', 'That Henny is down', 'Not enough time', 'Not enough people'], fry_days: [6], chicken_oil: 'Refined peanut oil', fry_oil: 'Canola oil' },
  fryer_filter_hours: 24,
  fryer_oil_days: 7,
  notifications_enabled: false,
  timezone: 'America/New_York',
  notify_kinds: { handoff_missed: true, requests: true, ratings: true },
  close_time: '23:00',
  waste_photo_at_close: true,
  waste_item_photo_at_close: true,
  closed_days: [0],
  show_rated_lead: true,
  day_parts: [
    { key: 'opening', name: 'Opening checklist', start: null },
    { key: 'lunch', name: 'Lunch transition', start: null },
    { key: 'shift-change', name: 'Shift change', start: null },
    { key: 'dinner', name: 'Dinner prep', start: null },
    { key: 'closing', name: 'Closing', start: null },
  ],
  lead_expectations: {
    show: false,
    repeat: 'once',
    version: 1,
    title: 'Closing expectations',
    sections: [
      { title: 'What you own', body: 'The closing lead checklist, from the first task to the last\nMaking sure the other closing lists get finished' },
      { title: 'By what time', body: '' },
      { title: 'What done looks like', body: '' },
      { title: 'What happens when it’s missed', body: '' },
    ],
  },
  closing_page: { name: 'Closing Lead', list_id: null, hide: ['handoff'] },
  closing_photos: { on: true, spots: ['', '', '', '', ''] },
  home_next_before: 60,
  home_prev_after: 60,
  cleaning_owner: 'closing',
  cleaning_hub_name: 'Closing Lead Cleaning Hub',
  cleaning_split: 'day',
  waste_ask_back_end: true,
  cleaning_start: '18:00',
  cleaning_focus_start: '20:00',
  cleaning_goal: 90,
  cleaning_expectations: 'Finish every cleaning task on your day, and check each one off when it’s done. This is a chance to step out of operations and do self-paced work that helps the whole team.',
  cleaning_consequences: 'If the cleaning isn’t done consistently or isn’t done well, you’ll be taken off closing.',
  cleaning_crew_photo: true,
  waste_note: 'The Waste Log is not Shared Table. Food going to Shared Table is not waste, so don’t log it here. Only log food that is being thrown away.',
  point_values: { checklist: 10, handoff: 5, star: 2, cleaning: 1, waste_photo: 5 },
  hidden_sections: ['cleaning'],
  show_test_data: true,
  guest_access: 'link',
  signup_role: 'team_member',
};

const LEGACY_LOG_LABELS: Record<string, string> = {
  filter_change: 'Filter change',
  oil_change: 'Oil change',
  cleaning: 'Cleaning',
  maintenance: 'Maintenance',
};

export function logTypeLabel(type: string): string {
  if (type === 'issue') return 'Issue';
  return LEGACY_LOG_LABELS[type] ?? type;
}
