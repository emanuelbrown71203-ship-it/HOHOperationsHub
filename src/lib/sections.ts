import type { IconName } from '../components/Icon';

/**
 * Parts of the app an admin can turn off for the team (Setup → Sections on or off), so a new rollout isn't
 * overwhelming. A turned-off section disappears for HOH Leads, team members and the store tablet;
 * directors and admins still see it, marked "Off for the team". Stored in app_settings.hidden_sections.
 */
export type SectionKey = 'checklists' | 'closing' | 'cleaning' | 'handoff' | 'issues' | 'boilout' | 'waste' | 'shared' | 'schedule' | 'leaderboard' | 'focus' | 'announcements';

export interface SectionDef {
  key: SectionKey;
  label: string;
  /** What the team stops seeing when it's off. */
  hint: string;
  icon: IconName;
}

export const SECTIONS: SectionDef[] = [
  { key: 'announcements', label: 'Announcements', hint: 'What directors post for the team to read and acknowledge, and its pop-up', icon: 'megaphone' },
  { key: 'checklists', label: 'Checklists', hint: 'The Checklists page, position checklists, and the checklist rows on Home', icon: 'check' },
  { key: 'closing', label: 'Closing Lead', hint: 'The closing lead’s night in order: cleaning, closing, and what’s left before leaving', icon: 'moon' },
  { key: 'cleaning', label: 'Cleaning Hub', hint: 'The separate page with all the kitchen’s cleaning by area, for every shift. With it off, tonight’s cleaning still shows on the Closing Lead page and on the checklists', icon: 'broom' },
  { key: 'handoff', label: 'Shift Handoff', hint: 'Rating the shift before, pictures and notes for the next shift (the closing pictures too), and their rows on Home', icon: 'swap' },
  { key: 'issues', label: 'Equipment & Supplies', hint: 'Posting something broken or needed, and its card on Home', icon: 'wrench' },
  { key: 'boilout', label: 'Boil Outs', hint: 'Which Henny to boil out today, how many days each one is on, and its row on the AM card on Home', icon: 'flame' },
  { key: 'waste', label: 'Waste Log', hint: 'Logging waste, and the night waste photo row on Home', icon: 'trash' },
  { key: 'shared', label: 'Shared Table', hint: 'The pictures of what goes to Shared Table each night, and their rows on Home and the Closing Lead page', icon: 'heart' },
  { key: 'schedule', label: 'HOH Lead Schedule', hint: 'Which HOH Lead runs each shift, and “You lead next” on Home', icon: 'calendar' },
  { key: 'leaderboard', label: 'Leaderboard & points', hint: 'The top 5 board, its card on Home, and the +points on each Home row', icon: 'trophy' },
  { key: 'focus', label: 'Focus & shoutouts', hint: 'Focus of the week and shoutouts on Home', icon: 'target' },
];

export const sectionLabel = (k: SectionKey) => SECTIONS.find((s) => s.key === k)?.label ?? k;
