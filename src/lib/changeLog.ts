import type { IconName } from '../components/Icon';
import { formatClock, formatDay } from './dates';
import { daysLabel, WEEKDAYS } from './days';
import { sectionLabel, type SectionKey } from './sections';
import { blockLabel } from './useCleaning';
import { POINT_LABELS } from './usePoints';
import { GUEST_ACCESS_LABELS, ROLE_LABELS, SIGNUP_ROLE_LABELS, SCORES_VISIBILITY_LABELS, type AppSettings } from './types';

/** One line of the change log, written by the database (migration 0051); the app can only read it. */
export interface ChangeEntry {
  id: number;
  changed_at: string;
  actor_id: string | null;
  actor_name: string;
  area: string;
  row_id: string | null;
  action: string;
  item: string | null;
  place: string | null;
  changes: Record<string, { from?: unknown; to?: unknown }>;
  contents: string[] | null;
}

interface Area { group: string; noun: string; nouns: string; icon: IconName }
/** `group` is what the "What" filter offers. */
const AREAS: Record<string, Area> = {
  checklist_templates: { group: 'Checklists', noun: 'checklist', nouns: 'checklists', icon: 'check' },
  checklist_items: { group: 'Checklists', noun: 'task', nouns: 'tasks', icon: 'check' },
  positions: { group: 'Position checklists', noun: 'position', nouns: 'positions', icon: 'file' },
  position_tasks: { group: 'Position checklists', noun: 'to-do', nouns: 'to-dos', icon: 'file' },
  position_files: { group: 'Position checklists', noun: 'photo or file', nouns: 'photos or files', icon: 'file' },
  cleaning_tasks: { group: 'Cleaning tasks', noun: 'cleaning task', nouns: 'cleaning tasks', icon: 'broom' },
  cleaning_crew: { group: 'Closing leads', noun: 'closing lead', nouns: 'closing leads', icon: 'users' },
  hoh_leads: { group: 'HOH Leads', noun: 'HOH Lead', nouns: 'HOH Leads', icon: 'award' },
  shift_schedule: { group: 'HOH Lead Schedule', noun: 'shift', nouns: 'shifts', icon: 'calendar' },
  fryers: { group: 'Boil outs', noun: 'Henny', nouns: 'Hennies', icon: 'flame' },
  waste_items: { group: 'Waste Log', noun: 'waste item', nouns: 'waste items', icon: 'trash' },
  announcements: { group: 'Announcements', noun: 'announcement', nouns: 'announcements', icon: 'megaphone' },
  profiles: { group: 'Team accounts', noun: 'account', nouns: 'accounts', icon: 'users' },
  accounts: { group: 'Team accounts', noun: 'account', nouns: 'accounts', icon: 'key' },
  app_settings: { group: 'Settings', noun: 'setting', nouns: 'settings', icon: 'gear' },
};
export const areaOf = (area: string): Area => AREAS[area] ?? { group: 'Other', noun: 'entry', nouns: 'entries', icon: 'gear' };

