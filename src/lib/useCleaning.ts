import { firstOfNextMonth, isClosed, monthlyDay } from './handoff';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from './supabase';
import { useRealtime } from './useRealtime';
import { useApp } from './app';
import { useNightPhotos } from './useNightPhotos';
import { addDays, formatClock, localDate } from './dates';
import { daysLabel, runsOn } from './days';
import type { AppSettings, CleaningCrewMember, CleaningLog, CleaningTask, NightPhoto } from './types';

/** `missed`: a monthly task whose day went by this month. It can still be done until the month ends. */
export type CleanStatus = 'overdue' | 'due' | 'missed' | 'done' | 'later';

export interface CleanItem {
  task: CleaningTask;
  status: CleanStatus;
  /** Today's check-off, if done today. */
  today?: CleaningLog;
  /** The most recent check-off. */
  last?: CleaningLog;
  /** When it is next due (today for anything due or overdue). */
  dueOn: string;
  overdueDays: number;
  /** Pictures that are in for that day (only for a task that needs more than one). */
  pictures: NightPhoto[];
  /** Monthly tasks: their day in this month. */
  monthDay?: string;
}

export const dayDiff = (from: string, to: string) => Math.round((Date.parse(`${to}T12:00:00`) - Date.parse(`${from}T12:00:00`)) / 864e5);

export function everyLabel(days: number) {
  if (days === 1) return 'Every day';
  if (days === 2) return 'Every other day';
  if (days === 7) return 'Every week';
  if (days === 14) return 'Every 2 weeks';
  if (days === 30) return 'Every month';
  if (days % 7 === 0) return `Every ${days / 7} weeks`;
  return `Every ${days} days`;
}

/** "Mondays" or "Every week". */
export const whenLabel = (t: CleaningTask) => (t.monthly ? 'Once a month' : !t.days?.length ? everyLabel(t.every_days) : t.every_days > 7 ? `${everyLabel(t.every_days)}, ${daysLabel(t.days)}` : daysLabel(t.days));

/** "6:00 PM to 8:00 PM" and "8:00 PM to close". */
export const blockLabel = (s: Pick<AppSettings, 'cleaning_start' | 'cleaning_focus_start'>, block: 1 | 2) =>
  block === 1 ? `${formatClock(s.cleaning_start)} to ${formatClock(s.cleaning_focus_start)}` : `${formatClock(s.cleaning_focus_start)} to close`;

/** The heading over the closing lead's cleaning. The separate Cleaning Hub page is always called "Cleaning Hub". */
export const closingCleaningName = (s: Pick<AppSettings, 'cleaning_hub_name'>) => s.cleaning_hub_name?.trim() || 'Cleaning';

/** How many pictures a task needs before it's done. */
export const photosNeeded = (t: CleaningTask) => (t.requires_photo ? Math.max(1, t.photo_count ?? 1) : 0);

/** Does this job belong to that shift? ('Any' jobs belong to every shift.) */
export const onShift = (t: CleaningTask, shift: string) => t.shift === shift || t.shift === 'Any';

