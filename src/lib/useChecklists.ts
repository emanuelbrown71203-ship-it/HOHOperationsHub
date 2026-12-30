import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase';
import { useRealtime } from './useRealtime';
import { weekStart } from './dates';
import { runsOn } from './days';
import { cleaningFor, tonight, useCleaning, type CleanItem } from './useCleaning';
import { useApp } from './app';
import { formatClock } from './dates';
import type { AppSettings, ChecklistCheck, ChecklistItem, ChecklistTemplate } from './types';

export interface ChecklistProgress {
  template: ChecklistTemplate;
  /** What's done in the app. On a printed checklist that's only the tasks that need a picture. */
  items: ChecklistItem[];
  /** Everything on the list that day, on paper or not. */
  whole: ChecklistItem[];
  /** Subtasks by the id of the task they're under. A help, not a requirement: they aren't in done or total. */
  subtasks: Map<string, ChecklistItem[]>;
  checks: Map<string, ChecklistCheck>; // by item_id
  /** The cleaning on this checklist. Counts in done and total, unless a cleaning line stands for it. */
  cleaning: CleanItem[];
  /** The task that stands for the cleaning (Setup → the task → "Shows tonight's cleaning"); it checks itself off. */
  cleaningLine?: ChecklistItem;
  done: number;
  total: number;
  /** The date check-offs are stored under: the day itself, or the Monday of the week for weekly lists. */
  period: string;
}

export function periodFor(frequency: string, date: string) {
  return frequency === 'weekly' ? weekStart(date) : date;
}

/** "Prep 1:00 PM · Starts 2:00 PM", or just when it starts. */
export const startText = (times?: { start?: string | null; prep?: string | null } | null) =>
  [times?.prep && `Prep ${formatClock(times.prep)}`, times?.start && `Starts ${formatClock(times.start)}`].filter(Boolean).join(' · ') || null;

/** When to start a list: its own time, or the times of its place on the page. */
export const startOf = (t: Pick<ChecklistTemplate, 'start_time' | 'part'>, settings: Pick<AppSettings, 'day_parts'>): string | null =>
  startText(t.start_time ? { start: t.start_time } : settings.day_parts.find((p) => p.key === t.part));

/**
 * When each task happens: its start-by time, or for a task without one, the time of the task it was put after (or before, at the top of the list).
 * `cleaningAt` is when the closing lead's cleaning starts, for the task that stands for it.
 */
export function taskTimes(items: ChecklistItem[], cleaningAt?: string | null): Map<string, string | null> {
  const own = (i: ChecklistItem) => i.due_time?.slice(0, 5) ?? null;
  const first = items.map(own).find(Boolean) ?? null;
  const times = new Map<string, string | null>();
  let at = first;
  for (const i of items) {
    if (!own(i) && i.opens === 'cleaning' && cleaningAt) times.set(i.id, cleaningAt);
    else times.set(i.id, (at = own(i) ?? at));
  }
  return times;
}

/** For comparing times of a working day: 12:30 AM comes after 11:00 PM. */
export const clockKey = (hhmm: string) => (hhmm < '04:00' ? `${Number(hhmm.slice(0, 2)) + 24}${hhmm.slice(2)}` : hhmm);

/** Earliest first, so nothing early sits at the bottom of the screen. Tasks at the same time keep the order they were given. */
export function inTimeOrder(items: ChecklistItem[], cleaningAt?: string | null): ChecklistItem[] {
  const times = taskTimes(items, cleaningAt);
  if (![...times.values()].some(Boolean)) return items;
  return [...items].sort((a, b) => clockKey(times.get(a.id) ?? '04:00').localeCompare(clockKey(times.get(b.id) ?? '04:00')));
}

/** Active checklists with their items and the checks made on `date`. */
export function useChecklists(date: string) {
  const [templates, setTemplates] = useState<ChecklistTemplate[]>([]);
  const [items, setItems] = useState<ChecklistItem[]>([]);
  const [checks, setChecks] = useState<ChecklistCheck[]>([]);
  const [loading, setLoading] = useState(true);

  const jobs = useCleaning(date);
  const { settings } = useApp();
  const cleaningAt = settings.cleaning_owner === 'closing' ? settings.cleaning_start : null;

  const load = useCallback(async () => {
    const [t, i, c] = await Promise.all([
      supabase.from('checklist_templates').select('*').eq('active', true).order('sort_order').order('name'),
      supabase.from('checklist_items').select('*').eq('active', true).order('sort_order').order('created_at'),
      supabase.from('checklist_checks').select('*').in('check_date', [...new Set([date, weekStart(date)])]),
    ]);
    setTemplates((t.data as ChecklistTemplate[]) ?? []);
    setItems((i.data as ChecklistItem[]) ?? []);
    setChecks((c.data as ChecklistCheck[]) ?? []);
    setLoading(false);
  }, [date]);

  useEffect(() => {
    load();
  }, [load]);
  useRealtime(['checklist_checks', 'checklist_templates', 'checklist_items'], load);

  /** Checklists that are kept for other days of the week. */
  const otherDays: ChecklistTemplate[] = [];
  const progress: ChecklistProgress[] = templates.flatMap((template) => {
    const all = items.filter((i) => i.template_id === template.id && !i.parent_id);
    const subtasks = new Map<string, ChecklistItem[]>();
    for (const i of items) if (i.template_id === template.id && i.parent_id) subtasks.set(i.parent_id, [...(subtasks.get(i.parent_id) ?? []), i]);
    const period = periodFor(template.frequency, date);
    const map = new Map<string, ChecklistCheck>();
    for (const c of checks) if (c.template_id === template.id && c.check_date === period) map.set(c.item_id, c);
    // Only what belongs on this day, plus anything already checked off then (days may have been changed since).
    const daily = template.frequency !== 'weekly';
    const its = inTimeOrder(daily ? all.filter((i) => runsOn(i.days, date) || map.has(i.id)) : all, cleaningAt);
    if (template.on_paper && (runsOn(template.days, date) || map.size > 0) && (its.length > 0 || all.length === 0)) {
      const photos = its.filter((i) => i.requires_photo);
      return [{ template, items: photos, whole: its, subtasks, checks: map, cleaning: [] as CleanItem[], cleaningLine: undefined, done: photos.filter((i) => map.has(i.id)).length, total: photos.length, period }];
    }
    const cleaningLine = daily ? its.find((i) => i.opens === 'cleaning') : undefined;
    const cleaning = daily ? cleaningFor(jobs.items, template, !!cleaningLine) : [];
    const count = cleaningLine ? { done: 0, total: 0 } : tonight(cleaning);
    if (daily && ((!runsOn(template.days, date) && map.size === 0) || (all.length > 0 && its.length === 0 && cleaning.length === 0))) {
      otherDays.push(template);
      return [];
    }
    const done = its.filter((i) => map.has(i.id)).length + count.done;
    return [{ template, items: its, whole: its, subtasks, checks: map, cleaning, cleaningLine, done, total: its.length + count.total, period }];
  });

  /** The lists with the night's cleaning on them: the closing lead's own, whichever day they're for. */
  const cleaningLists = new Set(items.filter((i) => i.opens === 'cleaning').map((i) => i.template_id));

  return { progress, crew: jobs.crew, otherDays, cleaningLists, loading: loading || jobs.loading, reload: () => { load(); jobs.reload(); } };
}
