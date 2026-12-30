import type { IconName } from '../components/Icon';
import type { SectionKey } from './sections';

/**
 * One place that decides what's in the menu, the phone tab bar and the More page.
 * Two ways of using the app:
 *  - running the shift (HOH Leads, team members, the store tablet): shift tools first
 *  - managing (directors and admins): performance and the schedule first
 */
export interface NavCtx {
  isAdmin: boolean;
  canSchedule: boolean;
  canViewScores: boolean;
  /** Whether this person sees a section that can be turned off for the team (Setup → Sections on or off). */
  sectionOn?: (key: SectionKey) => boolean;
  /** What the Closing Lead page is called (Setup → Closing Lead page). */
  closingName?: string;
  /** Turned off for the team, but this person still sees it. */
  offForTeam?: (key: SectionKey) => boolean;
}

export interface NavItem {
  to: string;
  label: string;
  /** Shorter label for the phone tab bar. */
  short?: string;
  /** One line saying what the screen is for (More page). */
  hint: string;
  icon: IconName;
  section: string;
  show?: (c: NavCtx) => boolean;
  /** The Setup → Sections on or off switch that hides it from the team. */
  sectionKey?: SectionKey;
}

export interface NavGroup {
  key: string;
  title: string;
  items: NavItem[];
}

const on = (c: NavCtx, key: SectionKey) => c.sectionOn?.(key) ?? true;

export const NAV_ITEMS = {
  home: { to: '/', label: 'Home', hint: 'Today at a glance', icon: 'home', section: 'home' },
  checklists: { to: '/checklists', label: 'Checklists', hint: 'HOH Lead checklists and each position’s printed checklist', icon: 'check', section: 'checklists', sectionKey: 'checklists' },
  handoff: { to: '/handoff', label: 'Shift Handoff', short: 'Handoff', hint: 'Coming in: rate how the shift before you left the kitchen. Leaving: pictures of the kitchen and notes for the next shift', icon: 'swap', section: 'handoff', sectionKey: 'handoff' },
  cleaning: { to: '/cleaning', label: 'Cleaning Hub', short: 'Cleaning', hint: 'All the kitchen’s cleaning by area: what’s due today, overdue and coming up', icon: 'broom', section: 'cleaning', sectionKey: 'cleaning' },
  closing: { to: '/closing', label: 'Closing Lead', short: 'Closing', hint: 'Everything for the close in one place: the checklist, tonight’s cleaning and what’s expected', icon: 'moon', section: 'closing', sectionKey: 'closing' },
  kitchen: { to: '/kitchen', label: 'Kitchen', hint: 'Boil outs, broken equipment, supplies you need, Shared Table pictures and waste', icon: 'wrench', section: 'notes', show: (c) => on(c, 'issues') || on(c, 'boilout') || on(c, 'waste') || on(c, 'shared') },
  issues: { to: '/notes', label: 'Equipment & Supplies', short: 'Supplies', hint: 'Pass along something broken or something the kitchen needs', icon: 'wrench', section: 'notes', sectionKey: 'issues' },
  boilouts: { to: '/boil-outs', label: 'Boil Outs', short: 'Boil Outs', hint: 'Which Henny to boil out today, and how many days each one has been going', icon: 'flame', section: 'boil', sectionKey: 'boilout' },
  waste: { to: '/waste', label: 'Waste Log', short: 'Waste', hint: 'Record food that was thrown away, and why', icon: 'trash', section: 'waste', sectionKey: 'waste' },
  shared: { to: '/shared-table', label: 'Shared Table', short: 'Shared', hint: 'Pictures of what goes to Shared Table each night. Not waste', icon: 'heart', section: 'shared', sectionKey: 'shared' },
  announcements: { to: '/announcements', label: 'Announcements', short: 'News', hint: 'What your team needs to know, acknowledged under each person’s name', icon: 'megaphone', section: 'checklists', sectionKey: 'announcements' },
  schedule: { to: '/schedule', label: 'HOH Lead Schedule', short: 'Schedule', hint: 'Which HOH Lead runs each AM and PM shift', icon: 'calendar', section: 'schedule', sectionKey: 'schedule' },
  leaderboard: { to: '/leaderboard', label: 'Leaderboard', short: 'Leaders', hint: 'The top 5 HOH Leads by points, this week and this month', icon: 'trophy', section: 'scores', sectionKey: 'leaderboard' },
  scores: { to: '/scores', label: 'HOH Lead Scores', short: 'Scores', hint: 'Star ratings and performance for each HOH Lead', icon: 'trophy', section: 'scores', show: (c) => c.canViewScores },
  coaching: { to: '/coaching', label: 'Coaching Notes', short: 'Coaching', hint: 'What you talked about with each lead, praise, and follow-ups', icon: 'edit', section: 'scores', show: (c) => c.canSchedule },
  report: { to: '/report', label: 'Monthly Report', hint: 'One printable page: scores, coaching, handoffs, waste, equipment and supplies', icon: 'file', section: 'scores', show: (c) => c.canSchedule },
  tablet: { to: '/tablet', label: 'iPad link', hint: 'The link and QR code that open the app on the HOH Kitchen Tablet', icon: 'grid', section: 'setup', show: (c) => c.isAdmin },
  setup: { to: '/setup', label: 'Setup', hint: 'Store and shift times, what the team sees, team accounts, checklists, cleaning tasks, points', icon: 'gear', section: 'setup', show: (c) => c.isAdmin },
} satisfies Record<string, NavItem>;

