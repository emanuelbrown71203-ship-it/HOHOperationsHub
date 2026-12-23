import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase';
import { useRealtime } from './useRealtime';
import { weekStart } from './dates';
import { runsOn } from './days';
import { useCleaning, type CleanItem } from './useCleaning';
import type { ChecklistCheck, ChecklistItem, ChecklistTemplate } from './types';

export interface ChecklistProgress {
  template: ChecklistTemplate;
  items: ChecklistItem[];
  checks: Map<string, ChecklistCheck>; // by item_id
  /** Cleaning tasks due that day that sit on this checklist; they count in done and total. */
  cleaning: CleanItem[];
  done: number;
  total: number;
  /** The date check-offs are stored under: the day itself, or the Monday of the week for weekly lists. */
  period: string;
}

export function periodFor(frequency: string, date: string) {
  return frequency === 'weekly' ? weekStart(date) : date;
}

/** Active checklists with their items and the checks made on `date`. */
export function useChecklists(date: string) {
  const [templates, setTemplates] = useState<ChecklistTemplate[]>([]);
  const [items, setItems] = useState<ChecklistItem[]>([]);
  const [checks, setChecks] = useState<ChecklistCheck[]>([]);
  const [loading, setLoading] = useState(true);

  const jobs = useCleaning(date, false, true);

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
    const all = items.filter((i) => i.template_id === template.id);
    const period = periodFor(template.frequency, date);
    const map = new Map<string, ChecklistCheck>();
    for (const c of checks) if (c.template_id === template.id && c.check_date === period) map.set(c.item_id, c);
    // Only what belongs on this day, plus anything already checked off then (days may have been changed since).
    const daily = template.frequency !== 'weekly';
    const its = daily ? all.filter((i) => runsOn(i.days, date) || map.has(i.id)) : all;
    const cleaning = daily ? jobs.items.filter((j) => j.status !== 'later' && j.task.checklist_ids?.includes(template.id)) : [];
    if (daily && ((!runsOn(template.days, date) && map.size === 0) || (all.length > 0 && its.length === 0 && cleaning.length === 0))) {
      otherDays.push(template);
      return [];
    }
    const done = its.filter((i) => map.has(i.id)).length + cleaning.filter((j) => j.status === 'done').length;
    return [{ template, items: its, checks: map, cleaning, done, total: its.length + cleaning.length, period }];
  });

  return { progress, crew: jobs.crew, otherDays, loading: loading || jobs.loading, reload: () => { load(); jobs.reload(); } };
}
