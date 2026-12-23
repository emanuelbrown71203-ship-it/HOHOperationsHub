import type { ChecklistProgress } from './useChecklists';

/**
 * The closing lead's own checklist, and the other closing lists of the day.
 * `chosen` is the one picked in Setup → Closing Lead page; when it isn't set, or doesn't show today, the closing shift's list
 * with the night's cleaning on it is used (so a Monday list takes over on Mondays), then the first one in the Closing place.
 */
export function closingLists(progress: ChecklistProgress[], chosen: string | null, closingShift: string | undefined) {
  const daily = progress.filter((p) => p.template.frequency !== 'weekly' && p.total > 0);
  const mine = daily.filter((p) => p.template.shift === closingShift);
  const main = daily.find((p) => p.template.id === chosen) ?? mine.find((p) => p.cleaningLine) ?? mine.find((p) => p.template.part === 'closing') ?? mine[mine.length - 1];
  const place = main?.template.part;
  const others = mine.filter((p) => p !== main && (place ? p.template.part === place : true));
  return { main, others };
}