const FIELDS: Record<string, string> = {
  label: 'Wording', name: 'Name', title: 'Title', full_name: 'Name', file_name: 'File', body: 'Message', description: 'Description', details: 'How-to note', instructions: 'How-to note',
  due_time: 'Start by', start_time: 'Start time', days: 'Days', shift: 'Shift', part: 'Part of the day', frequency: 'How often', requires_photo: 'Needs a photo', on_paper: 'Done on paper', photo_count: 'How many photos',
  opens: 'Button', opens_photos: 'Button', parent_id: 'Under', active: 'Shown', closing: 'Closing position', area: 'Area', every_days: 'How often', checklist_ids: 'Also on', crew_id: 'Whose', time_block: 'Hours',
  monthly: 'Once a month', month_slot: 'Day of the month', month_slots: 'Day for one month', lead_id: 'Person', profile_id: 'Linked account', role: 'Role', is_admin: 'Admin', audience: 'Who sees it', version: 'Asked everyone again',
  default_unit: 'Unit', kind: 'Type', spicy: 'Spicy', count_from: 'Its days count from', every_weeks: 'Set day', next_on: 'Next one on', out_of_service: 'Out of service',
};
const SETTINGS: Record<string, string> = {
  store_name: 'Store name', boil_outs: 'Boil outs', made_by: '“Made by” tag', shifts: 'Shift times', waste_reasons: 'Waste reasons', waste_units: 'Waste units', scores_visibility: 'Who can see lead scores', rating_categories: 'What gets rated',
  rating_notes: 'What each rating means', notifications_enabled: 'Phone notifications', timezone: 'Time zone', notify_kinds: 'Which alerts go to phones', close_time: 'Close-out time', waste_photo_at_close: 'Picture of all the night’s waste',
  waste_item_photo_at_close: 'Photo with each item at close', waste_note: 'Notice on the Waste Log', closed_days: 'Days closed', show_rated_lead: 'Name the HOH Lead on the rating card', day_parts: 'Parts of the day', lead_expectations: 'Closing expectations',
  closing_page: 'Closing Lead page', closing_photos: 'Closing pictures', home_next_before: 'When Home shows the next shift', home_prev_after: 'How long Home keeps the last shift', cleaning_owner: 'Whose the cleaning is', cleaning_hub_name: 'Name of the closing lead’s cleaning',
  cleaning_start: 'Cleaning starts', cleaning_focus_start: 'Closing starts', cleaning_goal: 'Cleaning goal', cleaning_expectations: 'What’s expected of closing leads', cleaning_consequences: 'What happens when cleaning is missed', cleaning_split: 'How cleaning is split up',
  cleaning_crew_photo: 'Picture of every finished cleaning task', waste_ask_back_end: 'Ask if waste is in the back end', point_values: 'Points', hidden_sections: 'Sections turned off', show_test_data: 'Test data', guest_access: 'Who can open the app without signing in', signup_role: 'When someone makes an account',
};
/** Names of the parts inside a bigger setting. */
const PARTS: Record<string, string> = {
  prep: 'start prepping', start: 'starts', name: 'name', title: 'heading', body: 'words', show: 'Shown', repeat: 'How often it asks', version: 'Asked everyone again', list_id: 'Checklist', hide: 'Left off the page', on: 'Asked for', spots: 'Pictures',
  start_by: 'Start by', start_at: 'Right after a boil out it’s on day', count_closed: 'Closed days count', how: 'How to do it', reasons: 'Reasons', fry_days: 'Fry Henny days', chicken_oil: 'Chicken Henny oil', fry_oil: 'Fry Henny oil', shift: 'Shift',
  handoff_missed: 'Handoff reminder', requests: 'Broken or needed', ratings: 'Shift rated',
};
const WORDS: Record<string, Record<string, string>> = {
  scores_visibility: SCORES_VISIBILITY_LABELS, guest_access: GUEST_ACCESS_LABELS, signup_role: SIGNUP_ROLE_LABELS, role: ROLE_LABELS,
  frequency: { daily: 'Every day it shows', weekly: 'Once a week' }, audience: { leads: 'Leads', team: 'The whole team' }, shift: { Any: 'Any shift' },
  kind: { chicken: 'Chicken', fry: 'Fry' }, opens: { cleaning: 'Cleaning', waste: 'Waste Log', handoff: 'Shift Handoff' }, opens_photos: { shared: 'Shared Table pictures', closing: 'Closing pictures' },
  repeat: { once: 'Once', close: 'Every time they close' }, cleaning_owner: { closing: 'The closing lead', shifts: 'Each task’s shift' }, cleaning_split: { day: 'By day', area: 'By area' },
  hide: { expectations: 'Closing expectations', lists: 'Other closing checklists', shared: 'Shared Table pictures', waste: 'Waste Log', handoff: 'Shift Handoff', crew: 'Closing leads', positions: 'Closing position checklists' },
};

export interface ChangeLine { label: string; from?: string; to?: string; text?: string }

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const empty = (v: unknown) => v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length);

function say(field: string, v: unknown, settings: AppSettings): string {
  if (field === 'days') return daysLabel(v as number[] | null);
  if (field === 'every_weeks') return !v ? 'When it’s gone the longest' : Number(v) === 1 ? 'every week' : `every ${v} weeks`;
  if (empty(v)) return field === 'crew_id' ? 'nobody' : 'none';
  if (field === 'count_from' || field === 'next_on') return formatDay(String(v));
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (field === 'closed_days' || field === 'fry_days') return (v as number[]).map((d) => WEEKDAYS[d]).join(', ');
  if (field === 'hidden_sections') return (v as SectionKey[]).map(sectionLabel).join(', ');
  if (field === 'part') return settings.day_parts.find((p) => p.key === v)?.name ?? String(v);
  if (field === 'every_days') return Number(v) === 1 ? 'every day' : `every ${v} days`;
  if (field === 'month_slot') return `open day ${v} of the month`;
  if (field === 'home_next_before' || field === 'home_prev_after') return Number(v) >= 1440 ? 'all day' : `${v} min`;
  if (field === 'cleaning_goal') return `${v}%`;
  if (field === 'time_block') return blockLabel(settings, v as 1 | 2);
  if (field === 'month_slots') return Object.entries(v as Record<string, number>).map(([m, s]) => `${new Date(`${m}-01T12:00`).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}: open day ${s}`).join(', ') || 'none';
  if (Array.isArray(v)) return v.map((x) => (isObj(x) ? String(x.name ?? x.title ?? '') : WORDS[field]?.[String(x)] ?? String(x) ?? '')).filter(Boolean).join(', ') || `${v.length}`;
  if (typeof v === 'string' && /^\d\d:\d\d(:\d\d)?$/.test(v)) return formatClock(v.slice(0, 5));
  return WORDS[field]?.[String(v)] ?? String(v);
}

