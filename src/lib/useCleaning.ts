import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from './supabase';
import { useRealtime } from './useRealtime';
import { useApp } from './app';
import { addDays, formatClock } from './dates';
import { daysLabel, runsOn } from './days';
import type { AppSettings, CleaningCrewMember, CleaningLog, CleaningTask } from './types';

export type CleanStatus = 'overdue' | 'due' | 'done' | 'later';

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
export const whenLabel = (t: CleaningTask) => (!t.days?.length ? everyLabel(t.every_days) : t.every_days > 7 ? `${everyLabel(t.every_days)}, ${daysLabel(t.days)}` : daysLabel(t.days));

/** "6:00 PM to 8:00 PM" and "8:00 PM to close". */
export const blockLabel = (s: Pick<AppSettings, 'cleaning_start' | 'cleaning_focus_start'>, block: 1 | 2) =>
  block === 1 ? `${formatClock(s.cleaning_start)} to ${formatClock(s.cleaning_focus_start)}` : `${formatClock(s.cleaning_focus_start)} to close`;

export const cleaningHubName = (s: Pick<AppSettings, 'cleaning_owner'>) => (s.cleaning_owner === 'closing' ? 'Closing Lead Cleaning Hub' : 'Cleaning Hub');

/** Does this job belong to that shift? ('Any' jobs belong to every shift.) */
export const onShift = (t: CleaningTask, shift: string) => t.shift === shift || t.shift === 'Any';

/** Cleaning tasks and what's due, kept live. `attachedOnly`: just the jobs that also show on a checklist. */
export function useCleaning(today: string, includeHidden = false, attachedOnly = false) {
  const { settings, shiftNames } = useApp();
  // While the Cleaning Hub is the closing lead's, every job counts for the closing shift (its own shift is kept for later).
  const owner = settings.cleaning_owner === 'closing' ? shiftNames[shiftNames.length - 1] : undefined;
  const [tasks, setTasks] = useState<CleaningTask[]>([]);
  const [logs, setLogs] = useState<CleaningLog[]>([]);
  const [crew, setCrew] = useState<CleaningCrewMember[]>([]);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    let q = supabase.from('cleaning_tasks').select('*');
    if (!includeHidden) q = q.eq('active', true);
    const getTasks = async () => ((await q.order('sort_order').order('name')).data as CleaningTask[] | null) ?? [];
    const getLogs = async (ids?: string[]) => {
      if (ids && !ids.length) return [];
      let lq = supabase.from('cleaning_logs').select('*').gte('done_on', addDays(today, -400));
      if (ids) lq = lq.in('task_id', ids);
      return ((await lq.order('done_on', { ascending: false }).limit(4000)).data as CleaningLog[] | null) ?? [];
    };
    const getCrew = async () => setCrew(((await supabase.from('cleaning_crew').select('*').eq('active', true).order('sort_order').order('name')).data as CleaningCrewMember[] | null) ?? []);
    if (attachedOnly) {
      const mine = (await getTasks()).filter((t) => t.checklist_ids?.length);
      const [l] = await Promise.all([getLogs(mine.map((t) => t.id)), getCrew()]);
      setTasks(mine);
      setLogs(l);
    } else {
      const [t, l] = await Promise.all([getTasks(), getLogs(), getCrew()]);
      setTasks(t);
      setLogs(l);
    }
    setLoading(false);
  }, [today, includeHidden, attachedOnly]);
  useEffect(() => {
    load();
  }, [load]);
  useRealtime(['cleaning_tasks', 'cleaning_logs', 'cleaning_crew'], load);

  // With a cleaning crew, every finished job needs a picture (Setup → Cleaning crew).
  const byArea = settings.cleaning_split === 'area';
  const crewPhoto = settings.cleaning_crew_photo && crew.length > 0;
  const items = useMemo<CleanItem[]>(
    () =>
      tasks.filter((t) => t.active).map((raw) => {
        const task = { ...raw, shift: owner ?? raw.shift, requires_photo: raw.requires_photo || crewPhoto };
        const mine = logs.filter((l) => l.task_id === task.id && l.done_on <= today);
        const todayLog = mine.find((l) => l.done_on === today);
        const last = mine[0];
        if (todayLog) return { task, status: 'done', today: todayLog, last, dueOn: today, overdueDays: 0 };
        if (task.days?.length) {
          // Certain days of the week: due on those days only, or on the first of them once it has come around again.
          let next = today;
          if (last && task.every_days > 7) next = [today, addDays(last.done_on, task.every_days)].sort()[1];
          while (!runsOn(task.days, next)) next = addDays(next, 1);
          return { task, status: next === today ? 'due' : 'later', last, dueOn: next, overdueDays: 0 };
        }
        // By area, a task waits for its person's first night on or after the day it's due (an every-day task can't wait).
        const nights = byArea && task.every_days > 1 ? crew.find((c) => c.id === task.crew_id)?.days : undefined;
        const onTheirNight = (d: string) => {
          while (!runsOn(nights, d)) d = addDays(d, 1);
          return d;
        };
        if (!last) {
          const first = onTheirNight(today);
          return { task, status: first === today ? 'due' : 'later', last, dueOn: first, overdueDays: 0 };
        }
        const next = onTheirNight(addDays(last.done_on, task.every_days));
        if (next > today) return { task, status: 'later', last, dueOn: next, overdueDays: 0 };
        const late = dayDiff(next, today);
        // A daily job is simply due today; missing yesterday isn't something to act on now.
        return { task, status: late > 0 && task.every_days > 1 ? 'overdue' : 'due', last, dueOn: today, overdueDays: task.every_days > 1 ? late : 0 };
      }),
    [tasks, logs, today, owner, crew, crewPhoto, byArea],
  );

  return { tasks, logs, items, crew, loading, reload: load };
}

/** What's left today for a shift (or every shift when none given). */
export function leftToday(items: CleanItem[], shift?: string) {
  return items.filter((i) => (i.status === 'due' || i.status === 'overdue') && (!shift || onShift(i.task, shift)));
}