/** Cleaning tasks and what's due, kept live. */
export function useCleaning(today: string) {
  const { settings, shiftNames } = useApp();
  // While the cleaning is the closing lead's, every task counts for the closing shift (its own shift is kept for later).
  const owner = settings.cleaning_owner === 'closing' ? shiftNames[shiftNames.length - 1] : undefined;
  const [tasks, setTasks] = useState<CleaningTask[]>([]);
  const [logs, setLogs] = useState<CleaningLog[]>([]);
  const [crew, setCrew] = useState<CleaningCrewMember[]>([]);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    const getTasks = async () => ((await supabase.from('cleaning_tasks').select('*').eq('active', true).order('sort_order').order('name')).data as CleaningTask[] | null) ?? [];
    const getLogs = async () => ((await supabase.from('cleaning_logs').select('*').gte('done_on', addDays(today, -400)).order('done_on', { ascending: false }).limit(4000)).data as CleaningLog[] | null) ?? [];
    const getCrew = async () => setCrew(((await supabase.from('cleaning_crew').select('*').eq('active', true).order('sort_order').order('name')).data as CleaningCrewMember[] | null) ?? []);
    const [t, l] = await Promise.all([getTasks(), getLogs(), getCrew()]);
    setTasks(t);
    setLogs(l);
    setLoading(false);
  }, [today]);
  useEffect(() => {
    load();
  }, [load]);
  useRealtime(['cleaning_tasks', 'cleaning_logs', 'cleaning_crew'], load);

  const { photos, reload: reloadPhotos } = useNightPhotos('cleaning', addDays(today, -35), today);
  // With a cleaning crew, every finished job needs a picture (Setup → Cleaning crew).
  const closed = settings.closed_days;
  const byArea = settings.cleaning_split === 'area';
  const crewPhoto = settings.cleaning_crew_photo && crew.length > 0;
  const items = useMemo<CleanItem[]>(
    () => {
      // Nothing is due on a day the store is closed: it waits for the next open one.
      const firstDay = (from: string, ok: (d: string) => boolean) => {
        let d = from;
        for (let i = 0; i < 14 && (isClosed(d, closed) || !ok(d)); i++) d = addDays(d, 1);
        return d;
      };
      const due = tasks.filter((t) => t.active).map((raw): Omit<CleanItem, 'pictures'> => {
        const task = { ...raw, shift: owner ?? raw.shift, requires_photo: raw.requires_photo || crewPhoto };
        const mine = logs.filter((l) => l.task_id === task.id && l.done_on <= today);
        const todayLog = mine.find((l) => l.done_on === today);
        const last = mine[0];
        const monthDay = task.monthly ? monthlyDay(task.month_slot, today, closed) : undefined;
        if (todayLog) return { task, status: 'done', today: todayLog, last, dueOn: today, overdueDays: 0, monthDay };
        if (monthDay) {
          const doneThisMonth = !!last && last.done_on.slice(0, 7) === today.slice(0, 7);
          // Added after its day had gone by: it starts next month instead of counting as missed.
          const tooNew = !!task.created_at && localDate(new Date(task.created_at)) > monthDay;
          if (doneThisMonth || tooNew) return { task, status: 'later', last, dueOn: monthlyDay(task.month_slot, firstOfNextMonth(today), closed), overdueDays: 0, monthDay };
          return { task, status: monthDay === today ? 'due' : monthDay < today ? 'missed' : 'later', last, dueOn: monthDay, overdueDays: 0, monthDay };
        }
        if (task.days?.length) {
          // Certain days of the week: due on those days only, or on the first of them once it has come around again.
          let next = today;
          if (last && task.every_days > 7) next = [today, addDays(last.done_on, task.every_days)].sort()[1];
          next = firstDay(next, (d) => runsOn(task.days, d));
          return { task, status: next === today ? 'due' : 'later', last, dueOn: next, overdueDays: 0 };
        }
        // By area, a task waits for its person's first night on or after the day it's due (an every-day task can't wait).
        const nights = byArea && task.every_days > 1 ? crew.find((c) => c.id === task.crew_id)?.days : undefined;
        const onTheirNight = (d: string) => firstDay(d, (x) => runsOn(nights, x));
        if (!last) {
          const first = onTheirNight(today);
          return { task, status: first === today ? 'due' : 'later', last, dueOn: first, overdueDays: 0 };
        }
        const next = onTheirNight(addDays(last.done_on, task.every_days));
        if (isClosed(today, closed)) return { task, status: 'later', last, dueOn: firstDay(today, () => true), overdueDays: 0 };
        if (next > today) return { task, status: 'later', last, dueOn: next, overdueDays: 0 };
        const late = dayDiff(next, today);
        // A daily job is simply due today; missing yesterday isn't something to act on now.
        return { task, status: late > 0 && task.every_days > 1 ? 'overdue' : 'due', last, dueOn: today, overdueDays: task.every_days > 1 ? late : 0 };
      });
      return due.map((i) => ({ ...i, pictures: photos.filter((p) => p.task_id === i.task.id && p.log_date === today) }));
    },
    [tasks, logs, photos, today, owner, crew, crewPhoto, byArea, closed],
  );

  const reload = useCallback(() => {
    load();
    reloadPhotos();
  }, [load, reloadPhotos]);
  return { tasks, logs, items, photos, crew, loading, reload };
}

/**
 * The night's cleaning, the way the closing lead's list says it: today's cleaning, plus the monthly one that is on this day.
 * A monthly task whose day went by is `missed`: shown, but not counted against tonight. Every count on every screen comes from here.
 */
export function tonight(items: CleanItem[]) {
  const daily = items.filter((i) => !i.task.monthly && i.status !== 'later');
  const monthly = items.filter((i) => i.task.monthly);
  const monthNight = monthly.filter((i) => i.status === 'due' || i.status === 'done');
  const missed = monthly.filter((i) => i.status === 'missed').sort((a, b) => a.dueOn.localeCompare(b.dueOn));
  const dailyDone = daily.filter((i) => i.status === 'done').length;
  const monthNightDone = monthNight.filter((i) => i.status === 'done').length;
  const done = dailyDone + monthNightDone;
  const total = daily.length + monthNight.length;
  return { daily, dailyDone, monthly, monthNight, monthNightDone, missed, done, total, left: total - done };
}

/** The cleaning a checklist shows: everything for its shift when it has a cleaning line, otherwise just what was put on it. */
export function cleaningFor(items: CleanItem[], list: { id: string; shift: string }, hasLine: boolean) {
  return items.filter((i) => (!i.task.monthly && i.status !== 'later' && i.task.checklist_ids?.includes(list.id)) || (hasLine && (list.shift === 'Any' || onShift(i.task, list.shift))));
}
