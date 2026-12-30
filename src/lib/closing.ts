import type { ChecklistItem, ChecklistTemplate } from './types';
import type { ChecklistProgress } from './useChecklists';

/**
 * The closing lead's own checklist, and the other closing lists of the day.
 * `chosen` is the one picked in Setup → Closing Lead checklist; when it isn't set, or doesn't show today, the closing shift's list
 * with the night's cleaning on it is used (so a Monday list takes over on Mondays), then the first one in the Closing place.
 */
export function closingLists(progress: ChecklistProgress[], chosen: string | null, closingShift: string | undefined) {
  const daily = progress.filter((p) => p.template.frequency !== 'weekly' && (p.total > 0 || p.whole.length > 0));
  const mine = daily.filter((p) => p.template.shift === closingShift);
  const main = daily.find((p) => p.template.id === chosen) ?? mine.find((p) => p.cleaningLine) ?? mine.find((p) => p.template.part === 'closing') ?? mine[mine.length - 1];
  const place = main?.template.part;
  const others = mine.filter((p) => p !== main && (place ? p.template.part === place : true));
  return { main, others };
}

/**
 * Every checklist that is the closing lead's on some day of the week (one for all days, or a Monday list, a Tuesday list…): the same
 * choice as `closingLists`, made for each open day. A hidden one that has the cleaning on it counts too, so it can be brought back.
 */
export function closingLeadLists(templates: ChecklistTemplate[], items: ChecklistItem[], chosen: string | null, closingShift: string | undefined, closedDays: number[]): ChecklistTemplate[] {
  const onDay = (days: number[] | null | undefined, day: number) => !days?.length || days.includes(day);
  const tasks = items.filter((i) => i.active && !i.parent_id);
  const has = (t: ChecklistTemplate, day?: number, cleaning = false) => tasks.some((i) => i.template_id === t.id && (day === undefined || onDay(i.days, day)) && (!cleaning || i.opens === 'cleaning'));
  const mine = new Set<string>();
  for (const day of [0, 1, 2, 3, 4, 5, 6].filter((d) => !closedDays.includes(d))) {
    const daily = templates.filter((t) => t.active && t.frequency !== 'weekly' && onDay(t.days, day) && has(t, day));
    const pm = daily.filter((t) => t.shift === closingShift);
    const main = daily.find((t) => t.id === chosen) ?? pm.find((t) => has(t, day, true)) ?? pm.find((t) => t.part === 'closing') ?? pm[pm.length - 1];
    if (main) mine.add(main.id);
  }
  return templates.filter((t) => mine.has(t.id) || (!t.active && t.shift === closingShift && has(t, undefined, true)));
}