/** What changed inside one value, down to the part that differs: "Lunch transition, starts: 11:00 AM → 10:30 AM". */
function diff(field: string, label: string, from: unknown, to: unknown, s: AppSettings): ChangeLine[] {
  if (JSON.stringify(from ?? null) === JSON.stringify(to ?? null)) return [];
  if (field === 'count_set_at') return [];
  if (field === 'version') return [{ label, text: 'Everyone reads and acknowledges it again' }];
  if (Array.isArray(from) && Array.isArray(to) && field !== 'days') {
    if ([...from, ...to].some(isObj)) {
      const key = (x: Record<string, unknown>, i: number) => String(x.key ?? (field === 'shifts' ? x.name : i));
      const a = new Map((from as Record<string, unknown>[]).map((x, i) => [key(x, i), x]));
      const b = new Map((to as Record<string, unknown>[]).map((x, i) => [key(x, i), x]));
      const nameOf = (x: Record<string, unknown>) => String(x.name ?? x.title ?? 'Untitled');
      const lines = [
        ...[...b].filter(([k]) => !a.has(k)).map(([, x]) => ({ label, text: `Added “${nameOf(x)}”` })),
        ...[...a].filter(([k]) => !b.has(k)).map(([, x]) => ({ label, text: `Removed “${nameOf(x)}”` })),
        ...[...b].filter(([k]) => a.has(k)).flatMap(([k, x]) => [...new Set([...Object.keys(a.get(k)!), ...Object.keys(x)])].filter((f) => f !== 'key').flatMap((f) => diff(f, `${nameOf(a.get(k)!)}, ${PARTS[f] ?? f}`, a.get(k)![f], x[f], s))),
      ];
      return lines.length ? lines : [{ label, text: 'New order' }];
    }
    // Spots can be blank and repeat; their number and names are what matters.
    if (field === 'spots') return [{ label, from: `${from.length}${from.some(Boolean) ? ` (${say(field, from, s)})` : ''}`, to: `${to.length}${to.some(Boolean) ? ` (${say(field, to, s)})` : ''}` }];
    const added = to.filter((x) => !from.includes(x));
    const gone = from.filter((x) => !to.includes(x));
    if (!added.length && !gone.length) return [{ label, text: 'New order' }];
    if (added.length === 1 && gone.length === 1 && from.length === to.length) return [{ label, from: say(field, gone, s), to: say(field, added, s) }];
    return [...(added.length ? [{ label, text: `Added ${say(field, added, s)}` }] : []), ...(gone.length ? [{ label, text: `Removed ${say(field, gone, s)}` }] : [])];
  }
  if (isObj(from) && isObj(to) && field !== 'month_slots') {
    const inside = (k: string) => (field === 'point_values' ? POINT_LABELS[k as keyof typeof POINT_LABELS]?.label : undefined) ?? PARTS[k] ?? k;
    return [...new Set([...Object.keys(from), ...Object.keys(to)])].flatMap((k) => diff(k, inside(k), from[k], to[k], s));
  }
  const [a, b] = [say(field, from, s), say(field, to, s)];
  return a === b ? [] : [{ label, from: a, to: b }];
}

/** Details worth showing about something new: only what was filled in. */
const NEW_FIELDS = ['kind', 'spicy', 'count_from', 'every_weeks', 'next_on', 'parent_id', 'due_time', 'start_time', 'days', 'shift', 'part', 'lead_id', 'monthly', 'month_slot', 'area', 'details', 'instructions', 'body'];

