import type { IconName } from '../components/Icon';

/**
 * Parts of the app an admin can turn off for the team (Setup → Sections), so a new rollout isn't
 * overwhelming. A turned-off section disappears for HOH Leads, team members and the store tablet;
 * directors and admins still see it, marked "Off for the team". Stored in app_settings.hidden_sections.
 */
export type SectionKey = 'checklists' | 'cleaning' | 'handoff' | 'issues' | 'waste' | 'schedule' | 'leaderboard' | 'focus';

export interface SectionDef {
  key: SectionKey;
  label: string;
  /** What the team stops seeing when it's off. */
  hint: string;
  icon: IconName;
}

export const SECTIONS: SectionDef[] = [
  { key: 'checklists', label: 'Checklists', hint: 'The Checklists page, position checklists, and the checklist rows on Home', icon: 'check' },
  { key: 'cleaning', label: 'Cleaning Hub', hint: 'Cleaning jobs, and the Cleaning row on Home', icon: 'broom' },
  { key: 'handoff', label: 'Shift Handoff', hint: 'Rating the last shift, handoff photos and notes, and their rows on Home', icon: 'swap' },
  { key: 'issues', label: 'Equipment & Supplies', hint: 'Posting something broken or needed, and its card on Home', icon: 'wrench' },
  { key: 'waste', label: 'Waste Log', hint: 'Logging waste, and the night waste photo row on Home', icon: 'trash' },
  { key: 'schedule', label: 'Lead Schedule', hint: 'Who leads each shift, “You lead next” on Home, and shift reminders on phones', icon: 'calendar' },
  { key: 'leaderboard', label: 'Leaderboard & points', hint: 'The top 5 board, its card on Home, and the +points on each Home row', icon: 'trophy' },
  { key: 'focus', label: 'Focus & shoutouts', hint: 'Focus of the week and shoutouts on Home', icon: 'target' },
];

export const sectionLabel = (k: SectionKey) => SECTIONS.find((s) => s.key === k)?.label ?? k;
