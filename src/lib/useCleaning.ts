import { isClosed } from './handoff';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from './supabase';
import { useRealtime } from './useRealtime';
import { useApp } from './app';
import { addDays, formatClock } from './dates';
import { daysLabel, runsOn } from './days';
import type { AppSettings, CleaningCrewMember, CleaningLog, CleaningTask } from './types';

/** `choose`: a monthly task nobody has done this month, open to pick tonight. */
export type CleanStatus = 'overdue' | 'due' | 'choose' | 'done' | 'later';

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
}

const firstOfNextMonth = (date: string) => {
  const [y, m] = date.split('-').map(Number);
  return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
};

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
      return tasks.filter((t) => t.active).map((raw) => {
        const task = { ...raw, shift: owner ?? raw.shift, requires_photo: raw.requires_photo || crewPhoto };
        const mine = logs.filter((l) => l.task_id === task.id && l.done_on <= today);
        const todayLog = mine.find((l) => l.done_on === today);
        const last = mine[0];
        if (todayLog) return { task, status: 'done', today: todayLog, last, dueOn: today, overdueDays: 0 };
        if (task.monthly) {
          const doneThisMonth = !!last && last.done_on.slice(0, 7) === today.slice(0, 7);
          return { task, status: doneThisMonth || isClosed(today, closed) ? 'later' : 'choose', last, dueOn: doneThisMonth ? firstDay(firstOfNextMonth(today), () => true) : firstDay(today, () => true), overdueDays: 0 };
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
    },
    [tasks, logs, today, owner, crew, crewPhoto, byArea, closed],
  );

  return { tasks, logs, items, crew, loading, reload: load };
}

/**
 * The night's cleaning, the way the closing lead's list says it: today's cleaning, plus so many monthly ones (any of them).
 * Every count on every screen comes from here.
 */
export function tonight(items: CleanItem[], perNight: number) {
  const daily = items.filter((i) => !i.task.monthly && i.status !== 'later');
  const monthly = items.filter((i) => i.task.monthly);
  const monthlyDone = monthly.filter((i) => i.status === 'done');
  const picks = monthly.filter((i) => i.status === 'choose');
  const need = Math.min(perNight, monthlyDone.length + picks.length);
  const dailyDone = daily.filter((i) => i.status === 'done').length;
  const done = dailyDone + Math.min(monthlyDone.length, need);
  const total = daily.length + need;
  return { daily, dailyDone, monthly, monthlyDone, picks, need, stillToPick: Math.max(0, need - monthlyDone.length), done, total, left: total - done };
}

/** The cleaning a checklist shows: everything for its shift when it has a cleaning line, otherwise just what was put on it. */
export function cleaningFor(items: CleanItem[], list: { id: string; shift: string }, hasLine: boolean) {
  return items.filter((i) => (!i.task.monthly && i.status !== 'later' && i.task.checklist_ids?.includes(list.id)) || (hasLine && (list.shift === 'Any' || onShift(i.task, list.shift))));
}