const N = NAV_ITEMS;
const visible = (c: NavCtx) => (i: NavItem) => (!i.show || i.show(c)) && (!i.sectionKey || on(c, i.sectionKey));

const named = (c: NavCtx) => (i: NavItem): NavItem => (i.to === '/closing' && c.closingName ? { ...i, label: c.closingName } : i);

/** Menu groups, ordered for how this person uses the app. Home sits above them. */
export function navGroups(c: NavCtx): NavGroup[] {
  const shift: NavGroup = { key: 'shift', title: 'Run the shift', items: [N.checklists, N.closing, N.cleaning, N.handoff] };
  const kitchen: NavGroup = { key: 'kitchen', title: 'Kitchen', items: [N.boilouts, N.issues, N.shared, N.waste] };
  const team: NavGroup = { key: 'team', title: 'Team', items: [N.announcements, N.schedule] };
  const perf: NavGroup = { key: 'perf', title: 'Performance', items: [N.leaderboard, N.scores, N.coaching, N.report] };
  const admin: NavGroup = { key: 'admin', title: 'Admin', items: [N.setup, N.tablet] };
  const order = c.canSchedule ? [perf, team, shift, kitchen, admin] : [shift, kitchen, team, perf, admin];
  const groups = order.map((g) => ({ ...g, items: g.items.filter(visible(c)).map(named(c)) }));
  // What's turned off for the team sits together at the end, out of the way of what's in use.
  const isOff = (i: NavItem) => !!i.sectionKey && !!c.offForTeam?.(i.sectionKey);
  const off: NavGroup = { key: 'off', title: 'Off for the team', items: groups.flatMap((g) => g.items.filter(isOff)) };
  return [...groups.map((g) => ({ ...g, items: g.items.filter((i) => !isOff(i)) })), off].filter((g) => g.items.length > 0);
}

/** The phone tab bar (More is added after these). */
export function tabItems(c: NavCtx): NavItem[] {
  if (c.canSchedule) return [N.home, N.scores, N.schedule, N.kitchen].filter(visible(c));
  // The shift tools; when one is turned off for the team, the next section takes its place.
  const picks = [N.checklists, N.closing, N.handoff, N.cleaning, N.issues, N.waste, N.schedule, N.leaderboard].filter(visible(c)).slice(0, 3);
  return [N.home, ...picks];
}