export function changeLines(e: ChangeEntry, settings: AppSettings): ChangeLine[] {
  const ch = e.changes ?? {};
  if (e.action === 'added') {
    return NEW_FIELDS.filter((f) => ch[f] && !empty(ch[f].to) && ch[f].to !== false && !(f === 'month_slot' && !ch.monthly?.to)).map((f) => ({ label: FIELDS[f], text: say(f, ch[f].to, settings) }));
  }
  if (e.action === 'joined') return [{ label: 'Starts as', text: say('role', ch.role?.to, settings) }];
  if (e.action === 'deleted') return e.area === 'shift_schedule' && ch.lead_id?.from ? [{ label: 'Was', text: String(ch.lead_id.from) }] : [];
  if (e.action !== 'changed') return [];
  return Object.entries(ch).flatMap(([f, v]) => diff(f, e.area === 'app_settings' ? SETTINGS[f] ?? f : FIELDS[f] ?? f, v.from, v.to, settings));
}

/** The setting(s) an entry is about, for its headline. */
export const settingNames = (e: ChangeEntry) => Object.keys(e.changes ?? {}).map((f) => SETTINGS[f] ?? f);

const REMOVED = ['fryers', 'checklist_items', 'position_tasks', 'cleaning_tasks', 'cleaning_crew'];
const VERBS: Record<string, [string, string]> = {
  added: ['Added', 'pill-ok'], changed: ['Changed', ''], deleted: ['Deleted', 'pill-danger'], reordered: ['Moved', ''], hidden: ['Hid', 'pill-warn'], shown: ['Brought back', 'pill-ok'],
};
/** "Added", "Deleted"… and how it's colored. A hidden task is gone for the team, so it reads "Removed". */
export function verbOf(e: ChangeEntry): [string, string] {
  if (e.area === 'accounts') return ['Sign-in', 'pill-warn'];
  if (e.action === 'joined') return ['New account', 'pill-ok'];
  if (e.action === 'hidden' && REMOVED.includes(e.area)) return ['Removed', 'pill-danger'];
  if (e.action === 'hidden' && e.area === 'announcements') return ['Took down', 'pill-warn'];
  if (e.area === 'position_files' && e.action === 'deleted') return ['Removed', 'pill-danger'];
  if (e.area === 'shift_schedule' && e.action === 'deleted') return ['Cleared', 'pill-warn'];
  return VERBS[e.action] ?? ['Changed', ''];
}

const ORDER: Record<string, string> = { checklist_templates: 'the checklists', positions: 'the positions', cleaning_tasks: 'the cleaning tasks', cleaning_crew: 'the closing leads', hoh_leads: 'the HOH Leads', waste_items: 'the waste items', fryers: 'the Hennies' };

/** The rest of the headline, after the verb. */
export function headline(e: ChangeEntry): { what: string; where?: string } {
  if (e.area === 'app_settings') return { what: settingNames(e).join(', ') };
  if (e.area === 'accounts') {
    const who = e.item ?? 'someone';
    return { what: { password: `Set a new password for ${who}`, passkeys: `Removed the passkeys of ${who}`, signin_code: `Made a sign-in code for ${who}`, team_link: 'Made a new team link; the old one stopped working' }[e.action] ?? 'Account' };
  }
  if (e.action === 'joined') return { what: `${e.item ?? 'Someone'} made an account` };
  if (e.action === 'reordered') return { what: 'New order', where: e.place ?? ORDER[e.area] };
  if (e.area === 'shift_schedule') return { what: e.item ?? '', where: 'the HOH Lead Schedule' };
  const { noun } = areaOf(e.area);
  return { what: `${e.changes?.parent_id?.to && e.action === 'added' ? 'subtask' : noun} “${e.item ?? ''}”`, where: e.place ?? undefined };
}

/** Twenty tasks pasted at once are one line to open, not twenty. Newest first, like the log. */
export function grouped(rows: ChangeEntry[]): ChangeEntry[][] {
  const out: ChangeEntry[][] = [];
  for (const e of rows) {
    const g = out[out.length - 1];
    const p = g?.[g.length - 1];
    const same = p && ['added', 'deleted', 'hidden', 'shown'].includes(e.action) && p.action === e.action && p.area === e.area && p.place === e.place && p.actor_id === e.actor_id && p.actor_name === e.actor_name
      && !p.contents && !e.contents && new Date(p.changed_at).getTime() - new Date(e.changed_at).getTime() < 10 * 60000;
    if (same) g.push(e); else out.push([e]);
  }
  return out;
}
